<?php
declare(strict_types=1);
// Only the moderator publishes state. Every player response is built from a whitelist.
ini_set('display_errors','0');
header('Content-Type: application/json; charset=utf-8');
header('Cache-Control: private, no-store');
header('X-Content-Type-Options: nosniff');
function respond(array $out,int $status=200): never {
    global $db;
    if (isset($db) && $db->inTransaction()) {
        if ($status===200) $db->commit(); else $db->rollBack();
    }
    http_response_code($status);
    echo json_encode($out+['now'=>round(microtime(true)*1000)]);
    exit;
}
function check(bool $valid,int $code=400): void {
    if (!$valid) respond(['error'=>$code],$code);
}
function sql(string $query,...$args): PDOStatement {
    global $db;
    $s=$db->prepare($query);
    $s->execute($args);
    return $s;
}
function digest(string $key): string {return hash('sha256',$key,true);}
function token(): string {return bin2hex(random_bytes(24));}
function cookieFor(string $name,string $value): void {
    setcookie($name,$value,['path'=>$_SERVER['SCRIPT_NAME'],'httponly'=>true,'samesite'=>'Strict',
        'secure'=>PHP_SAPI!=='cli-server','expires'=>time()+86400]);
}
function role($id): string {
    check(in_array($id,['villager','werewolf','seer','mason','bodyguard','medium','possessed','mythomaniac','werehamster'],true));
    return $id;
}
function configDB(): PDO {
    $c=require dirname($_SERVER['DOCUMENT_ROOT']).'/nightflow-config/database.php';
    return new PDO("mysql:host={$c['host']};port=".($c['port']??3306).";dbname={$c['database']};charset=utf8mb4",
        $c['username'],$c['password'],[PDO::ATTR_ERRMODE=>PDO::ERRMODE_EXCEPTION,PDO::ATTR_EMULATE_PREPARES=>false]);
}
define('NIGHTFLOW_API',true);
require __DIR__.'/registration.php';
try {
    check($_SERVER['REQUEST_METHOD']==='POST',405);
    check(($_SERVER['HTTP_X_NIGHTFLOW']??'')==='1' && ($_SERVER['HTTP_SEC_FETCH_SITE']??'same-origin')==='same-origin',403);
    $in=json_decode(file_get_contents('php://input',false,null,0,32769),true,12);
    check(is_array($in) && ($_SERVER['CONTENT_LENGTH']??0)<=32768);
    $op=$in['op']??'';
    $db=configDB();
    $scope=$_SERVER['SCRIPT_NAME'].'|';
    if ($op==='create'||$op==='open') {
        $players=$op==='open'?[]:($in['players']??null);
        check(is_array($players) && array_is_list($players) && ($op==='open'||count($players)>=8) && count($players)<=24);
        sql('DELETE FROM nf_rooms WHERE expires_at<=UTC_TIMESTAMP() LIMIT 30');
        check(sql('SELECT COUNT(*) FROM nf_rooms')->fetchColumn()<100,429);
        $db->beginTransaction();
        $id=random_bytes(16);
        $invite=token();
        $master=token();
        sql('INSERT INTO nf_rooms (id,invite_hash,master_hash,expires_at) VALUES (?,?,?,UTC_TIMESTAMP()+INTERVAL 6 HOUR)',
            $id,digest($scope.$invite),digest($master));
        foreach ($players as $i=>$p) {
            check(is_string($p['name']??null) && preg_match('/^.{1,100}$/uD',$p['name'])===1 && trim($p['name'])!=='');
            sql('INSERT INTO nf_players (room_id,seat,name,role_id) VALUES (?,?,?,?)',$id,$i+1,$p['name'],role($p['role']??null));
        }
        sql("INSERT INTO nf_game_state(room_id,phase,public_state) VALUES (?,'Lobby','{}')",$id);
        if ($op==='open') newPhase($id,'Registration','locked');
        cookieFor('m'.bin2hex($id),$master);
        respond(['invite'=>$invite]);
    }
    $invite=$in['invite']??'';
    check(is_string($invite) && preg_match('/^[a-f0-9]{48}$/D',$invite)===1);
    $db->beginTransaction();
    $room=sql('SELECT id,master_hash,status FROM nf_rooms WHERE invite_hash=? AND expires_at>UTC_TIMESTAMP() FOR UPDATE',digest($scope.$invite))->fetch();
    check((bool)$room,410);
    $id=$room['id'];
    $suffix=bin2hex($id);
    $seat=$in['seat']??0;
    $state=sql('SELECT revision,phase,public_state FROM nf_game_state WHERE room_id=?',$id)->fetch();
    $rev=(int)$state['revision'];
    $round=json_decode($state['public_state'],true)['round']??null;
    $lobby=$state['phase']==='Lobby';
    $beforeDeal=in_array($state['phase'],['Registration','Setup'],true);
    $master=in_array($op,['manage','sync','close','release','freeze','reopen','arrange','deal','rematch','regroup'],true);
    if ($master) {
        check(hash_equals($room['master_hash'],digest($_COOKIE['m'.$suffix]??'')),403);
        if ($op==='close') {
            sql('DELETE FROM nf_rooms WHERE id=?',$id);
            respond(['closed'=>true]);
        }
        if ($op==='rematch'||$op==='regroup') {
            check(($in['rev']??null)===$rev && ($state['phase']==='Ended'||$lobby),409);
            $phase=$op==='rematch'?'Setup':'Registration';
            sql("UPDATE nf_players SET role_id='pending',alive=1 WHERE room_id=?",$id);
            sql('UPDATE nf_sessions SET revealed_at=NULL WHERE room_id=?',$id);
            newPhase($id,$phase,'locked');
            respond(['phase'=>$phase,'rev'=>$rev+1,'roster'=>hostRoster(memberRows($id))]);
        }
        if ($op==='release') {
            check(!$beforeDeal && sql('SELECT 1 FROM nf_sessions WHERE room_id=? AND seat=?',$id,$seat)->fetchColumn()!==false,409);
            check(is_int($seat) && $seat>0 && $state['phase']!=='Ended');
            sql('DELETE FROM nf_sessions WHERE room_id=? AND seat=?',$id,$seat);
            if (!$lobby || $room['status']!=='open') {
                $room['status']='seat:'.$seat;
                sql("UPDATE nf_rooms SET status=? WHERE id=?",$room['status'],$id);
            }
        }
    }
    $list=memberRows($id);
    if ($beforeDeal) registration($id,$state,$list,$op,$in,$master,$suffix);
    check(!in_array($op,['freeze','reopen','arrange','deal','register'],true),409);
    if ($op==='sync') {
        $opId=$in['opId']??'';
        check(is_string($opId) && preg_match('/^[a-zA-Z0-9-]{8,80}$/D',$opId)===1);
        // An acknowledgement may have been lost. Only accept the identical operation again.
        $last=sql("SELECT payload FROM nf_events WHERE room_id=? AND audience='sync' ORDER BY id DESC LIMIT 1",$id)->fetchColumn();
        if ($last && json_decode($last,true)===$opId) respond(['rev'=>$rev]);
        check(($in['rev']??null)===$rev && $state['phase']!=='Ended',409);
        $snap=$in['snapshot']??[];
        $phase=$snap['phase']??null;
        $phases=['Night','Day','Discussion','Vote1','Defense','Runoff','Execution','Ended'];
        check(in_array($phase,$phases,true) && is_array($snap['players']??null) && count($snap['players'])===count($list));
        $public=['phase'=>$phase,'round'=>$round];
        foreach (['turn','left','end'] as $k) {
            $v=$snap[$k]??0;
            check(is_int($v) && $v>=0);
            $public[$k]=$v;
        }
        if ($public['end']) {
            check(is_int($in['sent']??null));
            $public['end']=round(microtime(true)*1000)+max(0,min(3600000,$public['end']-$in['sent']));
        }
        $public['mode']=($snap['mode']??'')==='single'?'single':'two';
        $public['history']=[];
        check(is_array($snap['history']??null) && count($snap['history'])<=60);
        foreach ($snap['history'] as $ev) {
            check(in_array($ev['phase']??null,$phases,true) && is_int($ev['turn']??null) && is_array($ev['out']??null));
            $out=[];
            foreach ($ev['out'] as $n) {
                check(is_int($n) && $n>=1 && $n<=count($list));
                $out[]=$n;
            }
            $public['history'][]=['phase'=>$ev['phase'],'turn'=>$ev['turn'],'out'=>$out];
        }
        if ($phase==='Ended') {
            check(in_array($snap['winner']??null,['wolves','humans','werehamster'],true));
            $public['winner']=$snap['winner'];
        }
        foreach ($list as $i=>$old) {
            $p=$snap['players'][$i]??[];
            check(is_bool($p['alive']??null));
            $r=role($p['role']??null);
            if ($old['role_id']!==$r || (bool)$old['alive']!==$p['alive'])
                sql('UPDATE nf_players SET role_id=?,alive=? WHERE room_id=? AND seat=?',$r,(int)$p['alive'],$id,$i+1);
        }
        sql('UPDATE nf_game_state SET revision=revision+1,phase=?,public_state=? WHERE room_id=?',$phase,json_encode($public),$id);
        sql("DELETE FROM nf_events WHERE room_id=? AND audience='sync'",$id);
        sql("INSERT INTO nf_events(room_id,audience,payload) VALUES (?,'sync',?)",$id,json_encode($opId));
        $status=$lobby||$phase==='Ended'?'locked':$room['status'];
        sql("UPDATE nf_rooms SET status=?,expires_at=UTC_TIMESTAMP()+INTERVAL 6 HOUR WHERE id=?",$status,$id);
        respond(['rev'=>$rev+1]);
    }
    $roster=[]; $mine=null;
    $key='p'.$suffix;
    $secret=$_COOKIE[$key]??'';
    if (!$master && !$secret) {
        check($op==='poll',403);
        $secret=token();
        cookieFor($key,$secret);
    }
    $hash=digest($secret);
    foreach ($list as $i=>$p) {
        $n=$i+1;
        $claimed=$p['token_hash']!==null;
        $open=($lobby && $room['status']==='open') || $room['status']==='seat:'.$n;
        $item=['name'=>$p['name'],'seat'=>$n,'free'=>!$claimed && $open];
        if ($master) $item+=['claimed'=>$claimed,'revealed'=>!!$p['revealed_at']];
        if ($claimed && hash_equals($p['token_hash'],$hash)) $mine=$n;
        $roster[]=$item;
    }
    if ($master) {
        $opId=sql("SELECT payload FROM nf_events WHERE room_id=? AND audience='sync' ORDER BY id DESC LIMIT 1",$id)->fetchColumn();
        respond(['roster'=>$roster,'rev'=>$rev,'phase'=>$state['phase'],'round'=>$round,'last'=>$opId?json_decode($opId):null]);
    }
    check(in_array($op,['poll','join','seen'],true));
    if ($op==='join' && !$mine) {
        check(is_int($seat) && !empty($roster[$seat-1]['free']),409);
        sql('INSERT INTO nf_sessions(room_id,seat,token_hash,seen_at) VALUES (?,?,?,UTC_TIMESTAMP())',$id,$seat,digest($secret));
        cookieFor($key,$secret);
        if (!$lobby) sql("UPDATE nf_rooms SET status='locked' WHERE id=?",$id);
        $mine=$seat;
        $roster[$seat-1]['free']=false;
    }
    if (!$mine) {
        $locked=!array_filter(array_column($roster,'free'));
        if ($round) $roster=array_values(array_filter($roster,fn($p)=>$p['free']));
        respond(['roster'=>$roster,'locked'=>$locked]);
    }
    if ($op==='seen' && ($in['rev']??$rev)===$rev && !$list[$mine-1]['revealed_at'])
        sql('UPDATE nf_sessions SET revealed_at=UTC_TIMESTAMP() WHERE room_id=? AND seat=?',$id,$mine);
    if (($in['rev']??null)===$rev && $op==='poll') respond(['same'=>true]);
    foreach ($list as $i=>$p) {
        $roster[$i]['alive']=(bool)$p['alive'];
        if ($state['phase']==='Ended') $roster[$i]['role']=$p['role_id'];
    }
    respond(['roster'=>$roster,'seat'=>$mine,'role'=>$list[$mine-1]['role_id'],'rev'=>$rev,
        'state'=>$lobby?['phase'=>'Lobby','round'=>$round]:json_decode($state['public_state'],true)]);
} catch (Throwable $e) {
    error_log('Nightflow: '.get_class($e).' '.$e->getCode().' line '.$e->getLine());
    respond(['error'=>503],503);
}

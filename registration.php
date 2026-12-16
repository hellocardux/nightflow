<?php
declare(strict_types=1);
// Included only inside live.php's per-room transaction. No setup-time role is public.
if (!defined('NIGHTFLOW_API')) { http_response_code(404); exit; }

function playerName(mixed $value): string {
    check(is_string($value) && preg_match('/^[^\p{C}\p{Zl}\p{Zp}]{1,60}$/uD',$value)===1,422);
    $name=trim(preg_replace('/\p{Zs}+/u',' ',$value));
    check($name!=='',422);
    return $name;
}
function memberRows(string $room): array {
    return sql('SELECT p.seat,p.name,p.role_id,p.alive,s.token_hash,s.revealed_at FROM nf_players p LEFT JOIN nf_sessions s USING(room_id,seat) WHERE p.room_id=? ORDER BY p.seat',$room)->fetchAll(PDO::FETCH_ASSOC);
}
function appendMember(string $room,int $seat,string $name,?string $hash): void {
    sql("INSERT INTO nf_players(room_id,seat,name,role_id) VALUES (?,?,?,'pending')",$room,$seat,$name);
    if ($hash!==null) sql("INSERT INTO nf_sessions(room_id,seat,token_hash,seen_at) VALUES (?,?,?,UTC_TIMESTAMP())",$room,$seat,$hash);
}
function newPhase(string $room,string $phase,string $status): void {
    sql("UPDATE nf_game_state SET revision=revision+1,phase=?,public_state='{}' WHERE room_id=?",$phase,$room);
    sql("UPDATE nf_rooms SET status=?,expires_at=UTC_TIMESTAMP()+INTERVAL 6 HOUR WHERE id=?",$status,$room);
    sql("DELETE FROM nf_events WHERE room_id=? AND audience='sync'",$room);
}
function hostRoster(array $list): array {
    return array_map(fn($p)=>['name'=>$p['name'],'seat'=>(int)$p['seat'],'claimed'=>$p['token_hash']!==null],$list);
}
function registration(string $id,array $state,array $list,string $op,array $in,bool $master,string $suffix): never {
    $phase=$state['phase'];
    $rev=(int)$state['revision'];
    if (!$master) {
        check(in_array($op,['poll','register','seen'],true),409);
        $key='p'.$suffix;
        $secret=$_COOKIE[$key]??'';
        if (!$secret) {
            check($op==='poll',403);
            $secret=token();
            cookieFor($key,$secret);
        }
        $hash=digest($secret);
        $mine=null;
        foreach ($list as $p) if ($p['token_hash']!==null && hash_equals($p['token_hash'],$hash)) $mine=$p['name'];
        if ($op==='register' && $mine===null) {
            check($phase==='Registration' && count($list)<24,409);
            $mine=playerName($in['name']??null);
            appendMember($id,count($list)+1,$mine,$hash);
            sql('UPDATE nf_game_state SET revision=revision+1 WHERE room_id=?',$id);
            $rev++;
            $list=memberRows($id);
        }
        respond(['waiting'=>$phase,'registered'=>$mine,'count'=>count($list),'rev'=>$rev]);
    }
    if ($op==='manage') respond(['roster'=>hostRoster($list),'rev'=>$rev,'phase'=>$phase]);
    check(($in['rev']??null)===$rev,409);
    if ($op==='freeze'||$op==='reopen') {
        check($phase===($op==='freeze'?'Registration':'Setup'),409);
        $phase=$op==='freeze'?'Setup':'Registration';
    } elseif ($op==='arrange') {
        // Only accept references to seats in this exact revision. Never trust a client-supplied identity.
        $order=$in['order']??null;
        check($phase==='Setup' && is_array($order) && array_is_list($order) && count($order)<=24);
        $used=[];
        sql('DELETE FROM nf_players WHERE room_id=?',$id); // sessions cascade, restored below in the same transaction
        foreach ($order as $i=>$entry) {
            $from=$entry['seat']??null;
            check(is_int($from) && $from>=0 && $from<=count($list) && !isset($used[$from]));
            if ($from) $used[$from]=true;
            appendMember($id,$i+1,playerName($entry['name']??null),$from?$list[$from-1]['token_hash']:null);
        }
    } elseif ($op==='deal') {
        $deal=$in['deal']??null;
        check(is_string($deal) && preg_match('/^[a-zA-Z0-9-]{8,80}$/D',$deal)===1);
        $roles=$in['roles']??null;
        check($phase==='Setup' && count($list)>=8 && count($list)<=24 && is_array($roles) && array_is_list($roles) && count($roles)===count($list));
        foreach ($roles as $i=>$role) sql('UPDATE nf_players SET role_id=? WHERE room_id=? AND seat=?',role($role),$id,$i+1);
        newPhase($id,'Lobby','dealt');
        sql("UPDATE nf_game_state SET public_state=? WHERE room_id=?",json_encode(['round'=>$deal]),$id);
        respond(['rev'=>$rev+1,'phase'=>'Lobby']);
    } else check(false,409);
    newPhase($id,$phase,'locked');
    respond(['roster'=>hostRoster(memberRows($id)),'rev'=>$rev+1,'phase'=>$phase]);
}

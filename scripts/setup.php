<?php
// Copy next to the private database.php and run once via Plesk PHP CLI.
if (PHP_SAPI !== 'cli') { http_response_code(404); exit; }
ini_set('display_errors','0');
$step = 'config';
try {
    $c = require __DIR__.'/database.php';
    foreach (['database','username','password','host'] as $k) {
        if (empty($c[$k])) throw new RuntimeException();
    }
    if (!preg_match('/^[a-z0-9_-]*nightflow$/iD',$c['database'])) throw new RuntimeException();
    $step = 'connection';
    $db = new PDO("mysql:host={$c['host']};port=".($c['port']??3306).";dbname={$c['database']};charset=utf8mb4",
        $c['username'],$c['password'],[PDO::ATTR_ERRMODE=>PDO::ERRMODE_EXCEPTION]);
    if ($db->query('SELECT DATABASE()')->fetchColumn() !== $c['database']) throw new RuntimeException();
    echo "OK connessione\n";
    $room = 'room_id BINARY(16) NOT NULL';
    $fk = 'FOREIGN KEY(room_id) REFERENCES nf_rooms(id) ON DELETE CASCADE';
    $tables = [
        'nf_rooms'=>"id BINARY(16) PRIMARY KEY, invite_hash BINARY(32) NOT NULL UNIQUE,
            master_hash BINARY(32) NOT NULL, status VARCHAR(24) NOT NULL DEFAULT 'open',
            created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP, expires_at DATETIME NOT NULL, INDEX(expires_at)",
        'nf_players'=>"$room, seat TINYINT UNSIGNED NOT NULL, name VARCHAR(100) NOT NULL,
            role_id VARCHAR(50) NOT NULL, alive BOOLEAN NOT NULL DEFAULT TRUE, PRIMARY KEY(room_id,seat), $fk",
        'nf_sessions'=>"$room, seat TINYINT UNSIGNED NOT NULL, token_hash BINARY(32) NOT NULL UNIQUE,
            seen_at DATETIME NULL, revealed_at DATETIME NULL, PRIMARY KEY(room_id,seat),
            FOREIGN KEY(room_id,seat) REFERENCES nf_players(room_id,seat) ON DELETE CASCADE",
        'nf_game_state'=>"$room PRIMARY KEY, revision BIGINT UNSIGNED NOT NULL DEFAULT 0,
            phase VARCHAR(32) NOT NULL, public_state JSON NOT NULL, $fk",
        'nf_events'=>"id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY, $room, audience VARCHAR(24) NOT NULL,
            target_seat TINYINT UNSIGNED NULL, payload JSON NOT NULL,
            created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP, INDEX(room_id,id), $fk"
    ];
    foreach ($tables as $step=>$columns) {
        $db->exec("CREATE TABLE IF NOT EXISTS $step ($columns) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4");
        $db->query("SELECT 1 FROM $step LIMIT 0");
    }
    echo "OK 5/5 tabelle accessibili\n";
} catch (Throwable $e) {
    $code = $e instanceof PDOException ? ($e->errorInfo[1] ?? $e->getCode()) : $e->getCode();
    fwrite(STDERR,"Errore $step ($code)\n");
    exit(1);
}

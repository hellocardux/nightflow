<?php
// Run via CLI next to the private database.php. Expiry is enforced on every API read.
if (PHP_SAPI !== 'cli') { http_response_code(404); exit; }
ini_set('display_errors','0');
try {
    $c = require __DIR__.'/database.php';
    $db = new PDO("mysql:host={$c['host']};port=".($c['port']??3306).";dbname={$c['database']};charset=utf8mb4",
        $c['username'],$c['password'],[PDO::ATTR_ERRMODE=>PDO::ERRMODE_EXCEPTION]);
    echo $db->exec('DELETE FROM nf_rooms WHERE expires_at<=UTC_TIMESTAMP()')." expired rooms removed\n";
} catch (Throwable $e) {
    fwrite(STDERR,"Cleanup failed\n");
    exit(1);
}

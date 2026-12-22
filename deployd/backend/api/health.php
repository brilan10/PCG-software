<?php
/**
 * PCG SPA - Health Check & Diagnóstico MySQL
 */

declare(strict_types=1);

date_default_timezone_set('America/Santiago');

require_once __DIR__ . '/../config/cors.php';
require_once __DIR__ . '/../config/db.php';

$iaTokenFile = __DIR__ . '/../config/ia_token.php';
$tgCfgFile = __DIR__ . '/../config/telegram_config.json';
$tgCfg = is_file($tgCfgFile) ? (json_decode((string)@file_get_contents($tgCfgFile), true) ?: []) : [];
$hasIaToken = !empty(getenv('PCG_IA_TOKEN')) || is_file($iaTokenFile) || !empty($tgCfg['iaToken']);
$hasGeminiKey = !empty(getenv('GEMINI_API_KEY')) || !empty($tgCfg['geminiApiKey']);

try {
    $pdo = DB::connect();

    $tables = [
        'usuarios', 'empresas', 'equipos', 'intervenciones', 'tickets',
        'servicios', 'paquetes', 'cotizaciones', 'ots', 'tareas',
        'programas', 'alertas_enviadas', 'correos', 'informes',
        'facturas', 'movimientos', 'inventario', 'proyectos_web',
        'banco_conexion', 'configuracion', 'descuentos', 'secuencias'
    ];

    $counts = [];
    $totalRecords = 0;
    foreach ($tables as $t) {
        $c = (int)$pdo->query("SELECT COUNT(*) FROM `{$t}`")->fetchColumn();
        $counts[$t] = $c;
        $totalRecords += $c;
    }

    $version = $pdo->query("SELECT VERSION()")->fetchColumn();
    $latestOtId = (int)$pdo->query("SELECT COALESCE(MAX(id), 0) FROM ots")->fetchColumn();
    $latestTicketId = (int)$pdo->query("SELECT COALESCE(MAX(id), 0) FROM tickets")->fetchColumn();
    $latestMovId = (int)$pdo->query("SELECT COALESCE(MAX(id), 0) FROM movimientos")->fetchColumn();

    jsonResponse([
        'status' => 'ONLINE',
        'database' => 'pcg_software',
        'motor' => 'MySQL / MariaDB (XAMPP)',
        'mysql_version' => $version,
        'php_version' => PHP_VERSION,
        'total_tables' => count($tables),
        'total_records' => $totalRecords,
        'tables' => $counts,
        'latest_ot_id' => $latestOtId,
        'latest_ticket_id' => $latestTicketId,
        'latest_mov_id' => $latestMovId,
        'ia_token_configurado' => $hasIaToken,
        'gemini_configurado' => $hasGeminiKey,
        'pdo_mysql_socket' => ini_get('pdo_mysql.default_socket') ?: null,
        'timestamp' => date('c'),
    ]);
} catch (Throwable $e) {
    jsonError('Fallo al conectar con MySQL: ' . $e->getMessage(), 500, [
        'ia_token_configurado' => $hasIaToken,
        'gemini_configurado' => $hasGeminiKey,
        'pdo_mysql_socket' => ini_get('pdo_mysql.default_socket') ?: null,
        'php_version' => PHP_VERSION,
    ]);
}


<?php
/**
 * PCG SpA - Cola de Trabajos 24/7 para Servidor OpenMediaVault (vanta-worker)
 *
 * Flujo sin puertos abiertos en casa:
 *   1. Panel /app/clips o /app/vanta encola un trabajo (POST action=enqueue)
 *   2. El contenedor Docker en OpenMediaVault consulta cada 15s (GET action=poll&token=...)
 *   3. El worker toma el trabajo, ejecuta FFmpeg / edición / QA y reporta resultado (POST action=complete)
 */

declare(strict_types=1);

date_default_timezone_set('America/Santiago');

require_once __DIR__ . '/../config/cors.php';

$JOBS_DIR = dirname(__DIR__) . '/uploads/vanta_jobs';
if (!is_dir($JOBS_DIR)) {
    @mkdir($JOBS_DIR, 0755, true);
}
if (!file_exists($JOBS_DIR . '/.htaccess')) {
    @file_put_contents($JOBS_DIR . '/.htaccess', "Deny from all\n");
}
$JOBS_FILE = $JOBS_DIR . '/jobs.json';
$HEARTBEAT_FILE = $JOBS_DIR . '/heartbeat.json';

function jobsJson(array $data, int $status = 200): void
{
    http_response_code($status);
    header('Content-Type: application/json; charset=utf-8');
    echo json_encode($data, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
    exit;
}

function jobsExpectedToken(): string
{
    $cfgFile = dirname(__DIR__) . '/config/vanta_worker.json';
    if (is_file($cfgFile)) {
        $cfg = json_decode((string)@file_get_contents($cfgFile), true);
        if (!empty($cfg['worker_token'])) {
            return (string)$cfg['worker_token'];
        }
    }
    return 'pcg-omv-worker-cambiar-token';
}

function jobsReadAll(string $file): array
{
    if (!is_file($file)) {
        return [];
    }
    $raw = @file_get_contents($file);
    $arr = $raw ? json_decode($raw, true) : [];
    return is_array($arr) ? $arr : [];
}

function jobsSaveAll(string $file, array $jobs): void
{
    // Mantener últimos 100 trabajos
    if (count($jobs) > 100) {
        $jobs = array_slice($jobs, 0, 100);
    }
    file_put_contents($file, json_encode(array_values($jobs), JSON_PRETTY_PRINT | JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES), LOCK_EX);
}

function jobsReadHeartbeat(string $file): ?array
{
    if (!is_file($file)) {
        return null;
    }
    $d = json_decode((string)@file_get_contents($file), true);
    return is_array($d) ? $d : null;
}

$method = $_SERVER['REQUEST_METHOD'] ?? 'GET';
$action = $_REQUEST['action'] ?? ($method === 'GET' ? 'list' : '');
$input = json_decode(file_get_contents('php://input') ?: '{}', true);
if (!is_array($input) || empty($input)) {
    $input = $_POST;
}

// 1. LISTAR TRABAJOS Y ESTADO DEL SERVIDOR OMV (para el panel web)
if ($action === 'list') {
    $jobs = jobsReadAll($JOBS_FILE);
    $hb = jobsReadHeartbeat($HEARTBEAT_FILE);
    $online = false;
    if ($hb && !empty($hb['ts'])) {
        $online = (time() - (int)$hb['ts']) <= 60;
    }
    $slugFilter = trim((string)($_GET['slug'] ?? ''));
    if ($slugFilter !== '') {
        $jobs = array_values(array_filter($jobs, fn($j) => ($j['payload']['slug'] ?? '') === $slugFilter));
    }
    jobsJson([
        'ok' => true,
        'worker_online' => $online,
        'worker_last_seen' => $hb['iso'] ?? null,
        'worker_host' => $hb['host'] ?? null,
        'jobs' => $jobs,
    ]);
}

// 2. ENCOLAR UN NUEVO TRABAJO DESDE EL PANEL WEB (/app/clips o /app/vanta)
if ($method === 'POST' && $action === 'enqueue') {
    $type = trim((string)($input['type'] ?? 'editar_reel_cliente'));
    $allowedTypes = ['editar_reel_cliente', 'repo_check', 'ping'];
    if (!in_array($type, $allowedTypes, true)) {
        jobsJson(['ok' => false, 'error' => 'Tipo de trabajo no soportado'], 400);
    }
    $payload = is_array($input['payload'] ?? null) ? $input['payload'] : [];
    $job = [
        'id' => 'job-' . date('Ymd-His') . '-' . bin2hex(random_bytes(3)),
        'type' => $type,
        'status' => 'queued', // queued | running | done | failed
        'payload' => $payload,
        'created_at' => date('c'),
        'started_at' => null,
        'finished_at' => null,
        'result' => null,
        'error' => null,
    ];
    $jobs = jobsReadAll($JOBS_FILE);
    array_unshift($jobs, $job);
    jobsSaveAll($JOBS_FILE, $jobs);
    jobsJson(['ok' => true, 'job' => $job], 201);
}

// A partir de aquí se requiere el token del worker OMV
$workerToken = (string)($_SERVER['HTTP_X_WORKER_TOKEN'] ?? $_REQUEST['token'] ?? $input['token'] ?? '');
if (!hash_equals(jobsExpectedToken(), $workerToken)) {
    jobsJson(['ok' => false, 'error' => 'Token de worker OMV inválido'], 403);
}

// 3. POLL DEL WORKER OMV (registra heartbeat y toma el siguiente trabajo pendiente)
if ($action === 'poll') {
    $host = trim((string)($_GET['host'] ?? $input['host'] ?? 'openmediavault'));
    file_put_contents($HEARTBEAT_FILE, json_encode([
        'ts' => time(),
        'iso' => date('c'),
        'host' => substr($host, 0, 64),
    ], JSON_PRETTY_PRINT), LOCK_EX);

    $jobs = jobsReadAll($JOBS_FILE);
    $picked = null;
    for ($i = count($jobs) - 1; $i >= 0; $i--) {
        if (($jobs[$i]['status'] ?? '') === 'queued') {
            $jobs[$i]['status'] = 'running';
            $jobs[$i]['started_at'] = date('c');
            $picked = $jobs[$i];
            break;
        }
    }
    if ($picked !== null) {
        jobsSaveAll($JOBS_FILE, $jobs);
    }
    jobsJson(['ok' => true, 'job' => $picked]);
}

// 4. REPORTAR RESULTADO DEL WORKER OMV
if ($method === 'POST' && $action === 'complete') {
    $jobId = trim((string)($input['id'] ?? ''));
    $status = ($input['status'] ?? 'done') === 'failed' ? 'failed' : 'done';
    $jobs = jobsReadAll($JOBS_FILE);
    $found = false;
    foreach ($jobs as &$j) {
        if (($j['id'] ?? '') === $jobId) {
            $j['status'] = $status;
            $j['finished_at'] = date('c');
            $j['result'] = $input['result'] ?? null;
            $j['error'] = $input['error'] ?? null;
            $found = true;
            break;
        }
    }
    unset($j);
    if (!$found) {
        jobsJson(['ok' => false, 'error' => 'Trabajo no encontrado'], 404);
    }
    jobsSaveAll($JOBS_FILE, $jobs);
    jobsJson(['ok' => true, 'id' => $jobId, 'status' => $status]);
}

jobsJson(['ok' => false, 'error' => 'Acción no reconocida'], 400);

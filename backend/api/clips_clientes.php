<?php
/**
 * PCG SpA - Buzón de Clips de Clientes (Buzón Móvil + Manifest para LEO en Antigravity + Entregas)
 *
 * Permite subir clips crudos/fotos/logo desde el celular o PC a un proyecto de cliente,
 * entregar un JSON manifest seguro para que LEO (motor/editar-cliente.mjs) los descargue y edite,
 * y subir de vuelta el Reel editado (reel-final.mp4 + flyer.jpg) con link directo para el cliente.
 */

declare(strict_types=1);

date_default_timezone_set('America/Santiago');

require_once __DIR__ . '/../config/cors.php';

$BASE_DIR = dirname(__DIR__) . '/uploads/clips_clientes';
if (!is_dir($BASE_DIR)) {
    @mkdir($BASE_DIR, 0755, true);
}

// Proteger listado de directorios pero permitir acceso vía API
$htaccess = $BASE_DIR . '/.htaccess';
if (!file_exists($htaccess)) {
    @file_put_contents($htaccess, "Options -Indexes\n");
}

function clipsJson(array $data, int $status = 200): void
{
    http_response_code($status);
    header('Content-Type: application/json; charset=utf-8');
    echo json_encode($data, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
    exit;
}

function clipsSlug(string $text): string
{
    $text = strtolower(trim($text));
    $map = ['á'=>'a','é'=>'e','í'=>'i','ó'=>'o','ú'=>'u','ñ'=>'n','ü'=>'u'];
    $text = strtr($text, $map);
    $text = preg_replace('/[^a-z0-9]+/', '-', $text) ?? '';
    $text = trim($text, '-');
    return $text !== '' ? substr($text, 0, 48) : 'cliente-' . date('Ymd-His');
}

function clipsSafeName(string $name): string
{
    $ext = strtolower(pathinfo($name, PATHINFO_EXTENSION));
    $base = pathinfo($name, PATHINFO_FILENAME);
    $base = preg_replace('/[^a-zA-Z0-9._-]+/', '-', $base) ?? 'archivo';
    $base = trim($base, '-_.');
    if ($base === '') {
        $base = 'clip-' . time();
    }
    return substr($base, 0, 64) . ($ext !== '' ? '.' . $ext : '');
}

function clipsBaseUrl(): string
{
    $scheme = (!empty($_SERVER['HTTPS']) && $_SERVER['HTTPS'] !== 'off') ? 'https' : 'http';
    if (!empty($_SERVER['HTTP_X_FORWARDED_PROTO'])) {
        $scheme = $_SERVER['HTTP_X_FORWARDED_PROTO'];
    }
    $host = $_SERVER['HTTP_HOST'] ?? 'pcginformatica.cl';
    $script = $_SERVER['SCRIPT_NAME'] ?? '/backend/api/clips_clientes.php';
    return $scheme . '://' . $host . $script;
}

function clipsSiteUrl(): string
{
    $scheme = (!empty($_SERVER['HTTPS']) && $_SERVER['HTTPS'] !== 'off') ? 'https' : 'http';
    if (!empty($_SERVER['HTTP_X_FORWARDED_PROTO'])) {
        $scheme = $_SERVER['HTTP_X_FORWARDED_PROTO'];
    }
    $host = $_SERVER['HTTP_HOST'] ?? 'pcginformatica.cl';
    return $scheme . '://' . $host;
}

function clipsLoadMeta(string $baseDir, string $slug): ?array
{
    $slug = clipsSlug($slug);
    $metaFile = $baseDir . '/' . $slug . '/meta.json';
    if (!is_file($metaFile)) {
        return null;
    }
    $raw = @file_get_contents($metaFile);
    $meta = $raw ? json_decode($raw, true) : null;
    return is_array($meta) ? $meta : null;
}

function clipsScanFolder(string $dir, string $slug, string $token, string $folder): array
{
    if (!is_dir($dir)) {
        return [];
    }
    $apiUrl = clipsBaseUrl();
    $files = [];
    foreach (scandir($dir) ?: [] as $f) {
        if ($f === '.' || $f === '..' || $f[0] === '.') {
            continue;
        }
        $full = $dir . '/' . $f;
        if (!is_file($full)) {
            continue;
        }
        $ext = strtolower(pathinfo($f, PATHINFO_EXTENSION));
        $kind = in_array($ext, ['mp4', 'mov', 'webm', 'm4v'], true) ? 'video'
            : (in_array($ext, ['jpg', 'jpeg', 'png', 'webp'], true) ? 'image'
            : (in_array($ext, ['mp3', 'wav', 'm4a'], true) ? 'audio' : 'file'));
        $files[] = [
            'name' => $f,
            'kind' => $kind,
            'size' => filesize($full) ?: 0,
            'mtime' => date('c', filemtime($full) ?: time()),
            'url' => $apiUrl . '?action=download&slug=' . rawurlencode($slug) . '&t=' . rawurlencode($token) . '&folder=' . rawurlencode($folder) . '&file=' . rawurlencode($f),
        ];
    }
    usort($files, fn($a, $b) => strcmp($a['name'], $b['name']));
    return $files;
}

function clipsBuildManifest(string $baseDir, array $meta): array
{
    $slug = $meta['slug'];
    $token = $meta['token'];
    $projDir = $baseDir . '/' . $slug;
    $brutos = clipsScanFolder($projDir . '/brutos', $slug, $token, 'brutos');
    $entregas = clipsScanFolder($projDir . '/entregas', $slug, $token, 'entregas');
    $logoFile = null;
    foreach ($brutos as $item) {
        if (str_starts_with(strtolower($item['name']), 'logo')) {
            $logoFile = $item;
            break;
        }
    }
    $apiUrl = clipsBaseUrl();
    $siteUrl = clipsSiteUrl();
    return [
        'ok' => true,
        'cliente' => [
            'slug' => $slug,
            'nombre' => $meta['nombre'] ?? $slug,
            'rubro' => $meta['rubro'] ?? '',
            'whatsapp' => $meta['whatsapp'] ?? '',
            'promo' => $meta['promo'] ?? '',
            'direccion' => $meta['direccion'] ?? '',
            'notas' => $meta['notas'] ?? '',
            'token' => $token,
            'created_at' => $meta['created_at'] ?? '',
        ],
        'manifest_url' => $apiUrl . '?action=manifest&slug=' . rawurlencode($slug) . '&t=' . rawurlencode($token),
        'upload_api_url' => $apiUrl,
        'client_portal_url' => $siteUrl . '/clips/' . rawurlencode($slug) . '?t=' . rawurlencode($token),
        'logo' => $logoFile,
        'brutos' => $brutos,
        'entregas' => $entregas,
    ];
}

$method = $_SERVER['REQUEST_METHOD'] ?? 'GET';
$action = $_REQUEST['action'] ?? ($method === 'GET' ? 'list' : '');

// 1. DESCARGA / STREAMING DE ARCHIVOS (soporta Range para reproductor <video>)
if ($action === 'download') {
    $slug = clipsSlug((string)($_GET['slug'] ?? ''));
    $token = (string)($_GET['t'] ?? '');
    $folder = (string)($_GET['folder'] ?? 'brutos');
    $file = basename((string)($_GET['file'] ?? ''));

    if (!in_array($folder, ['brutos', 'entregas'], true) || $file === '') {
        clipsJson(['ok' => false, 'error' => 'Parámetros inválidos'], 400);
    }
    $meta = clipsLoadMeta($BASE_DIR, $slug);
    if (!$meta || !hash_equals((string)($meta['token'] ?? ''), $token)) {
        clipsJson(['ok' => false, 'error' => 'Token inválido o proyecto no encontrado'], 403);
    }
    $path = $BASE_DIR . '/' . $slug . '/' . $folder . '/' . $file;
    if (!is_file($path)) {
        clipsJson(['ok' => false, 'error' => 'Archivo no encontrado'], 404);
    }

    $ext = strtolower(pathinfo($path, PATHINFO_EXTENSION));
    $mimes = [
        'mp4' => 'video/mp4',
        'mov' => 'video/quicktime',
        'webm' => 'video/webm',
        'm4v' => 'video/x-m4v',
        'jpg' => 'image/jpeg',
        'jpeg' => 'image/jpeg',
        'png' => 'image/png',
        'webp' => 'image/webp',
        'mp3' => 'audio/mpeg',
        'wav' => 'audio/wav',
        'm4a' => 'audio/mp4',
        'md' => 'text/markdown; charset=utf-8',
    ];
    $mime = $mimes[$ext] ?? 'application/octet-stream';
    $size = filesize($path) ?: 0;

    header('Content-Type: ' . $mime);
    header('Accept-Ranges: bytes');
    header('Content-Disposition: inline; filename="' . str_replace('"', '', $file) . '"');

    $start = 0;
    $end = $size - 1;
    if (!empty($_SERVER['HTTP_RANGE']) && preg_match('/bytes=(\d+)-(\d*)/', $_SERVER['HTTP_RANGE'], $m)) {
        $start = (int)$m[1];
        if ($m[2] !== '') {
            $end = min((int)$m[2], $size - 1);
        }
        http_response_code(206);
        header("Content-Range: bytes {$start}-{$end}/{$size}");
    }
    $length = max(0, $end - $start + 1);
    header('Content-Length: ' . $length);

    $fp = fopen($path, 'rb');
    if ($fp) {
        fseek($fp, $start);
        $remaining = $length;
        while ($remaining > 0 && !feof($fp)) {
            $chunk = fread($fp, min(65536, $remaining));
            if ($chunk === false) {
                break;
            }
            echo $chunk;
            $remaining -= strlen($chunk);
            flush();
        }
        fclose($fp);
    }
    exit;
}

// 2. MANIFEST JSON DE UN PROYECTO (para LEO en Antigravity o portal público con token)
if ($action === 'manifest') {
    $slug = clipsSlug((string)($_GET['slug'] ?? ''));
    $token = (string)($_GET['t'] ?? '');
    $meta = clipsLoadMeta($BASE_DIR, $slug);
    if (!$meta || !hash_equals((string)($meta['token'] ?? ''), $token)) {
        clipsJson(['ok' => false, 'error' => 'Proyecto no encontrado o token inválido'], 403);
    }
    clipsJson(clipsBuildManifest($BASE_DIR, $meta));
}

// 3. LISTAR TODOS LOS PROYECTOS (panel admin)
if ($action === 'list') {
    $items = [];
    foreach (scandir($BASE_DIR) ?: [] as $dir) {
        if ($dir === '.' || $dir === '..' || !is_dir($BASE_DIR . '/' . $dir)) {
            continue;
        }
        $meta = clipsLoadMeta($BASE_DIR, $dir);
        if ($meta) {
            $items[] = clipsBuildManifest($BASE_DIR, $meta);
        }
    }
    usort($items, fn($a, $b) => strcmp($b['cliente']['created_at'] ?? '', $a['cliente']['created_at'] ?? ''));
    clipsJson(['ok' => true, 'proyectos' => $items]);
}

// 4. CREAR NUEVO PROYECTO DE CLIENTE
if ($method === 'POST' && $action === 'create') {
    $input = json_decode(file_get_contents('php://input') ?: '{}', true);
    if (!is_array($input) || empty($input)) {
        $input = $_POST;
    }
    $nombre = trim((string)($input['nombre'] ?? ''));
    if ($nombre === '') {
        clipsJson(['ok' => false, 'error' => 'Falta el nombre del negocio/cliente'], 400);
    }
    $baseSlug = clipsSlug($nombre);
    $slug = $baseSlug;
    $i = 2;
    while (is_dir($BASE_DIR . '/' . $slug)) {
        $slug = $baseSlug . '-' . $i;
        $i++;
    }
    $projDir = $BASE_DIR . '/' . $slug;
    @mkdir($projDir . '/brutos', 0755, true);
    @mkdir($projDir . '/entregas', 0755, true);

    $meta = [
        'slug' => $slug,
        'nombre' => $nombre,
        'rubro' => trim((string)($input['rubro'] ?? '')),
        'whatsapp' => trim((string)($input['whatsapp'] ?? '')),
        'promo' => trim((string)($input['promo'] ?? '')),
        'direccion' => trim((string)($input['direccion'] ?? '')),
        'notas' => trim((string)($input['notas'] ?? '')),
        'token' => bin2hex(random_bytes(8)),
        'created_at' => date('c'),
    ];
    file_put_contents($projDir . '/meta.json', json_encode($meta, JSON_PRETTY_PRINT | JSON_UNESCAPED_UNICODE));
    clipsJson(clipsBuildManifest($BASE_DIR, $meta), 201);
}

// 5. SUBIR CLIPS CRUDOS, LOGO O ENTREGA FINAL
if ($method === 'POST' && $action === 'upload') {
    $slug = clipsSlug((string)($_POST['slug'] ?? $_GET['slug'] ?? ''));
    $token = (string)($_POST['t'] ?? $_GET['t'] ?? '');
    $tipo = (string)($_POST['tipo'] ?? 'bruto'); // bruto | logo | entrega

    $meta = clipsLoadMeta($BASE_DIR, $slug);
    if (!$meta || !hash_equals((string)($meta['token'] ?? ''), $token)) {
        clipsJson(['ok' => false, 'error' => 'Token inválido o proyecto no encontrado'], 403);
    }

    $allowed = ['mp4', 'mov', 'webm', 'm4v', 'jpg', 'jpeg', 'png', 'webp', 'mp3', 'wav', 'm4a', 'md'];
    $targetSub = $tipo === 'entrega' ? 'entregas' : 'brutos';
    $targetDir = $BASE_DIR . '/' . $slug . '/' . $targetSub;
    if (!is_dir($targetDir)) {
        @mkdir($targetDir, 0755, true);
    }

    $saved = [];
    $field = $_FILES['archivos'] ?? $_FILES['archivo'] ?? null;
    if (!$field) {
        clipsJson(['ok' => false, 'error' => 'No se recibió ningún archivo (usa campo archivo o archivos)'], 400);
    }

    $names = is_array($field['name']) ? $field['name'] : [$field['name']];
    $tmps = is_array($field['tmp_name']) ? $field['tmp_name'] : [$field['tmp_name']];
    $errs = is_array($field['error']) ? $field['error'] : [$field['error']];

    foreach ($names as $idx => $origName) {
        if (($errs[$idx] ?? UPLOAD_ERR_NO_FILE) !== UPLOAD_ERR_OK) {
            continue;
        }
        $ext = strtolower(pathinfo((string)$origName, PATHINFO_EXTENSION));
        if (!in_array($ext, $allowed, true)) {
            continue;
        }
        $safe = $tipo === 'logo'
            ? 'logo.' . $ext
            : clipsSafeName((string)$origName);
        $dest = $targetDir . '/' . $safe;
        if (move_uploaded_file($tmps[$idx], $dest)) {
            $saved[] = $safe;
        }
    }

    if (empty($saved)) {
        clipsJson(['ok' => false, 'error' => 'No se pudo guardar ningún archivo válido (formatos: mp4, mov, jpg, png, webp, mp3, md)'], 400);
    }

    $manifest = clipsBuildManifest($BASE_DIR, $meta);
    $manifest['uploaded'] = $saved;
    clipsJson($manifest);
}

// 6. ELIMINAR UN ARCHIVO
if ($method === 'POST' && $action === 'delete_file') {
    $input = json_decode(file_get_contents('php://input') ?: '{}', true) ?: $_POST;
    $slug = clipsSlug((string)($input['slug'] ?? ''));
    $token = (string)($input['t'] ?? '');
    $folder = (string)($input['folder'] ?? 'brutos');
    $file = basename((string)($input['file'] ?? ''));

    $meta = clipsLoadMeta($BASE_DIR, $slug);
    if (!$meta || !hash_equals((string)($meta['token'] ?? ''), $token)) {
        clipsJson(['ok' => false, 'error' => 'Token inválido'], 403);
    }
    if (!in_array($folder, ['brutos', 'entregas'], true) || $file === '') {
        clipsJson(['ok' => false, 'error' => 'Archivo inválido'], 400);
    }
    $path = $BASE_DIR . '/' . $slug . '/' . $folder . '/' . $file;
    if (is_file($path)) {
        @unlink($path);
    }
    clipsJson(clipsBuildManifest($BASE_DIR, $meta));
}

clipsJson(['ok' => false, 'error' => 'Acción no reconocida'], 400);

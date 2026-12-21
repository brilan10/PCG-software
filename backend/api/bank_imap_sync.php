<?php
/**
 * PCG SPA - Sincronizador IMAP de Correos Banco de Chile -> Finanzas (movimientos)
 *
 * Lee correos de notificación de Banco de Chile (cargos, compras con tarjeta, giros,
 * transferencias y abonos), extrae monto, fecha y comercio/descripción, e inserta
 * los movimientos nuevos en `movimientos` sin duplicar (usando nro_documento BCH-IMAP-<uid>).
 *
 * Soporta:
 * - GET: devuelve configuración (ocultando contraseña) + estado de extensión PHP IMAP.
 * - GET ?cron=1: ejecuta sincronización automática (ideal para Cron Job en cPanel cada 2-5 min).
 * - PUT: guarda configuración IMAP desde Finanzas -> Cuenta Bancaria.
 * - POST action=sync: ejecuta sincronización manual inmediata desde el portal web.
 */

declare(strict_types=1);

date_default_timezone_set('America/Santiago');

require_once __DIR__ . '/../config/cors.php';
require_once __DIR__ . '/../config/db.php';

const PCG_BANK_IMAP_CFG = __DIR__ . '/../config/bank_imap_config.json';

function bnkGetConfig(): array
{
    $defaults = [
        'activo' => false,
        'banco' => 'Banco de Chile',
        'imapHost' => 'imap.gmail.com',
        'imapPort' => 993,
        'imapSsl' => true,
        'imapEmail' => '',
        'imapPass' => '',
        'diasAtras' => 7,
        'ultimaSincronizacion' => null,
        'ultimoResultado' => null,
    ];
    if (file_exists(PCG_BANK_IMAP_CFG)) {
        $parsed = json_decode((string)@file_get_contents(PCG_BANK_IMAP_CFG), true);
        if (is_array($parsed)) {
            return array_merge($defaults, $parsed);
        }
    }
    return $defaults;
}

function bnkSaveConfig(array $cfg): void
{
    @file_put_contents(
        PCG_BANK_IMAP_CFG,
        json_encode($cfg, JSON_PRETTY_PRINT | JSON_UNESCAPED_UNICODE)
    );
}

function bnkDecodeBody($imap, int $msgNum): string
{
    $struct = @imap_fetchstructure($imap, $msgNum);
    if (!$struct) {
        return (string)@imap_body($imap, $msgNum);
    }

    $parts = [];
    if (!empty($struct->parts) && is_array($struct->parts)) {
        foreach ($struct->parts as $idx => $part) {
            $partNum = (string)($idx + 1);
            $raw = (string)@imap_fetchbody($imap, $msgNum, $partNum);
            if ($part->encoding == 3) {
                $raw = base64_decode($raw) ?: $raw;
            } elseif ($part->encoding == 4) {
                $raw = quoted_printable_decode($raw);
            }
            $parts[] = $raw;
        }
        $body = implode("\n", $parts);
    } else {
        $body = (string)@imap_body($imap, $msgNum);
        if ($struct->encoding == 3) {
            $body = base64_decode($body) ?: $body;
        } elseif ($struct->encoding == 4) {
            $body = quoted_printable_decode($body);
        }
    }

    $plain = html_entity_decode(strip_tags($body), ENT_QUOTES | ENT_HTML5, 'UTF-8');
    return trim(preg_replace('/\s+/', ' ', $plain) ?? $plain);
}

function bnkParseBancoChileEmail(string $subject, string $body, string $from): ?array
{
    $hay = mb_strtolower($subject . ' ' . $body . ' ' . $from, 'UTF-8');

    // Verificar que corresponda a una notificación bancaria / Banco de Chile
    $esBanco = str_contains($hay, 'bancochile')
        || str_contains($hay, 'banco de chile')
        || str_contains($hay, 'cargo en cuenta')
        || str_contains($hay, 'compra con tarjeta')
        || str_contains($hay, 'transferencia')
        || str_contains($hay, 'abono')
        || str_contains($hay, 'giro');

    if (!$esBanco) {
        return null;
    }

    // Extraer monto en CLP (ej: $11.000, $ 11.000, CLP 11.000)
    $monto = 0;
    if (preg_match('/(?:\$|CLP)\s*([\d]{1,3}(?:\.[\d]{3})+|\d{3,9})/i', $body . ' ' . $subject, $m)) {
        $digits = preg_replace('/[^\d]/', '', $m[1]) ?? '';
        $monto = (int)$digits;
    }
    if ($monto <= 0) {
        return null;
    }

    // Determinar si es INGRESO (abono/recibido) o EGRESO (cargo/compra/giro/enviado)
    $esIngreso = str_contains($hay, 'abono')
        || str_contains($hay, 'has recibido')
        || str_contains($hay, 'transferencia recibida')
        || str_contains($hay, 'depósito')
        || str_contains($hay, 'deposito');

    $esEgresoExplicito = str_contains($hay, 'compra')
        || str_contains($hay, 'cargo')
        || str_contains($hay, 'giro')
        || str_contains($hay, 'pago')
        || str_contains($hay, 'has realizado una transferencia');

    $tipo = ($esIngreso && !$esEgresoExplicito) ? 'INGRESO' : 'EGRESO';

    // Intentar extraer comercio o destinatario
    $comercio = 'Banco de Chile';
    if (preg_match('/(?:comercio|establecimiento|en|destinatario|a)\s*[:\-]?\s*([A-Z0-9ÁÉÍÓÚÑ\.\-\s]{3,45})/iu', $body, $cm)) {
        $cand = trim($cm[1]);
        if (strlen($cand) >= 3) {
            $comercio = $cand;
        }
    }

    $concepto = $tipo === 'INGRESO'
        ? "Abono / Transferencia recibida Banco de Chile ({$comercio})"
        : "Compra / Giro Banco de Chile — {$comercio} (Por etiquetar)";

    return [
        'tipo' => $tipo,
        'monto' => $monto,
        'comercio' => $comercio,
        'concepto' => $concepto,
    ];
}

function bnkRunImapSync(array $cfg): array
{
    if (!function_exists('imap_open')) {
        return [
            'ok' => false,
            'error' => 'La extensión PHP IMAP no está habilitada en este servidor Apache. Activa php-imap en cPanel -> Select PHP Version.',
        ];
    }

    $host = trim((string)($cfg['imapHost'] ?? ''));
    $port = (int)($cfg['imapPort'] ?? 993);
    $email = trim((string)($cfg['imapEmail'] ?? ''));
    $pass = (string)($cfg['imapPass'] ?? '');
    $ssl = !empty($cfg['imapSsl']);

    if ($host === '' || $email === '' || $pass === '') {
        return [
            'ok' => false,
            'error' => 'Completa el servidor IMAP, correo y contraseña de aplicación antes de sincronizar.',
        ];
    }

    $flags = $ssl ? '/imap/ssl/novalidate-cert' : '/imap/novalidate-cert';
    $mailbox = "{{$host}:{$port}{$flags}}INBOX";

    $imap = @imap_open($mailbox, $email, $pass, 0, 1);
    if (!$imap) {
        $err = imap_last_error() ?: 'No se pudo conectar al buzón IMAP';
        return ['ok' => false, 'error' => "Error IMAP: {$err}"];
    }

    $dias = max(1, min(30, (int)($cfg['diasAtras'] ?? 7)));
    $since = date('d-M-Y', strtotime("-{$dias} days"));
    $msgNums = @imap_search($imap, "SINCE \"{$since}\"") ?: [];

    $pdo = DB::connect();
    $cols = $pdo->query("SHOW COLUMNS FROM movimientos")->fetchAll(PDO::FETCH_COLUMN);
    $existingDocs = $pdo->query("SELECT nro_documento FROM movimientos WHERE nro_documento LIKE 'BCH-IMAP-%'")
        ->fetchAll(PDO::FETCH_COLUMN);
    $seen = array_flip($existingDocs ?: []);

    $imported = 0;
    $skipped = 0;
    $details = [];

    // Revisar los últimos 40 correos del rango para no sobrecargar
    $recent = array_slice(array_reverse($msgNums), 0, 40);
    foreach ($recent as $num) {
        $uid = @imap_uid($imap, $num) ?: $num;
        $docCode = "BCH-IMAP-{$uid}";
        if (isset($seen[$docCode])) {
            $skipped++;
            continue;
        }

        $header = @imap_headerinfo($imap, $num);
        $subjectRaw = $header->subject ?? '';
        $subject = '';
        foreach (imap_mime_header_decode($subjectRaw) as $part) {
            $subject .= $part->text;
        }
        $from = isset($header->fromaddress) ? (string)$header->fromaddress : '';
        $msgDate = isset($header->udate) ? date('Y-m-d', (int)$header->udate) : date('Y-m-d');

        $body = bnkDecodeBody($imap, $num);
        $parsed = bnkParseBancoChileEmail($subject, $body, $from);
        if (!$parsed) {
            continue;
        }

        $nextId = ((int)$pdo->query("SELECT COALESCE(MAX(id), 0) FROM movimientos")->fetchColumn()) + 1;
        $row = [
            'id' => $nextId,
            'fecha' => $msgDate,
            'tipo' => $parsed['tipo'],
            'rubro' => $parsed['tipo'] === 'INGRESO' ? 'INGRESO_OT' : 'OPERACION',
            'categoria' => '🏦 Banco de Chile (Por etiquetar)',
            'concepto' => $parsed['concepto'],
            'contraparte' => $parsed['comercio'],
            'monto' => $parsed['monto'],
            'metodo' => 'TRANSFERENCIA',
            'nro_documento' => $docCode,
            'conciliado_banco' => 1,
        ];

        $filtered = [];
        foreach ($row as $k => $v) {
            if (in_array($k, $cols, true)) {
                $filtered[$k] = $v;
            }
        }
        $fields = array_keys($filtered);
        $placeholders = array_map(fn($f) => ':' . $f, $fields);
        $sql = 'INSERT INTO movimientos (' . implode(', ', $fields) . ') VALUES (' . implode(', ', $placeholders) . ')';
        $params = [];
        foreach ($filtered as $k => $v) {
            $params[':' . $k] = $v;
        }
        $pdo->prepare($sql)->execute($params);

        $seen[$docCode] = true;
        $imported++;
        $details[] = [
            'doc' => $docCode,
            'fecha' => $msgDate,
            'tipo' => $parsed['tipo'],
            'monto' => $parsed['monto'],
            'concepto' => $parsed['concepto'],
        ];
    }

    @imap_close($imap);

    $cfg['ultimaSincronizacion'] = date('c');
    $cfg['ultimoResultado'] = "Importados: {$imported} · Ya existentes: {$skipped}";
    bnkSaveConfig($cfg);

    return [
        'ok' => true,
        'imported' => $imported,
        'skipped' => $skipped,
        'details' => $details,
        'ultimaSincronizacion' => $cfg['ultimaSincronizacion'],
    ];
}

$method = $_SERVER['REQUEST_METHOD'] ?? 'GET';
$cfg = bnkGetConfig();

if ($method === 'GET') {
    if (!empty($_GET['cron'])) {
        if (empty($cfg['activo'])) {
            echo json_encode(['ok' => false, 'message' => 'Sincronización IMAP desactivada.']);
            exit;
        }
        echo json_encode(bnkRunImapSync($cfg), JSON_UNESCAPED_UNICODE);
        exit;
    }

    $safeCfg = $cfg;
    $safeCfg['imapPassSet'] = !empty($cfg['imapPass']);
    $safeCfg['imapPass'] = '';

    echo json_encode([
        'ok' => true,
        'imapExtensionEnabled' => function_exists('imap_open'),
        'config' => $safeCfg,
    ], JSON_UNESCAPED_UNICODE);
    exit;
}

$raw = file_get_contents('php://input');
$input = json_decode($raw ?: '{}', true);
if (!is_array($input)) {
    $input = [];
}

if ($method === 'PUT') {
    $next = array_merge($cfg, $input);
    // Si viene contraseña vacía al editar, conservar la guardada
    if (isset($input['imapPass']) && $input['imapPass'] === '') {
        $next['imapPass'] = $cfg['imapPass'];
    }
    bnkSaveConfig($next);
    $safe = $next;
    $safe['imapPassSet'] = !empty($next['imapPass']);
    $safe['imapPass'] = '';
    echo json_encode(['ok' => true, 'config' => $safe], JSON_UNESCAPED_UNICODE);
    exit;
}

if ($method === 'POST') {
    $action = (string)($input['action'] ?? 'sync');
    if ($action === 'sync') {
        echo json_encode(bnkRunImapSync($cfg), JSON_UNESCAPED_UNICODE);
        exit;
    }
}

http_response_code(405);
echo json_encode(['ok' => false, 'error' => 'Método no soportado']);

<?php
/**
 * PCG SPA - Despacho de Correos y Alertas Corporativas
 * Soporta:
 * 1. Envío por PHP mail() nativo (WebHost Chile / cPanel)
 * 2. Envío por SMTP TLS/SSL (Gmail con App Password o WebHost Chile mail.pcg.cl)
 * 3. Registro persistente en tabla `correos` de MySQL
 */

declare(strict_types=1);

require_once __DIR__ . '/../config/cors.php';
require_once __DIR__ . '/../config/db.php';

const PCG_SMTP_CONFIG_FILE = __DIR__ . '/../config/smtp_config.json';

function getSmtpConfig(): array
{
    $defaults = [
        'host' => 'smtp.gmail.com',
        'port' => 465,
        'user' => 'serviciotecnicopcg@gmail.com',
        'pass' => 'Masterrace209938995.',
        'fromEmail' => 'serviciotecnicopcg@gmail.com',
        'fromName' => 'PCG SPA Servicios TI',
        'method' => 'auto', // 'auto', 'smtp', 'mail'
        'appPassword' => null,
    ];

    if (file_exists(PCG_SMTP_CONFIG_FILE)) {
        $saved = json_decode((string)@file_get_contents(PCG_SMTP_CONFIG_FILE), true);
        if (is_array($saved)) {
            return array_merge($defaults, $saved);
        }
    }

    return $defaults;
}

function saveSmtpConfig(array $cfg): void
{
    $existing = getSmtpConfig();
    $merged = array_merge($existing, $cfg);
    @file_put_contents(PCG_SMTP_CONFIG_FILE, json_encode($merged, JSON_PRETTY_PRINT));
}

function smtpReadLine($fp): string
{
    $data = '';
    while (!feof($fp)) {
        $line = @fgets($fp, 515);
        if ($line === false) {
            break;
        }
        $data .= $line;
        if (strlen($line) >= 4 && $line[3] === ' ') {
            break;
        }
    }
    return trim($data);
}

function smtpCmd($fp, string $cmd): string
{
    @fwrite($fp, $cmd . "\r\n");
    return smtpReadLine($fp);
}

function parseEmailList(string $raw): array
{
    $parts = preg_split('/[,;]+/', $raw) ?: [];
    $out = [];
    foreach ($parts as $p) {
        $addr = trim($p);
        if (preg_match('/<([^>]+)>/', $addr, $m)) {
            $addr = trim($m[1]);
        }
        if ($addr !== '' && filter_var($addr, FILTER_VALIDATE_EMAIL)) {
            $out[] = $addr;
        }
    }
    return array_values(array_unique($out));
}

function intentarEnvioSmtp(
    string $host,
    int $port,
    string $user,
    string $pass,
    string $fromEmail,
    string $fromName,
    string $para,
    string $cc,
    string $asunto,
    string $cuerpo,
    string $html = ''
): array {
    $destinatarios = parseEmailList($para);
    $copias = parseEmailList($cc);
    $todos = array_values(array_unique(array_merge($destinatarios, $copias)));
    if (empty($todos)) {
        $todos = [$fromEmail];
    }

    if (!function_exists('stream_socket_client')) {
        return [
            'sent' => false,
            'mode' => 'NO_SOCKETS',
            'smtpCode' => 'ERR',
            'note' => 'Función stream_socket_client no disponible en PHP.',
        ];
    }

    $ctx = stream_context_create([
        'ssl' => [
            'verify_peer' => false,
            'verify_peer_name' => false,
            'allow_self_signed' => true,
        ],
    ]);

    $prefix = ($port === 465) ? 'ssl://' : '';
    $errno = 0;
    $errstr = '';
    $fp = @stream_socket_client(
        $prefix . $host . ':' . $port,
        $errno,
        $errstr,
        8.0,
        STREAM_CLIENT_CONNECT,
        $ctx
    );

    if (!$fp) {
        return [
            'sent' => false,
            'mode' => 'SMTP_CONNECT_FAILED',
            'smtpCode' => (string)$errno,
            'note' => "No se pudo conectar a $host:$port ($errstr).",
        ];
    }

    @stream_set_timeout($fp, 10);
    $greeting = smtpReadLine($fp);
    if (!str_starts_with($greeting, '220')) {
        @fclose($fp);
        return [
            'sent' => false,
            'mode' => 'SMTP_INVALID_GREETING',
            'smtpCode' => substr($greeting, 0, 3),
            'note' => "Saludo de servidor no esperado: $greeting",
        ];
    }

    smtpCmd($fp, 'EHLO pcg-spa.cl');

    if ($port === 587) {
        $tlsResp = smtpCmd($fp, 'STARTTLS');
        if (str_starts_with($tlsResp, '220')) {
            stream_socket_enable_crypto($fp, true, STREAM_CRYPTO_METHOD_TLS_CLIENT);
            smtpCmd($fp, 'EHLO pcg-spa.cl');
        }
    }

    $authInit = smtpCmd($fp, 'AUTH LOGIN');
    if (str_starts_with($authInit, '334')) {
        smtpCmd($fp, base64_encode($user));
        $passResp = smtpCmd($fp, base64_encode($pass));

        if (!str_starts_with($passResp, '235')) {
            @fwrite($fp, "QUIT\r\n");
            @fclose($fp);
            return [
                'sent' => false,
                'mode' => 'SMTP_AUTH_FAILED',
                'smtpCode' => substr($passResp, 0, 3),
                'note' => "Error de autenticación ($passResp). Si usas Gmail (@gmail.com), Google exige una Contraseña de Aplicación de 16 caracteres en myaccount.google.com/apppasswords.",
            ];
        }
    }

    $fromResp = smtpCmd($fp, 'MAIL FROM:<' . $fromEmail . '>');
    if (!str_starts_with($fromResp, '250')) {
        @fwrite($fp, "QUIT\r\n");
        @fclose($fp);
        return [
            'sent' => false,
            'mode' => 'SMTP_MAIL_FROM_FAILED',
            'smtpCode' => substr($fromResp, 0, 3),
            'note' => "MAIL FROM rechazado: $fromResp",
        ];
    }

    foreach ($todos as $rcpt) {
        smtpCmd($fp, 'RCPT TO:<' . $rcpt . '>');
    }

    $dataInit = smtpCmd($fp, 'DATA');
    if (!str_starts_with($dataInit, '354')) {
        @fwrite($fp, "QUIT\r\n");
        @fclose($fp);
        return [
            'sent' => false,
            'mode' => 'SMTP_DATA_FAILED',
            'smtpCode' => substr($dataInit, 0, 3),
            'note' => "DATA rechazado: $dataInit",
        ];
    }

    $encodedSubject = '=?UTF-8?B?' . base64_encode($asunto) . '?=';
    $encodedFromName = '=?UTF-8?B?' . base64_encode($fromName) . '?=';
    $headers = [
        "From: $encodedFromName <$fromEmail>",
        "Reply-To: $fromEmail",
        'To: ' . ($destinatarios ? implode(', ', $destinatarios) : $fromEmail),
        "Subject: $encodedSubject",
        'MIME-Version: 1.0',
        'X-Mailer: PCG SPA Mail Engine 2.1',
    ];
    if (!empty($copias)) {
        $headers[] = 'Cc: ' . implode(', ', $copias);
    }

    if (trim($html) !== '') {
        $boundary = 'PCG_ALT_' . bin2hex(random_bytes(8));
        $headers[] = "Content-Type: multipart/alternative; boundary=\"$boundary\"";
        $mimeBody =
            "--$boundary\r\n" .
            "Content-Type: text/plain; charset=UTF-8\r\n" .
            "Content-Transfer-Encoding: base64\r\n\r\n" .
            chunk_split(base64_encode($cuerpo)) . "\r\n" .
            "--$boundary\r\n" .
            "Content-Type: text/html; charset=UTF-8\r\n" .
            "Content-Transfer-Encoding: base64\r\n\r\n" .
            chunk_split(base64_encode($html)) . "\r\n" .
            "--$boundary--";
    } else {
        $headers[] = 'Content-Type: text/plain; charset=UTF-8; format=flowed';
        $headers[] = 'Content-Transfer-Encoding: base64';
        $mimeBody = chunk_split(base64_encode($cuerpo));
    }

    $payload = implode("\r\n", $headers) . "\r\n\r\n" . $mimeBody . "\r\n.";
    $sendResp = smtpCmd($fp, $payload);
    @fwrite($fp, "QUIT\r\n");
    @fclose($fp);

    if (str_starts_with($sendResp, '250')) {
        return [
            'sent' => true,
            'mode' => 'SMTP_SUCCESS',
            'smtpCode' => '250',
            'note' => "Correo despachado exitosamente vía $host:$port desde $fromEmail.",
        ];
    }

    return [
        'sent' => false,
        'mode' => 'SMTP_SEND_FAILED',
        'smtpCode' => substr($sendResp, 0, 3),
        'note' => "Servidor no confirmó la entrega final: $sendResp",
    ];
}

function intentarEnvioPhpMail(string $fromEmail, string $fromName, string $para, string $cc, string $asunto, string $cuerpo, string $html = ''): array
{
    if (!function_exists('mail')) {
        return [
            'sent' => false,
            'mode' => 'PHP_MAIL_DISABLED',
            'note' => 'Función mail() deshabilitada en PHP.',
        ];
    }

    $destinatarios = parseEmailList($para);
    $toStr = !empty($destinatarios) ? implode(', ', $destinatarios) : $fromEmail;
    $encodedSubject = '=?UTF-8?B?' . base64_encode($asunto) . '?=';
    $encodedFromName = '=?UTF-8?B?' . base64_encode($fromName) . '?=';

    $headers = [
        "From: $encodedFromName <$fromEmail>",
        "Reply-To: $fromEmail",
        'MIME-Version: 1.0',
        'X-Mailer: PCG SPA WebHost Mailer',
    ];
    if (!empty($cc)) {
        $headers[] = 'Cc: ' . $cc;
    }

    if (trim($html) !== '') {
        $boundary = 'PCG_ALT_' . bin2hex(random_bytes(8));
        $headers[] = "Content-Type: multipart/alternative; boundary=\"$boundary\"";
        $bodyToSend =
            "--$boundary\r\n" .
            "Content-Type: text/plain; charset=UTF-8\r\n" .
            "Content-Transfer-Encoding: base64\r\n\r\n" .
            chunk_split(base64_encode($cuerpo)) . "\r\n" .
            "--$boundary\r\n" .
            "Content-Type: text/html; charset=UTF-8\r\n" .
            "Content-Transfer-Encoding: base64\r\n\r\n" .
            chunk_split(base64_encode($html)) . "\r\n" .
            "--$boundary--";
    } else {
        $headers[] = 'Content-Type: text/plain; charset=UTF-8; format=flowed';
        $headers[] = 'Content-Transfer-Encoding: base64';
        $bodyToSend = chunk_split(base64_encode($cuerpo));
    }

    $headerStr = implode("\r\n", $headers);
    $ok = @mail($toStr, $encodedSubject, $bodyToSend, $headerStr);

    if ($ok) {
        return [
            'sent' => true,
            'mode' => 'PHP_MAIL_SUCCESS',
            'note' => "Correo despachado vía servidor local PHP mail() desde $fromEmail.",
        ];
    }

    return [
        'sent' => false,
        'mode' => 'PHP_MAIL_FAILED',
        'note' => 'mail() retornó false (servidor local sin agente MTA configurado).',
    ];
}

function registrarEnBd(string $tipo, string $de, string $para, string $cc, string $asunto, string $cuerpo): void
{
    try {
        $pdo = DB::connect();
        $stmt = $pdo->prepare("INSERT INTO correos (fecha, tipo, de, para, cc, asunto, cuerpo) VALUES (?, ?, ?, ?, ?, ?, ?)");
        $stmt->execute([
            date('Y-m-d H:i:s'),
            $tipo,
            $de,
            $para,
            $cc ?: null,
            $asunto,
            $cuerpo,
        ]);
    } catch (Exception $e) {
        // Registro en BD no interrumpe el flujo
    }
}

// ----------------------------------------------------------------------------
// HANDLER HTTP
// ----------------------------------------------------------------------------
if (php_sapi_name() === 'cli' && empty($_SERVER['REQUEST_METHOD'])) {
    return;
}

$method = $_SERVER['REQUEST_METHOD'] ?? 'GET';

if ($method === 'GET') {
    $cfg = getSmtpConfig();
    jsonResponse([
        'ok' => true,
        'cuenta' => $cfg['fromEmail'],
        'servidor' => $cfg['host'] . ':' . $cfg['port'],
        'metodo' => $cfg['method'],
        'tieneAppPassword' => !empty($cfg['appPassword']),
        'timestamp' => date('c'),
    ]);
}

if ($method === 'PUT') {
    // Actualizar configuración SMTP
    $raw = file_get_contents('php://input');
    $input = json_decode($raw ?: '{}', true) ?: [];
    saveSmtpConfig($input);
    jsonResponse(['ok' => true, 'mensaje' => 'Configuración de correo actualizada', 'config' => getSmtpConfig()]);
}

if ($method !== 'POST') {
    jsonError('Método HTTP no permitido', 405);
}

$raw = file_get_contents('php://input');
$input = json_decode($raw ?: '{}', true) ?: [];

$cfg = getSmtpConfig();
$fromEmail = !empty($input['remitente']) ? (string)$input['remitente'] : $cfg['fromEmail'];
$fromName = !empty($input['remitenteNombre']) ? (string)$input['remitenteNombre'] : $cfg['fromName'];
$para = (string)($input['para'] ?? $fromEmail);
$cc = (string)($input['cc'] ?? '');
$asunto = (string)($input['asunto'] ?? 'Aviso Oficial PCG SPA');
$cuerpo = (string)($input['cuerpo'] ?? '');
$html = (string)($input['html'] ?? '');
$tipo = (string)($input['tipo'] ?? 'ALERTA_PREVENTIVA');

// Contraseña para SMTP (prioriza appPassword configurado)
$smtpPass = !empty($cfg['appPassword']) ? (string)$cfg['appPassword'] : (string)$cfg['pass'];

// Intentar envío:
$resultado = ['sent' => false, 'mode' => 'NO_ATTEMPT', 'note' => ''];

// Si está en WebHost Chile cPanel o configurado en 'mail'
if ($cfg['method'] === 'mail') {
    $resultado = intentarEnvioPhpMail($fromEmail, $fromName, $para, $cc, $asunto, $cuerpo, $html);
} else {
    // Intentar SMTP
    $resultado = intentarEnvioSmtp(
        (string)$cfg['host'],
        (int)$cfg['port'],
        (string)$cfg['user'],
        $smtpPass,
        $fromEmail,
        $fromName,
        $para,
        $cc,
        $asunto,
        $cuerpo,
        $html
    );

    // Si falló SMTP, intentar fallback con PHP mail() si está habilitado
    if (!$resultado['sent']) {
        $mailFallback = intentarEnvioPhpMail($fromEmail, $fromName, $para, $cc, $asunto, $cuerpo, $html);
        if ($mailFallback['sent']) {
            $resultado = $mailFallback;
            $resultado['note'] .= ' (Fallback tras falla SMTP)';
        }
    }
}

// Guardar en tabla `correos` para auditoría y trazabilidad
registrarEnBd($tipo, "$fromName <$fromEmail>", $para, $cc, $asunto, $cuerpo);

jsonResponse([
    'ok' => true,
    'enviadoReal' => $resultado['sent'],
    'modo' => $resultado['mode'],
    'detalle' => $resultado['note'],
    'remitente' => "$fromName <$fromEmail>",
    'para' => $para,
    'cc' => $cc,
    'asunto' => $asunto,
    'timestamp' => date('c'),
]);

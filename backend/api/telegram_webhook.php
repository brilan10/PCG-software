<?php
/**
 * PCG SPA - Bot Interactivo de Telegram para Finanzas y Servicios en Tiempo Real
 *
 * Permite registrar ingresos por servicios (ej. Mantención Consola a Domicilio),
 * gastos, consultar la caja actual y ver últimos movimientos mediante botones
 * interactivos (Inline Keyboard) o comandos rápidos directamente en Telegram.
 */

declare(strict_types=1);

require_once __DIR__ . '/../config/cors.php';
require_once __DIR__ . '/../config/db.php';

const PCG_TG_CONFIG_FILE = __DIR__ . '/../config/telegram_config.json';
const PCG_TG_SESSION_FILE = __DIR__ . '/../config/telegram_sessions.json';

function tgGetConfig(): array
{
    $defaults = [
        'botToken' => '',
        'allowedChatIds' => [],
        'defaultTecnicoId' => 1,
        'webhookUrl' => 'https://pcginformatica.cl/backend/api/telegram_webhook.php',
    ];
    if (file_exists(PCG_TG_CONFIG_FILE)) {
        $parsed = json_decode((string)@file_get_contents(PCG_TG_CONFIG_FILE), true);
        if (is_array($parsed)) {
            return array_merge($defaults, $parsed);
        }
    }
    return $defaults;
}

function tgLoadSessions(): array
{
    if (!file_exists(PCG_TG_SESSION_FILE)) {
        return [];
    }
    $data = json_decode((string)@file_get_contents(PCG_TG_SESSION_FILE), true);
    return is_array($data) ? $data : [];
}

function tgSaveSession(string $chatId, ?array $session): void
{
    $all = tgLoadSessions();
    if ($session === null) {
        unset($all[$chatId]);
    } else {
        $session['updatedAt'] = time();
        $all[$chatId] = $session;
    }
    @file_put_contents(PCG_TG_SESSION_FILE, json_encode($all, JSON_PRETTY_PRINT | JSON_UNESCAPED_UNICODE));
}

function tgGetSession(string $chatId): ?array
{
    $all = tgLoadSessions();
    return isset($all[$chatId]) && is_array($all[$chatId]) ? $all[$chatId] : null;
}

function tgApi(string $token, string $method, array $params = []): array
{
    $url = "https://api.telegram.org/bot{$token}/{$method}";
    $payload = json_encode($params, JSON_UNESCAPED_UNICODE);

    if (function_exists('curl_init')) {
        $ch = curl_init($url);
        curl_setopt_array($ch, [
            CURLOPT_POST => true,
            CURLOPT_POSTFIELDS => $payload,
            CURLOPT_HTTPHEADER => ['Content-Type: application/json'],
            CURLOPT_RETURNTRANSFER => true,
            CURLOPT_TIMEOUT => 10,
            CURLOPT_SSL_VERIFYPEER => false,
        ]);
        $res = curl_exec($ch);
        curl_close($ch);
        return json_decode((string)$res, true) ?: ['ok' => false];
    }

    $ctx = stream_context_create([
        'http' => [
            'method' => 'POST',
            'header' => "Content-Type: application/json\r\n",
            'content' => $payload,
            'timeout' => 10,
        ],
    ]);
    $res = @file_get_contents($url, false, $ctx);
    return json_decode((string)$res, true) ?: ['ok' => false];
}

function tgSend(string $token, string $chatId, string $text, ?array $keyboard = null): void
{
    $params = [
        'chat_id' => $chatId,
        'text' => $text,
        'parse_mode' => 'HTML',
    ];
    if ($keyboard !== null) {
        $params['reply_markup'] = ['inline_keyboard' => $keyboard];
    }
    tgApi($token, 'sendMessage', $params);
}

function tgEditOrSend(string $token, string $chatId, ?int $messageId, string $text, ?array $keyboard = null): void
{
    if ($messageId !== null) {
        $params = [
            'chat_id' => $chatId,
            'message_id' => $messageId,
            'text' => $text,
            'parse_mode' => 'HTML',
        ];
        if ($keyboard !== null) {
            $params['reply_markup'] = ['inline_keyboard' => $keyboard];
        }
        $res = tgApi($token, 'editMessageText', $params);
        if (!empty($res['ok'])) {
            return;
        }
    }
    tgSend($token, $chatId, $text, $keyboard);
}

function fmtClp(int $amount): string
{
    $prefix = $amount < 0 ? '-$' : '$';
    return $prefix . number_format(abs($amount), 0, ',', '.');
}

function tgMainMenuKeyboard(): array
{
    return [
        [['text' => '💰 Registrar Ingreso / Servicio', 'callback_data' => 'menu:ingreso']],
        [['text' => '💸 Registrar Gasto / Compra', 'callback_data' => 'menu:gasto']],
        [
            ['text' => '📊 Ver Caja Actual', 'callback_data' => 'menu:caja'],
            ['text' => '🧾 Últimos 5 Movs', 'callback_data' => 'menu:ultimos'],
        ],
    ];
}

function tgIngresoCategoriesKeyboard(): array
{
    return [
        [['text' => '🎮 Mantención Consola a Domicilio', 'callback_data' => 'cat:INGRESO:INGRESO_OT:Mantención Consola a Domicilio']],
        [['text' => '💻 Mantención PC / Notebook', 'callback_data' => 'cat:INGRESO:INGRESO_OT:Mantención PC / Notebook']],
        [['text' => '🛠️ Reparación / Diagnóstico Taller', 'callback_data' => 'cat:INGRESO:INGRESO_OT:Reparación / Diagnóstico Taller']],
        [['text' => '🌐 Desarrollo Web / Diseño', 'callback_data' => 'cat:INGRESO:INGRESO_OT:Desarrollo Web / Diseño']],
        [['text' => '🏢 Convenio / Mensualidad Empresa', 'callback_data' => 'cat:INGRESO:INGRESO_CONVENIO:Convenio Mensual Empresa']],
        [['text' => '✏️ Otro servicio (escribir)', 'callback_data' => 'cat_custom:INGRESO']],
        [['text' => '⬅️ Volver al menú', 'callback_data' => 'menu:home']],
    ];
}

function tgGastoCategoriesKeyboard(): array
{
    return [
        [['text' => '⛽ Combustible / Traslado', 'callback_data' => 'cat:EGRESO:COMBUSTIBLE:Combustible / Traslado']],
        [['text' => '🔧 Repuestos / Pasta Térmica', 'callback_data' => 'cat:EGRESO:REPUESTOS:Repuestos / Insumos Taller']],
        [['text' => '🧰 Herramientas / Insumos', 'callback_data' => 'cat:EGRESO:HERRAMIENTAS:Herramientas / Insumos']],
        [['text' => '💻 Licencias / Software', 'callback_data' => 'cat:EGRESO:SOFTWARE:Licencias / Software']],
        [['text' => '📦 Gasto Operativo / Otro', 'callback_data' => 'cat_custom:EGRESO']],
        [['text' => '⬅️ Volver al menú', 'callback_data' => 'menu:home']],
    ];
}

function tgMetodoKeyboard(): array
{
    return [
        [
            ['text' => '🏦 Transferencia', 'callback_data' => 'met:TRANSFERENCIA'],
            ['text' => '💵 Efectivo', 'callback_data' => 'met:EFECTIVO'],
        ],
        [
            ['text' => '💳 Tarjeta', 'callback_data' => 'met:TARJETA'],
            ['text' => '❌ Cancelar', 'callback_data' => 'menu:cancel'],
        ],
    ];
}

function tgMontoKeyboard(string $tipo): array
{
    if ($tipo === 'INGRESO') {
        return [
            [
                ['text' => '$15.000', 'callback_data' => 'amt:15000'],
                ['text' => '$25.000', 'callback_data' => 'amt:25000'],
                ['text' => '$35.000', 'callback_data' => 'amt:35000'],
            ],
            [
                ['text' => '$45.000', 'callback_data' => 'amt:45000'],
                ['text' => '$60.000', 'callback_data' => 'amt:60000'],
                ['text' => '$80.000', 'callback_data' => 'amt:80000'],
            ],
            [['text' => '❌ Cancelar', 'callback_data' => 'menu:cancel']],
        ];
    }
    return [
        [
            ['text' => '$5.000', 'callback_data' => 'amt:5000'],
            ['text' => '$10.000', 'callback_data' => 'amt:10000'],
            ['text' => '$15.000', 'callback_data' => 'amt:15000'],
        ],
        [
            ['text' => '$20.000', 'callback_data' => 'amt:20000'],
            ['text' => '$30.000', 'callback_data' => 'amt:30000'],
            ['text' => '$50.000', 'callback_data' => 'amt:50000'],
        ],
        [['text' => '❌ Cancelar', 'callback_data' => 'menu:cancel']],
    ];
}

function tgContraparteKeyboard(): array
{
    return [
        [['text' => '⏭️ Omitir (Cliente Particular / PCG)', 'callback_data' => 'cli:Cliente Particular']],
        [['text' => '❌ Cancelar', 'callback_data' => 'menu:cancel']],
    ];
}

function tgConfirmKeyboard(): array
{
    return [
        [['text' => '✅ Confirmar y Guardar en Finanzas', 'callback_data' => 'confirm:save']],
        [['text' => '❌ Cancelar', 'callback_data' => 'menu:cancel']],
    ];
}

function calcularResumenCaja(PDO $pdo): array
{
    $ing = (int)$pdo->query("SELECT COALESCE(SUM(monto), 0) FROM movimientos WHERE tipo = 'INGRESO'")->fetchColumn();
    $egr = (int)$pdo->query("SELECT COALESCE(SUM(monto), 0) FROM movimientos WHERE tipo = 'EGRESO'")->fetchColumn();
    $hoy = date('Y-m-d');
    $stmtHoy = $pdo->prepare("SELECT COALESCE(SUM(CASE WHEN tipo='INGRESO' THEN monto ELSE -monto END), 0) FROM movimientos WHERE fecha = :f");
    $stmtHoy->execute([':f' => $hoy]);
    $netoHoy = (int)$stmtHoy->fetchColumn();

    return [
        'ingresos' => $ing,
        'egresos' => $egr,
        'caja' => $ing - $egr,
        'netoHoy' => $netoHoy,
    ];
}

function insertarMovimientoEnBd(PDO $pdo, array $s, int $defaultTecnicoId): int
{
    $nextId = ((int)$pdo->query("SELECT COALESCE(MAX(id), 0) FROM movimientos")->fetchColumn()) + 1;
    $cols = $pdo->query("SHOW COLUMNS FROM movimientos")->fetchAll(PDO::FETCH_COLUMN);

    $data = [
        'id' => $nextId,
        'fecha' => date('Y-m-d'),
        'tipo' => $s['tipo'],
        'rubro' => $s['rubro'],
        'categoria' => $s['categoria'],
        'concepto' => $s['concepto'],
        'contraparte' => $s['contraparte'] ?: 'Cliente Particular',
        'monto' => (int)$s['monto'],
        'metodo' => $s['metodo'] ?: 'TRANSFERENCIA',
        'conciliado_banco' => 1,
    ];

    if (in_array('tecnico_id', $cols, true)) {
        $data['tecnico_id'] = $defaultTecnicoId;
    }
    if (in_array('notas', $cols, true)) {
        $data['notas'] = 'Registrado desde Bot de Telegram PCG SPA';
    }

    $fields = array_keys($data);
    $placeholders = array_map(fn($f) => ':' . $f, $fields);
    $sql = 'INSERT INTO movimientos (' . implode(', ', $fields) . ') VALUES (' . implode(', ', $placeholders) . ')';

    $params = [];
    foreach ($data as $k => $v) {
        $params[':' . $k] = $v;
    }
    $stmt = $pdo->prepare($sql);
    $stmt->execute($params);

    return $nextId;
}

function renderResumenConfirmacion(array $s): string
{
    $emoji = $s['tipo'] === 'INGRESO' ? '💰' : '💸';
    $signo = $s['tipo'] === 'INGRESO' ? '+' : '-';
    return
        "<b>{$emoji} Confirma el movimiento para Finanzas:</b>\n\n" .
        "• <b>Tipo:</b> {$s['tipo']}\n" .
        "• <b>Concepto:</b> " . htmlspecialchars($s['concepto'], ENT_QUOTES, 'UTF-8') . "\n" .
        "• <b>Cliente / Contraparte:</b> " . htmlspecialchars($s['contraparte'], ENT_QUOTES, 'UTF-8') . "\n" .
        "• <b>Método de pago:</b> {$s['metodo']}\n" .
        "• <b>Monto:</b> <b>{$signo}" . fmtClp((int)$s['monto']) . "</b>\n" .
        "• <b>Fecha:</b> " . date('d/m/Y') . "\n\n" .
        "¿Lo guardamos ahora en tu base de datos?";
}

// ============================================================================
// GET: Diagnóstico y verificación de estado del Webhook
// ============================================================================
$method = $_SERVER['REQUEST_METHOD'] ?? 'GET';
$cfg = tgGetConfig();
$token = trim((string)$cfg['botToken']);
$tokenConfigured = $token !== '' && !str_contains($token, 'PEGA_AQUI');

if ($method === 'GET') {
    jsonResponse([
        'ok' => true,
        'servicio' => 'PCG SPA Telegram Bot Webhook',
        'tokenConfigurado' => $tokenConfigured,
        'chatIdsAutorizados' => count((array)$cfg['allowedChatIds']),
        'webhookUrl' => $cfg['webhookUrl'],
        'instruccionSetWebhook' => $tokenConfigured
            ? "https://api.telegram.org/bot{$token}/setWebhook?url=" . urlencode((string)$cfg['webhookUrl'])
            : 'Configura tu botToken en backend/config/telegram_config.json primero.',
    ]);
}

if ($method !== 'POST') {
    jsonError('Método no permitido', 405);
}

// ============================================================================
// POST: Webhook entrante desde Telegram
// ============================================================================
$raw = file_get_contents('php://input');
$update = json_decode($raw ?: '{}', true);
if (!is_array($update) || !$tokenConfigured) {
    jsonResponse(['ok' => true]);
}

$callback = $update['callback_query'] ?? null;
$message = $update['message'] ?? null;

$chatId = '';
$text = '';
$callbackData = '';
$messageId = null;
$firstName = 'Usuario';

if (is_array($callback)) {
    $chatId = (string)($callback['message']['chat']['id'] ?? '');
    $messageId = isset($callback['message']['message_id']) ? (int)$callback['message']['message_id'] : null;
    $callbackData = (string)($callback['data'] ?? '');
    $firstName = (string)($callback['from']['first_name'] ?? 'Usuario');
    if (!empty($callback['id'])) {
        tgApi($token, 'answerCallbackQuery', ['callback_query_id' => $callback['id']]);
    }
} elseif (is_array($message)) {
    $chatId = (string)($message['chat']['id'] ?? '');
    $text = trim((string)($message['text'] ?? ''));
    $firstName = (string)($message['from']['first_name'] ?? 'Usuario');
}

if ($chatId === '') {
    jsonResponse(['ok' => true]);
}

// Comando /miid disponible siempre para conocer tu Chat ID y agregarlo a allowedChatIds
if (strtolower($text) === '/miid') {
    tgSend(
        $token,
        $chatId,
        "🆔 Tu <b>Chat ID</b> de Telegram es:\n<code>{$chatId}</code>\n\nAgrégate en <code>backend/config/telegram_config.json</code> dentro de <code>allowedChatIds</code> para activar tu acceso seguro 🔐."
    );
    jsonResponse(['ok' => true]);
}

// Seguridad: validar Chat ID autorizado (si allowedChatIds no está vacío)
$allowed = array_map('strval', (array)($cfg['allowedChatIds'] ?? []));
if (!empty($allowed) && !in_array($chatId, $allowed, true)) {
    tgSend(
        $token,
        $chatId,
        "⛔ <b>Acceso restringido.</b>\nEste bot pertenece a <b>PCG SPA</b>.\nTu Chat ID es <code>{$chatId}</code>."
    );
    jsonResponse(['ok' => true]);
}

try {
    $pdo = DB::connect();
    $defaultTecnicoId = (int)($cfg['defaultTecnicoId'] ?? 1);

    // ------------------------------------------------------------------------
    // 1. MANEJO DE BOTONES INTERACTIVOS (CALLBACKS)
    // ------------------------------------------------------------------------
    if ($callbackData !== '') {
        if ($callbackData === 'menu:home' || $callbackData === 'menu:cancel') {
            tgSaveSession($chatId, null);
            $prefix = $callbackData === 'menu:cancel' ? "❌ Operación cancelada.\n\n" : '';
            tgEditOrSend(
                $token,
                $chatId,
                $messageId,
                "{$prefix}👋 <b>¡Hola {$firstName}! Panel Rápido PCG SPA 🚀</b>\n\nSelecciona qué deseas hacer hoy:",
                tgMainMenuKeyboard()
            );
            jsonResponse(['ok' => true]);
        }

        if ($callbackData === 'menu:ingreso') {
            tgSaveSession($chatId, null);
            tgEditOrSend(
                $token,
                $chatId,
                $messageId,
                "💰 <b>Nuevo Ingreso / Servicio</b>\n\nSelecciona el tipo de servicio realizado 👇:",
                tgIngresoCategoriesKeyboard()
            );
            jsonResponse(['ok' => true]);
        }

        if ($callbackData === 'menu:gasto') {
            tgSaveSession($chatId, null);
            tgEditOrSend(
                $token,
                $chatId,
                $messageId,
                "💸 <b>Nuevo Gasto / Compra</b>\n\nSelecciona la categoría del gasto 👇:",
                tgGastoCategoriesKeyboard()
            );
            jsonResponse(['ok' => true]);
        }

        if ($callbackData === 'menu:caja') {
            $res = calcularResumenCaja($pdo);
            $msg =
                "📊 <b>Resumen de Finanzas PCG SPA</b>\n\n" .
                "💵 <b>Caja Actual Disponible:</b> <b>" . fmtClp($res['caja']) . "</b>\n" .
                "📈 <b>Ingresos acumulados:</b> " . fmtClp($res['ingresos']) . "\n" .
                "📉 <b>Egresos acumulados:</b> " . fmtClp($res['egresos']) . "\n" .
                "📅 <b>Balance neto de hoy:</b> " . fmtClp($res['netoHoy']) . "\n";
            tgEditOrSend($token, $chatId, $messageId, $msg, tgMainMenuKeyboard());
            jsonResponse(['ok' => true]);
        }

        if ($callbackData === 'menu:ultimos') {
            $rows = $pdo->query("SELECT fecha, tipo, concepto, monto, metodo FROM movimientos ORDER BY id DESC LIMIT 5")->fetchAll();
            if (empty($rows)) {
                $msg = "🧾 Aún no hay movimientos registrados en Finanzas.";
            } else {
                $lines = ["🧾 <b>Últimos 5 movimientos en Finanzas:</b>\n"];
                foreach ($rows as $r) {
                    $ic = $r['tipo'] === 'INGRESO' ? '🟢 +' : '🔴 -';
                    $lines[] = "{$ic}" . fmtClp((int)$r['monto']) . " · <b>" . htmlspecialchars((string)$r['concepto'], ENT_QUOTES, 'UTF-8') . "</b>\n    <i>{$r['fecha']} · {$r['metodo']}</i>";
                }
                $msg = implode("\n", $lines);
            }
            tgEditOrSend($token, $chatId, $messageId, $msg, tgMainMenuKeyboard());
            jsonResponse(['ok' => true]);
        }

        if (str_starts_with($callbackData, 'cat:')) {
            $parts = explode(':', $callbackData, 4);
            $tipo = $parts[1] ?? 'INGRESO';
            $rubro = $parts[2] ?? 'INGRESO_OT';
            $concepto = $parts[3] ?? 'Servicio Técnico';

            tgSaveSession($chatId, [
                'step' => 'metodo',
                'tipo' => $tipo,
                'rubro' => $rubro,
                'categoria' => $tipo === 'INGRESO' ? 'Servicios TI' : 'Operación',
                'concepto' => $concepto,
                'metodo' => '',
                'monto' => 0,
                'contraparte' => '',
            ]);

            tgEditOrSend(
                $token,
                $chatId,
                $messageId,
                "✅ Seleccionado: <b>{$concepto}</b>\n\n💳 <b>Paso 2/4:</b> ¿Cuál fue el método de pago?",
                tgMetodoKeyboard()
            );
            jsonResponse(['ok' => true]);
        }

        if (str_starts_with($callbackData, 'cat_custom:')) {
            $tipo = substr($callbackData, 11) === 'EGRESO' ? 'EGRESO' : 'INGRESO';
            tgSaveSession($chatId, [
                'step' => 'custom_concepto',
                'tipo' => $tipo,
                'rubro' => $tipo === 'INGRESO' ? 'INGRESO_OT' : 'OPERACION',
                'categoria' => $tipo === 'INGRESO' ? 'Servicios TI' : 'Operación',
                'concepto' => '',
                'metodo' => '',
                'monto' => 0,
                'contraparte' => '',
            ]);
            tgEditOrSend(
                $token,
                $chatId,
                $messageId,
                "✏️ Escribe el nombre o descripción del " . ($tipo === 'INGRESO' ? 'servicio' : 'gasto') . " (ej: <i>Mantención PS5 a domicilio</i>):"
            );
            jsonResponse(['ok' => true]);
        }

        if (str_starts_with($callbackData, 'met:')) {
            $session = tgGetSession($chatId);
            if (!$session) {
                tgEditOrSend($token, $chatId, $messageId, "⚠️ Sesión expirada. Elige una opción:", tgMainMenuKeyboard());
                jsonResponse(['ok' => true]);
            }
            $session['metodo'] = substr($callbackData, 4);
            $session['step'] = 'monto';
            tgSaveSession($chatId, $session);

            tgEditOrSend(
                $token,
                $chatId,
                $messageId,
                "💵 <b>Paso 3/4:</b> Selecciona el monto o <b>escribe el valor</b> (ej: <code>35000</code>):",
                tgMontoKeyboard($session['tipo'])
            );
            jsonResponse(['ok' => true]);
        }

        if (str_starts_with($callbackData, 'amt:')) {
            $session = tgGetSession($chatId);
            if (!$session) {
                tgEditOrSend($token, $chatId, $messageId, "⚠️ Sesión expirada. Elige una opción:", tgMainMenuKeyboard());
                jsonResponse(['ok' => true]);
            }
            $session['monto'] = (int)substr($callbackData, 4);
            $session['step'] = 'contraparte';
            tgSaveSession($chatId, $session);

            tgEditOrSend(
                $token,
                $chatId,
                $messageId,
                "👤 <b>Paso 4/4:</b> Escribe el nombre del cliente o proveedor (ej: <i>Juan Pérez</i>) o toca Omitir 👇:",
                tgContraparteKeyboard()
            );
            jsonResponse(['ok' => true]);
        }

        if (str_starts_with($callbackData, 'cli:')) {
            $session = tgGetSession($chatId);
            if (!$session) {
                tgEditOrSend($token, $chatId, $messageId, "⚠️ Sesión expirada. Elige una opción:", tgMainMenuKeyboard());
                jsonResponse(['ok' => true]);
            }
            $session['contraparte'] = substr($callbackData, 4);
            $session['step'] = 'confirm';
            tgSaveSession($chatId, $session);

            tgEditOrSend($token, $chatId, $messageId, renderResumenConfirmacion($session), tgConfirmKeyboard());
            jsonResponse(['ok' => true]);
        }

        if ($callbackData === 'confirm:save') {
            $session = tgGetSession($chatId);
            if (!$session || empty($session['monto'])) {
                tgEditOrSend($token, $chatId, $messageId, "⚠️ No hay movimiento pendiente.", tgMainMenuKeyboard());
                jsonResponse(['ok' => true]);
            }

            $movId = insertarMovimientoEnBd($pdo, $session, $defaultTecnicoId);
            tgSaveSession($chatId, null);
            $res = calcularResumenCaja($pdo);
            $signo = $session['tipo'] === 'INGRESO' ? '+' : '-';

            $msg =
                "🎉 <b>¡Guardado en Finanzas PCG SPA!</b> (#{$movId})\n\n" .
                "✅ {$session['concepto']} ({$session['contraparte']})\n" .
                "💰 Monto: <b>{$signo}" . fmtClp((int)$session['monto']) . "</b> ({$session['metodo']})\n\n" .
                "📊 <b>Nueva Caja Actual:</b> <b>" . fmtClp($res['caja']) . "</b> 🚀";

            tgEditOrSend($token, $chatId, $messageId, $msg, tgMainMenuKeyboard());
            jsonResponse(['ok' => true]);
        }
    }

    // ------------------------------------------------------------------------
    // 2. COMANDOS RÁPIDOS DE TEXTO
    // ------------------------------------------------------------------------
    if ($text !== '') {
        $lower = strtolower($text);

        if (in_array($lower, ['/start', '/menu', 'menu', 'menú', 'hola', 'inicio'], true)) {
            tgSaveSession($chatId, null);
            tgSend(
                $token,
                $chatId,
                "👋 <b>¡Hola {$firstName}! Bienvenido al Bot de Finanzas PCG SPA 🚀</b>\n\n" .
                "Elige una opción con los botones de abajo 👇\n" .
                "<i>Tip: también puedes escribir directo:</i>\n" .
                "<code>/ingreso 35000 Mantención consola domicilio</code>\n" .
                "<code>/gasto 12000 Pasta térmica</code>",
                tgMainMenuKeyboard()
            );
            jsonResponse(['ok' => true]);
        }

        if ($lower === '/caja') {
            $res = calcularResumenCaja($pdo);
            tgSend(
                $token,
                $chatId,
                "📊 <b>Caja Actual PCG SPA:</b> <b>" . fmtClp($res['caja']) . "</b>\n" .
                "📈 Ingresos: " . fmtClp($res['ingresos']) . "\n" .
                "📉 Egresos: " . fmtClp($res['egresos']),
                tgMainMenuKeyboard()
            );
            jsonResponse(['ok' => true]);
        }

        if (preg_match('/^\/(ingreso|gasto)\s+([\d\.\,]+)\s+(.+)$/i', $text, $m)) {
            $tipo = strtolower($m[1]) === 'ingreso' ? 'INGRESO' : 'EGRESO';
            $monto = (int)preg_replace('/[^\d]/', '', $m[2]);
            $concepto = trim($m[3]);

            if ($monto <= 0) {
                tgSend($token, $chatId, "⚠️ El monto debe ser mayor a 0.");
                jsonResponse(['ok' => true]);
            }

            $movId = insertarMovimientoEnBd($pdo, [
                'tipo' => $tipo,
                'rubro' => $tipo === 'INGRESO' ? 'INGRESO_OT' : 'OPERACION',
                'categoria' => $tipo === 'INGRESO' ? 'Servicios TI' : 'Operación',
                'concepto' => $concepto,
                'contraparte' => 'Cliente Particular',
                'monto' => $monto,
                'metodo' => 'TRANSFERENCIA',
            ], $defaultTecnicoId);

            $res = calcularResumenCaja($pdo);
            $signo = $tipo === 'INGRESO' ? '+' : '-';
            tgSend(
                $token,
                $chatId,
                "🎉 <b>¡Movimiento #{$movId} guardado en Finanzas!</b>\n" .
                "✅ {$concepto}: <b>{$signo}" . fmtClp($monto) . "</b>\n" .
                "📊 <b>Caja Actual:</b> <b>" . fmtClp($res['caja']) . "</b>",
                tgMainMenuKeyboard()
            );
            jsonResponse(['ok' => true]);
        }

        // --------------------------------------------------------------------
        // 3. RESPUESTAS DE TEXTO DENTRO DE UN FLUJO GUIADO
        // --------------------------------------------------------------------
        $session = tgGetSession($chatId);
        if ($session) {
            if ($session['step'] === 'custom_concepto') {
                $session['concepto'] = $text;
                $session['step'] = 'metodo';
                tgSaveSession($chatId, $session);
                tgSend(
                    $token,
                    $chatId,
                    "✅ Concepto: <b>" . htmlspecialchars($text, ENT_QUOTES, 'UTF-8') . "</b>\n\n💳 <b>Paso 2/4:</b> ¿Cuál fue el método de pago?",
                    tgMetodoKeyboard()
                );
                jsonResponse(['ok' => true]);
            }

            if ($session['step'] === 'monto') {
                $monto = (int)preg_replace('/[^\d]/', '', $text);
                if ($monto <= 0) {
                    tgSend($token, $chatId, "⚠️ Ingresa un monto válido en números (ej: <code>35000</code>):", tgMontoKeyboard($session['tipo']));
                    jsonResponse(['ok' => true]);
                }
                $session['monto'] = $monto;
                $session['step'] = 'contraparte';
                tgSaveSession($chatId, $session);
                tgSend(
                    $token,
                    $chatId,
                    "👤 <b>Paso 4/4:</b> Escribe el nombre del cliente o proveedor, o toca Omitir 👇:",
                    tgContraparteKeyboard()
                );
                jsonResponse(['ok' => true]);
            }

            if ($session['step'] === 'contraparte') {
                $session['contraparte'] = $text;
                $session['step'] = 'confirm';
                tgSaveSession($chatId, $session);
                tgSend($token, $chatId, renderResumenConfirmacion($session), tgConfirmKeyboard());
                jsonResponse(['ok' => true]);
            }
        }

        // Cualquier otro mensaje muestra el menú principal
        tgSend(
            $token,
            $chatId,
            "👋 Elige una opción para actualizar tus finanzas en PCG SPA 👇:",
            tgMainMenuKeyboard()
        );
    }
} catch (Throwable $e) {
    tgSend($token, $chatId, "⚠️ Ocurrió un error al conectar con la base de datos: " . $e->getMessage());
}

jsonResponse(['ok' => true]);

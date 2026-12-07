<?php
/**
 * PCG SPA - Bot de WhatsApp (Conector Lenovo Tiny + Panel Admin + Cola de Salida)
 *
 * Arquitectura Opción A:
 * - El servicio Node.js (Baileys) corre 24/7 en la Lenovo Tiny del usuario.
 * - Se conecta por HTTPS saliente a este endpoint usando X-PCG-WA-KEY (sin abrir puertos en el router).
 * - Soporta:
 *   1) GET / PUT desde el Panel Web (/app/whatsapp) para configuración, autorizados y estado en vivo.
 *   2) POST action=heartbeat: la Lenovo Tiny reporta si está conectada, número vinculado y última actividad.
 *   3) POST action=incoming: procesa mensajes de WhatsApp (Modo Admin + Modo Clientes con consulta OT/Equipo).
 *      Si isFromMe=true (humano respondió desde el celular), silencia el bot en ese chat automáticamente.
 *   4) POST action=poll_outbox / ack_outbox: entrega mensajes encolados (ej. avisos o pruebas desde la web).
 *   5) POST action=enqueue: permite encolar un mensaje saliente desde el panel web o acciones del sistema.
 */

declare(strict_types=1);

require_once __DIR__ . '/../config/cors.php';
require_once __DIR__ . '/../config/db.php';

const PCG_WA_CONFIG_FILE = __DIR__ . '/../config/whatsapp_config.json';
const PCG_WA_STATE_FILE  = __DIR__ . '/../config/whatsapp_state.json';
const PCG_WA_OUTBOX_FILE = __DIR__ . '/../config/whatsapp_outbox.json';

function waGetConfig(): array
{
    $defaults = [
        'botActivo' => true,
        'apiKey' => 'pcg_wa_tiny_2026_secret_9842',
        'modoClientes' => true,
        'modoAdmin' => true,
        'autoSilencioHumanoMinutos' => 60,
        'cooldownBienvenidaMinutos' => 180,
        'horarioTexto' => 'Lunes a Viernes 09:30 a 19:00 hrs · Sábados 10:00 a 14:00 hrs',
        'direccionTexto' => 'Copiapó, Región de Atacama · Atención presencial y remota',
        'mensajeBienvenida' => "¡Hola! 👋 Bienvenido a *PCG SPA Informática & Desarrollo*.\n¿En qué te podemos ayudar hoy?\n\nResponde con el número de la opción:\n*1.* 🔍 Consultar estado de mi equipo u OT\n*2.* 💻 Servicios TI, Diseño y Páginas Web\n*3.* 📍 Horarios y contacto\n*4.* 👨‍🔧 Hablar con Brilan / Javier (atención humana)\n\n💡 _Tip: También puedes escribir directamente tu código de OT (ej: 8913) o código de equipo (ej: CER-001)._",
        'autorizados' => [],
    ];
    if (file_exists(PCG_WA_CONFIG_FILE)) {
        $parsed = json_decode((string)@file_get_contents(PCG_WA_CONFIG_FILE), true);
        if (is_array($parsed)) {
            $cfg = array_merge($defaults, $parsed);
            if (!is_array($cfg['autorizados'])) {
                $cfg['autorizados'] = [];
            }
            return $cfg;
        }
    }
    return $defaults;
}

function waSaveConfig(array $cfg): void
{
    @file_put_contents(
        PCG_WA_CONFIG_FILE,
        json_encode($cfg, JSON_PRETTY_PRINT | JSON_UNESCAPED_UNICODE)
    );
}

function waLoadJsonFile(string $file, array $default = []): array
{
    if (!file_exists($file)) {
        return $default;
    }
    $parsed = json_decode((string)@file_get_contents($file), true);
    return is_array($parsed) ? $parsed : $default;
}

function waSaveJsonFile(string $file, array $data): void
{
    @file_put_contents($file, json_encode($data, JSON_PRETTY_PRINT | JSON_UNESCAPED_UNICODE));
}

function waNormalizePhone(string $raw): string
{
    // Quitar sufijo JID de WhatsApp si viene (ej: 56930290082@s.whatsapp.net o :12@s.whatsapp.net)
    $clean = preg_replace('/@.*$/', '', $raw) ?? $raw;
    $clean = preg_replace('/:.*$/', '', $clean) ?? $clean;
    $digits = preg_replace('/[^\d]/', '', $clean) ?? '';
    if (strlen($digits) >= 9) {
        return substr($digits, -9);
    }
    return $digits;
}

function waFormatDigits(string $raw): string
{
    $clean = preg_replace('/@.*$/', '', $raw) ?? $raw;
    $clean = preg_replace('/:.*$/', '', $clean) ?? $clean;
    $digits = preg_replace('/[^\d]/', '', $clean) ?? '';
    if (strlen($digits) === 9 && str_starts_with($digits, '9')) {
        return '56' . $digits;
    }
    return $digits;
}

function waFmtClp(int $amount): string
{
    $prefix = $amount < 0 ? '-$' : '$';
    return $prefix . number_format(abs($amount), 0, ',', '.');
}

function waNormalizeText(string $str): string
{
    $s = mb_strtolower(trim($str), 'UTF-8');
    $map = [
        'á' => 'a', 'à' => 'a', 'ä' => 'a', 'â' => 'a',
        'é' => 'e', 'è' => 'e', 'ë' => 'e', 'ê' => 'e',
        'í' => 'i', 'ì' => 'i', 'ï' => 'i', 'î' => 'i',
        'ó' => 'o', 'ò' => 'o', 'ö' => 'o', 'ô' => 'o',
        'ú' => 'u', 'ù' => 'u', 'ü' => 'u', 'û' => 'u',
        'ñ' => 'n',
    ];
    $s = strtr($s, $map);
    $s = preg_replace('/[^a-z0-9\s\-]/', ' ', $s) ?? $s;
    return trim(preg_replace('/\s+/', ' ', $s) ?? $s);
}

function waLoadDbState(): array
{
    try {
        $pdo = DB::conn();
        $stmt = $pdo->query('SELECT payload FROM pcg_state WHERE id = 1 LIMIT 1');
        $row = $stmt ? $stmt->fetch(PDO::FETCH_ASSOC) : null;
        if ($row && !empty($row['payload'])) {
            $decoded = json_decode((string)$row['payload'], true);
            if (is_array($decoded)) {
                return $decoded;
            }
        }
    } catch (Throwable $e) {
        // Fallback silencioso
    }
    return [];
}

function waEnqueueMessage(string $to, string $text, string $source = 'system'): array
{
    $outbox = waLoadJsonFile(PCG_WA_OUTBOX_FILE, []);
    $item = [
        'id' => 'wa_' . bin2hex(random_bytes(5)),
        'to' => waFormatDigits($to),
        'text' => $text,
        'source' => $source,
        'createdAt' => time(),
    ];
    $outbox[] = $item;
    if (count($outbox) > 200) {
        $outbox = array_slice($outbox, -200);
    }
    waSaveJsonFile(PCG_WA_OUTBOX_FILE, $outbox);
    return $item;
}

function waEstadoOtLabel(string $estado): string
{
    $map = [
        'RECIBIDO' => '📥 Recibido en Taller',
        'EN_DIAGNOSTICO' => '🔬 En Diagnóstico',
        'ESPERANDO_APROBACION' => '⏳ Esperando Aprobación',
        'EN_REPARACION' => '🔧 En Reparación / Proceso',
        'LISTO_PARA_ENTREGA' => '✅ ¡LISTO PARA RETIRO / ENTREGA!',
        'ENTREGADO' => '🎉 Entregado',
        'CANCELADO' => '❌ Cancelado',
    ];
    return $map[$estado] ?? $estado;
}

function waFindAdminByPhone(array $cfg, string $phoneRaw): ?array
{
    $norm = waNormalizePhone($phoneRaw);
    if ($norm === '') {
        return null;
    }
    foreach ($cfg['autorizados'] ?? [] as $auth) {
        if (empty($auth['activo'])) {
            continue;
        }
        $authNorm = waNormalizePhone((string)($auth['telefono'] ?? ''));
        if ($authNorm !== '' && $authNorm === $norm) {
            return $auth;
        }
    }
    return null;
}

function waHandleAdminCommand(string $text, array $admin, array $db): string
{
    $norm = waNormalizeText($text);
    $ots = is_array($db['ots'] ?? null) ? $db['ots'] : [];
    $movs = is_array($db['movimientos'] ?? null) ? $db['movimientos'] : [];
    $equipos = is_array($db['equipos'] ?? null) ? $db['equipos'] : [];
    $usuarios = is_array($db['usuarios'] ?? null) ? $db['usuarios'] : [];
    $programas = is_array($db['programas'] ?? null) ? $db['programas'] : [];
    $empresas = is_array($db['empresas'] ?? null) ? $db['empresas'] : [];

    if ($norm === '1' || str_contains($norm, 'caja') || str_contains($norm, 'finanza') || str_contains($norm, 'plata')) {
        $ingresos = 0;
        $gastos = 0;
        $hoy = date('Y-m-d');
        $ingHoy = 0;
        foreach ($movs as $m) {
            $monto = (int)($m['monto'] ?? 0);
            if (($m['tipo'] ?? '') === 'INGRESO') {
                $ingresos += $monto;
                if (($m['fecha'] ?? '') === $hoy) {
                    $ingHoy += $monto;
                }
            } elseif (($m['tipo'] ?? '') === 'GASTO') {
                $gastos += $monto;
            }
        }
        $saldo = $ingresos - $gastos;
        return "📊 *Resumen Caja PCG SPA*\n"
            . "• Saldo neto actual: *" . waFmtClp($saldo) . "*\n"
            . "• Ingresos acumulados: " . waFmtClp($ingresos) . "\n"
            . "• Gastos acumulados: " . waFmtClp($gastos) . "\n"
            . "• Ingresos de hoy ({$hoy}): *" . waFmtClp($ingHoy) . "*\n\n"
            . "_Responde *menu* para volver a las opciones._";
    }

    if ($norm === '2' || $norm === '3' || $norm === 'ot' || $norm === 'ots') {
        $activas = array_values(array_filter($ots, function ($o) {
            $e = (string)($o['estado'] ?? '');
            return !in_array($e, ['ENTREGADO', 'CANCELADO'], true);
        }));
        if (empty($activas)) {
            return "✅ No hay Órdenes de Trabajo pendientes en este momento.";
        }
        $slice = array_slice($activas, 0, 8);
        $lines = ["📋 *Órdenes de Trabajo Activas (" . count($activas) . "):*"];
        foreach ($slice as $o) {
            $cod = (string)($o['codigo'] ?? ('OT-' . ($o['id'] ?? '')));
            $tit = (string)($o['titulo'] ?? 'Sin título');
            $est = waEstadoOtLabel((string)($o['estado'] ?? 'RECIBIDO'));
            $val = waFmtClp((int)($o['monto'] ?? $o['costoEstimado'] ?? 0));
            $lines[] = "• *{$cod}* — {$tit}\n  {$est} · {$val}";
        }
        if (count($activas) > 8) {
            $lines[] = "\n_...y " . (count($activas) - 8) . " más en el portal web._";
        }
        return implode("\n", $lines);
    }

    if ($norm === '4' || str_contains($norm, 'alerta') || str_contains($norm, 'preventiv')) {
        $activos = count(array_filter($programas, fn($p) => !empty($p['activo'])));
        return "🔔 *Programas Preventivos PCG SPA*\n"
            . "• Empresas B2B registradas: *" . count($empresas) . "*\n"
            . "• Programas preventivos activos: *" . $activos . "*\n"
            . "• Equipos totales en parque: *" . count($equipos) . "*\n\n"
            . "Revisa el detalle completo en: https://pcginformatica.cl/#/app/alertas";
    }

    if (str_starts_with($norm, 'buscar ') || str_starts_with($norm, '5 ')) {
        $q = trim((string)preg_replace('/^(buscar|5)\s+/', '', $norm));
        if ($q === '') {
            return "Escribe `buscar` seguido del código o nombre. Ej: *buscar 8913* o *buscar CER-001*.";
        }
        $matches = [];
        foreach ($ots as $o) {
            $hay = waNormalizeText(($o['codigo'] ?? '') . ' ' . ($o['titulo'] ?? '') . ' ' . ($o['notas'] ?? ''));
            if (str_contains($hay, $q)) {
                $matches[] = "🛠️ *" . ($o['codigo'] ?? '') . "* — " . ($o['titulo'] ?? '') . "\n   " . waEstadoOtLabel((string)($o['estado'] ?? ''));
            }
            if (count($matches) >= 5) {
                break;
            }
        }
        foreach ($equipos as $eq) {
            if (count($matches) >= 6) {
                break;
            }
            $hay = waNormalizeText(($eq['codigo'] ?? '') . ' ' . ($eq['marca'] ?? '') . ' ' . ($eq['modelo'] ?? '') . ' ' . ($eq['area'] ?? ''));
            if (str_contains($hay, $q)) {
                $matches[] = "💻 *" . ($eq['codigo'] ?? '') . "* — " . ($eq['marca'] ?? '') . " " . ($eq['modelo'] ?? '') . " (" . ($eq['area'] ?? '') . ")";
            }
        }
        if (empty($matches)) {
            return "🔎 No encontré resultados para *{$q}*.";
        }
        return "🔎 *Resultados para \"{$q}\":*\n\n" . implode("\n\n", $matches);
    }

    $nombre = (string)($admin['usuarioNombre'] ?? 'Admin');
    return "👋 Hola *{$nombre}* (Modo Admin PCG SPA).\n\n"
        . "Elige una opción rápida:\n"
        . "*1.* 📊 Ver Caja y Finanzas de hoy\n"
        . "*2.* 📋 Ver OTs Activas\n"
        . "*4.* 🔔 Resumen Programas Preventivos\n"
        . "*buscar <texto>* — Buscar OT o equipo (ej: `buscar 8913`)\n\n"
        . "_Tip: Para crear una OT completa con botones interactivos, usa tu Bot de Telegram._";
}

function waHandleClientMessage(string $from, string $pushName, string $text, array $cfg, array $db, array &$state): ?string
{
    $norm = waNormalizeText($text);
    $chatKey = waFormatDigits($from);
    $now = time();

    // Verificar si está silenciado por intervención humana
    $mutedUntil = (int)($state['mutedChats'][$chatKey] ?? 0);
    if ($mutedUntil > $now) {
        return null;
    }

    $ots = is_array($db['ots'] ?? null) ? $db['ots'] : [];
    $equipos = is_array($db['equipos'] ?? null) ? $db['equipos'] : [];
    $usuarios = is_array($db['usuarios'] ?? null) ? $db['usuarios'] : [];

    // Opción 4: Hablar con un humano -> silenciar bot y avisar al admin
    if ($norm === '4' || str_contains($norm, 'humano') || str_contains($norm, 'hablar con') || str_contains($norm, 'asesor')) {
        $muteMins = max(10, (int)($cfg['autoSilencioHumanoMinutos'] ?? 60));
        $state['mutedChats'][$chatKey] = $now + ($muteMins * 60);

        // Avisar al primer admin autorizado en la cola de salida
        foreach ($cfg['autorizados'] ?? [] as $auth) {
            if (!empty($auth['activo']) && !empty($auth['telefono'])) {
                $adminTel = (string)$auth['telefono'];
                if (waFormatDigits($adminTel) !== $chatKey) {
                    waEnqueueMessage(
                        $adminTel,
                        "🔔 *Cliente solicita atención humana en WhatsApp*\n"
                        . "• Nombre: " . ($pushName ?: 'Sin nombre') . "\n"
                        . "• Número: +{$chatKey}\n"
                        . "• El bot quedó pausado {$muteMins} min en ese chat para que puedas responderle directo.",
                        'human_handoff'
                    );
                }
                break;
            }
        }

        return "👨‍🔧 ¡Perfecto! He derivado tu mensaje a *Brilan / Javier* del equipo de *PCG SPA*.\n"
            . "Te responderemos personalmente por este mismo chat a la brevedad. 🙌";
    }

    if ($norm === '1') {
        return "🔍 *Consultar estado de tu equipo u OT:*\n\n"
            . "Por favor escribe el *código de tu Orden de Trabajo* (ej: `PCG-2026-8913` o los últimos 4 dígitos `8913`), "
            . "o el *código de tu equipo* (ej: `CER-001`).";
    }

    if ($norm === '2') {
        return "💻 *Servicios PCG SPA:*\n"
            . "• 🛠️ Reparación y mantención de Notebooks, PC Gamer, Macs y Consolas\n"
            . "• 🏢 Planes preventivos mensuales para Empresas B2B\n"
            . "• 🌐 Desarrollo de Páginas Web, E-Commerce y Software a medida\n"
            . "• 🎨 Diseño gráfico, tarjetas de presentación, logos y papelería corporativa\n\n"
            . "Si deseas cotizar, cuéntanos qué necesitas o responde *4* para hablar con un asesor.";
    }

    if ($norm === '3') {
        return "📍 *Contacto y Horarios PCG SPA:*\n"
            . "• Ubicación: " . ($cfg['direccionTexto'] ?? 'Copiapó, Región de Atacama') . "\n"
            . "• Horario: " . ($cfg['horarioTexto'] ?? 'Lun-Vie 09:30 a 19:00') . "\n"
            . "• Web: https://pcginformatica.cl\n"
            . "• Correo: contacto@pcginformatica.cl";
    }

    // Buscar si el mensaje contiene un código de OT o código de equipo (mínimo 4 caracteres alfanuméricos o dígitos)
    $cleanToken = preg_replace('/\s+/', '', $norm) ?? '';
    if (strlen($cleanToken) >= 4 && preg_match('/\d{3,}/', $cleanToken)) {
        // Buscar en OTs
        foreach ($ots as $o) {
            $codNorm = waNormalizeText((string)($o['codigo'] ?? ''));
            $codCompact = str_replace([' ', '-'], '', $codNorm);
            $tokenCompact = str_replace([' ', '-'], '', $cleanToken);
            if ($codNorm !== '' && ($codCompact === $tokenCompact || str_ends_with($codCompact, $tokenCompact))) {
                $est = waEstadoOtLabel((string)($o['estado'] ?? 'RECIBIDO'));
                $tit = (string)($o['titulo'] ?? 'Servicio Técnico');
                $cod = (string)($o['codigo'] ?? '');
                $fecha = (string)($o['fechaCompromiso'] ?? $o['fechaIngreso'] ?? '');
                return "📋 *Estado de tu Orden de Trabajo*\n"
                    . "• Código: *{$cod}*\n"
                    . "• Trabajo: {$tit}\n"
                    . "• Estado actual: *{$est}*\n"
                    . ($fecha !== '' ? "• Fecha estimada: {$fecha}\n" : '')
                    . "\n¿Necesitas hablar con un técnico? Responde *4*.";
            }
        }

        // Buscar en Equipos
        foreach ($equipos as $eq) {
            $codNorm = waNormalizeText((string)($eq['codigo'] ?? ''));
            $codCompact = str_replace([' ', '-'], '', $codNorm);
            $tokenCompact = str_replace([' ', '-'], '', $cleanToken);
            if ($codNorm !== '' && $codCompact === $tokenCompact) {
                $prox = (string)($eq['proximaMantencion'] ?? 'Por definir');
                return "💻 *Ficha de Equipo Registrado*\n"
                    . "• Código: *" . ($eq['codigo'] ?? '') . "*\n"
                    . "• Equipo: " . ($eq['marca'] ?? '') . " " . ($eq['modelo'] ?? '') . "\n"
                    . "• Área / Usuario: " . ($eq['area'] ?? '-') . "\n"
                    . "• Próxima mantención preventiva: *{$prox}*\n\n"
                    . "Responde *menu* para ver más opciones.";
            }
        }
    }

    // Saludo o menú explícito, o primera interacción tras el cooldown
    $esSaludo = in_array($norm, ['hola', 'holi', 'buenas', 'buenos dias', 'buenas tardes', 'buenas noches', 'menu', 'info', 'ayuda', 'start'], true);
    $lastWelcome = (int)($state['lastWelcome'][$chatKey] ?? 0);
    $cooldownSegs = max(5, (int)($cfg['cooldownBienvenidaMinutos'] ?? 180)) * 60;

    if ($esSaludo || ($now - $lastWelcome) >= $cooldownSegs) {
        $state['lastWelcome'][$chatKey] = $now;
        return (string)($cfg['mensajeBienvenida'] ?? '¡Hola! Bienvenido a PCG SPA.');
    }

    // Si ya recibió el menú hace poco y escribió texto libre, no spamear
    return null;
}

$method = $_SERVER['REQUEST_METHOD'] ?? 'GET';
$cfg = waGetConfig();

if ($method === 'GET') {
    $state = waLoadJsonFile(PCG_WA_STATE_FILE, []);
    $outbox = waLoadJsonFile(PCG_WA_OUTBOX_FILE, []);
    $lastHb = (int)($state['tiny']['lastHeartbeat'] ?? 0);
    $tinyOnline = $lastHb > 0 && (time() - $lastHb) < 90;

    echo json_encode([
        'ok' => true,
        'config' => $cfg,
        'tinyStatus' => [
            'online' => $tinyOnline,
            'connected' => !empty($state['tiny']['connected']) && $tinyOnline,
            'phone' => $state['tiny']['phone'] ?? null,
            'lastHeartbeat' => $lastHb,
            'qrPending' => !empty($state['tiny']['qrPending']) && $tinyOnline,
        ],
        'outboxPending' => count($outbox),
        'mutedCount' => count(array_filter($state['mutedChats'] ?? [], fn($ts) => (int)$ts > time())),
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
    if (!is_array($next['autorizados'])) {
        $next['autorizados'] = [];
    }
    waSaveConfig($next);
    echo json_encode(['ok' => true, 'config' => $next], JSON_UNESCAPED_UNICODE);
    exit;
}

if ($method === 'POST') {
    $action = (string)($input['action'] ?? 'incoming');

    // Encolar mensaje desde el Panel Web (no requiere X-PCG-WA-KEY si viene del panel)
    if ($action === 'enqueue') {
        $to = trim((string)($input['to'] ?? ''));
        $text = trim((string)($input['text'] ?? ''));
        if ($to === '' || $text === '') {
            http_response_code(400);
            echo json_encode(['ok' => false, 'error' => 'Falta teléfono destino o texto.']);
            exit;
        }
        $item = waEnqueueMessage($to, $text, (string)($input['source'] ?? 'web_panel'));
        echo json_encode(['ok' => true, 'queued' => $item], JSON_UNESCAPED_UNICODE);
        exit;
    }

    // Validar API Key para las llamadas de la Lenovo Tiny
    $headerKey = $_SERVER['HTTP_X_PCG_WA_KEY'] ?? '';
    $bodyKey = (string)($input['apiKey'] ?? '');
    $expectedKey = (string)($cfg['apiKey'] ?? '');
    if ($expectedKey !== '' && $headerKey !== $expectedKey && $bodyKey !== $expectedKey) {
        http_response_code(401);
        echo json_encode(['ok' => false, 'error' => 'API Key inválida para conector WhatsApp.']);
        exit;
    }

    $state = waLoadJsonFile(PCG_WA_STATE_FILE, []);

    if ($action === 'heartbeat') {
        $state['tiny'] = [
            'connected' => !empty($input['connected']),
            'phone' => $input['phone'] ?? null,
            'qrPending' => !empty($input['qrPending']),
            'lastHeartbeat' => time(),
        ];
        waSaveJsonFile(PCG_WA_STATE_FILE, $state);
        echo json_encode(['ok' => true, 'botActivo' => !empty($cfg['botActivo'])]);
        exit;
    }

    if ($action === 'poll_outbox') {
        $outbox = waLoadJsonFile(PCG_WA_OUTBOX_FILE, []);
        $batch = array_slice($outbox, 0, 5);
        echo json_encode(['ok' => true, 'messages' => $batch], JSON_UNESCAPED_UNICODE);
        exit;
    }

    if ($action === 'ack_outbox') {
        $ids = is_array($input['ids'] ?? null) ? $input['ids'] : [];
        $outbox = waLoadJsonFile(PCG_WA_OUTBOX_FILE, []);
        $outbox = array_values(array_filter($outbox, fn($m) => !in_array($m['id'] ?? '', $ids, true)));
        waSaveJsonFile(PCG_WA_OUTBOX_FILE, $outbox);
        echo json_encode(['ok' => true, 'remaining' => count($outbox)]);
        exit;
    }

    if ($action === 'incoming') {
        $from = (string)($input['from'] ?? '');
        $pushName = (string)($input['pushName'] ?? '');
        $text = trim((string)($input['text'] ?? ''));
        $isFromMe = !empty($input['isFromMe']);
        $chatKey = waFormatDigits($from);

        // Si tú respondiste manualmente desde el celular en WhatsApp Business, silenciar el bot en ese chat
        if ($isFromMe && $chatKey !== '') {
            $muteMins = max(10, (int)($cfg['autoSilencioHumanoMinutos'] ?? 60));
            $state['mutedChats'][$chatKey] = time() + ($muteMins * 60);
            waSaveJsonFile(PCG_WA_STATE_FILE, $state);
            echo json_encode(['ok' => true, 'reply' => null, 'reason' => 'human_replied_muted']);
            exit;
        }

        if (empty($cfg['botActivo']) || $text === '' || $from === '') {
            echo json_encode(['ok' => true, 'reply' => null]);
            exit;
        }

        $db = waLoadDbState();
        $admin = waFindAdminByPhone($cfg, $from);
        $reply = null;

        if ($admin && !empty($cfg['modoAdmin'])) {
            $reply = waHandleAdminCommand($text, $admin, $db);
        } elseif (!empty($cfg['modoClientes'])) {
            $reply = waHandleClientMessage($from, $pushName, $text, $cfg, $db, $state);
        }

        waSaveJsonFile(PCG_WA_STATE_FILE, $state);
        echo json_encode(['ok' => true, 'reply' => $reply], JSON_UNESCAPED_UNICODE);
        exit;
    }
}

http_response_code(405);
echo json_encode(['ok' => false, 'error' => 'Método no soportado']);

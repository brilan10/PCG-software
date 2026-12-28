<?php
/**
 * PCG SPA - EMMA · Coordinadora de Avisos de OTs, Horarios y Puente con Luna (WhatsApp / Telegram)
 *
 * Qué hace:
 * 1) Lee MySQL en vivo: OTs nuevas/activas asignadas (ej. a Brilan), citas de hoy/mañana con hora,
 *    OTs recién pasadas a LISTO y tickets abiertos.
 * 2) Encola el resumen ejecutivo en whatsapp_outbox.json (Bot WhatsApp PCG / Lenovo Tiny) para avisar a Brilan
 *    las OTs pendientes y la hora de lo que hay que hacer.
 * 3) Detecta OTs nuevas en estado LISTO (sin repetir, usando backend/config/emma_state.json) y genera
 *    la orden/aviso para LUNA (Atención al Cliente) para notificar al cliente por WhatsApp.
 *
 * Uso:
 * - Web (/app/vanta): POST { action: "send_digest", phone?: "+569...", sendTelegram?: false, notifyReadyClients?: false }
 * - Cron cPanel / n8n: GET ?mode=cron&token=TU_IA_TOKEN  (ej. todos los días 08:30 y 14:30)
 */

declare(strict_types=1);

date_default_timezone_set('America/Santiago');

require_once __DIR__ . '/../config/cors.php';
require_once __DIR__ . '/../config/db.php';

if (!defined('PCG_VANTA_LIB_ONLY')) {
    define('PCG_VANTA_LIB_ONLY', true);
}
require_once __DIR__ . '/vanta_office.php';

const PCG_EMMA_STATE_FILE = __DIR__ . '/../config/emma_state.json';

function emmaLoadState(): array
{
    if (!is_file(PCG_EMMA_STATE_FILE)) {
        return ['notifiedReadyOts' => [], 'lastDigestAt' => 0];
    }
    $d = json_decode((string)@file_get_contents(PCG_EMMA_STATE_FILE), true);
    return is_array($d) ? array_merge(['notifiedReadyOts' => [], 'lastDigestAt' => 0], $d) : ['notifiedReadyOts' => [], 'lastDigestAt' => 0];
}

function emmaSaveState(array $s): void
{
    @file_put_contents(PCG_EMMA_STATE_FILE, json_encode($s, JSON_PRETTY_PRINT | JSON_UNESCAPED_UNICODE));
}

function emmaGetAdminPhone(): string
{
    $waFile = __DIR__ . '/../config/whatsapp_config.json';
    if (is_file($waFile)) {
        $cfg = json_decode((string)@file_get_contents($waFile), true);
        if (is_array($cfg) && !empty($cfg['autorizados'])) {
            foreach ($cfg['autorizados'] as $a) {
                if (!empty($a['activo']) && !empty($a['telefono'])) {
                    return (string)$a['telefono'];
                }
            }
        }
    }
    return '+56972173317';
}

function emmaBuildDigest(PDO $pdo, array &$state): array
{
    $hoy = date('Y-m-d');
    $manana = date('Y-m-d', strtotime('+1 day'));

    $cols = $pdo->query("SHOW COLUMNS FROM ots")->fetchAll(PDO::FETCH_COLUMN);
    $hasHora = in_array('hora_cita', $cols, true);
    $hasMod = in_array('modalidad_atencion', $cols, true);

    $usuariosMap = [];
    foreach ($pdo->query("SELECT id, nombre, telefono FROM usuarios")->fetchAll() as $u) {
        $usuariosMap[(int)$u['id']] = $u;
    }

    $select = "id, codigo, titulo, estado, prioridad, tecnico_id, usuario_id, inicio, fin, creado"
        . ($hasHora ? ", hora_cita" : "")
        . ($hasMod ? ", modalidad_atencion" : "");

    $activas = $pdo->query("SELECT {$select} FROM ots WHERE estado NOT IN ('ENTREGADO','CANCELADA') ORDER BY inicio ASC, id DESC")->fetchAll();
    $ticketsAbiertos = (int)$pdo->query("SELECT COUNT(*) FROM tickets WHERE estado NOT IN ('CERRADO','RECHAZADO','ACEPTADO')")->fetchColumn();

    $porTecnico = [];
    $agendaHoy = [];
    $agendaManana = [];
    $recienListas = [];

    foreach ($activas as $ot) {
        $tid = (int)($ot['tecnico_id'] ?? 1);
        $tName = (string)($usuariosMap[$tid]['nombre'] ?? 'Brilan Bugueño');
        $porTecnico[$tName] = ($porTecnico[$tName] ?? 0) + 1;

        $ini = substr((string)($ot['inicio'] ?? ''), 0, 10);
        $hora = $hasHora && !empty($ot['hora_cita']) ? (string)$ot['hora_cita'] : 'Sin hora';
        $mod = $hasMod && !empty($ot['modalidad_atencion']) ? (string)$ot['modalidad_atencion'] : '';

        if ($ini === $hoy) {
            $agendaHoy[] = [
                'codigo' => $ot['codigo'],
                'titulo' => $ot['titulo'],
                'hora' => $hora,
                'modalidad' => $mod,
                'tecnico' => $tName,
                'estado' => $ot['estado'],
            ];
        } elseif ($ini === $manana) {
            $agendaManana[] = [
                'codigo' => $ot['codigo'],
                'titulo' => $ot['titulo'],
                'hora' => $hora,
                'tecnico' => $tName,
            ];
        }

        if (strtoupper((string)$ot['estado']) === 'LISTO') {
            $otId = (int)$ot['id'];
            if (!in_array($otId, $state['notifiedReadyOts'], true)) {
                $uid = (int)($ot['usuario_id'] ?? 0);
                $cli = $usuariosMap[$uid] ?? null;
                $recienListas[] = [
                    'id' => $otId,
                    'codigo' => $ot['codigo'],
                    'titulo' => $ot['titulo'],
                    'clienteNombre' => $cli ? (string)$cli['nombre'] : 'Cliente',
                    'clienteTelefono' => $cli ? (string)($cli['telefono'] ?? '') : '',
                ];
            }
        }
    }

    // Construir mensaje claro de EMMA para Brilan / equipo por WhatsApp
    $lines = [];
    $lines[] = "🗓️ *EMMA · Resumen de Agenda y OTs (PCG SpA)*";
    $lines[] = "📅 " . date('d/m/Y H:i') . " hrs\n";
    $lines[] = "📋 *OTs activas totales:* " . count($activas) . " · *Tickets abiertos:* {$ticketsAbiertos}";

    if (!empty($porTecnico)) {
        $lines[] = "\n👨‍🔧 *Carga por técnico:*";
        foreach ($porTecnico as $nombre => $cnt) {
            $lines[] = "• {$nombre}: *{$cnt} OT(s)*";
        }
    }

    if (!empty($agendaHoy)) {
        $lines[] = "\n⏰ *Agenda de HOY ({$hoy}):*";
        foreach (array_slice($agendaHoy, 0, 8) as $a) {
            $extra = $a['modalidad'] !== '' ? " ({$a['modalidad']})" : '';
            $lines[] = "• *{$a['hora']}* · {$a['codigo']} — {$a['titulo']}{$extra} [{$a['tecnico']}]";
        }
    } else {
        $lines[] = "\n⏰ *Agenda de HOY:* Sin citas con fecha de hoy.";
    }

    if (!empty($agendaManana)) {
        $lines[] = "\n📆 *Mañana ({$manana}):*";
        foreach (array_slice($agendaManana, 0, 5) as $a) {
            $lines[] = "• *{$a['hora']}* · {$a['codigo']} — {$a['titulo']} [{$a['tecnico']}]";
        }
    }

    if (!empty($recienListas)) {
        $lines[] = "\n💬 *Aviso para LUNA (OTs listas para avisar a cliente):*";
        foreach ($recienListas as $r) {
            $lines[] = "• {$r['codigo']} ({$r['clienteNombre']}) — {$r['titulo']}";
        }
    }

    $lines[] = "\n🔗 Panel: https://pcginformatica.cl/app/ot";

    return [
        'totalActivas' => count($activas),
        'ticketsAbiertos' => $ticketsAbiertos,
        'porTecnico' => $porTecnico,
        'agendaHoy' => $agendaHoy,
        'agendaManana' => $agendaManana,
        'recienListas' => $recienListas,
        'message' => implode("\n", $lines),
    ];
}

try {
    $pdo = DB::connect();
    $state = emmaLoadState();
    $method = $_SERVER['REQUEST_METHOD'];

    if ($method === 'GET' && ($_GET['mode'] ?? '') !== 'cron') {
        $digest = emmaBuildDigest($pdo, $state);
        echo json_encode([
            'ok' => true,
            'defaultPhone' => emmaGetAdminPhone(),
            'lastDigestAt' => $state['lastDigestAt'],
            'digest' => $digest,
        ], JSON_UNESCAPED_UNICODE);
        exit;
    }

    $input = $method === 'POST' ? (json_decode((string)file_get_contents('php://input'), true) ?: []) : [];
    $phone = trim((string)($input['phone'] ?? emmaGetAdminPhone()));
    $sendTelegram = !empty($input['sendTelegram']);
    $notifyReadyClients = !empty($input['notifyReadyClients']);

    $digest = emmaBuildDigest($pdo, $state);
    $waRes = vantaDispatchWhatsApp($phone, $digest['message']);
    $tgRes = $sendTelegram ? vantaDispatchTelegram($digest['message']) : null;

    // Si se solicita, Luna también encola aviso automático al WhatsApp de clientes cuya OT pasó a LISTO
    $lunaDispatches = [];
    if ($notifyReadyClients && !empty($digest['recienListas'])) {
        foreach ($digest['recienListas'] as $r) {
            if (!empty($r['clienteTelefono'])) {
                $txtCli = "👋 ¡Hola {$r['clienteNombre']}! Soy *Luna* de *PCG SpA*.\n\n"
                    . "Te cuento que tu Orden de Trabajo *{$r['codigo']}* ({$r['titulo']}) ya está *LISTA* ✅.\n\n"
                    . "Puedes pasar a retirar en *Calama 1980, Copiapó* (Lun–Vie 09:30–19:00 · Sáb 10:00–14:00) o responder aquí para coordinar entrega.\n"
                    . "Recuerda que cuenta con *garantía técnica escrita de 30 días*.";
                $lunaDispatches[] = [
                    'codigo' => $r['codigo'],
                    'result' => vantaDispatchWhatsApp($r['clienteTelefono'], $txtCli),
                ];
                $state['notifiedReadyOts'][] = (int)$r['id'];
            }
        }
    }

    $state['lastDigestAt'] = time();
    emmaSaveState($state);

    echo json_encode([
        'ok' => true,
        'whatsapp' => $waRes,
        'telegram' => $tgRes,
        'lunaClientNotices' => $lunaDispatches,
        'digest' => $digest,
    ], JSON_UNESCAPED_UNICODE);
} catch (Throwable $e) {
    jsonError('Error en Emma Notificador: ' . $e->getMessage(), 500);
}

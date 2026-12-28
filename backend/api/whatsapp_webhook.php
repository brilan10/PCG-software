<?php
/**
 * PCG SPA - Bot de WhatsApp Business "Fernanda Saúl" (Conector Lenovo Tiny + MySQL)
 *
 * Funcionalidades:
 * - Saludo dinámico según hora de Chile (Buenos días / Buenas tardes / Buenas noches) como Fernanda Saúl.
 * - Verificación de cliente por teléfono o por Nombre y Ambos Apellidos con búsqueda tolerante
 *   a mayúsculas, tildes y 1-2 errores tipográficos (Levenshtein + tokens).
 * - Modo Clientes (MySQL real): consulta estado de OTs/Equipos, crea Tickets reales en `tickets`,
 *   informa servicios/horarios y deriva a atención humana (Brilan / Javier) con auto-silencio.
 * - Modo Admin (MySQL real): consulta Caja, OTs activas, Programas Preventivos, busca equipos/OTs
 *   y permite registrar Ingresos, Gastos y Órdenes de Trabajo (OT) mediante opciones paso a paso.
 */

declare(strict_types=1);

date_default_timezone_set('America/Santiago');

require_once __DIR__ . '/../config/cors.php';
require_once __DIR__ . '/../config/db.php';

const PCG_WA_CONFIG_FILE = __DIR__ . '/../config/whatsapp_config.json';
const PCG_WA_STATE_FILE  = __DIR__ . '/../config/whatsapp_state.json';
const PCG_WA_OUTBOX_FILE = __DIR__ . '/../config/whatsapp_outbox.json';

function waGetConfig(): array
{
    $defaults = [
        'botActivo' => true,
        'botNombre' => 'Luna',
        'apiKey' => 'pcg_wa_tiny_2026_secret_9842',
        'modoClientes' => true,
        'modoAdmin' => true,
        'autoSilencioHumanoMinutos' => 60,
        'cooldownBienvenidaMinutos' => 180,
        'horarioTexto' => 'Lunes a Viernes 09:30 a 19:00 hrs · Sábados 10:00 a 14:00 hrs',
        'direccionTexto' => 'Copiapó, Región de Atacama · Atención presencial y remota',
        'mensajeBienvenida' => "Soy *Luna*, Encargada de Atención al Cliente de *PCG SPA Informática & Desarrollo*.\n¿En qué te puedo ayudar hoy?\n\nPuedes escribirme tu consulta directo o responder con un número:\n*1.* 🔍 Consultar estado de mi equipo u OT\n*2.* 🛠️ Solicitar Soporte / Crear Ticket\n*3.* 💻 Servicios TI, Diseño y Páginas Web\n*4.* 📍 Horarios y contacto\n*5.* 👨‍🔧 Hablar con Brilan / Javier (atención humana)",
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

function waGreetingByHour(): string
{
    $h = (int)date('G');
    if ($h >= 5 && $h < 12) {
        return '¡Buenos días! ☀️';
    }
    if ($h >= 12 && $h < 20) {
        return '¡Buenas tardes! 🌤️';
    }
    return '¡Buenas noches! 🌙';
}

function waNormalizePhone(string $raw): string
{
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

function waParseMonto(string $raw): int
{
    $digits = preg_replace('/[^\d]/', '', $raw) ?? '';
    return $digits === '' ? 0 : (int)$digits;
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

function waEnqueueStatus(string $mediaType, string $mediaUrl, string $caption = '', string $source = 'n8n_reels'): array
{
    $outbox = waLoadJsonFile(PCG_WA_OUTBOX_FILE, []);
    $item = [
        'id' => 'wast_' . bin2hex(random_bytes(5)),
        'type' => $mediaType === 'image' ? 'status_image' : 'status_video',
        'mediaUrl' => trim($mediaUrl),
        'caption' => mb_substr(trim($caption), 0, 700, 'UTF-8'),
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
        'CANCELADA' => '❌ Cancelado',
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

/**
 * Busca un cliente en `usuarios` tolerando mayúsculas, tildes y 1-2 errores tipográficos.
 */
function waFindClientFuzzy(PDO $pdo, string $inputName, ?string $phoneRaw = null): ?array
{
    try {
        $rows = $pdo->query(
            "SELECT u.id, u.nombre, u.email, u.telefono, u.rol, u.empresa_id, e.razon_social
             FROM usuarios u
             LEFT JOIN empresas e ON e.id = u.empresa_id
             WHERE u.rol IN ('CLIENTE_PERSONA', 'CLIENTE_EMPRESA')"
        )->fetchAll(PDO::FETCH_ASSOC);
    } catch (Throwable $e) {
        return null;
    }

    // 1. Coincidencia directa por teléfono si se proporcionó
    if ($phoneRaw !== null) {
        $phoneNorm = waNormalizePhone($phoneRaw);
        if ($phoneNorm !== '') {
            foreach ($rows as $r) {
                $dbPhone = waNormalizePhone((string)($r['telefono'] ?? ''));
                if ($dbPhone !== '' && $dbPhone === $phoneNorm) {
                    return $r;
                }
            }
        }
    }

    $normIn = waNormalizeText($inputName);
    if (strlen($normIn) < 3) {
        return null;
    }
    $inTokens = array_values(array_filter(explode(' ', $normIn), fn($t) => strlen($t) >= 2));

    $best = null;
    $bestScore = 0;

    foreach ($rows as $r) {
        $normDb = waNormalizeText((string)($r['nombre'] ?? ''));
        if ($normDb === '') {
            continue;
        }

        // Coincidencia exacta normalizada
        if ($normIn === $normDb) {
            return $r;
        }

        // Levenshtein sobre nombre completo (tolera hasta 2 errores tipográficos)
        $distFull = levenshtein($normIn, $normDb);
        if ($distFull <= 2 && strlen($normDb) >= 6) {
            $score = 95 - ($distFull * 5);
            if ($score > $bestScore) {
                $bestScore = $score;
                $best = $r;
            }
            continue;
        }

        // Coincidencia palabra por palabra (ej: "jaime bugueno" vs "Jaime Bugueño Flores")
        $dbTokens = array_values(array_filter(explode(' ', $normDb), fn($t) => strlen($t) >= 2));
        if (empty($inTokens) || empty($dbTokens)) {
            continue;
        }

        $matchedTokens = 0;
        $totalPenalty = 0;
        foreach ($inTokens as $it) {
            $tokenMatched = false;
            $minD = 99;
            foreach ($dbTokens as $dt) {
                if ($it === $dt) {
                    $tokenMatched = true;
                    $minD = 0;
                    break;
                }
                $maxAllowed = strlen($dt) >= 6 ? 2 : 1;
                $d = levenshtein($it, $dt);
                if ($d <= $maxAllowed && $d < $minD) {
                    $tokenMatched = true;
                    $minD = $d;
                }
            }
            if ($tokenMatched) {
                $matchedTokens++;
                $totalPenalty += $minD;
            }
        }

        // Exigir al menos 2 palabras coincidentes (nombre + apellido) o 100% si el nombre en BD tiene 1 palabra
        $required = count($inTokens) >= 2 ? 2 : 1;
        if ($matchedTokens >= $required && $matchedTokens === count($inTokens)) {
            $score = 85 - ($totalPenalty * 4);
            if ($score > $bestScore) {
                $bestScore = $score;
                $best = $r;
            }
        }
    }

    return $bestScore >= 70 ? $best : null;
}

function waResolveOrCreateClientUser(PDO $pdo, string $nombreCliente, string $telefonoRaw = '', ?string $emailReal = null): int
{
    $cleanName = trim($nombreCliente);
    if ($cleanName === '' || waNormalizeText($cleanName) === 'cliente particular') {
        $cleanName = 'Cliente Particular';
    }

    $matched = waFindClientFuzzy($pdo, $cleanName, $telefonoRaw !== '' ? $telefonoRaw : null);
    if ($matched) {
        $uid = (int)$matched['id'];
        waUpdateClientContact($pdo, $uid, $emailReal, $telefonoRaw);
        return $uid;
    }

    $normTarget = waNormalizeText($cleanName);
    $slug = preg_replace('/[^a-z0-9]+/', '.', $normTarget) ?? 'cliente';
    $slug = trim($slug, '.') ?: 'cliente';
    $nextId = ((int)$pdo->query("SELECT COALESCE(MAX(id), 0) FROM usuarios")->fetchColumn()) + 1;
    $email = ($emailReal !== null && filter_var($emailReal, FILTER_VALIDATE_EMAIL))
        ? strtolower(trim($emailReal))
        : "{$slug}.{$nextId}@cliente.pcg.cl";
    $telFmt = $telefonoRaw !== '' ? ('+' . waFormatDigits($telefonoRaw)) : null;

    try {
        $stmt = $pdo->prepare(
            "INSERT INTO usuarios (id, nombre, email, password, rol, rol_etiqueta, telefono, color, activo)
             VALUES (:id, :nombre, :email, :pass, 'CLIENTE_PERSONA', '👤 Cliente Particular (B2C)', :tel, '#10b981', 1)"
        );
        $stmt->execute([
            ':id' => $nextId,
            ':nombre' => $cleanName,
            ':email' => $email,
            ':pass' => password_hash('pcg123', PASSWORD_BCRYPT),
            ':tel' => $telFmt,
        ]);
        return $nextId;
    } catch (Throwable $e) {
        return 1;
    }
}

function waUpdateClientContact(PDO $pdo, int $userId, ?string $emailReal, string $telefonoRaw = ''): void
{
    if ($userId <= 0) {
        return;
    }
    $sets = [];
    $params = [':id' => $userId];

    if ($emailReal !== null && filter_var($emailReal, FILTER_VALIDATE_EMAIL)) {
        $sets[] = 'email = :email';
        $params[':email'] = strtolower(trim($emailReal));
    }
    $digits = waFormatDigits($telefonoRaw);
    if ($digits !== '' && strlen($digits) >= 8) {
        $sets[] = 'telefono = :tel';
        $params[':tel'] = '+' . $digits;
    }

    if (!empty($sets)) {
        try {
            $sql = 'UPDATE usuarios SET ' . implode(', ', $sets) . ' WHERE id = :id';
            $pdo->prepare($sql)->execute($params);
        } catch (Throwable $e) {
            // Ignorar si hay restricción única de correo duplicado
        }
    }
}

function waInsertMovimiento(PDO $pdo, array $data, int $tecnicoId, string $autorNombre, ?int $otId = null): int
{
    $nextId = ((int)$pdo->query("SELECT COALESCE(MAX(id), 0) FROM movimientos")->fetchColumn()) + 1;
    $cols = $pdo->query("SHOW COLUMNS FROM movimientos")->fetchAll(PDO::FETCH_COLUMN);

    $row = [
        'id' => $nextId,
        'fecha' => date('Y-m-d'),
        'tipo' => $data['tipo'], // INGRESO | EGRESO
        'rubro' => $data['tipo'] === 'INGRESO' ? 'SERVICIO_TECNICO' : 'OPERACION_TALLER',
        'categoria' => $data['tipo'] === 'INGRESO' ? 'Ingreso Bot WhatsApp' : 'Gasto Bot WhatsApp',
        'concepto' => $data['concepto'],
        'contraparte' => $data['contraparte'] ?: 'Cliente Particular',
        'monto' => (int)$data['monto'],
        'metodo' => $data['metodo'] ?: 'TRANSFERENCIA',
        'conciliado_banco' => 1,
    ];
    if ($otId !== null && in_array('ot_id', $cols, true)) {
        $row['ot_id'] = $otId;
    }
    if (in_array('tecnico_id', $cols, true)) {
        $row['tecnico_id'] = $tecnicoId;
    }
    if (in_array('notas', $cols, true)) {
        $row['notas'] = "Registrado vía Bot WhatsApp (Fernanda Saúl) por {$autorNombre}";
    }

    $fields = array_keys($row);
    $placeholders = array_map(fn($f) => ':' . $f, $fields);
    $sql = 'INSERT INTO movimientos (' . implode(', ', $fields) . ') VALUES (' . implode(', ', $placeholders) . ')';
    $params = [];
    foreach ($row as $k => $v) {
        $params[':' . $k] = $v;
    }
    $pdo->prepare($sql)->execute($params);
    return $nextId;
}

function waInsertOt(PDO $pdo, array $data, int $tecnicoId, string $autorNombre): array
{
    $nextId = ((int)$pdo->query("SELECT COALESCE(MAX(id), 0) FROM ots")->fetchColumn()) + 1;
    $cols = $pdo->query("SHOW COLUMNS FROM ots")->fetchAll(PDO::FETCH_COLUMN);
    $codigo = 'PCG-' . date('Y') . '-' . str_pad((string)(8900 + $nextId), 4, '0', STR_PAD_LEFT);
    $hoy = date('Y-m-d');
    $ahora = date('Y-m-d H:i:s');

    $clienteNombre = trim((string)($data['cliente'] ?? 'Cliente Particular'));
    $matched = $clienteNombre !== '' && waNormalizeText($clienteNombre) !== 'cliente particular'
        ? waFindClientFuzzy($pdo, $clienteNombre)
        : null;
    $empresaId = $matched && !empty($matched['empresa_id']) ? (int)$matched['empresa_id'] : null;
    $ownerUserId = $matched ? (int)$matched['id'] : waResolveOrCreateClientUser($pdo, $clienteNombre);

    $historial = [
        [
            'fecha' => date('Y-m-d H:i'),
            'estado' => 'RECIBIDO',
            'nota' => "OT creada desde WhatsApp (Fernanda Saúl) por {$autorNombre}",
        ],
    ];

    $row = [
        'id' => $nextId,
        'codigo' => $codigo,
        'origen' => 'WHATSAPP',
        'usuario_id' => $ownerUserId,
        'empresa_id' => $empresaId,
        'titulo' => $data['titulo'],
        'descripcion' => "Cliente: {$clienteNombre}. {$data['titulo']}",
        'tipo' => $data['tipo'] ?? 'MANTENIMIENTO',
        'prioridad' => 'MEDIA',
        'estado' => 'RECIBIDO',
        'tecnico_id' => (int)($data['tecnicoId'] ?? $tecnicoId),
        'inicio' => $hoy,
        'fin' => $hoy,
        'modalidad_atencion' => $data['modalidad'] ?? 'TALLER',
        'equipo_ids' => json_encode([], JSON_UNESCAPED_UNICODE),
        'total' => (int)($data['monto'] ?? 0),
        'estado_pago' => !empty($data['pagado']) ? 'PAGADO' : 'PENDIENTE',
        'historial' => json_encode($historial, JSON_UNESCAPED_UNICODE),
        'comentarios' => json_encode([], JSON_UNESCAPED_UNICODE),
        'creado' => $ahora,
    ];

    $filtered = [];
    foreach ($row as $k => $v) {
        if (in_array($k, $cols, true)) {
            $filtered[$k] = $v;
        }
    }

    $fields = array_keys($filtered);
    $placeholders = array_map(fn($f) => ':' . $f, $fields);
    $sql = 'INSERT INTO ots (' . implode(', ', $fields) . ') VALUES (' . implode(', ', $placeholders) . ')';
    $params = [];
    foreach ($filtered as $k => $v) {
        $params[':' . $k] = $v;
    }
    $pdo->prepare($sql)->execute($params);

    return ['id' => $nextId, 'codigo' => $codigo, 'clienteReal' => $matched['nombre'] ?? $clienteNombre];
}

function waInsertTicket(PDO $pdo, int $usuarioId, ?int $empresaId, string $asunto, string $descripcion, string $clienteNombre): string
{
    $nextId = ((int)$pdo->query("SELECT COALESCE(MAX(id), 0) FROM tickets")->fetchColumn()) + 1;
    $cols = $pdo->query("SHOW COLUMNS FROM tickets")->fetchAll(PDO::FETCH_COLUMN);
    $codigo = 'TK-' . str_pad((string)(1000 + $nextId), 4, '0', STR_PAD_LEFT);
    $ahora = date('Y-m-d H:i:s');

    $mensajes = [
        [
            'autor' => $clienteNombre,
            'rol' => 'CLIENTE',
            'fecha' => date('Y-m-d H:i'),
            'texto' => $descripcion,
        ],
    ];

    $row = [
        'id' => $nextId,
        'codigo' => $codigo,
        'usuario_id' => $usuarioId,
        'empresa_id' => $empresaId,
        'tipo' => 'SOPORTE',
        'asunto' => $asunto,
        'descripcion' => $descripcion,
        'equipo_ids' => json_encode([], JSON_UNESCAPED_UNICODE),
        'cant_equipos' => 1,
        'estado' => 'ABIERTO',
        'modalidad' => 'WHATSAPP',
        'mensajes' => json_encode($mensajes, JSON_UNESCAPED_UNICODE),
        'creado' => $ahora,
    ];

    $filtered = [];
    foreach ($row as $k => $v) {
        if (in_array($k, $cols, true)) {
            $filtered[$k] = $v;
        }
    }

    $fields = array_keys($filtered);
    $placeholders = array_map(fn($f) => ':' . $f, $fields);
    $sql = 'INSERT INTO tickets (' . implode(', ', $fields) . ') VALUES (' . implode(', ', $placeholders) . ')';
    $params = [];
    foreach ($filtered as $k => $v) {
        $params[':' . $k] = $v;
    }
    $pdo->prepare($sql)->execute($params);
    return $codigo;
}

function waAdminMenuText(string $nombre, string $botNombre = 'Fernanda Saúl'): string
{
    $saludo = waGreetingByHour();
    return "{$saludo} *{$nombre}* 👩‍💼\n"
        . "Soy *{$botNombre}*, Asistente Virtual de *PCG SPA* (Modo Admin).\n\n"
        . "Elige una opción respondiendo con el número:\n"
        . "*1.* 📊 Ver Caja y Finanzas de hoy\n"
        . "*2.* 📋 Ver OTs Activas\n"
        . "*3.* 💰 Registrar Ingreso en Finanzas *(guarda en la web)*\n"
        . "*4.* 💸 Registrar Gasto en Finanzas *(guarda en la web)*\n"
        . "*5.* 🛠️ Crear Nueva Orden de Trabajo (OT) *(incluye Trabajo Interno sin cobro)*\n"
        . "*6.* 🔔 Resumen Programas Preventivos\n"
        . "*buscar <texto>* — Buscar OT o equipo (ej: `buscar 8913`)";
}

function waHandleAdminCommand(PDO $pdo, string $chatKey, string $text, array $admin, array $cfg, array &$state): string
{
    $norm = waNormalizeText($text);
    $nombre = (string)($admin['usuarioNombre'] ?? 'Admin');
    $botNombre = trim((string)($cfg['botNombre'] ?? '')) ?: 'Fernanda Saúl';
    $tecnicoId = (int)($admin['usuarioId'] ?? 1);
    $sess = $state['adminSessions'][$chatKey] ?? null;

    if ($norm === '0' || $norm === 'cancelar' || $norm === 'salir') {
        unset($state['adminSessions'][$chatKey]);
        return "❌ Operación cancelada.\n\n" . waAdminMenuText($nombre, $botNombre);
    }

    // Comando Oficina Vanta desde WhatsApp Admin: "vanta bruno ...", "vanta luna ...", "vanta max ..."
    if ($norm === 'vanta' || $norm === '/vanta') {
        return "🏢 *Oficina Vanta · PCG SpA*\n\nEscribe `vanta <agente> <tu pedido>`:\n"
            . "• *bruno* (Director)\n• *sofi* (Textos)\n• *valen* (Reels)\n• *tomi* (Web)\n"
            . "• *luna* (Atención cliente)\n• *nico* (Investigación)\n• *emma* (Agenda)\n• *max* (Números / Caja)\n\n"
            . "_Ejemplo:_ `vanta max cómo va la caja de este mes`";
    }
    if (preg_match('/^\/?vanta\s+([a-z]+)\s+(.+)$/is', trim($text), $vm)) {
        if (!defined('PCG_VANTA_LIB_ONLY')) {
            define('PCG_VANTA_LIB_ONLY', true);
        }
        require_once __DIR__ . '/vanta_office.php';
        $resVanta = vantaRunAgent(strtolower(trim($vm[1])), trim($vm[2]), $pdo);
        if (!empty($resVanta['ok'])) {
            $ag = $resVanta['agent'];
            return "{$ag['emoji']} *{$ag['name']} ({$ag['role']})*\n\n" . mb_substr((string)$resVanta['reply'], 0, 3200, 'UTF-8');
        }
        return "⚠️ Oficina Vanta: " . (string)($resVanta['error'] ?? 'Error al consultar agente.');
    }

    // Flujos paso a paso que ESCRIBEN en MySQL
    if (is_array($sess) && !empty($sess['step'])) {
        $step = $sess['step'];

        // --- FLUJO MOVIMIENTO (INGRESO / EGRESO) ---
        if ($step === 'mov_concepto') {
            $sess['concepto'] = trim($text);
            $sess['step'] = 'mov_monto';
            $state['adminSessions'][$chatKey] = $sess;
            return "💵 ¿Cuál es el *monto* en pesos CLP? (ej: `25000`)";
        }
        if ($step === 'mov_monto') {
            $monto = waParseMonto($text);
            if ($monto <= 0) {
                return "⚠️ Ingresa un monto válido mayor a 0 (ej: `25000`), o *0* para cancelar.";
            }
            $sess['monto'] = $monto;
            $sess['step'] = 'mov_metodo';
            $state['adminSessions'][$chatKey] = $sess;
            return "💳 Elige el método de pago:\n*1.* 🏦 Transferencia\n*2.* 💵 Efectivo\n*3.* 💳 Débito / Crédito";
        }
        if ($step === 'mov_metodo') {
            $metMap = ['1' => 'TRANSFERENCIA', '2' => 'EFECTIVO', '3' => 'TARJETA'];
            $metodo = $metMap[$norm] ?? 'TRANSFERENCIA';
            $movId = waInsertMovimiento($pdo, [
                'tipo' => $sess['tipo'],
                'concepto' => $sess['concepto'],
                'contraparte' => $sess['tipo'] === 'INGRESO' ? 'Cliente WhatsApp' : 'Proveedor / Taller',
                'monto' => $sess['monto'],
                'metodo' => $metodo,
            ], $tecnicoId, $nombre);
            unset($state['adminSessions'][$chatKey]);
            $emoji = $sess['tipo'] === 'INGRESO' ? '🟢 💰' : '🔴 💸';
            $label = $sess['tipo'] === 'INGRESO' ? 'Ingreso' : 'Gasto';
            return "✅ *{$emoji} {$label} guardado en la web (#{$movId})*\n"
                . "• Concepto: *{$sess['concepto']}*\n"
                . "• Monto: *" . waFmtClp((int)$sess['monto']) . "* ({$metodo})\n"
                . "• Responsable: {$nombre}\n\n"
                . "_Responde *menu* para más opciones._";
        }

        // --- FLUJO CREAR OT ---
        if ($step === 'ot_titulo') {
            $sess['titulo'] = trim($text);
            $sess['step'] = 'ot_modalidad';
            $state['adminSessions'][$chatKey] = $sess;
            return "📍 ¿Qué tipo de OT / modalidad es?\n"
                . "*1.* 🔧 En Taller (cliente)\n"
                . "*2.* 🚗 A Domicilio / Remoto (cliente)\n"
                . "*3.* 🏢 Trabajo Interno PCG *(sin cobro · ej: Diseño / Tarjetas / Interno)*";
        }
        if ($step === 'ot_modalidad') {
            if ($norm === '3') {
                $staff = $pdo->query("SELECT id, nombre, rol_etiqueta, cargo FROM usuarios WHERE rol IN ('ADMIN', 'DOC_PROCESS', 'WORKER') AND activo = 1 ORDER BY id ASC")->fetchAll(PDO::FETCH_ASSOC);
                $sess['modalidad'] = 'LABORATORIO';
                $sess['esInterno'] = true;
                $sess['cliente'] = 'PCG SPA (Trabajo Interno · Sin cobro)';
                $sess['monto'] = 0;
                $sess['pagado'] = true;
                $sess['tipo'] = 'DISENO_BRANDING';
                $sess['staffList'] = $staff;
                $sess['step'] = 'ot_interno_staff';
                $state['adminSessions'][$chatKey] = $sess;

                $lines = ["🏢 *Trabajo Interno PCG SPA (Sin cobro · \$0)*\n¿A quién del equipo le asignamos esta OT?"];
                foreach ($staff as $idx => $st) {
                    $n = $idx + 1;
                    $lines[] = "*{$n}.* 👤 {$st['nombre']}";
                }
                return implode("\n", $lines);
            }
            $sess['modalidad'] = $norm === '2' ? 'DOMICILIO' : 'TALLER';
            $sess['step'] = 'ot_cliente';
            $state['adminSessions'][$chatKey] = $sess;
            return "👤 Escribe el *nombre y apellido del cliente* (ej: `Jaime Bugueño`), o escribe *particular* si es genérico:";
        }
        if ($step === 'ot_interno_staff') {
            $staff = is_array($sess['staffList'] ?? null) ? $sess['staffList'] : [];
            $pickIdx = ((int)$norm) - 1;
            $picked = isset($staff[$pickIdx]) ? $staff[$pickIdx] : ($staff[0] ?? ['id' => $tecnicoId, 'nombre' => $nombre]);
            $sess['tecnicoId'] = (int)$picked['id'];
            $sess['titulo'] = '[INTERNO PCG] ' . $sess['titulo'];
            $resOt = waInsertOt($pdo, $sess, $tecnicoId, $nombre);
            unset($state['adminSessions'][$chatKey]);
            return "✅ *🏢 OT Interna PCG creada en la web (Sin cobro)!*\n"
                . "• Código: *{$resOt['codigo']}*\n"
                . "• Trabajo: {$sess['titulo']}\n"
                . "• Asignado a: *{$picked['nombre']}*\n"
                . "• Cobro: *\$0 (Trabajo Interno PCG SPA)*\n\n"
                . "_Responde *menu* para volver._";
        }
        if ($step === 'ot_cliente') {
            $sess['cliente'] = ($norm === 'particular' || $norm === 'omitir') ? 'Cliente Particular' : trim($text);
            $sess['step'] = 'ot_monto';
            $state['adminSessions'][$chatKey] = $sess;
            return "💵 ¿Cuál es el *valor estimado o cobrado* en CLP? (ej: `15000`, o `0` por definir)";
        }
        if ($step === 'ot_monto') {
            $sess['monto'] = waParseMonto($text);
            $sess['step'] = 'ot_finanzas';
            $state['adminSessions'][$chatKey] = $sess;
            return "💼 ¿Cómo deseas guardar esta OT en la web?\n"
                . "*1.* ✅ Solo crear la OT (pago pendiente)\n"
                . "*2.* 💰 Crear OT + Sumar Ingreso a Finanzas (" . waFmtClp((int)$sess['monto']) . ")";
        }
        if ($step === 'ot_finanzas') {
            $sumarFinanzas = $norm === '2' && (int)$sess['monto'] > 0;
            $sess['pagado'] = $sumarFinanzas;
            $resOt = waInsertOt($pdo, $sess, $tecnicoId, $nombre);
            if ($sumarFinanzas) {
                waInsertMovimiento($pdo, [
                    'tipo' => 'INGRESO',
                    'concepto' => "OT {$resOt['codigo']} · {$sess['titulo']}",
                    'contraparte' => $resOt['clienteReal'],
                    'monto' => $sess['monto'],
                    'metodo' => 'TRANSFERENCIA',
                ], $tecnicoId, $nombre, (int)$resOt['id']);
            }
            unset($state['adminSessions'][$chatKey]);
            return "✅ *🛠️ Orden de Trabajo creada en la web!*\n"
                . "• Código: *{$resOt['codigo']}*\n"
                . "• Trabajo: {$sess['titulo']}\n"
                . "• Cliente: *{$resOt['clienteReal']}*\n"
                . "• Modalidad: {$sess['modalidad']}\n"
                . "• Valor: *" . waFmtClp((int)$sess['monto']) . "*\n"
                . ($sumarFinanzas ? "• 🟢 Ingreso sumado automáticamente a Finanzas.\n" : "• ⏳ Pago pendiente.\n")
                . "\n_Responde *menu* para volver._";
        }
    }

    // Comandos directos del Menú Admin
    if ($norm === '1' || str_contains($norm, 'caja') || str_contains($norm, 'finanza')) {
        $ing = (int)$pdo->query("SELECT COALESCE(SUM(monto), 0) FROM movimientos WHERE tipo = 'INGRESO'")->fetchColumn();
        $egr = (int)$pdo->query("SELECT COALESCE(SUM(monto), 0) FROM movimientos WHERE tipo = 'EGRESO'")->fetchColumn();
        $hoy = date('Y-m-d');
        $stHoy = $pdo->prepare("SELECT COALESCE(SUM(CASE WHEN tipo='INGRESO' THEN monto ELSE -monto END), 0) FROM movimientos WHERE fecha = :f");
        $stHoy->execute([':f' => $hoy]);
        $netoHoy = (int)$stHoy->fetchColumn();

        return "📊 *Resumen Caja PCG SPA*\n"
            . "• Saldo neto actual: *" . waFmtClp($ing - $egr) . "*\n"
            . "• Ingresos acumulados: " . waFmtClp($ing) . "\n"
            . "• Gastos acumulados: " . waFmtClp($egr) . "\n"
            . "• Neto de hoy ({$hoy}): *" . waFmtClp($netoHoy) . "*\n\n"
            . "_Responde *menu* para volver o *3* para registrar un ingreso._";
    }

    if ($norm === '2' || $norm === 'ot' || $norm === 'ots') {
        $activas = $pdo->query(
            "SELECT codigo, titulo, estado, total FROM ots WHERE estado NOT IN ('ENTREGADO', 'CANCELADA', 'CANCELADO') ORDER BY id DESC LIMIT 8"
        )->fetchAll(PDO::FETCH_ASSOC);
        if (empty($activas)) {
            return "✅ No hay Órdenes de Trabajo pendientes en este momento.";
        }
        $lines = ["📋 *Últimas Órdenes de Trabajo Activas:*"];
        foreach ($activas as $o) {
            $lines[] = "• *{$o['codigo']}* — {$o['titulo']}\n  " . waEstadoOtLabel((string)$o['estado']) . " · " . waFmtClp((int)($o['total'] ?? 0));
        }
        return implode("\n", $lines);
    }

    if ($norm === '3') {
        $state['adminSessions'][$chatKey] = ['step' => 'mov_concepto', 'tipo' => 'INGRESO'];
        return "💰 *Registrar Ingreso en Finanzas*\nEscribe el *concepto o servicio cobrado* (ej: `Formateo Notebook HP`), o *0* para cancelar:";
    }

    if ($norm === '4') {
        $state['adminSessions'][$chatKey] = ['step' => 'mov_concepto', 'tipo' => 'EGRESO'];
        return "💸 *Registrar Gasto en Finanzas*\nEscribe el *concepto del gasto o compra* (ej: `Pasta térmica Arctic MX-4`), o *0* para cancelar:";
    }

    if ($norm === '5') {
        $state['adminSessions'][$chatKey] = ['step' => 'ot_titulo'];
        return "🛠️ *Crear Nueva Orden de Trabajo (OT)*\nEscribe el *título o trabajo a realizar* (ej: `Cambio de pantalla Notebook Asus`), o *0* para cancelar:";
    }

    if ($norm === '6' || str_contains($norm, 'alerta') || str_contains($norm, 'preventiv')) {
        $empCount = (int)$pdo->query("SELECT COUNT(*) FROM empresas")->fetchColumn();
        $eqCount = (int)$pdo->query("SELECT COUNT(*) FROM equipos")->fetchColumn();
        return "🔔 *Programas Preventivos PCG SPA*\n"
            . "• Empresas B2B registradas: *{$empCount}*\n"
            . "• Equipos totales en parque: *{$eqCount}*\n\n"
            . "Revisa el detalle en: https://pcginformatica.cl/#/app/alertas";
    }

    if (str_starts_with($norm, 'buscar ')) {
        $q = trim((string)preg_replace('/^buscar\s+/', '', $norm));
        if ($q === '') {
            return "Escribe `buscar` seguido del código o nombre. Ej: *buscar 8913* o *buscar CER-001*.";
        }
        $like = '%' . $q . '%';
        $stOt = $pdo->prepare("SELECT codigo, titulo, estado FROM ots WHERE LOWER(codigo) LIKE :q OR LOWER(titulo) LIKE :q ORDER BY id DESC LIMIT 4");
        $stOt->execute([':q' => $like]);
        $ots = $stOt->fetchAll(PDO::FETCH_ASSOC);

        $stEq = $pdo->prepare("SELECT codigo, marca, modelo, area FROM equipos WHERE LOWER(codigo) LIKE :q OR LOWER(marca) LIKE :q OR LOWER(modelo) LIKE :q OR LOWER(area) LIKE :q ORDER BY id DESC LIMIT 4");
        $stEq->execute([':q' => $like]);
        $eqs = $stEq->fetchAll(PDO::FETCH_ASSOC);

        $matches = [];
        foreach ($ots as $o) {
            $matches[] = "🛠️ *{$o['codigo']}* — {$o['titulo']}\n   " . waEstadoOtLabel((string)$o['estado']);
        }
        foreach ($eqs as $eq) {
            $matches[] = "💻 *{$eq['codigo']}* — {$eq['marca']} {$eq['modelo']} ({$eq['area']})";
        }
        if (empty($matches)) {
            return "🔎 No encontré resultados para *{$q}*.";
        }
        return "🔎 *Resultados para \"{$q}\":*\n\n" . implode("\n\n", $matches);
    }

    return waAdminMenuText($nombre, $botNombre);
}

function waClientMenuText(string $clienteNombre = '', string $botNombre = 'Fernanda Saúl'): string
{
    $saludo = waGreetingByHour();
    $intro = $clienteNombre !== ''
        ? "{$saludo} *{$clienteNombre}* 😊\nSoy *{$botNombre}*, Asistente Virtual de *PCG SPA*."
        : "{$saludo} 👋 Soy *{$botNombre}*, Asistente Virtual de *PCG SPA Informática & Desarrollo*.";

    return "{$intro}\n\n"
        . "¿En qué te puedo ayudar hoy? Responde con el número:\n"
        . "*1.* 🔍 Consultar estado de mi equipo u OT\n"
        . "*2.* 🛠️ Solicitar Soporte / Crear Ticket en el sistema\n"
        . "*3.* 💻 Servicios TI, Diseño y Páginas Web\n"
        . "*4.* 📍 Horarios y contacto\n"
        . "*5.* 👨‍🔧 Hablar con Brilan / Javier (atención humana)\n\n"
        . "💡 _Tip: También puedes escribir directamente tu código de OT (ej: 8913) o código de equipo (ej: CER-001)._";
}

function waLookupCode(PDO $pdo, string $text): ?string
{
    $norm = waNormalizeText($text);
    $cleanToken = preg_replace('/\s+/', '', $norm) ?? '';
    if (strlen($cleanToken) < 3 || !preg_match('/\d{2,}/', $cleanToken)) {
        return null;
    }

    // Buscar en OTs
    $ots = $pdo->query("SELECT codigo, titulo, estado, fin, inicio FROM ots ORDER BY id DESC LIMIT 200")->fetchAll(PDO::FETCH_ASSOC);
    foreach ($ots as $o) {
        $codNorm = waNormalizeText((string)($o['codigo'] ?? ''));
        $codCompact = str_replace([' ', '-'], '', $codNorm);
        $tokenCompact = str_replace([' ', '-'], '', $cleanToken);
        if ($codNorm !== '' && ($codCompact === $tokenCompact || str_ends_with($codCompact, $tokenCompact))) {
            $est = waEstadoOtLabel((string)($o['estado'] ?? 'RECIBIDO'));
            $fecha = (string)($o['fin'] ?? $o['inicio'] ?? '');
            return "📋 *Estado de tu Orden de Trabajo*\n"
                . "• Código: *{$o['codigo']}*\n"
                . "• Trabajo: {$o['titulo']}\n"
                . "• Estado actual: *{$est}*\n"
                . ($fecha !== '' ? "• Fecha estimada: {$fecha}\n" : '')
                . "\n¿Necesitas hablar con un técnico? Responde *5*.";
        }
    }

    // Buscar en Equipos
    $eqs = $pdo->query("SELECT codigo, marca, modelo, area, proxima_mantencion FROM equipos ORDER BY id DESC LIMIT 250")->fetchAll(PDO::FETCH_ASSOC);
    foreach ($eqs as $eq) {
        $codNorm = waNormalizeText((string)($eq['codigo'] ?? ''));
        $codCompact = str_replace([' ', '-'], '', $codNorm);
        $tokenCompact = str_replace([' ', '-'], '', $cleanToken);
        if ($codNorm !== '' && $codCompact === $tokenCompact) {
            $prox = (string)($eq['proxima_mantencion'] ?? 'Por definir');
            return "💻 *Ficha de Equipo Registrado*\n"
                . "• Código: *{$eq['codigo']}*\n"
                . "• Equipo: {$eq['marca']} {$eq['modelo']}\n"
                . "• Área / Usuario: " . ($eq['area'] ?: '-') . "\n"
                . "• Próxima mantención preventiva: *{$prox}*\n\n"
                . "Responde *menu* para ver más opciones.";
        }
    }
    return null;
}

function waHandleClientMessage(PDO $pdo, string $from, string $pushName, string $text, array $cfg, array &$state): ?string
{
    $norm = waNormalizeText($text);
    $chatKey = waFormatDigits($from);
    $now = time();
    $botNombre = trim((string)($cfg['botNombre'] ?? '')) ?: 'Luna';
    $botFirst = explode(' ', waNormalizeText($botNombre))[0] ?? 'luna';

    $mutedUntil = (int)($state['mutedChats'][$chatKey] ?? 0);
    if ($mutedUntil > $now) {
        if (in_array($norm, ['menu', 'luna', 'fernanda', 'activar bot', 'bot', $botFirst, waNormalizeText($botNombre)], true)) {
            unset($state['mutedChats'][$chatKey]);
        } else {
            return null;
        }
    }

    $sess = $state['clientSessions'][$chatKey] ?? [];
    if (!is_array($sess)) {
        $sess = [];
    }

    // Cancelar paso activo
    if ($norm === '0' || $norm === 'cancelar') {
        $sess['step'] = null;
        $state['clientSessions'][$chatKey] = $sess;
        return waClientMenuText((string)($sess['clientName'] ?? ''), $botNombre);
    }

    // Paso 1 Ticket: Tipo de equipo o servicio
    if (($sess['step'] ?? '') === 'client_ticket_tipo') {
        $tipos = [
            '1' => 'Notebook / Laptop',
            '2' => 'PC Torre / Escritorio',
            '3' => 'Consola (PS4/PS5/Xbox/Switch)',
            '4' => 'Impresora / Otro equipo',
            '5' => 'Diseño Gráfico / Web / Software',
        ];
        if (!isset($tipos[$norm])) {
            return "⚠️ Por favor responde con un número del *1 al 5*:\n"
                . "*1.* 💻 Notebook / Laptop\n"
                . "*2.* 🖥️ PC Torre / Escritorio\n"
                . "*3.* 🎮 Consola\n"
                . "*4.* 🖨️ Impresora / Otro equipo\n"
                . "*5.* 🌐 Diseño Gráfico / Página Web / Software\n\n"
                . "_O escribe *0* para cancelar._";
        }
        $sess['ticketTipoEquipo'] = $tipos[$norm];
        if ($norm === '5') {
            $sess['ticketModelo'] = 'N/A (Servicio Digital)';
            $sess['step'] = 'client_ticket_desc';
            $state['clientSessions'][$chatKey] = $sess;
            return "🌐 *{$tipos[$norm]}*\n\nCuéntame qué necesitas cotizar o desarrollar (ej: _\"Página web para mi negocio\"_ o _\"Tarjetas de presentación\"_):";
        }
        $sess['step'] = 'client_ticket_modelo';
        $state['clientSessions'][$chatKey] = $sess;
        return "💻 Elegiste: *{$tipos[$norm]}*\n\n¿Cuál es la *marca y modelo* del equipo? (ej: _HP Pavilion 15, PC Gamer Ryzen, PS5_ — o escribe *no sé* si no lo tienes a mano):";
    }

    // Paso 2 Ticket: Marca y modelo
    if (($sess['step'] ?? '') === 'client_ticket_modelo') {
        $sess['ticketModelo'] = trim($text);
        $sess['step'] = 'client_ticket_desc';
        $state['clientSessions'][$chatKey] = $sess;
        return "🔧 Perfecto (*{$sess['ticketTipoEquipo']}* · {$sess['ticketModelo']}).\n\n"
            . "Ahora cuéntame: *¿Qué falla presenta o qué trabajo necesitas realizarle?* (ej: _No enciende, pantalla rota, mantención, formateo_):";
    }

    // Paso 3 Ticket: Descripción de falla -> pedir Gmail/correo
    if (($sess['step'] ?? '') === 'client_ticket_desc') {
        $sess['ticketFalla'] = trim($text);
        $sess['step'] = 'client_ticket_email';
        $state['clientSessions'][$chatKey] = $sess;

        $emailActual = (string)($sess['clientEmail'] ?? '');
        $esPlaceholder = $emailActual === '' || str_ends_with($emailActual, '@cliente.pcg.cl');
        if (!$esPlaceholder) {
            return "📧 Tengo registrado tu correo: *{$emailActual}*.\n"
                . "¿Te enviamos ahí tu cotización y avisos?\n\n"
                . "Responde *1* para confirmar ese correo, o escribe tu *nuevo Gmail / correo* (o *omitir*):";
        }

        return "📧 Para enviarte la *cotización* y avisos de avance, ¿me indicas tu *correo Gmail / electrónico* por favor?\n"
            . "_(Ej: tucorreo@gmail.com — o escribe *omitir* si prefieres solo WhatsApp)_";
    }

    // Paso 4 Ticket: Correo Gmail -> pedir o confirmar número telefónico
    if (($sess['step'] ?? '') === 'client_ticket_email') {
        $rawEmail = trim($text);
        $emailActual = (string)($sess['clientEmail'] ?? '');
        $esPlaceholder = $emailActual === '' || str_ends_with($emailActual, '@cliente.pcg.cl');

        if ($norm === '1' && !$esPlaceholder) {
            $sess['ticketEmail'] = $emailActual;
        } elseif ($norm === 'omitir' || $norm === 'no') {
            $sess['ticketEmail'] = null;
        } else {
            if (!filter_var($rawEmail, FILTER_VALIDATE_EMAIL)) {
                return "⚠️ Ese correo no parece válido. Escríbelo completo (ej: `nombre@gmail.com`), o escribe *omitir* (o *0* para cancelar):";
            }
            $sess['ticketEmail'] = strtolower($rawEmail);
        }

        $sess['step'] = 'client_ticket_phone';
        $state['clientSessions'][$chatKey] = $sess;

        $telDetectado = (string)($sess['clientPhone'] ?? '');
        if ($telDetectado === '' && str_starts_with($chatKey, '569') && strlen($chatKey) === 11) {
            $telDetectado = '+' . $chatKey;
        }
        if ($telDetectado !== '') {
            return "📱 Por último, ¿confirmas tu número de contacto *{$telDetectado}* para este ticket?\n\n"
                . "Responde *1* para confirmar, o escribe *otro número telefónico* (ej: `+56912345678`):";
        }
        return "📱 Por último, ¿me indicas tu *número telefónico de contacto* (ej: `+56912345678`)?";
    }

    // Paso 5 Ticket: Teléfono -> actualizar/guardar cliente en MySQL y crear Ticket
    if (($sess['step'] ?? '') === 'client_ticket_phone') {
        $telDetectado = (string)($sess['clientPhone'] ?? '');
        if ($telDetectado === '' && str_starts_with($chatKey, '569') && strlen($chatKey) === 11) {
            $telDetectado = '+' . $chatKey;
        }
        $telFinal = ($norm === '1' && $telDetectado !== '') ? $telDetectado : trim($text);
        $digitsTel = waFormatDigits($telFinal);
        if (strlen($digitsTel) < 8) {
            return "⚠️ Ingresa un número telefónico válido (ej: `+56912345678`) o responde *1* si quieres confirmar el actual:";
        }
        $telFinalFmt = '+' . $digitsTel;

        $falla = (string)($sess['ticketFalla'] ?? 'Revisión general');
        $tipoEq = (string)($sess['ticketTipoEquipo'] ?? 'Equipo');
        $modeloEq = (string)($sess['ticketModelo'] ?? 'Por revisar');
        $emailFinal = !empty($sess['ticketEmail']) ? (string)$sess['ticketEmail'] : null;

        $nombreCli = (string)($sess['clientName'] ?? ($pushName ?: 'Cliente WhatsApp'));
        if (!empty($sess['clientId'])) {
            $uid = (int)$sess['clientId'];
            waUpdateClientContact($pdo, $uid, $emailFinal, $telFinalFmt);
        } else {
            $uid = waResolveOrCreateClientUser($pdo, $nombreCli, $telFinalFmt, $emailFinal);
        }
        $empId = !empty($sess['empresaId']) ? (int)$sess['empresaId'] : null;

        $emailMostrar = $emailFinal ?: 'No indicado';
        $descCompleta = "Equipo: {$tipoEq} | Marca/Modelo: {$modeloEq} | Falla/Solicitud: {$falla} | Teléfono: {$telFinalFmt} | Correo: {$emailMostrar}";

        $asuntoCorto = mb_strlen($falla, 'UTF-8') > 45 ? mb_substr($falla, 0, 42, 'UTF-8') . '...' : $falla;
        $tkCode = waInsertTicket($pdo, $uid, $empId, "{$tipoEq}: {$asuntoCorto}", $descCompleta, $nombreCli);

        $sess['clientId'] = $uid;
        $sess['clientName'] = $nombreCli;
        if ($emailFinal) {
            $sess['clientEmail'] = $emailFinal;
        }
        $sess['clientPhone'] = $telFinalFmt;
        $sess['step'] = null;
        unset($sess['ticketTipoEquipo'], $sess['ticketModelo'], $sess['ticketFalla'], $sess['ticketEmail']);
        $state['clientSessions'][$chatKey] = $sess;

        // Avisar al admin en la cola de salida
        foreach ($cfg['autorizados'] ?? [] as $auth) {
            if (!empty($auth['activo']) && !empty($auth['telefono'])) {
                $adminTel = (string)$auth['telefono'];
                if (waFormatDigits($adminTel) !== $chatKey) {
                    waEnqueueMessage(
                        $adminTel,
                        "🎫 *Nuevo Ticket creado por WhatsApp ({$tkCode})*\n"
                        . "• Cliente: *{$nombreCli}*\n"
                        . "• Teléfono: {$telFinalFmt}\n"
                        . "• Correo: {$emailMostrar}\n"
                        . "• Equipo: *{$tipoEq}* ({$modeloEq})\n"
                        . "• Falla/Detalle: {$falla}",
                        'new_ticket'
                    );
                }
                break;
            }
        }

        return "✅ *¡Ticket {$tkCode} registrado en nuestro sistema!*\n"
            . "• Cliente: *{$nombreCli}*\n"
            . "• Teléfono: {$telFinalFmt}\n"
            . "• Correo: {$emailMostrar}\n"
            . "• Equipo: *{$tipoEq}* ({$modeloEq})\n"
            . "• Detalle: {$falla}\n\n"
            . "Tus datos quedaron guardados/actualizados en *PCG SPA* para enviarte tu cotización. 🙌\n"
            . "_Responde *menu* si necesitas otra cosa o *5* para hablar directo con un asesor._";
    }

    // Paso: confirmación rápida de cita agendada para mañana (recordatorio 24h)
    $pendingCita = $state['pendingConfirmations'][$chatKey] ?? null;
    if (is_array($pendingCita) && (int)($pendingCita['expiresAt'] ?? 0) > $now) {
        $esConfirma = in_array($norm, ['confirmo', 'confirmado', 'si confirmo', 'si', 'ok', 'dale', 'perfecto', 'listo'], true)
            || str_contains($norm, 'confirmo');
        $esReagenda = str_contains($norm, 'reagend') || str_contains($norm, 'cambiar hora') || str_contains($norm, 'no puedo') || $norm === 'cancelar';

        if ($esConfirma) {
            unset($state['pendingConfirmations'][$chatKey]);
            foreach ($cfg['autorizados'] ?? [] as $auth) {
                if (!empty($auth['activo']) && !empty($auth['telefono']) && waFormatDigits((string)$auth['telefono']) !== $chatKey) {
                    waEnqueueMessage(
                        (string)$auth['telefono'],
                        "✅ *Cita confirmada por WhatsApp*\n"
                        . "• Cliente: *{$pendingCita['clienteNombre']}*\n"
                        . "• OT: *{$pendingCita['codigo']}*\n"
                        . "• Fecha: *{$pendingCita['fecha']}* a las *{$pendingCita['hora']}*\n"
                        . "• Modalidad: {$pendingCita['modalidad']}",
                        'cita_confirmed_admin'
                    );
                    break;
                }
            }
            $pNom = explode(' ', (string)$pendingCita['clienteNombre'])[0] ?: 'Cliente';
            return "✅ ¡Perfecto *{$pNom}*! Tu cita ({$pendingCita['codigo']}) para mañana *{$pendingCita['fecha']}* a las *{$pendingCita['hora']}* ({$pendingCita['modalidad']}) quedó *confirmada*.\n\n¡Nos vemos mañana! 🙌";
        }

        if ($esReagenda) {
            unset($state['pendingConfirmations'][$chatKey]);
            $muteMins = max(10, (int)($cfg['autoSilencioHumanoMinutos'] ?? 60));
            $state['mutedChats'][$chatKey] = $now + ($muteMins * 60);
            foreach ($cfg['autorizados'] ?? [] as $auth) {
                if (!empty($auth['activo']) && !empty($auth['telefono']) && waFormatDigits((string)$auth['telefono']) !== $chatKey) {
                    waEnqueueMessage(
                        (string)$auth['telefono'],
                        "🔄 *Cliente solicita reagendar/cambiar cita de mañana*\n"
                        . "• Cliente: *{$pendingCita['clienteNombre']}* (+{$chatKey})\n"
                        . "• OT: *{$pendingCita['codigo']}* ({$pendingCita['fecha']} · {$pendingCita['hora']})\n"
                        . "• Mensaje: \"{$text}\"",
                        'cita_reschedule_admin'
                    );
                    break;
                }
            }
            return "🔄 ¡Entendido! Ya le avisé a *Brilan / equipo PCG SPA* para coordinar un nuevo horario contigo por este mismo chat. 🙌";
        }
    }

    // Paso: esperando código de OT/equipo
    if (($sess['step'] ?? '') === 'client_wait_code') {
        $foundCode = waLookupCode($pdo, $text);
        if ($foundCode !== null) {
            $sess['step'] = null;
            $state['clientSessions'][$chatKey] = $sess;
            return $foundCode;
        }
    }

    // Opción 5: Hablar con un humano -> silenciar bot y avisar al admin
    if ($norm === '5' || str_contains($norm, 'humano') || str_contains($norm, 'hablar con') || str_contains($norm, 'asesor')) {
        $muteMins = max(10, (int)($cfg['autoSilencioHumanoMinutos'] ?? 60));
        $state['mutedChats'][$chatKey] = $now + ($muteMins * 60);
        $sess['step'] = null;
        $state['clientSessions'][$chatKey] = $sess;

        $nombreCli = (string)($sess['clientName'] ?? ($pushName ?: 'Sin nombre'));
        foreach ($cfg['autorizados'] ?? [] as $auth) {
            if (!empty($auth['activo']) && !empty($auth['telefono'])) {
                $adminTel = (string)$auth['telefono'];
                if (waFormatDigits($adminTel) !== $chatKey) {
                    waEnqueueMessage(
                        $adminTel,
                        "🔔 *Cliente solicita atención humana en WhatsApp*\n"
                        . "• Cliente: *{$nombreCli}*\n"
                        . "• Número: +{$chatKey}\n"
                        . "• {$botNombre} quedó pausado/a {$muteMins} min en ese chat para que respondas directo.",
                        'human_handoff'
                    );
                }
                break;
            }
        }

        return "👨‍🔧 ¡Perfecto! He derivado tu consulta a *Brilan / Javier* del equipo de *PCG SPA*.\n"
            . "Te responderemos personalmente por este mismo chat a la brevedad. 🙌";
    }

    if ($norm === '1') {
        $sess['step'] = 'client_wait_code';
        $state['clientSessions'][$chatKey] = $sess;

        // Si ya identificamos al cliente, mostrar sus últimas OTs automáticamente
        if (!empty($sess['clientId'])) {
            $stOts = $pdo->prepare("SELECT codigo, titulo, estado FROM ots WHERE usuario_id = :uid ORDER BY id DESC LIMIT 3");
            $stOts->execute([':uid' => (int)$sess['clientId']]);
            $misOts = $stOts->fetchAll(PDO::FETCH_ASSOC);
            if (!empty($misOts)) {
                $lines = ["🔍 *Tus últimas Órdenes de Trabajo registradas:*"];
                foreach ($misOts as $o) {
                    $lines[] = "• *{$o['codigo']}* — {$o['titulo']}\n  " . waEstadoOtLabel((string)$o['estado']);
                }
                $lines[] = "\n_También puedes escribir otro código de OT (ej: 8913) o equipo (ej: CER-001)._";
                return implode("\n", $lines);
            }
        }

        return "🔍 *Consultar estado de tu equipo u OT:*\n\n"
            . "Por favor escribe el *código de tu Orden de Trabajo* (ej: `PCG-2026-8913` o `8913`) "
            . "o el *código de tu equipo* (ej: `CER-001`).";
    }

    if ($norm === '2') {
        $sess['step'] = 'client_ticket_tipo';
        $state['clientSessions'][$chatKey] = $sess;
        return "🛠️ *Crear Ticket de Soporte en PCG SPA*\n\n"
            . "Primero dime, ¿qué tipo de equipo o servicio necesitas revisar?\n"
            . "*1.* 💻 Notebook / Laptop\n"
            . "*2.* 🖥️ PC Torre / Escritorio\n"
            . "*3.* 🎮 Consola (PS4, PS5, Xbox, Switch)\n"
            . "*4.* 🖨️ Impresora / Otro equipo\n"
            . "*5.* 🌐 Diseño Gráfico / Página Web / Software\n\n"
            . "_Responde con el número (o *0* para cancelar)._";
    }

    if ($norm === '3') {
        $sess['step'] = null;
        $state['clientSessions'][$chatKey] = $sess;
        return "💻 *Servicios PCG SPA:*\n"
            . "• 🛠️ Reparación y mantención de Notebooks, PC Gamer, Macs y Consolas\n"
            . "• 🏢 Planes preventivos mensuales para Empresas B2B\n"
            . "• 🌐 Desarrollo de Páginas Web, E-Commerce y Software a medida\n"
            . "• 🎨 Diseño gráfico, tarjetas de presentación, logos y papelería (con Javier Vergara)\n\n"
            . "Responde *2* para dejar un Ticket o *5* para hablar con un asesor.";
    }

    if ($norm === '4') {
        $sess['step'] = null;
        $state['clientSessions'][$chatKey] = $sess;
        return "📍 *Contacto y Horarios PCG SPA:*\n"
            . "• Ubicación: " . ($cfg['direccionTexto'] ?? 'Copiapó, Región de Atacama') . "\n"
            . "• Horario: " . ($cfg['horarioTexto'] ?? 'Lun-Vie 09:30 a 19:00') . "\n"
            . "• Web: https://pcginformatica.cl\n"
            . "• Correo: contacto@pcginformatica.cl";
    }

    // Si escribió directamente un código de OT o equipo en cualquier momento
    $codeReply = waLookupCode($pdo, $text);
    if ($codeReply !== null) {
        $sess['step'] = null;
        $state['clientSessions'][$chatKey] = $sess;
        return $codeReply;
    }

    // Paso: esperando Nombre y Ambos Apellidos del cliente para validar cartera (fuzzy)
    if (($sess['step'] ?? '') === 'client_ask_name' && !in_array($norm, ['hola', 'menu', 'ayuda', 'info', 'start'], true)) {
        $matched = waFindClientFuzzy($pdo, $text, $from);
        if ($matched) {
            $sess['clientId'] = (int)$matched['id'];
            $sess['clientName'] = (string)$matched['nombre'];
            $sess['clientEmail'] = (string)($matched['email'] ?? '');
            $sess['clientPhone'] = (string)($matched['telefono'] ?? '');
            $sess['empresaId'] = !empty($matched['empresa_id']) ? (int)$matched['empresa_id'] : null;
            $sess['step'] = null;
            $state['clientSessions'][$chatKey] = $sess;

            $empInfo = !empty($matched['razon_social']) ? " (*{$matched['razon_social']}*)" : '';
            return "¡Qué gusto saludarte nuevamente, *{$matched['nombre']}*{$empInfo}! 😊\n"
                . "Ya verifiqué tu ficha en nuestra cartera de *PCG SPA*.\n\n"
                . "¿En qué te puedo ayudar hoy?\n"
                . "*1.* 🔍 Consultar estado de mi equipo u OT\n"
                . "*2.* 🛠️ Solicitar Soporte / Crear Ticket\n"
                . "*3.* 💻 Servicios TI, Diseño y Páginas Web\n"
                . "*4.* 📍 Horarios y contacto\n"
                . "*5.* 👨‍🔧 Hablar con Brilan / Javier (atención humana)";
        }

        // Si escribió nombre y apellidos pero no estaba en BD
        $cleanDisplay = mb_convert_case(trim($text), MB_CASE_TITLE, 'UTF-8');
        $sess['clientName'] = $cleanDisplay;
        $sess['step'] = null;
        $state['clientSessions'][$chatKey] = $sess;

        return "¡Mucho gusto, *{$cleanDisplay}*! 😊 Te doy la bienvenida a *PCG SPA*.\n"
            . "Aún no figurabas en nuestra cartera digital, pero ya quedaste anotado.\n\n"
            . "¿En qué te puedo ayudar hoy?\n"
            . "*1.* 🔍 Consultar estado de mi equipo u OT\n"
            . "*2.* 🛠️ Solicitar Soporte / Crear Ticket\n"
            . "*3.* 💻 Servicios TI, Diseño y Páginas Web\n"
            . "*4.* 📍 Horarios y contacto\n"
            . "*5.* 👨‍🔧 Hablar con Brilan / Javier (atención humana)";
    }

    // Saludo o menú explícito o primera vez tras cooldown
    $esSaludo = in_array($norm, ['hola', 'holi', 'buenas', 'buenos dias', 'buenas tardes', 'buenas noches', 'menu', 'info', 'ayuda', 'start'], true);
    $lastWelcome = (int)($state['lastWelcome'][$chatKey] ?? 0);
    $cooldownSegs = max(5, (int)($cfg['cooldownBienvenidaMinutos'] ?? 180)) * 60;

    if ($esSaludo || ($now - $lastWelcome) >= $cooldownSegs) {
        $state['lastWelcome'][$chatKey] = $now;

        // Intentar identificar automáticamente por teléfono si aún no está en sesión
        if (empty($sess['clientId'])) {
            $byPhone = waFindClientFuzzy($pdo, '', $from);
            if ($byPhone) {
                $sess['clientId'] = (int)$byPhone['id'];
                $sess['clientName'] = (string)$byPhone['nombre'];
                $sess['clientEmail'] = (string)($byPhone['email'] ?? '');
                $sess['clientPhone'] = (string)($byPhone['telefono'] ?? '');
                $sess['empresaId'] = !empty($byPhone['empresa_id']) ? (int)$byPhone['empresa_id'] : null;
            }
        }

        if (!empty($sess['clientName'])) {
            $sess['step'] = null;
            $state['clientSessions'][$chatKey] = $sess;
            return waClientMenuText((string)$sess['clientName'], $botNombre);
        }

        // Pedir nombre y ambos apellidos primero para validar si es cliente
        $sess['step'] = 'client_ask_name';
        $state['clientSessions'][$chatKey] = $sess;
        $saludo = waGreetingByHour();
        return "{$saludo} 👋\n"
            . "Soy *{$botNombre}*, Encargada de Atención al Cliente de *PCG SPA Informática & Desarrollo*.\n\n"
            . "Para revisar si ya eres parte de nuestra cartera de clientes y atenderte mejor, ¿me indicas tu *nombre y ambos apellidos* por favor?\n"
            . "_(Ejemplo: Jaime Bugueño Rojas)_\n\n"
            . "💡 _También puedes escribirme tu consulta directo o elegir *1*, *2*, *3*, *4* o *5*._";
    }

    // Respuesta inteligente con LUNA (Oficina Vanta: Gemini -> Groq -> OpenRouter, sin exponer datos internos)
    if (mb_strlen(trim($text), 'UTF-8') >= 4 && empty($sess['step'])) {
        if (!defined('PCG_VANTA_LIB_ONLY')) {
            define('PCG_VANTA_LIB_ONLY', true);
        }
        $vantaFile = __DIR__ . '/vanta_office.php';
        if (is_file($vantaFile)) {
            require_once $vantaFile;
            $clienteLabel = !empty($sess['clientName']) ? "Cliente identificado: {$sess['clientName']}." : "Cliente externo sin identificar aún.";
            $lunaPrompt = "MENSAJE DE CLIENTE POR WHATSAPP (responde SOLO versión corta de WhatsApp, máximo 5 líneas, amable y clara en español de Chile, presentándote brevemente si corresponde como {$botNombre} de PCG SpA; NO incluyas etiquetas como 'Tipo de mensaje' ni 'Nota interna', solo el texto listo para enviar al cliente; recuerda que para ver estado de OT puede escribir 1, para crear ticket 2, o 5 para hablar con Brilan/Javier).\n{$clienteLabel}\nMensaje del cliente: " . trim($text);
            // Pasamos $pdo = null para nunca filtrar finanzas ni datos internos a clientes externos
            $resLuna = vantaRunAgent('luna', $lunaPrompt, null);
            if (!empty($resLuna['ok']) && ($resLuna['mode'] ?? '') !== 'fallback' && !empty($resLuna['reply'])) {
                $replyLuna = trim((string)$resLuna['reply']);
                if (preg_match('/\b(reclamo|enojad|molest|demanda|sernac|estafa|urgente)\b/i', $norm)) {
                    $muteMins = max(10, (int)($cfg['autoSilencioHumanoMinutos'] ?? 60));
                    $state['mutedChats'][$chatKey] = $now + ($muteMins * 60);
                    $replyLuna .= "\n\n👨‍🔧 _Derivado con prioridad a Brilan / Javier para atención directa._";
                }
                return $replyLuna;
            }
        }
    }

    return null;
}

function waDispatchAppointmentReminders(PDO $pdo, array $cfg, array &$state, bool $force = false): array
{
    if (empty($cfg['botActivo'])) {
        return ['checked' => false, 'sent' => 0, 'reason' => 'bot_inactive'];
    }

    $now = time();
    $hour = (int)date('G');
    if (!$force && ($hour < 9 || $hour >= 21)) {
        return ['checked' => false, 'sent' => 0, 'reason' => 'outside_hours'];
    }

    $lastCheck = (int)($state['lastReminderCheck'] ?? 0);
    if (!$force && ($now - $lastCheck) < 1800) {
        return ['checked' => false, 'sent' => 0, 'reason' => 'throttled'];
    }

    $state['lastReminderCheck'] = $now;
    $tomorrow = date('Y-m-d', strtotime('+1 day'));
    $tomorrowFmt = date('d/m/Y', strtotime('+1 day'));

    $cols = $pdo->query("SHOW COLUMNS FROM ots")->fetchAll(PDO::FETCH_COLUMN);
    $hasHora = in_array('hora_cita', $cols, true);
    $hasMod = in_array('modalidad_atencion', $cols, true);
    $selectCols = 'id, codigo, titulo, descripcion, estado, inicio, usuario_id, empresa_id'
        . ($hasHora ? ', hora_cita' : '')
        . ($hasMod ? ', modalidad_atencion' : '');

    $st = $pdo->prepare(
        "SELECT {$selectCols} FROM ots WHERE inicio = :tomorrow AND estado NOT IN ('CANCELADA', 'ENTREGADO') ORDER BY id ASC"
    );
    $st->execute([':tomorrow' => $tomorrow]);
    $rows = $st->fetchAll(PDO::FETCH_ASSOC);

    if (!isset($state['remindedOts']) || !is_array($state['remindedOts'])) {
        $state['remindedOts'] = [];
    }
    if (!isset($state['pendingConfirmations']) || !is_array($state['pendingConfirmations'])) {
        $state['pendingConfirmations'] = [];
    }

    $botNombre = (string)($cfg['botNombre'] ?? 'Fernanda Saúl');
    $direccionTaller = (string)($cfg['direccionTexto'] ?? 'Copiapó, Región de Atacama · Taller PCG SPA');
    $sentList = [];

    foreach ($rows as $ot) {
        $otId = (int)$ot['id'];
        $otKey = "ot_{$otId}_{$tomorrow}";
        if (!empty($state['remindedOts'][$otKey])) {
            continue;
        }

        // Buscar teléfono y nombre del cliente
        $clienteNombre = 'Cliente';
        $telefono = '';
        $direccionFallback = '';

        if (!empty($ot['usuario_id'])) {
            $stU = $pdo->prepare("SELECT nombre, telefono FROM usuarios WHERE id = :id LIMIT 1");
            $stU->execute([':id' => (int)$ot['usuario_id']]);
            $u = $stU->fetch(PDO::FETCH_ASSOC);
            if ($u) {
                $clienteNombre = trim((string)($u['nombre'] ?? 'Cliente')) ?: 'Cliente';
                $telefono = trim((string)($u['telefono'] ?? ''));
            }
        }
        if (!empty($ot['empresa_id'])) {
            $stE = $pdo->prepare("SELECT razon_social, telefono, direccion, ciudad FROM empresas WHERE id = :id LIMIT 1");
            $stE->execute([':id' => (int)$ot['empresa_id']]);
            $e = $stE->fetch(PDO::FETCH_ASSOC);
            if ($e) {
                if ($clienteNombre === 'Cliente' && !empty($e['razon_social'])) {
                    $clienteNombre = (string)$e['razon_social'];
                }
                if ($telefono === '' && !empty($e['telefono'])) {
                    $telefono = trim((string)$e['telefono']);
                }
                $direccionFallback = trim(((string)($e['direccion'] ?? '')) . (!empty($e['ciudad']) ? ', ' . $e['ciudad'] : ''), ', ');
            }
        }

        $digits = waFormatDigits($telefono);
        if (strlen($digits) < 9) {
            continue;
        }

        $primerNombre = explode(' ', $clienteNombre)[0] ?: $clienteNombre;
        $codigo = (string)($ot['codigo'] ?? "OT-{$otId}");
        $titulo = (string)($ot['titulo'] ?? 'Servicio técnico');
        $horaCita = trim((string)($ot['hora_cita'] ?? ''));
        $horaTexto = $horaCita !== '' ? "{$horaCita} hrs" : 'horario acordado';
        $modRaw = strtoupper(trim((string)($ot['modalidad_atencion'] ?? 'LABORATORIO')));
        $esDomicilio = str_contains($modRaw, 'DOMICILIO');

        // Intentar extraer dirección desde la descripción si existe
        $dirDomicilio = $direccionFallback;
        $desc = (string)($ot['descripcion'] ?? '');
        if ($esDomicilio && preg_match('/(?:Direcci[oó]n|Retiro[^:]*):\s*([^\n]+)/iu', $desc, $m)) {
            $dirDomicilio = trim($m[1]);
        }

        if ($esDomicilio) {
            $modalidadLabel = 'Retiro / entrega a domicilio';
            $detalleLugar = "🚗 *Modalidad:* Retiro / entrega *a domicilio*\n"
                . ($dirDomicilio !== '' ? "📍 *Dirección:* {$dirDomicilio}\n" : '');
        } else {
            $modalidadLabel = 'Entrega en Taller / Laboratorio PCG';
            $detalleLugar = "🛠️ *Modalidad:* Entrega presencial en *Taller / Laboratorio PCG*\n"
                . "📍 *Ubicación:* {$direccionTaller}\n";
        }

        $msg = "¡Hola *{$primerNombre}*! 👋 Te escribe *{$botNombre}* de *PCG SPA*.\n\n"
            . "Te recordamos tu cita programada para *mañana ({$tomorrowFmt})* a las *{$horaTexto}*:\n"
            . "🔧 *Servicio:* {$titulo} ({$codigo})\n"
            . $detalleLugar . "\n"
            . "Por favor respóndenos *\"CONFIRMO\"* para asegurar tu bloque, o *\"REAGENDAR\"* si necesitas cambiar la hora. ¡Nos vemos mañana! 🙌";

        waEnqueueMessage($digits, $msg, 'cita_reminder_24h');
        $state['remindedOts'][$otKey] = $now;
        $state['pendingConfirmations'][$digits] = [
            'otId' => $otId,
            'codigo' => $codigo,
            'clienteNombre' => $clienteNombre,
            'fecha' => $tomorrowFmt,
            'hora' => $horaTexto,
            'modalidad' => $modalidadLabel,
            'expiresAt' => $now + (36 * 3600),
        ];
        $sentList[] = "• *{$clienteNombre}* ({$codigo}) · {$horaTexto} · {$modalidadLabel}";
    }

    // Limpiar recordatorios antiguos (> 7 días)
    foreach ($state['remindedOts'] as $k => $ts) {
        if ($now - (int)$ts > 7 * 86400) {
            unset($state['remindedOts'][$k]);
        }
    }

    // Avisar al admin en WhatsApp qué confirmaciones se enviaron hoy para mañana
    if (!empty($sentList)) {
        foreach ($cfg['autorizados'] ?? [] as $auth) {
            if (!empty($auth['activo']) && !empty($auth['telefono'])) {
                waEnqueueMessage(
                    (string)$auth['telefono'],
                    "📅 *Recordatorios de citas enviados para mañana ({$tomorrowFmt}):*\n" . implode("\n", $sentList),
                    'cita_reminder_admin_summary'
                );
                break;
            }
        }
    }

    return ['checked' => true, 'sent' => count($sentList), 'date' => $tomorrow];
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

    if ($action === 'clear_muted') {
        $state = waLoadJsonFile(PCG_WA_STATE_FILE, []);
        $state['mutedChats'] = [];
        waSaveJsonFile(PCG_WA_STATE_FILE, $state);
        echo json_encode(['ok' => true, 'mutedCount' => 0]);
        exit;
    }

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

    $headerKey = $_SERVER['HTTP_X_PCG_WA_KEY'] ?? '';
    $bodyKey = (string)($input['apiKey'] ?? '');
    $expectedKey = (string)($cfg['apiKey'] ?? '');
    if ($expectedKey !== '' && $headerKey !== $expectedKey && $bodyKey !== $expectedKey) {
        http_response_code(401);
        echo json_encode(['ok' => false, 'error' => 'API Key inválida para conector WhatsApp.']);
        exit;
    }

    $state = waLoadJsonFile(PCG_WA_STATE_FILE, []);

    if ($action === 'enqueue_status') {
        $mediaUrl = trim((string)($input['mediaUrl'] ?? $input['videoUrl'] ?? ''));
        $mediaType = strtolower(trim((string)($input['mediaType'] ?? 'video')));
        $caption = (string)($input['caption'] ?? '');
        if ($mediaUrl === '' || !preg_match('/^https?:\/\//i', $mediaUrl)) {
            http_response_code(400);
            echo json_encode(['ok' => false, 'error' => 'Falta mediaUrl válida (http/https) para publicar Estado.']);
            exit;
        }
        $item = waEnqueueStatus($mediaType === 'image' ? 'image' : 'video', $mediaUrl, $caption, (string)($input['source'] ?? 'n8n_reels'));
        echo json_encode(['ok' => true, 'queued' => $item], JSON_UNESCAPED_UNICODE);
        exit;
    }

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

    if ($action === 'dispatch_reminders') {
        $pdo = DB::connect();
        $res = waDispatchAppointmentReminders($pdo, $cfg, $state, true);
        waSaveJsonFile(PCG_WA_STATE_FILE, $state);
        echo json_encode(['ok' => true, 'reminders' => $res], JSON_UNESCAPED_UNICODE);
        exit;
    }

    if ($action === 'poll_outbox') {
        try {
            $pdo = DB::connect();
            $rem = waDispatchAppointmentReminders($pdo, $cfg, $state, false);
            if (!empty($rem['checked'])) {
                waSaveJsonFile(PCG_WA_STATE_FILE, $state);
            }
        } catch (Throwable $e) {
            // No bloquear el poll_outbox si falla la consulta
        }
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

        $pdo = DB::connect();
        $admin = waFindAdminByPhone($cfg, $from);
        $reply = null;

        if ($admin && !empty($cfg['modoAdmin'])) {
            $reply = waHandleAdminCommand($pdo, $chatKey, $text, $admin, $cfg, $state);
        } elseif (!empty($cfg['modoClientes'])) {
            $reply = waHandleClientMessage($pdo, $from, $pushName, $text, $cfg, $state);
        }

        waSaveJsonFile(PCG_WA_STATE_FILE, $state);
        echo json_encode(['ok' => true, 'reply' => $reply], JSON_UNESCAPED_UNICODE);
        exit;
    }
}

http_response_code(405);
echo json_encode(['ok' => false, 'error' => 'Método no soportado']);

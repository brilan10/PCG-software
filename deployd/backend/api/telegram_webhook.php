<?php
/**
 * PCG SPA - Bot Interactivo de Telegram + Panel de Administración
 *
 * Funcionalidades con botones interactivos (Inline Keyboard):
 * - 💰 Registrar Ingresos / Servicios en Finanzas
 * - 💸 Registrar Gastos / Compras en Finanzas
 * - 💻 Registrar Equipos nuevos (Consolas, Notebooks, PCs, etc.)
 * - 🛠️ Crear Órdenes de Trabajo (OT) con opción de registrar el ingreso en Finanzas al mismo tiempo
 * - 📋 Ver OTs Activas, 📊 Ver Caja Actual y 🧾 Últimos 5 Movimientos
 * - 🔐 Control de números autorizados y asociación a cuentas PCG desde Admin -> Bot Telegram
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
        'botActivo' => true,
        'defaultTecnicoId' => 1,
        'webhookUrl' => 'https://pcginformatica.cl/backend/api/telegram_webhook.php',
        'autorizados' => [],
    ];
    if (file_exists(PCG_TG_CONFIG_FILE)) {
        $parsed = json_decode((string)@file_get_contents(PCG_TG_CONFIG_FILE), true);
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

function tgSaveConfig(array $cfg): void
{
    @file_put_contents(
        PCG_TG_CONFIG_FILE,
        json_encode($cfg, JSON_PRETTY_PRINT | JSON_UNESCAPED_UNICODE)
    );
}

function tgNormalizePhone(string $raw): string
{
    $digits = preg_replace('/[^\d]/', '', $raw) ?? '';
    if (strlen($digits) >= 9) {
        return substr($digits, -9);
    }
    return $digits;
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
        return json_decode((string)$res, true) ?: ['ok' => false, 'description' => 'Sin respuesta de Telegram'];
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
    return json_decode((string)$res, true) ?: ['ok' => false, 'description' => 'Sin respuesta de Telegram'];
}

function tgSend(string $token, string $chatId, string $text, ?array $inlineKeyboard = null, ?array $replyMarkupOverride = null): void
{
    $params = [
        'chat_id' => $chatId,
        'text' => $text,
        'parse_mode' => 'HTML',
    ];
    if ($replyMarkupOverride !== null) {
        $params['reply_markup'] = $replyMarkupOverride;
    } elseif ($inlineKeyboard !== null) {
        $params['reply_markup'] = ['inline_keyboard' => $inlineKeyboard];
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

function h(string $str): string
{
    return htmlspecialchars($str, ENT_QUOTES, 'UTF-8');
}

function tgNormalizeText(string $str): string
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
    $s = preg_replace('/[^a-z0-9\s]/', ' ', $s) ?? $s;
    return trim(preg_replace('/\s+/', ' ', $s) ?? $s);
}

/**
 * Busca empresas y clientes registrados en MySQL tolerando errores de tipeo
 * (1 o 2 letras equivocadas, faltantes o cambiadas).
 */
function buscarClientesSimilares(PDO $pdo, string $input): array
{
    $needle = tgNormalizeText($input);
    if (strlen($needle) < 2) {
        return [];
    }

    $candidates = [];

    // 1. Empresas registradas
    $emps = $pdo->query("SELECT id, razon_social FROM empresas ORDER BY id ASC")->fetchAll();
    foreach ($emps as $e) {
        $candidates[] = [
            'label' => '🏢 ' . $e['razon_social'],
            'name' => (string)$e['razon_social'],
            'empresaId' => (int)$e['id'],
            'usuarioId' => null,
        ];
    }

    // 2. Solo Usuarios Clientes registrados (nunca sugerir staff/admin como cliente)
    $usrs = $pdo->query("SELECT id, nombre, empresa_id, rol FROM usuarios WHERE activo = 1 AND rol IN ('CLIENTE_PERSONA', 'CLIENTE_EMPRESA') ORDER BY id ASC")->fetchAll();
    foreach ($usrs as $u) {
        $candidates[] = [
            'label' => '👤 ' . $u['nombre'],
            'name' => (string)$u['nombre'],
            'empresaId' => $u['empresa_id'] !== null ? (int)$u['empresa_id'] : null,
            'usuarioId' => (int)$u['id'],
        ];
    }

    $needleWords = explode(' ', $needle);
    $scored = [];

    foreach ($candidates as $c) {
        $hay = tgNormalizeText($c['name']);
        if ($hay === '') {
            continue;
        }

        $score = 0.0;
        if ($hay === $needle) {
            $score = 100.0;
        } elseif (strpos($hay, $needle) !== false || strpos($needle, $hay) !== false) {
            $score = 92.0;
        } else {
            $hayWords = explode(' ', $hay);
            $bestWordScore = 0.0;

            foreach ($needleWords as $nw) {
                if (strlen($nw) < 3) {
                    continue;
                }
                foreach ($hayWords as $hw) {
                    if (strlen($hw) < 3) {
                        continue;
                    }
                    if ($nw === $hw) {
                        $bestWordScore = max($bestWordScore, 90.0);
                    } elseif (strpos($hw, $nw) !== false || strpos($nw, $hw) !== false) {
                        $bestWordScore = max($bestWordScore, 84.0);
                    } else {
                        $lev = levenshtein($nw, $hw);
                        $maxLen = max(strlen($nw), strlen($hw));
                        $sim = (1.0 - ($lev / $maxLen)) * 100.0;
                        if ($lev <= 2 && $sim >= 58.0) {
                            $bestWordScore = max($bestWordScore, $sim);
                        }
                    }
                }
            }

            $pct = 0.0;
            similar_text($needle, $hay, $pct);
            $score = max($bestWordScore, $pct);
        }

        if ($score >= 60.0) {
            $c['score'] = $score;
            $scored[] = $c;
        }
    }

    usort($scored, function ($a, $b) {
        return $b['score'] <=> $a['score'];
    });

    return array_slice($scored, 0, 4);
}

// ============================================================================
// TECLADOS INTERACTIVOS (BOTONES)
// ============================================================================
function tgMainMenuKeyboard(): array
{
    return [
        [
            ['text' => '💰 Ingreso / Servicio', 'callback_data' => 'menu:ingreso'],
            ['text' => '💸 Gasto / Compra', 'callback_data' => 'menu:gasto'],
        ],
        [
            ['text' => '💻 Registrar Equipo', 'callback_data' => 'menu:equipo'],
            ['text' => '🛠️ Nueva Orden (OT)', 'callback_data' => 'menu:ot'],
        ],
        [
            ['text' => '📊 Caja Actual', 'callback_data' => 'menu:caja'],
            ['text' => '📋 OTs Activas', 'callback_data' => 'menu:ots'],
            ['text' => '🧾 Últimos 5', 'callback_data' => 'menu:ultimos'],
        ],
    ];
}

function tgIngresoCategoriesKeyboard(): array
{
    return [
        [['text' => '🎮 Mantención Consola a Domicilio', 'callback_data' => 'cat:INGRESO:INGRESO_OT:Mantención Consola a Domicilio']],
        [['text' => '💻 Mantención PC / Notebook', 'callback_data' => 'cat:INGRESO:INGRESO_OT:Mantención PC / Notebook']],
        [['text' => '🎨 Diseño Logo / Tarjetas / Branding', 'callback_data' => 'cat:INGRESO:INGRESO_OT:Diseño Gráfico / Tarjetas / Branding']],
        [['text' => '🎬 Foto / Video / Redes Sociales', 'callback_data' => 'cat:INGRESO:INGRESO_OT:Edición Foto / Video / Redes Sociales']],
        [['text' => '🛠️ Reparación / Diagnóstico Taller', 'callback_data' => 'cat:INGRESO:INGRESO_OT:Reparación / Diagnóstico Taller']],
        [['text' => '🌐 Desarrollo Web / Software', 'callback_data' => 'cat:INGRESO:INGRESO_OT:Desarrollo Web / Software']],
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

function tgMontoKeyboard(string $tipo, bool $allowZero = false): array
{
    if ($tipo === 'EGRESO') {
        $rows = [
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
        ];
    } else {
        $rows = [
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
        ];
    }
    if ($allowZero) {
        $rows[] = [['text' => '⏭️ Por definir ($0)', 'callback_data' => 'amt:0']];
    }
    $rows[] = [['text' => '❌ Cancelar', 'callback_data' => 'menu:cancel']];
    return $rows;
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

// --- Teclados para EQUIPOS ---
function tgEquipoTipoKeyboard(): array
{
    return [
        [
            ['text' => '🎮 Consola', 'callback_data' => 'eq_tipo:CONSOLA'],
            ['text' => '💻 Notebook', 'callback_data' => 'eq_tipo:NOTEBOOK'],
        ],
        [
            ['text' => '🖥️ PC Escritorio / Gamer', 'callback_data' => 'eq_tipo:PC_ESCRITORIO'],
            ['text' => '🖨️ Impresora', 'callback_data' => 'eq_tipo:IMPRESORA'],
        ],
        [
            ['text' => '📱 Celular / Tablet / Otro', 'callback_data' => 'eq_tipo:OTRO'],
        ],
        [['text' => '⬅️ Volver al menú', 'callback_data' => 'menu:home']],
    ];
}

function tgEquipoMarcaKeyboard(): array
{
    return [
        [
            ['text' => 'Sony / PlayStation', 'callback_data' => 'eq_marca:Sony PlayStation'],
            ['text' => 'Microsoft / Xbox', 'callback_data' => 'eq_marca:Microsoft Xbox'],
        ],
        [
            ['text' => 'Nintendo', 'callback_data' => 'eq_marca:Nintendo'],
            ['text' => 'HP', 'callback_data' => 'eq_marca:HP'],
            ['text' => 'Lenovo', 'callback_data' => 'eq_marca:Lenovo'],
        ],
        [
            ['text' => 'ASUS', 'callback_data' => 'eq_marca:ASUS'],
            ['text' => 'Acer', 'callback_data' => 'eq_marca:Acer'],
            ['text' => 'Apple', 'callback_data' => 'eq_marca:Apple'],
        ],
        [
            ['text' => 'PC Armado / Custom', 'callback_data' => 'eq_marca:PC Custom'],
            ['text' => '✏️ Otra marca', 'callback_data' => 'eq_marca_custom'],
        ],
        [['text' => '❌ Cancelar', 'callback_data' => 'menu:cancel']],
    ];
}

function tgEquipoUbicacionKeyboard(): array
{
    return [
        [['text' => '🔧 En Taller PCG', 'callback_data' => 'eq_ubi:EN_TALLER']],
        [['text' => '🏠 En poder del cliente', 'callback_data' => 'eq_ubi:EN_PODER_CLIENTE']],
        [['text' => '❌ Cancelar', 'callback_data' => 'menu:cancel']],
    ];
}

function tgEquipoConfirmKeyboard(): array
{
    return [
        [['text' => '✅ Confirmar y Guardar Equipo', 'callback_data' => 'eq_confirm:save']],
        [['text' => '❌ Cancelar', 'callback_data' => 'menu:cancel']],
    ];
}

// --- Teclados para ÓRDENES DE TRABAJO (OT) ---
function tgOtTrabajoKeyboard(): array
{
    return [
        [['text' => '🎮 Mantención Consola a Domicilio', 'callback_data' => 'ot_job:MANTENIMIENTO:Mantención Consola a Domicilio']],
        [['text' => '💻 Mantención PC / Notebook', 'callback_data' => 'ot_job:MANTENIMIENTO:Mantención Preventiva PC / Notebook']],
        [['text' => '🎨 Diseño Tarjetas / Logo / Branding', 'callback_data' => 'ot_job:DISENO:Diseño de Tarjetas / Logo / Branding']],
        [['text' => '🎬 Edición Foto / Video / Redes Sociales', 'callback_data' => 'ot_job:DISENO:Edición Foto / Video / Redes Sociales']],
        [['text' => '🔧 Reparación Hardware / Taller', 'callback_data' => 'ot_job:REPARACION:Reparación de Hardware en Taller']],
        [['text' => '⚡ Armado / Upgrade PC Gamer', 'callback_data' => 'ot_job:PROYECTO:Armado / Upgrade PC Gamer']],
        [['text' => '🌐 Desarrollo Web / Software', 'callback_data' => 'ot_job:WEB:Desarrollo Web / Software']],
        [['text' => '✏️ Otro trabajo (escribir)', 'callback_data' => 'ot_job_custom']],
        [['text' => '⬅️ Volver al menú', 'callback_data' => 'menu:home']],
    ];
}

function tgStaffPickerKeyboard(PDO $pdo): array
{
    $rows = $pdo->query("SELECT id, nombre, rol, rol_etiqueta FROM usuarios WHERE activo = 1 AND rol IN ('ADMIN', 'DOC_PROCESS', 'WORKER') ORDER BY id ASC")->fetchAll();
    $kb = [];
    foreach ($rows as $u) {
        $et = !empty($u['rol_etiqueta']) ? ' · ' . $u['rol_etiqueta'] : '';
        $label = mb_substr($u['nombre'] . $et, 0, 48, 'UTF-8');
        $kb[] = [['text' => $label, 'callback_data' => 'ot_resp:' . (int)$u['id']]];
    }
    $kb[] = [['text' => '❌ Cancelar', 'callback_data' => 'menu:cancel']];
    return $kb;
}

function detectarResponsableDiseno(PDO $pdo, string $titulo, int $fallbackId, string $fallbackName): array
{
    $norm = tgNormalizeText($titulo);
    $designKeywords = ['diseno', 'disen', 'logo', 'tarjeta', 'branding', 'flyer', 'afiche', 'video', 'foto', 'redes', 'instagram', 'spot', 'pendon', 'volante'];
    $isDesign = false;
    foreach ($designKeywords as $kw) {
        if (strpos($norm, $kw) !== false) {
            $isDesign = true;
            break;
        }
    }
    if ($isDesign) {
        $stmt = $pdo->query("SELECT id, nombre FROM usuarios WHERE activo = 1 AND (LOWER(nombre) LIKE '%javier%' OR LOWER(especialidad) = 'disenador' OR LOWER(cargo) LIKE '%dise%') ORDER BY id ASC LIMIT 1");
        $row = $stmt ? $stmt->fetch() : false;
        if ($row) {
            return ['id' => (int)$row['id'], 'nombre' => (string)$row['nombre']];
        }
    }
    return ['id' => $fallbackId, 'nombre' => $fallbackName];
}

function tgOtModalidadKeyboard(): array
{
    return [
        [
            ['text' => '🏠 A Domicilio', 'callback_data' => 'ot_mod:DOMICILIO'],
            ['text' => '🔧 En Taller', 'callback_data' => 'ot_mod:TALLER'],
            ['text' => '🌐 Remoto', 'callback_data' => 'ot_mod:REMOTO'],
        ],
        [['text' => '❌ Cancelar', 'callback_data' => 'menu:cancel']],
    ];
}

function tgOtPrioridadKeyboard(): array
{
    return [
        [
            ['text' => '🟢 Baja', 'callback_data' => 'ot_prio:BAJA'],
            ['text' => '🟡 Media', 'callback_data' => 'ot_prio:MEDIA'],
        ],
        [
            ['text' => '🟠 Alta', 'callback_data' => 'ot_prio:ALTA'],
            ['text' => '🔴 Urgente', 'callback_data' => 'ot_prio:URGENTE'],
        ],
        [['text' => '❌ Cancelar', 'callback_data' => 'menu:cancel']],
    ];
}

function tgOtEstadoKeyboard(): array
{
    return [
        [
            ['text' => '📥 Recibido', 'callback_data' => 'ot_est:RECIBIDO'],
            ['text' => '🔍 En Revisión', 'callback_data' => 'ot_est:EN_REVISION'],
        ],
        [
            ['text' => '🛠️ En Reparación', 'callback_data' => 'ot_est:EN_DESARROLLO'],
            ['text' => '✅ Terminada / Entregada', 'callback_data' => 'ot_est:ENTREGADO'],
        ],
        [['text' => '❌ Cancelar', 'callback_data' => 'menu:cancel']],
    ];
}

function tgOtConfirmKeyboard(int $monto): array
{
    $rows = [
        [['text' => '✅ Guardar Orden de Trabajo (OT)', 'callback_data' => 'ot_confirm:only']],
    ];
    if ($monto > 0) {
        $rows[] = [['text' => '💰 Guardar OT + Sumar Ingreso a Finanzas', 'callback_data' => 'ot_confirm:with_finance']];
    }
    $rows[] = [['text' => '👤 Cambiar responsable (Brilan / Javier / ...)', 'callback_data' => 'ot_pick_resp']];
    $rows[] = [['text' => '❌ Cancelar', 'callback_data' => 'menu:cancel']];
    return $rows;
}

// ============================================================================
// OPERACIONES MYSQL (FINANZAS, EQUIPOS, OTs)
// ============================================================================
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

function insertarMovimientoEnBd(PDO $pdo, array $s, int $tecnicoId, string $autorNombre, ?int $otId = null): int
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

    if ($otId !== null && in_array('ot_id', $cols, true)) {
        $data['ot_id'] = $otId;
    }
    if (in_array('tecnico_id', $cols, true)) {
        $data['tecnico_id'] = $tecnicoId;
    }
    if (in_array('notas', $cols, true)) {
        $data['notas'] = "Registrado vía Bot Telegram por {$autorNombre}";
    }

    $fields = array_keys($data);
    $placeholders = array_map(function ($f) { return ':' . $f; }, $fields);
    $sql = 'INSERT INTO movimientos (' . implode(', ', $fields) . ') VALUES (' . implode(', ', $placeholders) . ')';

    $params = [];
    foreach ($data as $k => $v) {
        $params[':' . $k] = $v;
    }
    $pdo->prepare($sql)->execute($params);

    return $nextId;
}

/**
 * Obtiene o crea automáticamente un usuario CLIENTE_PERSONA en MySQL para que
 * la OT y el Equipo muestren el nombre real del cliente (ej. Jaime Bugueño)
 * y nunca el nombre del técnico/admin que la registró.
 */
function resolverOCrearClienteUsuario(PDO $pdo, string $nombreCliente, ?int $empresaId, ?int $clienteUsuarioId, int $fallbackId): int
{
    if ($clienteUsuarioId !== null && $clienteUsuarioId > 0) {
        return $clienteUsuarioId;
    }

    $cleanName = trim($nombreCliente);
    if ($cleanName === '' || strtolower($cleanName) === 'cliente particular') {
        $cleanName = 'Cliente Particular';
    }

    // 1. Si hay empresa asociada, intentar usar su contacto_id si es cliente
    if ($empresaId !== null && $empresaId > 0) {
        $stEmp = $pdo->prepare("SELECT u.id FROM usuarios u WHERE u.empresa_id = :eid AND u.rol IN ('CLIENTE_EMPRESA', 'CLIENTE_PERSONA') ORDER BY u.id ASC LIMIT 1");
        $stEmp->execute([':eid' => $empresaId]);
        $rowEmp = $stEmp->fetch();
        if ($rowEmp) {
            return (int)$rowEmp['id'];
        }
    }

    // 2. Buscar si ya existe un cliente con el mismo nombre normalizado
    $normTarget = tgNormalizeText($cleanName);
    $allClients = $pdo->query("SELECT id, nombre FROM usuarios WHERE rol IN ('CLIENTE_PERSONA', 'CLIENTE_EMPRESA') ORDER BY id ASC")->fetchAll();
    foreach ($allClients as $c) {
        if (tgNormalizeText((string)$c['nombre']) === $normTarget) {
            return (int)$c['id'];
        }
    }

    // 3. Crear automáticamente el cliente en `usuarios` para que aparezca con su nombre real
    $slug = preg_replace('/[^a-z0-9]+/', '.', $normTarget) ?? 'cliente';
    $slug = trim($slug, '.') ?: 'cliente';
    $nextId = ((int)$pdo->query("SELECT COALESCE(MAX(id), 0) FROM usuarios")->fetchColumn()) + 1;
    $email = "{$slug}.{$nextId}@cliente.pcg.cl";
    $rol = ($empresaId !== null && $empresaId > 0) ? 'CLIENTE_EMPRESA' : 'CLIENTE_PERSONA';
    $rolEt = $rol === 'CLIENTE_EMPRESA' ? '🏢 Cliente Empresa (B2B)' : '👤 Cliente Particular (B2C)';

    try {
        $stmt = $pdo->prepare(
            "INSERT INTO usuarios (id, nombre, email, password, rol, rol_etiqueta, empresa_id, color, activo)
             VALUES (:id, :nombre, :email, :pass, :rol, :rol_et, :emp_id, '#10b981', 1)"
        );
        $stmt->execute([
            ':id' => $nextId,
            ':nombre' => $cleanName,
            ':email' => $email,
            ':pass' => password_hash('pcg123', PASSWORD_BCRYPT),
            ':rol' => $rol,
            ':rol_et' => $rolEt,
            ':emp_id' => $empresaId,
        ]);
        return $nextId;
    } catch (Throwable $e) {
        return $fallbackId;
    }
}

function insertarEquipoEnBd(PDO $pdo, array $s, int $usuarioId): array
{
    $nextId = ((int)$pdo->query("SELECT COALESCE(MAX(id), 0) FROM equipos")->fetchColumn()) + 1;
    $cols = $pdo->query("SHOW COLUMNS FROM equipos")->fetchAll(PDO::FETCH_COLUMN);
    $codigo = 'EQ-' . date('Y') . '-' . str_pad((string)$nextId, 3, '0', STR_PAD_LEFT);
    $hoy = date('Y-m-d');
    $prox = date('Y-m-d', strtotime('+6 months'));

    $empresaId = !empty($s['empresaId']) ? (int)$s['empresaId'] : null;
    $clienteUid = !empty($s['clienteUsuarioId']) ? (int)$s['clienteUsuarioId'] : null;
    $ownerUserId = resolverOCrearClienteUsuario($pdo, (string)($s['eqCliente'] ?? 'Cliente Particular'), $empresaId, $clienteUid, $usuarioId);

    $data = [
        'id' => $nextId,
        'usuario_id' => $ownerUserId,
        'empresa_id' => $empresaId,
        'codigo' => $codigo,
        'tipo' => $s['eqTipo'] ?? 'OTRO',
        'marca' => $s['eqMarca'] ?? 'Genérico',
        'modelo' => $s['eqModelo'] ?? 'Sin modelo',
        'area' => $s['eqCliente'] ?: 'Cliente Particular',
        'ubicacion' => $s['eqUbicacion'] ?? 'EN_TALLER',
        'ultima_mantencion' => $hoy,
        'proxima_mantencion' => $prox,
    ];

    $filtered = [];
    foreach ($data as $k => $v) {
        if (in_array($k, $cols, true)) {
            $filtered[$k] = $v;
        }
    }

    $fields = array_keys($filtered);
    $placeholders = array_map(function ($f) { return ':' . $f; }, $fields);
    $sql = 'INSERT INTO equipos (' . implode(', ', $fields) . ') VALUES (' . implode(', ', $placeholders) . ')';

    $params = [];
    foreach ($filtered as $k => $v) {
        $params[':' . $k] = $v;
    }
    $pdo->prepare($sql)->execute($params);

    return ['id' => $nextId, 'codigo' => $codigo];
}

function insertarOtEnBd(PDO $pdo, array $s, int $tecnicoId, string $autorNombre): array
{
    $nextId = ((int)$pdo->query("SELECT COALESCE(MAX(id), 0) FROM ots")->fetchColumn()) + 1;
    $cols = $pdo->query("SHOW COLUMNS FROM ots")->fetchAll(PDO::FETCH_COLUMN);
    $codigo = 'PCG-' . date('Y') . '-' . str_pad((string)(8900 + $nextId), 4, '0', STR_PAD_LEFT);
    $hoy = date('Y-m-d');
    $ahora = date('Y-m-d H:i:s');
    $equipoIds = !empty($s['otEquipoId']) ? [(int)$s['otEquipoId']] : [];

    $historial = [
        [
            'fecha' => date('Y-m-d H:i'),
            'estado' => $s['otEstado'] ?? 'RECIBIDO',
            'nota' => "OT creada desde Bot de Telegram por {$autorNombre}",
        ],
    ];

    $empresaId = !empty($s['empresaId']) ? (int)$s['empresaId'] : null;
    $clienteUid = !empty($s['clienteUsuarioId']) ? (int)$s['clienteUsuarioId'] : null;
    $otOwnerUserId = resolverOCrearClienteUsuario($pdo, (string)($s['otCliente'] ?? 'Cliente Particular'), $empresaId, $clienteUid, $tecnicoId);

    $data = [
        'id' => $nextId,
        'codigo' => $codigo,
        'origen' => 'TELEGRAM',
        'usuario_id' => $otOwnerUserId,
        'empresa_id' => $empresaId,
        'titulo' => $s['otTitulo'] ?? 'Trabajo Técnico PCG',
        'descripcion' => ($s['otCliente'] ? "Cliente: {$s['otCliente']}. " : '') . ($s['otTitulo'] ?? ''),
        'tipo' => $s['otTipo'] ?? 'MANTENIMIENTO',
        'prioridad' => $s['otPrioridad'] ?? 'MEDIA',
        'estado' => $s['otEstado'] ?? 'RECIBIDO',
        'tecnico_id' => $tecnicoId,
        'inicio' => $hoy,
        'fin' => $hoy,
        'modalidad_atencion' => $s['otModalidad'] ?? 'DOMICILIO',
        'equipo_ids' => json_encode($equipoIds, JSON_UNESCAPED_UNICODE),
        'total' => (int)($s['monto'] ?? 0),
        'estado_pago' => !empty($s['pagado']) ? 'PAGADA' : 'PENDIENTE',
        'historial' => json_encode($historial, JSON_UNESCAPED_UNICODE),
        'comentarios' => json_encode([], JSON_UNESCAPED_UNICODE),
        'creado' => $ahora,
    ];

    $filtered = [];
    foreach ($data as $k => $v) {
        if (in_array($k, $cols, true)) {
            $filtered[$k] = $v;
        }
    }

    $fields = array_keys($filtered);
    $placeholders = array_map(function ($f) { return ':' . $f; }, $fields);
    $sql = 'INSERT INTO ots (' . implode(', ', $fields) . ') VALUES (' . implode(', ', $placeholders) . ')';

    $params = [];
    foreach ($filtered as $k => $v) {
        $params[':' . $k] = $v;
    }
    $pdo->prepare($sql)->execute($params);

    return ['id' => $nextId, 'codigo' => $codigo];
}

// ============================================================================
// RENDERIZADO DE RESÚMENES
// ============================================================================
function renderResumenConfirmacion(array $s, string $autorNombre): string
{
    $emoji = $s['tipo'] === 'INGRESO' ? '💰' : '💸';
    $signo = $s['tipo'] === 'INGRESO' ? '+' : '-';
    return
        "<b>{$emoji} Confirma el movimiento para Finanzas:</b>\n\n" .
        "• <b>Tipo:</b> {$s['tipo']}\n" .
        "• <b>Concepto:</b> " . h((string)$s['concepto']) . "\n" .
        "• <b>Cliente / Contraparte:</b> " . h((string)$s['contraparte']) . "\n" .
        "• <b>Método de pago:</b> {$s['metodo']}\n" .
        "• <b>Monto:</b> <b>{$signo}" . fmtClp((int)$s['monto']) . "</b>\n" .
        "• <b>Cuenta asociada:</b> " . h($autorNombre) . "\n" .
        "• <b>Fecha:</b> " . date('d/m/Y') . "\n\n" .
        "¿Lo guardamos ahora en tu base de datos?";
}

function renderResumenEquipo(array $s, string $autorNombre): string
{
    $ubiLabel = ($s['eqUbicacion'] ?? '') === 'EN_TALLER' ? '🔧 En Taller PCG' : '🏠 En poder del cliente';
    return
        "<b>💻 Confirma el registro del Equipo:</b>\n\n" .
        "• <b>Tipo:</b> " . h((string)$s['eqTipo']) . "\n" .
        "• <b>Marca:</b> " . h((string)$s['eqMarca']) . "\n" .
        "• <b>Modelo:</b> " . h((string)$s['eqModelo']) . "\n" .
        "• <b>Cliente / Dueño:</b> " . h((string)($s['eqCliente'] ?: 'Cliente Particular')) . "\n" .
        "• <b>Ubicación:</b> {$ubiLabel}\n" .
        "• <b>Registrado por:</b> " . h($autorNombre) . "\n\n" .
        "¿Confirmas guardar este equipo?";
}

function renderResumenOt(array $s, string $autorNombre): string
{
    $montoStr = (int)($s['monto'] ?? 0) > 0 ? fmtClp((int)$s['monto']) : 'Por definir ($0)';
    $respName = !empty($s['otTecnicoNombre']) ? (string)$s['otTecnicoNombre'] : $autorNombre;
    return
        "<b>🛠️ Confirma la nueva Orden de Trabajo (OT):</b>\n\n" .
        "• <b>Trabajo:</b> " . h((string)$s['otTitulo']) . "\n" .
        "• <b>Modalidad:</b> " . h((string)$s['otModalidad']) . "\n" .
        "• <b>Prioridad:</b> " . h((string)$s['otPrioridad']) . "\n" .
        "• <b>Estado:</b> " . h((string)$s['otEstado']) . "\n" .
        "• <b>Cliente / Nota:</b> " . h((string)($s['otCliente'] ?: 'Cliente Particular')) . "\n" .
        "• <b>Valor:</b> <b>{$montoStr}</b>\n" .
        "• <b>Responsable asignado:</b> " . h($respName) . "\n\n" .
        "Elige cómo deseas guardarla 👇:";
}

function buscarAutorizadoPorChatId(array $autorizados, string $chatId): ?array
{
    foreach ($autorizados as $a) {
        if (!empty($a['chatId']) && (string)$a['chatId'] === $chatId) {
            return $a;
        }
    }
    return null;
}

// ============================================================================
// HANDLER HTTP: GET (Leer config) / PUT (Guardar config desde Panel Admin)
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
        'config' => [
            'botToken' => $cfg['botToken'],
            'botActivo' => (bool)$cfg['botActivo'],
            'defaultTecnicoId' => (int)$cfg['defaultTecnicoId'],
            'webhookUrl' => $cfg['webhookUrl'],
            'autorizados' => $cfg['autorizados'],
        ],
    ]);
}

if ($method === 'PUT') {
    $raw = file_get_contents('php://input');
    $input = json_decode($raw ?: '{}', true);
    if (!is_array($input)) {
        jsonError('JSON inválido', 400);
    }

    if (array_key_exists('botToken', $input)) {
        $cfg['botToken'] = trim((string)$input['botToken']);
    }
    if (array_key_exists('botActivo', $input)) {
        $cfg['botActivo'] = (bool)$input['botActivo'];
    }
    if (array_key_exists('webhookUrl', $input) && trim((string)$input['webhookUrl']) !== '') {
        $cfg['webhookUrl'] = trim((string)$input['webhookUrl']);
    }
    if (array_key_exists('defaultTecnicoId', $input)) {
        $cfg['defaultTecnicoId'] = (int)$input['defaultTecnicoId'];
    }
    if (array_key_exists('autorizados', $input) && is_array($input['autorizados'])) {
        $cleanList = [];
        foreach ($input['autorizados'] as $item) {
            if (!is_array($item)) {
                continue;
            }
            $cleanList[] = [
                'id' => (string)($item['id'] ?? ('tg-' . bin2hex(random_bytes(4)))),
                'telefono' => trim((string)($item['telefono'] ?? '')),
                'chatId' => trim((string)($item['chatId'] ?? '')),
                'telegramUser' => trim((string)($item['telegramUser'] ?? '')),
                'usuarioId' => isset($item['usuarioId']) && $item['usuarioId'] !== '' ? (int)$item['usuarioId'] : 1,
                'usuarioNombre' => trim((string)($item['usuarioNombre'] ?? '')),
                'activo' => isset($item['activo']) ? (bool)$item['activo'] : true,
                'notas' => trim((string)($item['notas'] ?? '')),
                'creadoEn' => (string)($item['creadoEn'] ?? date('Y-m-d')),
            ];
        }
        $cfg['autorizados'] = $cleanList;
    }

    tgSaveConfig($cfg);

    jsonResponse([
        'ok' => true,
        'message' => 'Configuración del Bot de Telegram guardada',
        'config' => $cfg,
    ]);
}

if ($method !== 'POST') {
    jsonError('Método no permitido', 405);
}

$raw = file_get_contents('php://input');
$payload = json_decode($raw ?: '{}', true);
if (!is_array($payload)) {
    jsonResponse(['ok' => true]);
}

// ============================================================================
// ACCIONES ADMINISTRATIVAS DESDE EL PANEL WEB (set_webhook / test_message)
// ============================================================================
if (!empty($payload['adminAction'])) {
    $act = (string)$payload['adminAction'];

    if ($act === 'set_webhook') {
        $tk = trim((string)($payload['botToken'] ?? $token));
        $url = trim((string)($payload['webhookUrl'] ?? $cfg['webhookUrl']));
        if ($tk === '' || str_contains($tk, 'PEGA_AQUI')) {
            jsonError('Primero pega un Token válido de @BotFather.', 400);
        }
        $cfg['botToken'] = $tk;
        $cfg['webhookUrl'] = $url;
        tgSaveConfig($cfg);

        $res = tgApi($tk, 'setWebhook', ['url' => $url]);
        $me = tgApi($tk, 'getMe', []);
        jsonResponse([
            'ok' => !empty($res['ok']),
            'description' => $res['description'] ?? 'Respuesta recibida de Telegram',
            'botUsername' => $me['result']['username'] ?? null,
            'botName' => $me['result']['first_name'] ?? null,
        ]);
    }

    if ($act === 'test_message') {
        $targetChatId = trim((string)($payload['chatId'] ?? ''));
        $nombre = trim((string)($payload['nombre'] ?? 'Equipo PCG'));
        if (!$tokenConfigured) {
            jsonError('Configura el Token del bot primero.', 400);
        }
        if ($targetChatId === '') {
            jsonError('Este número aún no tiene Chat ID vinculado. Pídele que escriba /start al bot y toque "Verificar mi número".', 400);
        }
        $res = tgApi($token, 'sendMessage', [
            'chat_id' => $targetChatId,
            'text' => "✅ <b>¡Conexión verificada, {$nombre}!</b>\nTu número está autorizado y conectado a <b>PCG SPA</b> (Finanzas, Equipos y OTs) 🚀.",
            'parse_mode' => 'HTML',
            'reply_markup' => ['inline_keyboard' => tgMainMenuKeyboard()],
        ]);
        jsonResponse([
            'ok' => !empty($res['ok']),
            'description' => !empty($res['ok']) ? 'Mensaje de prueba enviado con éxito' : ($res['description'] ?? 'No se pudo enviar el mensaje'),
        ]);
    }

    jsonError('Acción administrativa desconocida', 400);
}

// ============================================================================
// WEBHOOK ENTRANTE DE TELEGRAM
// ============================================================================
if (!$tokenConfigured) {
    jsonResponse(['ok' => true]);
}

$callback = $payload['callback_query'] ?? null;
$message = $payload['message'] ?? null;

$chatId = '';
$text = '';
$callbackData = '';
$messageId = null;
$firstName = 'Usuario';
$tgUsername = '';
$sharedContactPhone = '';

if (is_array($callback)) {
    $chatId = (string)($callback['message']['chat']['id'] ?? '');
    $messageId = isset($callback['message']['message_id']) ? (int)$callback['message']['message_id'] : null;
    $callbackData = (string)($callback['data'] ?? '');
    $firstName = (string)($callback['from']['first_name'] ?? 'Usuario');
    $tgUsername = !empty($callback['from']['username']) ? '@' . $callback['from']['username'] : '';
    if (!empty($callback['id'])) {
        tgApi($token, 'answerCallbackQuery', ['callback_query_id' => $callback['id']]);
    }
} elseif (is_array($message)) {
    $chatId = (string)($message['chat']['id'] ?? '');
    $text = trim((string)($message['text'] ?? ''));
    $firstName = (string)($message['from']['first_name'] ?? 'Usuario');
    $tgUsername = !empty($message['from']['username']) ? '@' . $message['from']['username'] : '';
    if (!empty($message['contact']['phone_number'])) {
        $sharedContactPhone = (string)$message['contact']['phone_number'];
    }
}

if ($chatId === '') {
    jsonResponse(['ok' => true]);
}

if (empty($cfg['botActivo'])) {
    tgSend($token, $chatId, "⏸️ <b>Bot temporalmente pausado</b> por el administrador de PCG SPA.");
    jsonResponse(['ok' => true]);
}

if (strtolower($text) === '/miid') {
    tgSend(
        $token,
        $chatId,
        "🆔 Tu <b>Chat ID</b> de Telegram es:\n<code>{$chatId}</code>\n\nPuedes copiarlo en el panel <b>Admin → Bot Telegram</b> para asociarlo a tu cuenta."
    );
    jsonResponse(['ok' => true]);
}

// Vinculación automática por número de teléfono en 1 toque
if ($sharedContactPhone !== '') {
    $normIncoming = tgNormalizePhone($sharedContactPhone);
    $matchedIndex = null;
    foreach ($cfg['autorizados'] as $idx => $entry) {
        $normEntry = tgNormalizePhone((string)($entry['telefono'] ?? ''));
        if ($normEntry !== '' && $normEntry === $normIncoming) {
            $matchedIndex = $idx;
            break;
        }
    }

    if ($matchedIndex !== null) {
        $cfg['autorizados'][$matchedIndex]['chatId'] = $chatId;
        if ($tgUsername !== '') {
            $cfg['autorizados'][$matchedIndex]['telegramUser'] = $tgUsername;
        }
        tgSaveConfig($cfg);

        $linked = $cfg['autorizados'][$matchedIndex];
        if (empty($linked['activo'])) {
            tgSend(
                $token,
                $chatId,
                "⛔ Tu número fue encontrado pero está <b>desactivado</b> en el panel Admin de PCG SPA.",
                null,
                ['remove_keyboard' => true]
            );
            jsonResponse(['ok' => true]);
        }

        $linkedName = $linked['usuarioNombre'] ?: $firstName;
        tgSend(
            $token,
            $chatId,
            "🎉 <b>¡Número verificado y vinculado con éxito!</b>\n" .
            "👤 Cuenta asociada: <b>{$linkedName}</b>\n" .
            "📱 Teléfono: <code>{$sharedContactPhone}</code>",
            null,
            ['remove_keyboard' => true]
        );
        tgSend($token, $chatId, "🚀 <b>Menú Principal PCG SPA</b> — ¿Qué deseas registrar?", tgMainMenuKeyboard());
        jsonResponse(['ok' => true]);
    } else {
        tgSend(
            $token,
            $chatId,
            "⛔ El número <code>{$sharedContactPhone}</code> no está en la lista de números autorizados de <b>PCG SPA</b>.\n\n" .
            "Pide al administrador que agregue tu número en <b>Admin → Bot Telegram</b> (Chat ID: <code>{$chatId}</code>).",
            null,
            ['remove_keyboard' => true]
        );
        jsonResponse(['ok' => true]);
    }
}

$autorizados = (array)($cfg['autorizados'] ?? []);
$autorizado = buscarAutorizadoPorChatId($autorizados, $chatId);

if (!empty($autorizados)) {
    if ($autorizado === null) {
        tgSend(
            $token,
            $chatId,
            "🔐 <b>Verificación requerida — PCG SPA</b>\n\n" .
            "Toca el botón de abajo para verificar tu número autorizado en el panel Admin 👇\n\n" .
            "<i>(Chat ID: <code>{$chatId}</code>)</i>",
            null,
            [
                'keyboard' => [
                    [['text' => '📱 Verificar mi número autorizado', 'request_contact' => true]],
                ],
                'resize_keyboard' => true,
                'one_time_keyboard' => true,
            ]
        );
        jsonResponse(['ok' => true]);
    }

    if (empty($autorizado['activo'])) {
        tgSend(
            $token,
            $chatId,
            "⛔ <b>Acceso desactivado.</b>\nTu número fue desactivado temporalmente desde el panel <b>Admin → Bot Telegram</b> de PCG SPA."
        );
        jsonResponse(['ok' => true]);
    }
}

$linkedUserId = (int)($autorizado['usuarioId'] ?? $cfg['defaultTecnicoId'] ?? 1);
$linkedUserName = !empty($autorizado['usuarioNombre']) ? (string)$autorizado['usuarioNombre'] : $firstName;

try {
    $pdo = DB::connect();

    $stmtU = $pdo->prepare('SELECT nombre FROM usuarios WHERE id = :id LIMIT 1');
    $stmtU->execute([':id' => $linkedUserId]);
    $uRow = $stmtU->fetch();
    if ($uRow && !empty($uRow['nombre'])) {
        $linkedUserName = (string)$uRow['nombre'];
    }

    // ========================================================================
    // 1. MANEJO DE BOTONES INTERACTIVOS (CALLBACKS)
    // ========================================================================
    if ($callbackData !== '') {
        if ($callbackData === 'menu:home' || $callbackData === 'menu:cancel') {
            tgSaveSession($chatId, null);
            $prefix = $callbackData === 'menu:cancel' ? "❌ Operación cancelada.\n\n" : '';
            tgEditOrSend(
                $token,
                $chatId,
                $messageId,
                "{$prefix}👋 <b>¡Hola {$linkedUserName}! Panel Rápido PCG SPA 🚀</b>\n\nElige qué deseas gestionar:",
                tgMainMenuKeyboard()
            );
            jsonResponse(['ok' => true]);
        }

        // --- MENÚS PRINCIPALES ---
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

        if ($callbackData === 'menu:equipo') {
            tgSaveSession($chatId, null);
            tgEditOrSend(
                $token,
                $chatId,
                $messageId,
                "💻 <b>Registrar Nuevo Equipo</b>\n\n<b>Paso 1/5:</b> Selecciona el tipo de equipo 👇:",
                tgEquipoTipoKeyboard()
            );
            jsonResponse(['ok' => true]);
        }

        if ($callbackData === 'menu:ot') {
            tgSaveSession($chatId, null);
            tgEditOrSend(
                $token,
                $chatId,
                $messageId,
                "🛠️ <b>Nueva Orden de Trabajo (OT)</b>\n\n<b>Paso 1/6:</b> ¿Qué trabajo o servicio vas a registrar? 👇",
                tgOtTrabajoKeyboard()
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
                    $lines[] = "{$ic}" . fmtClp((int)$r['monto']) . " · <b>" . h((string)$r['concepto']) . "</b>\n    <i>{$r['fecha']} · {$r['metodo']}</i>";
                }
                $msg = implode("\n", $lines);
            }
            tgEditOrSend($token, $chatId, $messageId, $msg, tgMainMenuKeyboard());
            jsonResponse(['ok' => true]);
        }

        if ($callbackData === 'menu:ots') {
            $rows = $pdo->query("SELECT codigo, titulo, estado, prioridad, total FROM ots WHERE estado NOT IN ('CANCELADA') ORDER BY id DESC LIMIT 6")->fetchAll();
            if (empty($rows)) {
                $msg = "📋 No hay órdenes de trabajo registradas aún.";
            } else {
                $lines = ["📋 <b>Últimas Órdenes de Trabajo (OT):</b>\n"];
                foreach ($rows as $r) {
                    $val = (int)($r['total'] ?? 0) > 0 ? ' · ' . fmtClp((int)$r['total']) : '';
                    $lines[] = "🛠️ <b>{$r['codigo']}</b> — " . h((string)$r['titulo']) . "\n    <i>Estado: {$r['estado']} · Prioridad: {$r['prioridad']}{$val}</i>";
                }
                $msg = implode("\n", $lines);
            }
            tgEditOrSend($token, $chatId, $messageId, $msg, tgMainMenuKeyboard());
            jsonResponse(['ok' => true]);
        }

        // --- FLUJO FINANZAS (INGRESOS / GASTOS) ---
        if (str_starts_with($callbackData, 'cat:')) {
            $parts = explode(':', $callbackData, 4);
            $tipo = $parts[1] ?? 'INGRESO';
            $rubro = $parts[2] ?? 'INGRESO_OT';
            $concepto = $parts[3] ?? 'Servicio Técnico';

            tgSaveSession($chatId, [
                'flow' => 'finance',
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
                'flow' => 'finance',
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

            if (($session['flow'] ?? 'finance') === 'ot') {
                $session['step'] = 'ot_cliente';
                tgSaveSession($chatId, $session);
                tgEditOrSend(
                    $token,
                    $chatId,
                    $messageId,
                    "👤 <b>Paso 6/6:</b> Escribe el nombre del cliente o detalle del trabajo (o toca Omitir 👇):",
                    tgContraparteKeyboard()
                );
                jsonResponse(['ok' => true]);
            }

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

        if (str_starts_with($callbackData, 'cli_pick:') || $callbackData === 'cli_raw') {
            $session = tgGetSession($chatId);
            if (!$session) {
                tgEditOrSend($token, $chatId, $messageId, "⚠️ Sesión expirada. Elige una opción:", tgMainMenuKeyboard());
                jsonResponse(['ok' => true]);
            }

            $chosenName = (string)($session['pendingClientText'] ?? 'Cliente Particular');
            $chosenEmpresaId = null;
            $chosenClienteUid = null;

            if (str_starts_with($callbackData, 'cli_pick:')) {
                $idx = (int)substr($callbackData, 9);
                $matches = (array)($session['clientMatches'] ?? []);
                if (isset($matches[$idx])) {
                    $chosenName = (string)$matches[$idx]['name'];
                    $chosenEmpresaId = $matches[$idx]['empresaId'] ?? null;
                    $chosenClienteUid = $matches[$idx]['usuarioId'] ?? null;
                }
            }

            unset($session['pendingClientText'], $session['clientMatches']);
            $session['empresaId'] = $chosenEmpresaId;
            $session['clienteUsuarioId'] = $chosenClienteUid;
            $flow = $session['flow'] ?? 'finance';

            if ($flow === 'equipo') {
                $session['eqCliente'] = $chosenName;
                $session['step'] = 'eq_ubicacion';
                tgSaveSession($chatId, $session);
                tgEditOrSend(
                    $token,
                    $chatId,
                    $messageId,
                    "✅ Cliente seleccionado: <b>" . h($chosenName) . "</b>\n\n📍 <b>Paso 5/5:</b> ¿Dónde se encuentra este equipo?",
                    tgEquipoUbicacionKeyboard()
                );
                jsonResponse(['ok' => true]);
            }

            if ($flow === 'ot') {
                $session['otCliente'] = $chosenName;
                $session['step'] = 'ot_confirm';
                tgSaveSession($chatId, $session);
                tgEditOrSend(
                    $token,
                    $chatId,
                    $messageId,
                    renderResumenOt($session, $linkedUserName),
                    tgOtConfirmKeyboard((int)$session['monto'])
                );
                jsonResponse(['ok' => true]);
            }

            $session['contraparte'] = $chosenName;
            $session['step'] = 'confirm';
            tgSaveSession($chatId, $session);
            tgEditOrSend($token, $chatId, $messageId, renderResumenConfirmacion($session, $linkedUserName), tgConfirmKeyboard());
            jsonResponse(['ok' => true]);
        }

        if (str_starts_with($callbackData, 'cli:')) {
            $session = tgGetSession($chatId);
            if (!$session) {
                tgEditOrSend($token, $chatId, $messageId, "⚠️ Sesión expirada. Elige una opción:", tgMainMenuKeyboard());
                jsonResponse(['ok' => true]);
            }
            $cliente = substr($callbackData, 4);
            $flow = $session['flow'] ?? 'finance';

            if ($flow === 'equipo') {
                $session['eqCliente'] = $cliente;
                $session['step'] = 'eq_ubicacion';
                tgSaveSession($chatId, $session);
                tgEditOrSend(
                    $token,
                    $chatId,
                    $messageId,
                    "📍 <b>Paso 5/5:</b> ¿Dónde se encuentra este equipo?",
                    tgEquipoUbicacionKeyboard()
                );
                jsonResponse(['ok' => true]);
            }

            if ($flow === 'ot') {
                $session['otCliente'] = $cliente;
                $session['step'] = 'ot_confirm';
                tgSaveSession($chatId, $session);
                tgEditOrSend(
                    $token,
                    $chatId,
                    $messageId,
                    renderResumenOt($session, $linkedUserName),
                    tgOtConfirmKeyboard((int)$session['monto'])
                );
                jsonResponse(['ok' => true]);
            }

            $session['contraparte'] = $cliente;
            $session['step'] = 'confirm';
            tgSaveSession($chatId, $session);
            tgEditOrSend($token, $chatId, $messageId, renderResumenConfirmacion($session, $linkedUserName), tgConfirmKeyboard());
            jsonResponse(['ok' => true]);
        }

        if ($callbackData === 'confirm:save') {
            $session = tgGetSession($chatId);
            if (!$session || empty($session['monto'])) {
                tgEditOrSend($token, $chatId, $messageId, "⚠️ No hay movimiento pendiente.", tgMainMenuKeyboard());
                jsonResponse(['ok' => true]);
            }

            $movId = insertarMovimientoEnBd($pdo, $session, $linkedUserId, $linkedUserName);
            tgSaveSession($chatId, null);
            $res = calcularResumenCaja($pdo);
            $signo = $session['tipo'] === 'INGRESO' ? '+' : '-';

            $msg =
                "🎉 <b>¡Guardado en Finanzas PCG SPA!</b> (#{$movId})\n\n" .
                "✅ " . h((string)$session['concepto']) . " (" . h((string)$session['contraparte']) . ")\n" .
                "💰 Monto: <b>{$signo}" . fmtClp((int)$session['monto']) . "</b> ({$session['metodo']})\n" .
                "👤 Registrado por: <b>{$linkedUserName}</b>\n\n" .
                "📊 <b>Nueva Caja Actual:</b> <b>" . fmtClp($res['caja']) . "</b> 🚀";

            tgEditOrSend($token, $chatId, $messageId, $msg, tgMainMenuKeyboard());
            jsonResponse(['ok' => true]);
        }

        // --- FLUJO REGISTRAR EQUIPO ---
        if (str_starts_with($callbackData, 'eq_tipo:')) {
            $eqTipo = substr($callbackData, 8);
            tgSaveSession($chatId, [
                'flow' => 'equipo',
                'step' => 'eq_marca',
                'eqTipo' => $eqTipo,
                'eqMarca' => '',
                'eqModelo' => '',
                'eqCliente' => '',
                'eqUbicacion' => 'EN_TALLER',
            ]);
            tgEditOrSend(
                $token,
                $chatId,
                $messageId,
                "💻 Tipo: <b>{$eqTipo}</b>\n\n🏷️ <b>Paso 2/5:</b> Selecciona la marca del equipo 👇:",
                tgEquipoMarcaKeyboard()
            );
            jsonResponse(['ok' => true]);
        }

        if (str_starts_with($callbackData, 'eq_marca:')) {
            $session = tgGetSession($chatId);
            if (!$session) {
                tgEditOrSend($token, $chatId, $messageId, "⚠️ Sesión expirada.", tgMainMenuKeyboard());
                jsonResponse(['ok' => true]);
            }
            $session['eqMarca'] = substr($callbackData, 9);
            $session['step'] = 'eq_modelo';
            tgSaveSession($chatId, $session);
            tgEditOrSend(
                $token,
                $chatId,
                $messageId,
                "🏷️ Marca: <b>{$session['eqMarca']}</b>\n\n✏️ <b>Paso 3/5:</b> Escribe el <b>modelo o referencia</b> del equipo (ej: <i>PS5 Slim</i>, <i>ThinkPad T14</i>, <i>PC RTX 4060</i>):"
            );
            jsonResponse(['ok' => true]);
        }

        if ($callbackData === 'eq_marca_custom') {
            $session = tgGetSession($chatId);
            if (!$session) {
                tgEditOrSend($token, $chatId, $messageId, "⚠️ Sesión expirada.", tgMainMenuKeyboard());
                jsonResponse(['ok' => true]);
            }
            $session['step'] = 'eq_marca_custom';
            tgSaveSession($chatId, $session);
            tgEditOrSend($token, $chatId, $messageId, "✏️ Escribe la <b>marca</b> del equipo (ej: <i>MSI</i>, <i>Dell</i>, <i>Gigabyte</i>):");
            jsonResponse(['ok' => true]);
        }

        if (str_starts_with($callbackData, 'eq_ubi:')) {
            $session = tgGetSession($chatId);
            if (!$session) {
                tgEditOrSend($token, $chatId, $messageId, "⚠️ Sesión expirada.", tgMainMenuKeyboard());
                jsonResponse(['ok' => true]);
            }
            $session['eqUbicacion'] = substr($callbackData, 7);
            $session['step'] = 'eq_confirm';
            tgSaveSession($chatId, $session);
            tgEditOrSend($token, $chatId, $messageId, renderResumenEquipo($session, $linkedUserName), tgEquipoConfirmKeyboard());
            jsonResponse(['ok' => true]);
        }

        if ($callbackData === 'eq_confirm:save') {
            $session = tgGetSession($chatId);
            if (!$session) {
                tgEditOrSend($token, $chatId, $messageId, "⚠️ No hay equipo pendiente.", tgMainMenuKeyboard());
                jsonResponse(['ok' => true]);
            }
            $saved = insertarEquipoEnBd($pdo, $session, $linkedUserId);
            tgSaveSession($chatId, null);

            $kb = [
                [['text' => "🛠️ Crear OT para {$saved['codigo']}", 'callback_data' => "ot_from_eq:{$saved['id']}"]],
                [['text' => '⬅️ Menú Principal', 'callback_data' => 'menu:home']],
            ];
            tgEditOrSend(
                $token,
                $chatId,
                $messageId,
                "🎉 <b>¡Equipo registrado en PCG SPA!</b>\n\n" .
                "🆔 Código: <b>{$saved['codigo']}</b>\n" .
                "💻 {$session['eqTipo']} · " . h((string)$session['eqMarca']) . " " . h((string)$session['eqModelo']) . "\n" .
                "👤 Cliente: " . h((string)($session['eqCliente'] ?: 'Cliente Particular')) . "\n\n" .
                "¿Quieres abrirle una Orden de Trabajo (OT) ahora mismo?",
                $kb
            );
            jsonResponse(['ok' => true]);
        }

        // --- FLUJO ÓRDENES DE TRABAJO (OT) ---
        if (str_starts_with($callbackData, 'ot_from_eq:')) {
            $eqId = (int)substr($callbackData, 11);
            tgSaveSession($chatId, [
                'flow' => 'ot',
                'step' => 'ot_job',
                'otEquipoId' => $eqId,
            ]);
            tgEditOrSend(
                $token,
                $chatId,
                $messageId,
                "🛠️ <b>Nueva Orden de Trabajo (vinculada al Equipo #{$eqId})</b>\n\n<b>Paso 1/6:</b> ¿Qué trabajo vas a realizar? 👇",
                tgOtTrabajoKeyboard()
            );
            jsonResponse(['ok' => true]);
        }

        if (str_starts_with($callbackData, 'ot_job:')) {
            $parts = explode(':', $callbackData, 3);
            $prev = tgGetSession($chatId);
            $eqId = ($prev && ($prev['flow'] ?? '') === 'ot' && !empty($prev['otEquipoId'])) ? (int)$prev['otEquipoId'] : null;
            $otTitulo = $parts[2] ?? 'Servicio Técnico PCG';
            $autoResp = detectarResponsableDiseno($pdo, $otTitulo, $linkedUserId, $linkedUserName);

            tgSaveSession($chatId, [
                'flow' => 'ot',
                'step' => 'ot_modalidad',
                'otEquipoId' => $eqId,
                'otTipo' => $parts[1] ?? 'MANTENIMIENTO',
                'otTitulo' => $otTitulo,
                'otModalidad' => 'DOMICILIO',
                'otPrioridad' => 'MEDIA',
                'otEstado' => 'RECIBIDO',
                'otCliente' => '',
                'otTecnicoId' => $autoResp['id'],
                'otTecnicoNombre' => $autoResp['nombre'],
                'monto' => 0,
            ]);

            tgEditOrSend(
                $token,
                $chatId,
                $messageId,
                "🛠️ Trabajo: <b>" . h((string)($parts[2] ?? '')) . "</b>\n\n📍 <b>Paso 2/6:</b> ¿Cuál es la modalidad de atención?",
                tgOtModalidadKeyboard()
            );
            jsonResponse(['ok' => true]);
        }

        if ($callbackData === 'ot_job_custom') {
            $prev = tgGetSession($chatId);
            $eqId = ($prev && ($prev['flow'] ?? '') === 'ot' && !empty($prev['otEquipoId'])) ? (int)$prev['otEquipoId'] : null;
            tgSaveSession($chatId, [
                'flow' => 'ot',
                'step' => 'ot_job_custom',
                'otEquipoId' => $eqId,
                'otTipo' => 'MANTENIMIENTO',
                'otTitulo' => '',
                'otModalidad' => 'DOMICILIO',
                'otPrioridad' => 'MEDIA',
                'otEstado' => 'RECIBIDO',
                'otCliente' => '',
                'monto' => 0,
            ]);
            tgEditOrSend($token, $chatId, $messageId, "✏️ Escribe el título o trabajo de la Orden de Trabajo (ej: <i>Cambio de pantalla Notebook HP</i>):");
            jsonResponse(['ok' => true]);
        }

        if (str_starts_with($callbackData, 'ot_mod:')) {
            $session = tgGetSession($chatId);
            if (!$session) {
                tgEditOrSend($token, $chatId, $messageId, "⚠️ Sesión expirada.", tgMainMenuKeyboard());
                jsonResponse(['ok' => true]);
            }
            $session['otModalidad'] = substr($callbackData, 7);
            $session['step'] = 'ot_prioridad';
            tgSaveSession($chatId, $session);
            tgEditOrSend(
                $token,
                $chatId,
                $messageId,
                "⚡ <b>Paso 3/6:</b> Selecciona la prioridad de la OT:",
                tgOtPrioridadKeyboard()
            );
            jsonResponse(['ok' => true]);
        }

        if (str_starts_with($callbackData, 'ot_prio:')) {
            $session = tgGetSession($chatId);
            if (!$session) {
                tgEditOrSend($token, $chatId, $messageId, "⚠️ Sesión expirada.", tgMainMenuKeyboard());
                jsonResponse(['ok' => true]);
            }
            $session['otPrioridad'] = substr($callbackData, 8);
            $session['step'] = 'ot_estado';
            tgSaveSession($chatId, $session);
            tgEditOrSend(
                $token,
                $chatId,
                $messageId,
                "📌 <b>Paso 4/6:</b> ¿En qué estado queda esta Orden de Trabajo?",
                tgOtEstadoKeyboard()
            );
            jsonResponse(['ok' => true]);
        }

        if (str_starts_with($callbackData, 'ot_est:')) {
            $session = tgGetSession($chatId);
            if (!$session) {
                tgEditOrSend($token, $chatId, $messageId, "⚠️ Sesión expirada.", tgMainMenuKeyboard());
                jsonResponse(['ok' => true]);
            }
            $session['otEstado'] = substr($callbackData, 7);
            $session['step'] = 'monto';
            tgSaveSession($chatId, $session);
            tgEditOrSend(
                $token,
                $chatId,
                $messageId,
                "💵 <b>Paso 5/6:</b> Selecciona el valor del trabajo o <b>escribe el monto</b> (ej: <code>35000</code>):",
                tgMontoKeyboard('INGRESO', true)
            );
            jsonResponse(['ok' => true]);
        }

        if ($callbackData === 'ot_pick_resp') {
            $session = tgGetSession($chatId);
            if (!$session) {
                tgEditOrSend($token, $chatId, $messageId, "⚠️ Sesión expirada.", tgMainMenuKeyboard());
                jsonResponse(['ok' => true]);
            }
            tgEditOrSend(
                $token,
                $chatId,
                $messageId,
                "👤 <b>Selecciona el responsable del equipo PCG para esta OT</b> (ej. Brilan, Javier, Yovylin):",
                tgStaffPickerKeyboard($pdo)
            );
            jsonResponse(['ok' => true]);
        }

        if (str_starts_with($callbackData, 'ot_resp:')) {
            $session = tgGetSession($chatId);
            if (!$session) {
                tgEditOrSend($token, $chatId, $messageId, "⚠️ Sesión expirada.", tgMainMenuKeyboard());
                jsonResponse(['ok' => true]);
            }
            $respId = (int)substr($callbackData, 8);
            $stmtR = $pdo->prepare('SELECT id, nombre FROM usuarios WHERE id = :id LIMIT 1');
            $stmtR->execute([':id' => $respId]);
            $rRow = $stmtR->fetch();
            if ($rRow) {
                $session['otTecnicoId'] = (int)$rRow['id'];
                $session['otTecnicoNombre'] = (string)$rRow['nombre'];
            }
            tgSaveSession($chatId, $session);
            tgEditOrSend(
                $token,
                $chatId,
                $messageId,
                renderResumenOt($session, $linkedUserName),
                tgOtConfirmKeyboard((int)($session['monto'] ?? 0))
            );
            jsonResponse(['ok' => true]);
        }

        if ($callbackData === 'ot_confirm:only' || $callbackData === 'ot_confirm:with_finance') {
            $session = tgGetSession($chatId);
            if (!$session) {
                tgEditOrSend($token, $chatId, $messageId, "⚠️ No hay OT pendiente.", tgMainMenuKeyboard());
                jsonResponse(['ok' => true]);
            }
            $withFinance = ($callbackData === 'ot_confirm:with_finance');
            $session['pagado'] = $withFinance;
            $otTecId = !empty($session['otTecnicoId']) ? (int)$session['otTecnicoId'] : $linkedUserId;
            $otTecName = !empty($session['otTecnicoNombre']) ? (string)$session['otTecnicoNombre'] : $linkedUserName;
            $savedOt = insertarOtEnBd($pdo, $session, $otTecId, $otTecName);

            $extraMsg = '';
            if ($withFinance && (int)($session['monto'] ?? 0) > 0) {
                $movId = insertarMovimientoEnBd($pdo, [
                    'tipo' => 'INGRESO',
                    'rubro' => 'INGRESO_OT',
                    'categoria' => ($session['otTipo'] ?? '') === 'DISENO' ? 'Diseño y Branding' : 'Servicios TI',
                    'concepto' => "{$savedOt['codigo']} · {$session['otTitulo']}",
                    'contraparte' => $session['otCliente'] ?: 'Cliente Particular',
                    'monto' => (int)$session['monto'],
                    'metodo' => 'TRANSFERENCIA',
                ], $otTecId, $otTecName, $savedOt['id']);
                $res = calcularResumenCaja($pdo);
                $extraMsg =
                    "\n💰 <b>Ingreso registrado en Finanzas (#{$movId}):</b> +" . fmtClp((int)$session['monto']) .
                    "\n📊 <b>Nueva Caja Actual:</b> <b>" . fmtClp($res['caja']) . "</b>";
            }

            tgSaveSession($chatId, null);
            tgEditOrSend(
                $token,
                $chatId,
                $messageId,
                "🎉 <b>¡Orden de Trabajo creada con éxito!</b>\n\n" .
                "🆔 Código: <b>{$savedOt['codigo']}</b>\n" .
                "🛠️ " . h((string)$session['otTitulo']) . "\n" .
                "📌 Estado: <b>{$session['otEstado']}</b> · Prioridad: <b>{$session['otPrioridad']}</b>\n" .
                "👤 Responsable: <b>{$otTecName}</b>" . $extraMsg . "\n\n🚀 Ya está visible en tu Planner de Órdenes de Trabajo.",
                tgMainMenuKeyboard()
            );
            jsonResponse(['ok' => true]);
        }
    }

    // ========================================================================
    // 2. COMANDOS RÁPIDOS DE TEXTO
    // ========================================================================
    if ($text !== '') {
        $lower = strtolower($text);

        if (in_array($lower, ['/start', '/menu', 'menu', 'menú', 'hola', 'inicio'], true)) {
            tgSaveSession($chatId, null);
            tgSend(
                $token,
                $chatId,
                "👋 <b>¡Hola {$linkedUserName}! Panel Rápido PCG SPA 🚀</b>\n\n" .
                "Puedes registrar <b>Ingresos, Gastos, Equipos y Órdenes de Trabajo (OT)</b> tocando los botones de abajo 👇",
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
            ], $linkedUserId, $linkedUserName);

            $res = calcularResumenCaja($pdo);
            $signo = $tipo === 'INGRESO' ? '+' : '-';
            tgSend(
                $token,
                $chatId,
                "🎉 <b>¡Movimiento #{$movId} guardado en Finanzas!</b>\n" .
                "✅ " . h($concepto) . ": <b>{$signo}" . fmtClp($monto) . "</b>\n" .
                "👤 Cuenta: <b>{$linkedUserName}</b>\n" .
                "📊 <b>Caja Actual:</b> <b>" . fmtClp($res['caja']) . "</b>",
                tgMainMenuKeyboard()
            );
            jsonResponse(['ok' => true]);
        }

        // ====================================================================
        // 3. RESPUESTAS DE TEXTO DENTRO DE FLUJOS GUIADOS
        // ====================================================================
        $session = tgGetSession($chatId);
        if ($session) {
            $step = (string)($session['step'] ?? '');

            // Flujo Finanzas
            if ($step === 'custom_concepto') {
                $session['concepto'] = $text;
                $session['step'] = 'metodo';
                tgSaveSession($chatId, $session);
                tgSend(
                    $token,
                    $chatId,
                    "✅ Concepto: <b>" . h($text) . "</b>\n\n💳 <b>Paso 2/4:</b> ¿Cuál fue el método de pago?",
                    tgMetodoKeyboard()
                );
                jsonResponse(['ok' => true]);
            }

            if ($step === 'monto') {
                $monto = (int)preg_replace('/[^\d]/', '', $text);
                if ($monto <= 0 && ($session['flow'] ?? 'finance') !== 'ot') {
                    tgSend($token, $chatId, "⚠️ Ingresa un monto válido en números (ej: <code>35000</code>):", tgMontoKeyboard($session['tipo'] ?? 'INGRESO'));
                    jsonResponse(['ok' => true]);
                }
                $session['monto'] = $monto;
                if (($session['flow'] ?? 'finance') === 'ot') {
                    $session['step'] = 'ot_cliente';
                    tgSaveSession($chatId, $session);
                    tgSend($token, $chatId, "👤 <b>Paso 6/6:</b> Escribe el nombre del cliente o detalle del trabajo (o toca Omitir 👇):", tgContraparteKeyboard());
                    jsonResponse(['ok' => true]);
                }
                $session['step'] = 'contraparte';
                tgSaveSession($chatId, $session);
                tgSend($token, $chatId, "👤 <b>Paso 4/4:</b> Escribe el nombre del cliente o proveedor, o toca Omitir 👇:", tgContraparteKeyboard());
                jsonResponse(['ok' => true]);
            }

            if ($step === 'contraparte' || $step === 'eq_cliente' || $step === 'ot_cliente') {
                $matches = buscarClientesSimilares($pdo, $text);
                // Si hay coincidencias similares (incluso con 1-2 letras de error), preguntar para validar
                if (!empty($matches)) {
                    $session['pendingClientText'] = $text;
                    $session['clientMatches'] = $matches;
                    tgSaveSession($chatId, $session);

                    $kb = [];
                    foreach ($matches as $idx => $m) {
                        $kb[] = [['text' => $m['label'], 'callback_data' => "cli_pick:{$idx}"]];
                    }
                    $kb[] = [['text' => '✅ Usar tal cual: "' . mb_substr($text, 0, 28, 'UTF-8') . '"', 'callback_data' => 'cli_raw']];
                    $kb[] = [['text' => '❌ Cancelar', 'callback_data' => 'menu:cancel']];

                    tgSend(
                        $token,
                        $chatId,
                        "🔎 Escribiste <b>\"" . h($text) . "\"</b>.\n¿Te refieres a alguno de estos clientes registrados? (Valida tocando una opción 👇):",
                        $kb
                    );
                    jsonResponse(['ok' => true]);
                }

                if ($step === 'contraparte') {
                    $session['contraparte'] = $text;
                    $session['step'] = 'confirm';
                    tgSaveSession($chatId, $session);
                    tgSend($token, $chatId, renderResumenConfirmacion($session, $linkedUserName), tgConfirmKeyboard());
                    jsonResponse(['ok' => true]);
                }

                if ($step === 'eq_cliente') {
                    $session['eqCliente'] = $text;
                    $session['step'] = 'eq_ubicacion';
                    tgSaveSession($chatId, $session);
                    tgSend($token, $chatId, "📍 <b>Paso 5/5:</b> ¿Dónde se encuentra este equipo?", tgEquipoUbicacionKeyboard());
                    jsonResponse(['ok' => true]);
                }

                if ($step === 'ot_cliente') {
                    $session['otCliente'] = $text;
                    $session['step'] = 'ot_confirm';
                    tgSaveSession($chatId, $session);
                    tgSend($token, $chatId, renderResumenOt($session, $linkedUserName), tgOtConfirmKeyboard((int)$session['monto']));
                    jsonResponse(['ok' => true]);
                }
            }

            // Flujo Equipo
            if ($step === 'eq_marca_custom') {
                $session['eqMarca'] = $text;
                $session['step'] = 'eq_modelo';
                tgSaveSession($chatId, $session);
                tgSend($token, $chatId, "🏷️ Marca: <b>" . h($text) . "</b>\n\n✏️ <b>Paso 3/5:</b> Escribe el <b>modelo o referencia</b> del equipo:");
                jsonResponse(['ok' => true]);
            }

            if ($step === 'eq_modelo') {
                $session['eqModelo'] = $text;
                $session['step'] = 'eq_cliente';
                tgSaveSession($chatId, $session);
                tgSend($token, $chatId, "👤 <b>Paso 4/5:</b> Escribe el nombre del dueño / cliente del equipo (o toca Omitir 👇):", tgContraparteKeyboard());
                jsonResponse(['ok' => true]);
            }

            // Flujo OT
            if ($step === 'ot_job_custom') {
                $autoResp = detectarResponsableDiseno($pdo, $text, $linkedUserId, $linkedUserName);
                $session['otTitulo'] = $text;
                $session['otTecnicoId'] = $autoResp['id'];
                $session['otTecnicoNombre'] = $autoResp['nombre'];
                $session['step'] = 'ot_modalidad';
                tgSaveSession($chatId, $session);
                tgSend($token, $chatId, "🛠️ Trabajo: <b>" . h($text) . "</b>\n👤 Responsable sugerido: <b>" . h($autoResp['nombre']) . "</b>\n\n📍 <b>Paso 2/6:</b> ¿Cuál es la modalidad de atención?", tgOtModalidadKeyboard());
                jsonResponse(['ok' => true]);
            }
        }

        tgSend(
            $token,
            $chatId,
            "👋 <b>¡Hola {$linkedUserName}!</b> Elige una opción para actualizar PCG SPA 👇:",
            tgMainMenuKeyboard()
        );
    }
} catch (Throwable $e) {
    tgSend($token, $chatId, "⚠️ Ocurrió un error al conectar con la base de datos: " . $e->getMessage());
}

jsonResponse(['ok' => true]);

<?php
/**
 * PCG SPA - Endpoint de Solo Lectura para Asistente IA / n8n
 * Devuelve resumen en vivo de OTs realizadas, activas, tickets, tareas,
 * proyectos web, finanzas del mes y alertas de stock bajo.
 * Requiere cabecera HTTP: X-PCG-Token
 */

declare(strict_types=1);

date_default_timezone_set('America/Santiago');

require_once __DIR__ . '/../config/cors.php';
require_once __DIR__ . '/../config/db.php';

if ($_SERVER['REQUEST_METHOD'] !== 'GET') {
    jsonError('Método no permitido. Solo GET.', 405);
}

$expectedToken = getenv('PCG_IA_TOKEN') ?: '';
$tokenFile = __DIR__ . '/../config/ia_token.php';
if ($expectedToken === '' && is_file($tokenFile)) {
    $cfg = require $tokenFile;
    if (is_array($cfg) && !empty($cfg['token'])) {
        $expectedToken = (string)$cfg['token'];
    }
}
$tgFile = __DIR__ . '/../config/telegram_config.json';
if ($expectedToken === '' && is_file($tgFile)) {
    $tgCfg = json_decode((string)@file_get_contents($tgFile), true);
    if (is_array($tgCfg) && !empty($tgCfg['iaToken'])) {
        $expectedToken = trim((string)$tgCfg['iaToken']);
    }
}
if ($expectedToken === 'CAMBIAR_ESTE_TOKEN_SEGURO') {
    $expectedToken = '';
}

$providedToken = $_SERVER['HTTP_X_PCG_TOKEN'] ?? ($_GET['token'] ?? '');
$tokenOk = is_string($providedToken) && $providedToken !== '' && $expectedToken !== '' && hash_equals($expectedToken, $providedToken);

$basicUser = $_SERVER['PHP_AUTH_USER'] ?? '';
$basicPass = $_SERVER['PHP_AUTH_PW'] ?? '';
if ($basicUser === '' && !empty($_SERVER['HTTP_AUTHORIZATION']) && stripos((string)$_SERVER['HTTP_AUTHORIZATION'], 'Basic ') === 0) {
    $decodedAuth = base64_decode(substr((string)$_SERVER['HTTP_AUTHORIZATION'], 6));
    if (is_string($decodedAuth) && strpos($decodedAuth, ':') !== false) {
        [$basicUser, $basicPass] = explode(':', $decodedAuth, 2);
    }
}
$hasBasic = trim((string)$basicUser) !== '' && (string)$basicPass !== '';

if (!$tokenOk && !$hasBasic) {
    if ($expectedToken === '') {
        jsonError('Autorización requerida: usa Basic Auth (usuario Admin PC-G) o configura Token IA en Admin → Bot Telegram.', 401);
    }
    jsonError('No autorizado: token IA inválido o credenciales ausentes.', 401);
}

try {
    $pdo = DB::connect();

    if (!$tokenOk && $hasBasic) {
        $stmtAuth = $pdo->prepare("SELECT id, password, rol, activo FROM usuarios WHERE LOWER(email) = LOWER(?) LIMIT 1");
        $stmtAuth->execute([trim((string)$basicUser)]);
        $uAuth = $stmtAuth->fetch();
        $pwdHash = (string)($uAuth['password'] ?? '');
        $validPass = $uAuth && !empty($uAuth['activo'])
            && in_array((string)($uAuth['rol'] ?? ''), ['ADMIN', 'DOC_PROCESS'], true)
            && ($pwdHash === $basicPass || password_verify((string)$basicPass, $pwdHash));
        if (!$validPass) {
            jsonError('No autorizado: credenciales Admin inválidas.', 401);
        }
    }

    // Mapa rápido de usuarios y empresas para nombres legibles
    $usuariosMap = [];
    foreach ($pdo->query("SELECT id, nombre FROM usuarios")->fetchAll() as $u) {
        $usuariosMap[(int)$u['id']] = $u['nombre'];
    }
    $empresasMap = [];
    foreach ($pdo->query("SELECT id, razon_social FROM empresas")->fetchAll() as $e) {
        $empresasMap[(int)$e['id']] = $e['razon_social'];
    }

    // 1. OTs (Órdenes de Trabajo)
    $otsRows = $pdo->query("SELECT id, codigo, titulo, tipo, prioridad, estado, usuario_id, empresa_id, tecnico_id, inicio, fin, total, estado_pago, servicios_realizados, costo_total, creado FROM ots ORDER BY id DESC")->fetchAll();
    $porEstadoOt = [
        'RECIBIDO' => 0,
        'EN_REVISION' => 0,
        'EN_DESARROLLO' => 0,
        'EN_QA' => 0,
        'LISTO' => 0,
        'ENTREGADO' => 0,
        'CANCELADA' => 0,
    ];
    $totalFacturable = 0;
    $totalPagado = 0;
    $totalPendientePago = 0;
    $ultimasRealizadas = [];
    $activasEnTaller = [];

    foreach ($otsRows as $r) {
        $est = (string)($r['estado'] ?? 'RECIBIDO');
        if (!isset($porEstadoOt[$est])) {
            $porEstadoOt[$est] = 0;
        }
        $porEstadoOt[$est]++;

        $monto = (int)($r['total'] ?? 0);
        $pago = strtoupper((string)($r['estado_pago'] ?? 'PENDIENTE'));
        if ($est !== 'CANCELADA') {
            $totalFacturable += $monto;
            if ($pago === 'PAGADO' || $pago === 'PAGADA') {
                $totalPagado += $monto;
            } else {
                $totalPendientePago += $monto;
            }
        }

        $cliente = ($r['empresa_id'] !== null && isset($empresasMap[(int)$r['empresa_id']]))
            ? $empresasMap[(int)$r['empresa_id']]
            : ($usuariosMap[(int)$r['usuario_id']] ?? 'Cliente');
        $tecnico = ($r['tecnico_id'] !== null && isset($usuariosMap[(int)$r['tecnico_id']]))
            ? $usuariosMap[(int)$r['tecnico_id']]
            : 'Sin asignar';

        $serviciosDesc = [];
        if (!empty($r['servicios_realizados'])) {
            $decoded = json_decode((string)$r['servicios_realizados'], true);
            if (is_array($decoded)) {
                foreach ($decoded as $srv) {
                    if (is_array($srv) && !empty($srv['descripcion'])) {
                        $serviciosDesc[] = $srv['descripcion'];
                    } elseif (is_string($srv)) {
                        $serviciosDesc[] = $srv;
                    }
                }
            }
        }

        $item = [
            'codigo' => $r['codigo'],
            'titulo' => $r['titulo'],
            'tipo' => $r['tipo'],
            'prioridad' => $r['prioridad'],
            'estado' => $est,
            'cliente' => $cliente,
            'tecnico' => $tecnico,
            'inicio' => $r['inicio'],
            'fin' => $r['fin'],
            'total_clp' => $monto,
            'estado_pago' => $pago,
            'trabajos' => array_slice($serviciosDesc, 0, 5),
        ];

        if ($est === 'ENTREGADO' || $est === 'LISTO') {
            if (count($ultimasRealizadas) < 10) {
                $ultimasRealizadas[] = $item;
            }
        } elseif ($est !== 'CANCELADA') {
            if (count($activasEnTaller) < 10) {
                $activasEnTaller[] = $item;
            }
        }
    }

    $realizadasCount = ($porEstadoOt['LISTO'] ?? 0) + ($porEstadoOt['ENTREGADO'] ?? 0);
    $enCursoCount = ($porEstadoOt['RECIBIDO'] ?? 0) + ($porEstadoOt['EN_REVISION'] ?? 0) + ($porEstadoOt['EN_DESARROLLO'] ?? 0) + ($porEstadoOt['EN_QA'] ?? 0);

    // 2. Tickets
    $ticketsRows = $pdo->query("SELECT id, codigo, tipo, asunto, estado, usuario_id, empresa_id, fecha_cita, modalidad_atencion, creado FROM tickets ORDER BY id DESC")->fetchAll();
    $porEstadoTicket = [];
    $ticketsPendientes = [];
    foreach ($ticketsRows as $t) {
        $est = (string)($t['estado'] ?? 'ABIERTO');
        $porEstadoTicket[$est] = ($porEstadoTicket[$est] ?? 0) + 1;
        if (!in_array($est, ['CERRADO', 'CANCELADO', 'ACEPTADO'], true) && count($ticketsPendientes) < 8) {
            $cliente = ($t['empresa_id'] !== null && isset($empresasMap[(int)$t['empresa_id']]))
                ? $empresasMap[(int)$t['empresa_id']]
                : ($usuariosMap[(int)$t['usuario_id']] ?? 'Cliente');
            $ticketsPendientes[] = [
                'codigo' => $t['codigo'],
                'asunto' => $t['asunto'],
                'tipo' => $t['tipo'],
                'estado' => $est,
                'cliente' => $cliente,
                'fecha_cita' => $t['fecha_cita'],
                'modalidad' => $t['modalidad_atencion'],
            ];
        }
    }

    // 3. Tareas del Planner
    $porEstadoTarea = [];
    foreach ($pdo->query("SELECT estado, COUNT(*) AS c FROM tareas GROUP BY estado")->fetchAll() as $row) {
        $porEstadoTarea[(string)$row['estado']] = (int)$row['c'];
    }

    // 4. Proyectos Web & Software
    $proyRows = $pdo->query("SELECT codigo, cliente_nombre, tipo, nombre_proyecto, estado, valor_proyecto, monto_cobrado, estado_cobro, url_dominio, fecha_entrega FROM proyectos_web ORDER BY id DESC")->fetchAll();
    $proyPorCobrar = 0;
    $proyActivos = 0;
    $proyDetalle = [];
    foreach ($proyRows as $p) {
        $valor = (int)($p['valor_proyecto'] ?? 0);
        $cobrado = (int)($p['monto_cobrado'] ?? 0);
        $pend = max(0, $valor - $cobrado);
        $proyPorCobrar += $pend;
        if (($p['estado'] ?? '') !== 'FINALIZADO' && ($p['estado'] ?? '') !== 'CANCELADO') {
            $proyActivos++;
        }
        if (count($proyDetalle) < 10) {
            $proyDetalle[] = [
                'codigo' => $p['codigo'],
                'proyecto' => $p['nombre_proyecto'],
                'cliente' => $p['cliente_nombre'],
                'estado' => $p['estado'],
                'url' => $p['url_dominio'],
                'valor_clp' => $valor,
                'pendiente_cobro_clp' => $pend,
            ];
        }
    }

    // 5. Finanzas del mes actual (movimientos + facturas pendientes)
    $mesActual = date('Y-m');
    $stmtMov = $pdo->prepare("SELECT tipo, COALESCE(SUM(monto), 0) AS total FROM movimientos WHERE DATE_FORMAT(fecha, '%Y-%m') = ? GROUP BY tipo");
    $stmtMov->execute([$mesActual]);
    $ingresosMes = 0;
    $egresosMes = 0;
    foreach ($stmtMov->fetchAll() as $m) {
        if ($m['tipo'] === 'INGRESO') {
            $ingresosMes = (int)$m['total'];
        } elseif ($m['tipo'] === 'EGRESO') {
            $egresosMes = (int)$m['total'];
        }
    }

    $factPend = $pdo->query("SELECT COUNT(*) AS cnt, COALESCE(SUM(GREATEST(0, monto_total - monto_pagado)), 0) AS saldo FROM facturas WHERE estado NOT IN ('PAGADA', 'ANULADA')")->fetch();

    // 6. Alertas de inventario con bajo stock
    $bajoStock = $pdo->query("SELECT codigo, nombre, categoria, stock_actual, stock_minimo FROM inventario WHERE stock_actual <= stock_minimo ORDER BY stock_actual ASC LIMIT 10")->fetchAll();

    jsonResponse([
        'ok' => true,
        'empresa' => 'PCG SpA',
        'fuente' => 'pcginformatica.cl (MySQL en vivo)',
        'timestamp' => date('c'),
        'ots' => [
            'total' => count($otsRows),
            'realizadas_total' => $realizadasCount,
            'entregadas' => (int)($porEstadoOt['ENTREGADO'] ?? 0),
            'listas_para_entrega' => (int)($porEstadoOt['LISTO'] ?? 0),
            'en_curso_total' => $enCursoCount,
            'por_estado' => $porEstadoOt,
            'montos' => [
                'total_facturable_clp' => $totalFacturable,
                'pagado_clp' => $totalPagado,
                'pendiente_pago_clp' => $totalPendientePago,
            ],
            'ultimas_realizadas' => $ultimasRealizadas,
            'activas_en_taller' => $activasEnTaller,
        ],
        'tickets' => [
            'total' => count($ticketsRows),
            'por_estado' => $porEstadoTicket,
            'pendientes' => $ticketsPendientes,
        ],
        'tareas' => [
            'por_estado' => $porEstadoTarea,
        ],
        'proyectos_web' => [
            'total' => count($proyRows),
            'activos' => $proyActivos,
            'por_cobrar_clp' => $proyPorCobrar,
            'detalle' => $proyDetalle,
        ],
        'finanzas_mes_actual' => [
            'mes' => $mesActual,
            'ingresos_clp' => $ingresosMes,
            'egresos_clp' => $egresosMes,
            'balance_clp' => $ingresosMes - $egresosMes,
            'facturas_pendientes_count' => (int)($factPend['cnt'] ?? 0),
            'facturas_pendientes_clp' => (int)($factPend['saldo'] ?? 0),
        ],
        'inventario_bajo_stock' => $bajoStock,
    ]);
} catch (\Throwable $e) {
    jsonError('Error al consultar resumen IA en MySQL: ' . $e->getMessage(), 500);
}

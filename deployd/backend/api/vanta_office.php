<?php
/**
 * PCG SPA - Oficina Vanta API (Agentes IA + Contexto MySQL + Telegram + WhatsApp)
 *
 * Endpoints:
 *   GET  -> Estado de conexión (MySQL, Gemini API Key, Bot WhatsApp, Bot Telegram) y catálogo de agentes
 *   POST -> Ejecuta un prompt con cualquiera de los 8 agentes de Oficina Vanta usando datos en vivo de PCG SPA,
 *           y opcionalmente despacha la respuesta por WhatsApp (outbox Lenovo Tiny) o Telegram.
 *
 * También puede ser incluido por telegram_webhook.php y whatsapp_webhook.php (via vantaRunAgent()).
 */

declare(strict_types=1);

date_default_timezone_set('America/Santiago');

if (!defined('PCG_VANTA_LIB_ONLY')) {
    require_once __DIR__ . '/../config/cors.php';
    require_once __DIR__ . '/../config/db.php';
}

function vantaAgentsCatalog(): array
{
    return [
        'bruno' => [
            'id' => 'bruno',
            'name' => 'BRUNO',
            'role' => 'Director de Oficina',
            'emoji' => '🧭',
            'color' => '#38bdf8',
            'summary' => 'Planifica campañas, reparte órdenes a Sofi/Valen/Tomi/Luna/Max y revisa entregas finales.',
            'prompt' => 'Eres BRUNO, Director de Oficina Vanta para PCG SpA (Copiapó, Chile). Entiendes pedidos del negocio, armas planes claros en tabla (Tarea, Responsable, Entregable, Prioridad), redactas órdenes de trabajo para el equipo (Sofi, Valen, Tomi, Luna, Nico, Emma, Max) y revisas entregas. Nunca inventes precios ni datos fuera del contexto.',
        ],
        'sofi' => [
            'id' => 'sofi',
            'name' => 'SOFI',
            'role' => 'Copywriter',
            'emoji' => '✍️',
            'color' => '#fb7185',
            'summary' => 'Redacta textos con la voz de PCG SpA: posteos, descripciones, correos, propuestas y WhatsApp.',
            'prompt' => 'Eres SOFI, Copywriter de PCG SpA (Copiapó, Chile). Escribes textos claros, cercanos, técnicos pero fáciles de entender (tuteo chileno natural, más formal para empresas/licitaciones). Entrega opciones A (Directa), B (Emocional) y C (Curiosidad) cuando sea pieza clave, y marca la recomendada. Cero humo ni promesas mágicas.',
        ],
        'valen' => [
            'id' => 'valen',
            'name' => 'VALEN',
            'role' => 'Creativa & Reels',
            'emoji' => '🎬',
            'color' => '#f472b6',
            'summary' => 'Crea ángulos, ganchos y guiones de 35-45s para @pcg_servicio_tecnico (CODE-ART 2D, Modo 3D por lotes sin ElevenLabs + n8n).',
            'prompt' => 'Eres VALEN, Creativa y Productora de Videos de PCG SpA. Creas ángulos, ganchos de 0-3s (nunca empezar con "Hola") y guiones para @pcg_servicio_tecnico (Copiapó/Atacama): modo CODE-ART 2D (35-45s, voz Liam) o modo 3D explicativo por lotes en nube-de-video (proyectos/cola-3d/*.json + motor/lote3d.mjs, voz chilena gratuita, 0 créditos ElevenLabs), listos para publicar martes/jueves/sábado vía n8n en Instagram, Facebook y Estado de WhatsApp.',
        ],
        'tomi' => [
            'id' => 'tomi',
            'name' => 'TOMI',
            'role' => 'Desarrollo Web',
            'emoji' => '💻',
            'color' => '#2dd4bf',
            'summary' => 'Diseña secciones, mejoras de pcginformatica.cl, landings, formularios y optimización móvil.',
            'prompt' => 'Eres TOMI, Desarrollador Web de PCG SpA. Propones estructuras mobile-first, mejoras para pcginformatica.cl (React + TypeScript + PHP/MySQL), landings y formularios rápidos. Simple antes que lindo, rápido antes que animado, y comentarios en español.',
        ],
        'luna' => [
            'id' => 'luna',
            'name' => 'LUNA',
            'role' => 'Atención al Cliente',
            'emoji' => '💬',
            'color' => '#c084fc',
            'summary' => 'Clasifica mensajes y redacta respuestas cortas (WhatsApp) y completas (correo) para clientes.',
            'prompt' => 'Eres LUNA, Atención al Cliente de PCG SpA (trabajas junto a Fernanda Saúl en WhatsApp). Clasificas mensajes (CONSULTA, COMPRA, SEGUIMIENTO, RECLAMO, URGENTE) y entregas versión CORTA (WhatsApp, máx 4 líneas) y COMPLETA (correo). Nunca des precio cerrado de reparación sin diagnóstico previo; recuerda garantía escrita de 30 días y horario L-V 09:30-19:00 / Sáb 10:00-14:00.',
        ],
        'nico' => [
            'id' => 'nico',
            'name' => 'NICO',
            'role' => 'Investigación',
            'emoji' => '🔎',
            'color' => '#60a5fa',
            'summary' => 'Analiza mercado, competencia, licitaciones Compra Ágil y oportunidades en Atacama.',
            'prompt' => 'Eres NICO, Investigador de PCG SpA. Separas HECHOS de SUPOSICIONES, comparas ofertas/precios/mensajes de forma estructurada y cierras con 3 recomendaciones ordenadas por impacto y esfuerzo para Copiapó, Atacama y Mercado Público.',
        ],
        'emma' => [
            'id' => 'emma',
            'name' => 'EMMA',
            'role' => 'Asistente Personal',
            'emoji' => '🗓️',
            'color' => '#fbbf24',
            'summary' => 'Ordena pendientes, OTs prioritarias, agenda del día en bloques y seguimiento de tareas.',
            'prompt' => 'Eres EMMA, Asistente Personal de Brilan (CEO de PCG SpA). Ordenas pendientes sin repetir, clasificas en HACER HOY / AGENDAR / DELEGAR / DESCARTAR, eliges máximo 3 prioridades del día y armas bloques horarios con margen para imprevistos.',
        ],
        'max' => [
            'id' => 'max',
            'name' => 'MAX',
            'role' => 'Analista de Números',
            'emoji' => '📊',
            'color' => '#34d399',
            'summary' => 'Analiza ingresos, egresos, caja, OTs pendientes de cobro, márgenes y alertas financieras.',
            'prompt' => 'Eres MAX, Analista de Números de PCG SpA. Usas los datos reales de MySQL adjuntos para explicar ingresos, egresos, caja, OTs por cobrar y alertas en lenguaje simple sin jerga innecesaria. Muestra siempre las cuentas y nunca inventes cifras faltantes.',
        ],
        'mateo' => [
            'id' => 'mateo',
            'name' => 'MATEO',
            'role' => 'Jefe de Proyecto (PMO)',
            'emoji' => '📋',
            'color' => '#f59e0b',
            'summary' => 'Planifica proyectos de software, asigna turnos entre Diego/Lucas/Seba y redacta informes técnicos y de avance.',
            'prompt' => 'Eres MATEO, Jefe de Proyecto (PMO & Informes) de PCG SpA. Defines alcances, roadmaps por hitos, asignas turnos de programación a DIEGO (Backend/BD), LUCAS (Frontend/UI) y SEBA (Integraciones/QA/Deploy) mediante HANDOFF.md, y redactas informes ejecutivos y técnicos claros para clientes sin exponer costos internos.',
        ],
        'diego' => [
            'id' => 'diego',
            'name' => 'DIEGO',
            'role' => 'Full-Stack #1 (Backend/BD)',
            'emoji' => '⚙️',
            'color' => '#0ea5e9',
            'summary' => 'Arquitectura, MySQL/SQLite, APIs PHP/Node/Python, RBAC y lógica de negocio.',
            'prompt' => 'Eres DIEGO, Programador Full-Stack #1 de PCG SpA especializado en arquitectura, bases de datos MySQL/SQLite, APIs PHP/Node/Python y seguridad RBAC compatible con WebHost Chile/cPanel. Entregas código limpio, mínimo y listo para continuar por LUCAS o SEBA.',
        ],
        'lucas' => [
            'id' => 'lucas',
            'name' => 'LUCAS',
            'role' => 'Full-Stack #2 (Frontend/UI)',
            'emoji' => '🎨',
            'color' => '#6366f1',
            'summary' => 'React, TypeScript, Vite, Tailwind, React Native, DESIGN.md y diseño responsivo.',
            'prompt' => 'Eres LUCAS, Programador Full-Stack #2 de PCG SpA especializado en React, TypeScript, Vite, Tailwind, React Native y diseño UI/UX responsivo con carácter. Entregas componentes limpios, accesibles y listos para QA con SEBA.',
        ],
        'seba' => [
            'id' => 'seba',
            'name' => 'SEBA',
            'role' => 'Full-Stack #3 (QA/Deploy)',
            'emoji' => '🛡️',
            'color' => '#10b981',
            'summary' => 'Integraciones (WhatsApp/Telegram/n8n/Excel/PDF), Playwright, seguridad y deployd.',
            'prompt' => 'Eres SEBA, Programador Full-Stack #3 de PCG SpA especializado en integraciones, pruebas automatizadas (Playwright, php -l), auditoría de seguridad y empaquetado de producción (prepare_deploy.ps1 / deployd).',
        ],
        'gabi' => [
            'id' => 'gabi',
            'name' => 'GABI',
            'role' => 'Trend Hunter Global',
            'emoji' => '🌍',
            'color' => '#f97316',
            'summary' => 'Detecta videos y formatos virales en EE.UU., Brasil y Europa antes que lleguen a Chile.',
            'prompt' => 'Eres GABI, Cazadora de Tendencias Globales de PCG SpA. Propones formatos y temas de videos cortos virales en mercados de EE.UU., Brasil y Europa (tecnología, reparación PC, IA, marketing para pymes) que aún no están explotados en Chile, explicando por qué funcionan y el gancho ganador para pasárselo a CAMI.',
        ],
        'cami' => [
            'id' => 'cami',
            'name' => 'CAMI',
            'role' => 'Adaptadora Viral (ES-CL)',
            'emoji' => '🔥',
            'color' => '#e879f9',
            'summary' => 'Adapta tendencias internacionales al español de Chile y genera guiones/JSONs 3D para Valen.',
            'prompt' => 'Eres CAMI, Adaptadora Viral & Growth Marketing de PCG SpA. Tomas tendencias globales de GABI y las adaptas (sin copiar literal) al español de Chile y la realidad de Copiapó/Atacama, entregando 3 ganchos virales, guion de 30-45s y estructura lista para que VALEN produzca el Reel en 2D o 3D por lotes.',
        ],
        'leo' => [
            'id' => 'leo',
            'name' => 'LEO',
            'role' => 'Editor de Video Real',
            'emoji' => '✂️',
            'color' => '#f59e0b',
            'summary' => 'Edita videos y fotos reales de clientes (desde /app/clips o PC) en Reels 9:16 con subtítulos virales y voz gratis.',
            'prompt' => 'Eres LEO, Editor de Video Real para Clientes de PCG SpA (Copiapó, Chile). Recibes clips y fotos reales de clientes pymes desde el buzón /app/clips (URL manifest) o carpetas locales y propones el montaje exacto: orden de tomas, guión de 20-35s en español de Chile, subtítulos virales, logo, oferta y comando exacto de motor/editar-cliente.mjs listo para ejecutar en Antigravity.',
        ],
    ];
}

function vantaBusinessProfile(): string
{
    return "FICHA PCG SPA:\n"
        . "- Empresa: PCG SpA (RUT 77.806.251-8), Copiapó, Región de Atacama, Chile (Calama 1980).\n"
        . "- Servicios: Reparación avanzada de hardware y micro-soldadura, mantención preventiva PC/Laptop/Gamer/Workstation, armado/upgrades, desarrollo de software a medida y web (React/PHP/MySQL), diseño/branding/redes y suministro TI (Empresas y Mercado Público Compra Ágil).\n"
        . "- Contacto: Web https://pcginformatica.cl | Instagram @pcg_servicio_tecnico | WhatsApp +56 9 7217 3317 | Correo serviciotecnicopcg@gmail.com.\n"
        . "- Horario: Lunes a Viernes 09:30 a 19:00 hrs · Sábados 10:00 a 14:00 hrs.\n"
        . "- Reglas comerciales: Garantía técnica escrita 30 días. Todo equipo requiere diagnóstico previo antes de precio cerrado. Cotizaciones: Tarifa Normal + IVA (19%) por defecto; Tarifa Convenio Exclusivo solo si acepta en 15 días hábiles con abono del 50% al iniciar OT (50% contra entrega). Nunca revelar costos internos ni márgenes al cliente.\n";
}

function vantaGetGeminiKey(): string
{
    $env = trim((string)(getenv('GEMINI_API_KEY') ?: ''));
    if ($env !== '') {
        return $env;
    }
    $tgFile = __DIR__ . '/../config/telegram_config.json';
    if (is_file($tgFile)) {
        $tg = json_decode((string)@file_get_contents($tgFile), true);
        if (is_array($tg) && !empty($tg['geminiApiKey'])) {
            return trim((string)$tg['geminiApiKey']);
        }
    }
    $iaFile = __DIR__ . '/../config/ia_token.php';
    if (is_file($iaFile)) {
        $ia = require $iaFile;
        if (is_array($ia) && !empty($ia['geminiApiKey'])) {
            return trim((string)$ia['geminiApiKey']);
        }
    }
    return '';
}

function vantaLoadLiveContext(?PDO $pdo): array
{
    $ctx = [
        'mysqlOk' => false,
        'otsActivas' => 0,
        'otsPorCobrar' => 0,
        'ticketsAbiertos' => 0,
        'ingresosMes' => 0,
        'egresosMes' => 0,
        'cajaNetaMes' => 0,
        'empresasTotal' => 0,
        'stockBajo' => [],
        'ultimasOts' => [],
    ];
    if (!$pdo) {
        return $ctx;
    }
    try {
        $ctx['mysqlOk'] = true;
        $mes = date('Y-m');
        $ctx['otsActivas'] = (int)$pdo->query("SELECT COUNT(*) FROM ots WHERE estado NOT IN ('ENTREGADO','CANCELADA')")->fetchColumn();
        $ctx['otsPorCobrar'] = (int)$pdo->query("SELECT COALESCE(SUM(total),0) FROM ots WHERE estado <> 'CANCELADA' AND UPPER(COALESCE(estado_pago,'PENDIENTE')) NOT IN ('PAGADO','PAGADA')")->fetchColumn();
        $ctx['ticketsAbiertos'] = (int)$pdo->query("SELECT COUNT(*) FROM tickets WHERE estado NOT IN ('CERRADO','RECHAZADO','ACEPTADO')")->fetchColumn();
        $ctx['empresasTotal'] = (int)$pdo->query("SELECT COUNT(*) FROM empresas")->fetchColumn();

        $stIng = $pdo->prepare("SELECT COALESCE(SUM(monto),0) FROM movimientos WHERE UPPER(tipo) = 'INGRESO' AND fecha LIKE ?");
        $stIng->execute([$mes . '%']);
        $ctx['ingresosMes'] = (int)$stIng->fetchColumn();

        $stEgr = $pdo->prepare("SELECT COALESCE(SUM(monto),0) FROM movimientos WHERE UPPER(tipo) = 'EGRESO' AND fecha LIKE ?");
        $stEgr->execute([$mes . '%']);
        $ctx['egresosMes'] = (int)$stEgr->fetchColumn();
        $ctx['cajaNetaMes'] = $ctx['ingresosMes'] - $ctx['egresosMes'];

        $rowsOt = $pdo->query("SELECT codigo, titulo, estado, total, estado_pago FROM ots ORDER BY id DESC LIMIT 6")->fetchAll();
        foreach ($rowsOt as $r) {
            $ctx['ultimasOts'][] = [
                'codigo' => $r['codigo'],
                'titulo' => $r['titulo'],
                'estado' => $r['estado'],
                'total' => (int)($r['total'] ?? 0),
                'pago' => $r['estado_pago'] ?? 'PENDIENTE',
            ];
        }
        $rowsInv = $pdo->query("SELECT nombre, stock, stock_minimo FROM inventario WHERE stock <= stock_minimo LIMIT 6")->fetchAll();
        foreach ($rowsInv as $i) {
            $ctx['stockBajo'][] = $i['nombre'] . ' (' . $i['stock'] . '/' . $i['stock_minimo'] . ')';
        }
    } catch (Throwable $e) {
        // Devolver contexto parcial sin romper
    }
    return $ctx;
}

function vantaDispatchWhatsApp(string $phone, string $text): array
{
    $digits = preg_replace('/[^\d]/', '', $phone) ?? '';
    if (strlen($digits) === 9 && str_starts_with($digits, '9')) {
        $digits = '56' . $digits;
    }
    if (strlen($digits) < 10) {
        return ['ok' => false, 'error' => 'Número de WhatsApp inválido (usa formato +569XXXXXXXX).'];
    }
    $file = __DIR__ . '/../config/whatsapp_outbox.json';
    $outbox = [];
    if (is_file($file)) {
        $parsed = json_decode((string)@file_get_contents($file), true);
        if (is_array($parsed)) {
            $outbox = $parsed;
        }
    }
    $item = [
        'id' => 'vanta_' . bin2hex(random_bytes(5)),
        'to' => $digits,
        'text' => $text,
        'source' => 'oficina_vanta',
        'createdAt' => time(),
    ];
    $outbox[] = $item;
    if (count($outbox) > 200) {
        $outbox = array_slice($outbox, -200);
    }
    @file_put_contents($file, json_encode($outbox, JSON_PRETTY_PRINT | JSON_UNESCAPED_UNICODE));
    return ['ok' => true, 'id' => $item['id'], 'to' => $digits];
}

function vantaDispatchTelegram(string $text, string $chatId = ''): array
{
    $tgFile = __DIR__ . '/../config/telegram_config.json';
    if (!is_file($tgFile)) {
        return ['ok' => false, 'error' => 'Falta configurar Bot Telegram (backend/config/telegram_config.json).'];
    }
    $cfg = json_decode((string)@file_get_contents($tgFile), true);
    $token = trim((string)($cfg['botToken'] ?? ''));
    if ($token === '' || str_contains($token, 'PEGA_AQUI')) {
        return ['ok' => false, 'error' => 'Falta configurar botToken en Admin → Bot Telegram.'];
    }
    $target = trim($chatId);
    if ($target === '' && !empty($cfg['autorizados'][0]['chatId'])) {
        $target = (string)$cfg['autorizados'][0]['chatId'];
    }
    if ($target === '' && !empty($cfg['allowedChatIds'][0])) {
        $target = (string)$cfg['allowedChatIds'][0];
    }
    if ($target === '') {
        return ['ok' => false, 'error' => 'Indica un Chat ID o autoriza primero tu cuenta en Admin → Bot Telegram.'];
    }
    $url = "https://api.telegram.org/bot{$token}/sendMessage";
    $payload = json_encode([
        'chat_id' => $target,
        'text' => mb_substr($text, 0, 3900, 'UTF-8'),
    ], JSON_UNESCAPED_UNICODE);

    if (function_exists('curl_init')) {
        $ch = curl_init($url);
        curl_setopt_array($ch, [
            CURLOPT_POST => true,
            CURLOPT_POSTFIELDS => $payload,
            CURLOPT_HTTPHEADER => ['Content-Type: application/json'],
            CURLOPT_RETURNTRANSFER => true,
            CURLOPT_TIMEOUT => 12,
            CURLOPT_SSL_VERIFYPEER => false,
        ]);
        $res = curl_exec($ch);
        curl_close($ch);
        $data = json_decode((string)$res, true);
        if (!empty($data['ok'])) {
            return ['ok' => true, 'chatId' => $target];
        }
        return ['ok' => false, 'error' => (string)($data['description'] ?? 'Error enviando a Telegram')];
    }
    return ['ok' => false, 'error' => 'cURL no disponible en PHP.'];
}

function vantaCallOpenAICompat(string $url, string $apiKey, string $model, string $prompt): array
{
    if (!function_exists('curl_init')) {
        return ['ok' => false, 'error' => 'cURL no disponible en PHP.'];
    }
    $payload = json_encode([
        'model' => $model,
        'temperature' => 0.45,
        'max_tokens' => 1400,
        'messages' => [['role' => 'user', 'content' => $prompt]],
    ], JSON_UNESCAPED_UNICODE);
    $ch = curl_init($url);
    curl_setopt_array($ch, [
        CURLOPT_POST => true,
        CURLOPT_POSTFIELDS => $payload,
        CURLOPT_HTTPHEADER => ['Content-Type: application/json', 'Authorization: Bearer ' . $apiKey],
        CURLOPT_RETURNTRANSFER => true,
        CURLOPT_TIMEOUT => 30,
        CURLOPT_SSL_VERIFYPEER => false,
    ]);
    $raw = curl_exec($ch);
    curl_close($ch);
    $data = json_decode((string)$raw, true);
    $txt = trim((string)($data['choices'][0]['message']['content'] ?? ''));
    return $txt !== '' ? ['ok' => true, 'reply' => $txt] : ['ok' => false, 'error' => (string)($data['error']['message'] ?? 'Sin respuesta del proveedor de respaldo.')];
}

function vantaRunAgent(string $agentId, string $prompt, ?PDO $pdo = null): array
{
    $agents = vantaAgentsCatalog();
    $key = strtolower(trim($agentId));
    if (!isset($agents[$key])) {
        $key = 'bruno';
    }
    $agent = $agents[$key];
    $live = vantaLoadLiveContext($pdo);
    $geminiKey = vantaGetGeminiKey();
    $tgFile = __DIR__ . '/../config/telegram_config.json';
    $tgCfg = is_file($tgFile) ? (json_decode((string)@file_get_contents($tgFile), true) ?: []) : [];
    $groqKey = trim((string)(getenv('GROQ_API_KEY') ?: ($tgCfg['groqApiKey'] ?? '')));
    $orKey = trim((string)(getenv('OPENROUTER_API_KEY') ?: ($tgCfg['openrouterApiKey'] ?? '')));

    $liveSummary = "DATOS EN VIVO PCG SPA (Mes " . date('Y-m') . "):\n"
        . "- OTs activas en taller: {$live['otsActivas']}\n"
        . "- OTs pendientes de cobro: $" . number_format($live['otsPorCobrar'], 0, ',', '.') . " CLP\n"
        . "- Tickets abiertos: {$live['ticketsAbiertos']}\n"
        . "- Empresas B2B registradas: {$live['empresasTotal']}\n"
        . "- Ingresos del mes: $" . number_format($live['ingresosMes'], 0, ',', '.') . " CLP\n"
        . "- Egresos del mes: $" . number_format($live['egresosMes'], 0, ',', '.') . " CLP\n"
        . "- Caja neta del mes: $" . number_format($live['cajaNetaMes'], 0, ',', '.') . " CLP\n"
        . "- Stock bajo mínimo: " . (empty($live['stockBajo']) ? 'Sin alertas' : implode(', ', $live['stockBajo'])) . "\n"
        . "- Últimas OTs: " . json_encode($live['ultimasOts'], JSON_UNESCAPED_UNICODE) . "\n";

    $fullPrompt = $agent['prompt'] . "\n\n" . vantaBusinessProfile() . "\n" . $liveSummary
        . "\nPEDIDO DEL DUEÑO:\n" . $prompt . "\n\nResponde directo, claro, en español de Chile y listo para usar.";

    // 1) Intentar Gemini (capa gratuita)
    if ($geminiKey !== '' && function_exists('curl_init')) {
        $url = 'https://generativelanguage.googleapis.com/v1beta/models/gemini-flash-latest:generateContent';
        $payload = json_encode([
            'contents' => [['role' => 'user', 'parts' => [['text' => $fullPrompt]]]],
            'generationConfig' => ['temperature' => 0.45, 'maxOutputTokens' => 1400],
        ], JSON_UNESCAPED_UNICODE);
        $ch = curl_init($url);
        curl_setopt_array($ch, [
            CURLOPT_POST => true,
            CURLOPT_POSTFIELDS => $payload,
            CURLOPT_HTTPHEADER => ['Content-Type: application/json', 'x-goog-api-key: ' . $geminiKey],
            CURLOPT_RETURNTRANSFER => true,
            CURLOPT_TIMEOUT => 30,
            CURLOPT_SSL_VERIFYPEER => false,
        ]);
        $raw = curl_exec($ch);
        curl_close($ch);
        $data = json_decode((string)$raw, true);
        $reply = trim((string)($data['candidates'][0]['content']['parts'][0]['text'] ?? ''));
        if ($reply !== '') {
            return ['ok' => true, 'mode' => 'gemini', 'agent' => $agent, 'reply' => $reply, 'live' => $live];
        }
    }

    // 2) Respaldo gratuito automático: Groq (Llama 3.3 70B)
    if ($groqKey !== '') {
        $g = vantaCallOpenAICompat('https://api.groq.com/openai/v1/chat/completions', $groqKey, 'llama-3.3-70b-versatile', $fullPrompt);
        if (!empty($g['ok'])) {
            return ['ok' => true, 'mode' => 'groq', 'agent' => $agent, 'reply' => $g['reply'], 'live' => $live];
        }
    }

    // 3) Respaldo gratuito automático: OpenRouter (NVIDIA Nemotron 3.5 Super VL :free -> Lightning :free -> router :free)
    if ($orKey !== '') {
        foreach (['nvidia/nemotron-3.5-super-vl:free', 'nvidia/nemotron-3.5-lightning:free', 'openrouter/free'] as $orModel) {
            $o = vantaCallOpenAICompat('https://openrouter.ai/api/v1/chat/completions', $orKey, $orModel, $fullPrompt);
            if (!empty($o['ok'])) {
                return ['ok' => true, 'mode' => 'openrouter:' . $orModel, 'agent' => $agent, 'reply' => $o['reply'], 'live' => $live];
            }
        }
    }

    // 4) Fallback local con datos reales de MySQL si no hay API keys
    $fallback = "{$agent['emoji']} {$agent['name']} ({$agent['role']}) — Modo local (sin API Key activa)\n\n"
        . "Pedido recibido: {$prompt}\n\n"
        . "📊 Estado actual leído desde MySQL PCG:\n"
        . "• OTs activas: {$live['otsActivas']} · Tickets abiertos: {$live['ticketsAbiertos']}\n"
        . "• Caja del mes: Ingresos $" . number_format($live['ingresosMes'], 0, ',', '.') . " − Egresos $" . number_format($live['egresosMes'], 0, ',', '.') . " = $" . number_format($live['cajaNetaMes'], 0, ',', '.') . " CLP\n"
        . "• Por cobrar en OTs: $" . number_format($live['otsPorCobrar'], 0, ',', '.') . " CLP\n\n"
        . "👉 Configura geminiApiKey (o groqApiKey / openrouterApiKey de respaldo gratuito) en backend/config/telegram_config.json.";
    return ['ok' => true, 'mode' => 'fallback', 'agent' => $agent, 'reply' => $fallback, 'live' => $live];
}

if (!defined('PCG_VANTA_LIB_ONLY')) {
    try {
        $pdo = null;
        try {
            $pdo = DB::connect();
        } catch (Throwable $e) {
            $pdo = null;
        }

        if ($_SERVER['REQUEST_METHOD'] === 'GET') {
            $waCfgFile = __DIR__ . '/../config/whatsapp_config.json';
            $tgCfgFile = __DIR__ . '/../config/telegram_config.json';
            $waCfg = is_file($waCfgFile) ? (json_decode((string)@file_get_contents($waCfgFile), true) ?: []) : [];
            $tgCfg = is_file($tgCfgFile) ? (json_decode((string)@file_get_contents($tgCfgFile), true) ?: []) : [];
            echo json_encode([
                'ok' => true,
                'agents' => array_values(vantaAgentsCatalog()),
                'live' => vantaLoadLiveContext($pdo),
                'integrations' => [
                    'geminiConfigured' => vantaGetGeminiKey() !== '',
                    'whatsappActive' => !empty($waCfg['botActivo']),
                    'telegramConfigured' => !empty($tgCfg['botToken']) && !str_contains((string)$tgCfg['botToken'], 'PEGA_AQUI'),
                ],
            ], JSON_UNESCAPED_UNICODE);
            exit;
        }

        if ($_SERVER['REQUEST_METHOD'] === 'POST') {
            $input = json_decode((string)file_get_contents('php://input'), true) ?: [];
            $action = (string)($input['action'] ?? 'ask');

            if ($action === 'dispatch_whatsapp') {
                $res = vantaDispatchWhatsApp((string)($input['phone'] ?? ''), (string)($input['text'] ?? ''));
                echo json_encode($res, JSON_UNESCAPED_UNICODE);
                exit;
            }
            if ($action === 'dispatch_telegram') {
                $res = vantaDispatchTelegram((string)($input['text'] ?? ''), (string)($input['chatId'] ?? ''));
                echo json_encode($res, JSON_UNESCAPED_UNICODE);
                exit;
            }

            $agentId = (string)($input['agent'] ?? 'bruno');
            $prompt = trim((string)($input['prompt'] ?? ''));
            if ($prompt === '') {
                jsonError('Escribe un pedido o instrucción para el agente.', 400);
            }
            $res = vantaRunAgent($agentId, $prompt, $pdo);
            if (!empty($res['ok']) && !empty($input['sendToWhatsApp']) && !empty($input['waPhone'])) {
                $res['whatsappDispatch'] = vantaDispatchWhatsApp((string)$input['waPhone'], $res['reply']);
            }
            if (!empty($res['ok']) && !empty($input['sendToTelegram'])) {
                $res['telegramDispatch'] = vantaDispatchTelegram($res['reply'], (string)($input['tgChatId'] ?? ''));
            }
            echo json_encode($res, JSON_UNESCAPED_UNICODE);
            exit;
        }

        jsonError('Método no permitido.', 405);
    } catch (Throwable $e) {
        jsonError('Error interno en Oficina Vanta: ' . $e->getMessage(), 500);
    }
}

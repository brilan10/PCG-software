import { useEffect, useState } from 'react'
import { API_URL } from '@/lib/store'
import { Button } from '@/components/ui/button'

interface VantaAgent {
  id: string
  name: string
  role: string
  emoji: string
  color: string
  summary: string
}

interface VantaLive {
  mysqlOk: boolean
  otsActivas: number
  otsPorCobrar: number
  ticketsAbiertos: number
  ingresosMes: number
  egresosMes: number
  cajaNetaMes: number
  empresasTotal: number
  stockBajo: string[]
}

interface VantaIntegrations {
  geminiConfigured: boolean
  whatsappActive: boolean
  telegramConfigured: boolean
}

const DEFAULT_AGENTS: VantaAgent[] = [
  { id: 'bruno', name: 'BRUNO', role: 'Director de Oficina', emoji: '🧭', color: '#38bdf8', summary: 'Planifica campañas, reparte órdenes al equipo y revisa entregas.' },
  { id: 'sofi', name: 'SOFI', role: 'Copywriter', emoji: '✍️', color: '#fb7185', summary: 'Textos con la voz de PCG SpA: posteos, correos, propuestas y WhatsApp.' },
  { id: 'valen', name: 'VALEN', role: 'Creativa & Reels', emoji: '🎬', color: '#f472b6', summary: 'Ángulos, ganchos y guiones de 35-45s para @pcg_servicio_tecnico (CODE-ART + n8n).' },
  { id: 'tomi', name: 'TOMI', role: 'Desarrollo Web', emoji: '💻', color: '#2dd4bf', summary: 'Mejoras web de pcginformatica.cl, landings y formularios.' },
  { id: 'luna', name: 'LUNA', role: 'Atención al Cliente', emoji: '💬', color: '#c084fc', summary: 'Respuestas cortas (WhatsApp) y completas (correo) para clientes y reclamos.' },
  { id: 'nico', name: 'NICO', role: 'Investigación', emoji: '🔎', color: '#60a5fa', summary: 'Competencia, mercado local en Atacama y oportunidades Compra Ágil.' },
  { id: 'emma', name: 'EMMA', role: 'Asistente Personal', emoji: '🗓️', color: '#fbbf24', summary: 'Prioridades del día, OTs urgentes y agenda por bloques.' },
  { id: 'max', name: 'MAX', role: 'Analista de Números', emoji: '📊', color: '#34d399', summary: 'Caja del mes, ingresos/egresos, cuentas por cobrar y alertas financieras.' },
  { id: 'mateo', name: 'MATEO', role: 'Jefe de Proyecto (PMO)', emoji: '📋', color: '#f59e0b', summary: 'Planifica proyectos de software, asigna turnos (Diego/Lucas/Seba) y redacta informes técnicos.' },
  { id: 'diego', name: 'DIEGO', role: 'Full-Stack #1 (Backend/BD)', emoji: '⚙️', color: '#0ea5e9', summary: 'Arquitectura, MySQL/SQLite, APIs PHP/Node/Python y seguridad RBAC.' },
  { id: 'lucas', name: 'LUCAS', role: 'Full-Stack #2 (Frontend/UI)', emoji: '🎨', color: '#6366f1', summary: 'React, TypeScript, Vite, Tailwind, React Native y diseño responsivo.' },
  { id: 'seba', name: 'SEBA', role: 'Full-Stack #3 (QA/Deploy)', emoji: '🛡️', color: '#10b981', summary: 'Integraciones (WhatsApp/Telegram/n8n), Playwright, seguridad y deployd.' },
  { id: 'gabi', name: 'GABI', role: 'Trend Hunter Global', emoji: '🌍', color: '#f97316', summary: 'Detecta videos y formatos virales en EE.UU., Brasil y Europa antes de que lleguen a Chile.' },
  { id: 'cami', name: 'CAMI', role: 'Adaptadora Viral (ES-CL)', emoji: '🔥', color: '#e879f9', summary: 'Adapta tendencias extranjeras al español de Chile y arma guiones/JSONs 3D para Valen.' },
  { id: 'leo', name: 'LEO', role: 'Editor de Video Real', emoji: '✂️', color: '#f59e0b', summary: 'Edita clips y fotos reales de clientes (desde /app/clips) en Reels 9:16 con subtítulos virales y voz gratis.' },
]

const QUICK_PROMPTS: Record<string, string[]> = {
  bruno: [
    'Ármame un plan semanal para captar empresas en Copiapó con mantención preventiva',
    'Resume qué tareas prioritarias debemos atacar hoy según las OTs y tickets activos',
  ],
  sofi: [
    'Escribe 3 versiones de un post de Instagram sobre microsoldadura con informe térmico en Copiapó',
    'Redacta un mensaje de WhatsApp para ofrecer nuestro convenio preventivo a una pyme local',
  ],
  valen: [
    'Propón 5 ángulos y 1 guion de 40 segundos para un Reel de @pcg_servicio_tecnico (CODE-ART)',
    'Crea un guion explicando por qué se sobrecalientan los notebooks gamer y cómo lo resolvemos',
  ],
  tomi: [
    'Propón 3 mejoras de conversión para la portada de pcginformatica.cl en celular',
    'Diseña la estructura de una sección de preguntas frecuentes sobre garantía y diagnóstico',
  ],
  luna: [
    'Un cliente pregunta por WhatsApp cuánto sale arreglar un notebook mojado sin traerlo aún. Dame respuesta corta y correo',
    'Redacta una respuesta empática para un cliente que consulta por atraso en un repuesto externo',
  ],
  nico: [
    'Identifica 3 oportunidades para destacar PCG SpA en Compra Ágil y empresas de Atacama',
    'Compara cómo debemos posicionar mantención preventiva B2B frente a soporte reactivo',
  ],
  emma: [
    'Con las OTs y tickets abiertos de hoy, dime las 3 prioridades del día y arma bloques horarios',
    'Organiza un checklist de cierre semanal para revisar caja, OTs pendientes y Reels de la semana',
  ],
  max: [
    'Analiza la caja del mes actual, ingresos vs egresos y qué monto queda por cobrar en OTs',
    'Dame 3 alertas o acciones financieras para esta semana según los números reales de PCG',
  ],
  mateo: [
    'Redacta un informe ejecutivo de avance técnico para entregar a un cliente empresa de PCG SpA',
    'Arma el roadmap por turnos (Diego -> Lucas -> Seba) para crear un sistema web a medida para una pyme',
  ],
  diego: [
    'Diseña el esquema MySQL y endpoints PHP/REST para un módulo nuevo con RBAC',
    'Revisa qué tablas y endpoints se necesitan para conectar un sistema nuevo a cPanel WebHost Chile',
  ],
  lucas: [
    'Propón el DESIGN.md y estructura de pantallas responsivas (PC, tablet y móvil) para una nueva app React',
    'Diseña un panel limpio y rápido para mostrar avance de proyectos a clientes',
  ],
  seba: [
    'Arma el checklist de QA, pruebas Playwright y seguridad antes de subir a producción',
    'Propón cómo integrar notificaciones automáticas por WhatsApp y Telegram en un proyecto nuevo',
  ],
  gabi: [
    'Propón 5 formatos de Reels virales de EE.UU./Brasil sobre IA y negocios que aún no se ven en Chile',
    'Qué tendencias de videos de reparación de hardware y PC gamer están rompiéndola afuera este mes',
  ],
  cami: [
    'Adapta un formato viral de EE.UU. sobre por qué las pymes pierden ventas sin web al español de Chile',
    'Convierte una tendencia internacional de IA en un guion 3D de 35s listo para Valen y n8n',
  ],
  leo: [
    'Arma guión de 25s y plan de edición para un Reel real de tienda de mascotas con oferta en alimento de perro',
    'Prepara el comando de editar-cliente.mjs para descargar clips del buzón /app/clips y devolver el Reel editado',
  ],
}

const fmtClp = (n: number) => (n < 0 ? '-$' : '$') + Math.abs(Math.round(n || 0)).toLocaleString('es-CL')

export default function OficinaVantaPage() {
  const [tab, setTab] = useState<'agentes' | '3d'>('3d')
  const [agents, setAgents] = useState<VantaAgent[]>(DEFAULT_AGENTS)
  const [selected, setSelected] = useState<string>('bruno')
  const [prompt, setPrompt] = useState('')
  const [reply, setReply] = useState('')
  const [replyAgent, setReplyAgent] = useState<VantaAgent | null>(null)
  const [loading, setLoading] = useState(false)
  const [live, setLive] = useState<VantaLive | null>(null)
  const [integ, setInteg] = useState<VantaIntegrations>({
    geminiConfigured: false,
    whatsappActive: false,
    telegramConfigured: false,
  })
  const [waPhone, setWaPhone] = useState('+56972173317')
  const [sendingChannel, setSendingChannel] = useState<'' | 'wa' | 'tg' | 'emma'>('')
  const [notifyClients, setNotifyClients] = useState(false)
  const [statusMsg, setStatusMsg] = useState<{ tone: 'ok' | 'err' | 'info'; text: string } | null>(null)

  const currentAgent = agents.find((a) => a.id === selected) ?? agents[0]

  useEffect(() => {
    fetch(`${API_URL}/vanta_office.php`, { headers: { Accept: 'application/json' } })
      .then((r) => r.json())
      .then((data) => {
        if (data?.ok) {
          if (Array.isArray(data.agents) && data.agents.length) setAgents(data.agents)
          if (data.live) setLive(data.live)
          if (data.integrations) setInteg(data.integrations)
        }
      })
      .catch(() => {})
  }, [])

  const runPrompt = async (customText?: string) => {
    const q = (customText ?? prompt).trim()
    if (!q) return
    if (customText) setPrompt(customText)
    setLoading(true)
    setStatusMsg(null)
    try {
      const res = await fetch(`${API_URL}/vanta_office.php`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify({ action: 'ask', agent: selected, prompt: q }),
      })
      const data = await res.json().catch(() => null)
      if (!res.ok || !data?.ok) {
        setStatusMsg({ tone: 'err', text: data?.error || 'No se pudo conectar con vanta_office.php.' })
      } else {
        setReply(String(data.reply || ''))
        setReplyAgent(data.agent || currentAgent)
        if (data.live) setLive(data.live)
        setStatusMsg({
          tone: data.mode === 'gemini' ? 'ok' : 'info',
          text:
            data.mode === 'gemini'
              ? `${currentAgent.name} respondió usando los datos en vivo de PCG SpA.`
              : 'Respuesta generada en modo local. Configura Gemini API Key en Bot Telegram para activar IA completa.',
        })
      }
    } catch {
      setStatusMsg({ tone: 'err', text: 'Error de red al consultar Oficina Vanta.' })
    } finally {
      setLoading(false)
    }
  }

  const dispatchWhatsApp = async () => {
    if (!reply.trim()) return
    setSendingChannel('wa')
    setStatusMsg(null)
    try {
      const res = await fetch(`${API_URL}/vanta_office.php`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'dispatch_whatsapp', phone: waPhone, text: reply }),
      })
      const data = await res.json().catch(() => null)
      if (data?.ok) {
        setStatusMsg({ tone: 'ok', text: `Mensaje encolado en el Bot WhatsApp (Lenovo Tiny) para +${data.to}.` })
      } else {
        setStatusMsg({ tone: 'err', text: data?.error || 'No se pudo encolar el mensaje de WhatsApp.' })
      }
    } catch {
      setStatusMsg({ tone: 'err', text: 'Error enviando a WhatsApp.' })
    } finally {
      setSendingChannel('')
    }
  }

  const dispatchTelegram = async () => {
    if (!reply.trim()) return
    setSendingChannel('tg')
    setStatusMsg(null)
    try {
      const prefix = replyAgent ? `${replyAgent.emoji} ${replyAgent.name} (${replyAgent.role})\n\n` : ''
      const res = await fetch(`${API_URL}/vanta_office.php`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'dispatch_telegram', text: prefix + reply }),
      })
      const data = await res.json().catch(() => null)
      if (data?.ok) {
        setStatusMsg({ tone: 'ok', text: `Respuesta enviada a tu Telegram (Chat ${data.chatId}).` })
      } else {
        setStatusMsg({ tone: 'err', text: data?.error || 'No se pudo enviar a Telegram.' })
      }
    } catch {
      setStatusMsg({ tone: 'err', text: 'Error enviando a Telegram.' })
    } finally {
      setSendingChannel('')
    }
  }

  const dispatchEmmaDigest = async () => {
    setSendingChannel('emma')
    setStatusMsg(null)
    try {
      const res = await fetch(`${API_URL}/emma_notificador.php`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          phone: waPhone,
          sendTelegram: integ.telegramConfigured,
          notifyReadyClients: notifyClients,
        }),
      })
      const data = await res.json().catch(() => null)
      if (data?.ok) {
        const extra = data.lunaClientNotices?.length
          ? ` + Luna avisó a ${data.lunaClientNotices.length} cliente(s) con OT lista.`
          : ''
        setStatusMsg({
          tone: 'ok',
          text: `Emma envió el resumen de ${data.digest?.totalActivas ?? 0} OTs y horarios al WhatsApp (+${data.whatsapp?.to || waPhone})${extra}`,
        })
      } else {
        setStatusMsg({ tone: 'err', text: data?.error || 'No se pudo enviar el aviso de Emma.' })
      }
    } catch {
      setStatusMsg({ tone: 'err', text: 'Error al conectar con emma_notificador.php.' })
    } finally {
      setSendingChannel('')
    }
  }

  return (
    <div className="space-y-6">
      {/* Encabezado */}
      <div className="flex flex-col gap-4 rounded-3xl border border-slate-200/80 bg-gradient-to-br from-slate-900 via-slate-900 to-rose-950/80 p-6 text-white shadow-xl lg:flex-row lg:items-center lg:justify-between">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1.5 rounded-full bg-rose-500/20 px-3 py-1 text-xs font-bold text-rose-200 ring-1 ring-rose-400/30">
              🏢 Oficina Vanta · PCG SpA
            </span>
            <span className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-xs font-semibold ${live?.mysqlOk ? 'bg-emerald-500/20 text-emerald-200' : 'bg-amber-500/20 text-amber-200'}`}>
              {live?.mysqlOk ? '● MySQL en vivo' : '○ Modo local'}
            </span>
            <span className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-xs font-semibold ${integ.whatsappActive ? 'bg-emerald-500/20 text-emerald-200' : 'bg-white/10 text-slate-300'}`}>
              💬 WhatsApp {integ.whatsappActive ? 'Activo' : 'Sin activar'}
            </span>
            <span className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-xs font-semibold ${integ.telegramConfigured ? 'bg-sky-500/20 text-sky-200' : 'bg-white/10 text-slate-300'}`}>
              🤖 Telegram {integ.telegramConfigured ? 'Conectado' : 'Sin token'}
            </span>
          </div>
          <h1 className="mt-3 text-2xl font-black tracking-tight sm:text-3xl">
            Oficina de Agentes IA &amp; Oficina 3D (Copiapó)
          </h1>
          <p className="mt-1 max-w-2xl text-sm text-slate-300">
            Habla con tus 8 agentes conectados a los datos reales de PCG SpA, despacha respuestas a WhatsApp o Telegram en 1 clic y recorre tu Oficina 3D.
          </p>
        </div>

        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => setTab('agentes')}
            className={`rounded-xl px-4 py-2.5 text-xs font-bold transition ${tab === 'agentes' ? 'bg-rose-500 text-white shadow-lg' : 'bg-white/10 text-slate-200 hover:bg-white/20'}`}
          >
            🤖 Consola de Agentes
          </button>
          <button
            type="button"
            onClick={() => setTab('3d')}
            className={`rounded-xl px-4 py-2.5 text-xs font-bold transition ${tab === '3d' ? 'bg-rose-500 text-white shadow-lg' : 'bg-white/10 text-slate-200 hover:bg-white/20'}`}
          >
            🏢 Oficina 3D PC-G
          </button>
          <a
            href="/oficina-3d.html"
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center rounded-xl border border-white/20 bg-white/5 px-3.5 py-2.5 text-xs font-bold text-white transition hover:bg-white/15"
          >
            ↗ Pantalla completa
          </a>
        </div>
      </div>

      {/* KPIs rápidos del contexto en vivo */}
      {live && (
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <div className="rounded-2xl border border-slate-200/80 bg-white p-4 shadow-sm">
            <div className="text-xs font-bold uppercase tracking-wider text-slate-500">OTs activas</div>
            <div className="mt-1 text-2xl font-black text-slate-900">{live.otsActivas}</div>
            <div className="text-xs text-slate-500">Tickets abiertos: {live.ticketsAbiertos}</div>
          </div>
          <div className="rounded-2xl border border-slate-200/80 bg-white p-4 shadow-sm">
            <div className="text-xs font-bold uppercase tracking-wider text-slate-500">Caja neta del mes</div>
            <div className={`mt-1 text-2xl font-black ${live.cajaNetaMes >= 0 ? 'text-emerald-700' : 'text-rose-700'}`}>
              {fmtClp(live.cajaNetaMes)}
            </div>
            <div className="text-xs text-slate-500">Ingresos {fmtClp(live.ingresosMes)}</div>
          </div>
          <div className="rounded-2xl border border-slate-200/80 bg-white p-4 shadow-sm">
            <div className="text-xs font-bold uppercase tracking-wider text-slate-500">OTs por cobrar</div>
            <div className="mt-1 text-2xl font-black text-amber-700">{fmtClp(live.otsPorCobrar)}</div>
            <div className="text-xs text-slate-500">Empresas B2B: {live.empresasTotal}</div>
          </div>
          <div className="rounded-2xl border border-slate-200/80 bg-white p-4 shadow-sm">
            <div className="text-xs font-bold uppercase tracking-wider text-slate-500">Comandos remotos</div>
            <div className="mt-1 text-xs font-semibold text-slate-800">
              Telegram: <code className="rounded bg-slate-100 px-1.5 py-0.5">/vanta bruno ...</code>
            </div>
            <div className="mt-1 text-xs font-semibold text-slate-800">
              WhatsApp Admin: <code className="rounded bg-slate-100 px-1.5 py-0.5">vanta max ...</code>
            </div>
          </div>
        </div>
      )}

      {/* Barra rápida de Emma -> WhatsApp / Luna */}
      <div className="flex flex-col gap-3 rounded-2xl border border-amber-200/80 bg-amber-50/80 p-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <div className="text-sm font-black text-amber-950">
            🗓️ Emma · Coordinadora de Avisos OT, Horarios y Puente con Luna
          </div>
          <p className="text-xs text-amber-900/80">
            Envía por WhatsApp PCG cuántas OTs activas tiene cada técnico, la hora de citas de hoy/mañana y le avisa a Luna qué OTs quedaron listas.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <label className="inline-flex items-center gap-1.5 text-xs font-semibold text-amber-950">
            <input
              type="checkbox"
              checked={notifyClients}
              onChange={(e) => setNotifyClients(e.target.checked)}
              className="h-4 w-4 rounded accent-amber-600"
            />
            Que Luna avise a clientes con OT lista
          </label>
          <button
            type="button"
            disabled={sendingChannel !== ''}
            onClick={dispatchEmmaDigest}
            className="rounded-xl bg-amber-600 px-4 py-2 text-xs font-bold text-white shadow-sm transition hover:bg-amber-700 disabled:opacity-50"
          >
            {sendingChannel === 'emma' ? 'Enviando aviso...' : '📲 Enviar aviso de OTs ahora'}
          </button>
        </div>
      </div>

      {tab === '3d' ? (
        <div className="overflow-hidden rounded-3xl border border-slate-200/80 bg-slate-950 shadow-xl">
          <iframe
            src="/oficina-3d.html"
            title="Oficina 3D PCG SpA Copiapó"
            className="h-[75vh] min-h-[560px] w-full border-0"
          />
        </div>
      ) : (
        <div className="grid gap-6 lg:grid-cols-12">
          {/* Selector de los 8 agentes */}
          <div className="space-y-2.5 lg:col-span-4">
            <h2 className="text-sm font-black uppercase tracking-wider text-slate-600">
              Elige tu agente ({agents.length})
            </h2>
            <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-1">
              {agents.map((a) => {
                const active = a.id === selected
                return (
                  <button
                    key={a.id}
                    type="button"
                    onClick={() => setSelected(a.id)}
                    className={`flex items-start gap-3 rounded-2xl border p-3.5 text-left transition ${
                      active
                        ? 'border-slate-900 bg-slate-900 text-white shadow-lg'
                        : 'border-slate-200/80 bg-white text-slate-800 hover:border-slate-400'
                    }`}
                  >
                    <span
                      className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl text-xl"
                      style={{ backgroundColor: `${a.color}25` }}
                    >
                      {a.emoji}
                    </span>
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <span className="text-sm font-black">{a.name}</span>
                        <span className={`text-xs font-semibold ${active ? 'text-slate-300' : 'text-slate-500'}`}>
                          · {a.role}
                        </span>
                      </div>
                      <p className={`mt-0.5 text-xs leading-snug ${active ? 'text-slate-300' : 'text-slate-500'}`}>
                        {a.summary}
                      </p>
                    </div>
                  </button>
                )
              })}
            </div>
          </div>

          {/* Consola de prompt y despacho */}
          <div className="space-y-4 lg:col-span-8">
            <div className="rounded-3xl border border-slate-200/80 bg-white p-5 shadow-sm">
              <div className="flex items-center gap-3">
                <span
                  className="flex h-11 w-11 items-center justify-center rounded-2xl text-2xl"
                  style={{ backgroundColor: `${currentAgent.color}25` }}
                >
                  {currentAgent.emoji}
                </span>
                <div>
                  <h2 className="text-lg font-black text-slate-900">
                    Hablar con {currentAgent.name} · {currentAgent.role}
                  </h2>
                  <p className="text-xs text-slate-500">
                    Lee automáticamente la ficha de PCG SpA y el estado en vivo de OTs, tickets y finanzas.
                  </p>
                </div>
              </div>

              {/* Prompts rápidos */}
              <div className="mt-4 flex flex-wrap gap-2">
                {(QUICK_PROMPTS[currentAgent.id] || []).map((qp) => (
                  <button
                    key={qp}
                    type="button"
                    onClick={() => runPrompt(qp)}
                    disabled={loading}
                    className="rounded-full border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-semibold text-slate-700 transition hover:border-slate-400 hover:bg-slate-100"
                  >
                    ⚡ {qp}
                  </button>
                ))}
              </div>

              <textarea
                rows={4}
                value={prompt}
                onChange={(e) => setPrompt(e.target.value)}
                placeholder={`Escríbele tu pedido a ${currentAgent.name}...`}
                className="mt-4 w-full rounded-2xl border border-slate-200 bg-slate-50 p-3.5 text-sm text-slate-900 outline-none focus:border-slate-900 focus:bg-white"
              />

              <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs text-slate-500">
                  Tip: también puedes usar <code className="rounded bg-slate-100 px-1.5 py-0.5">/vanta {currentAgent.id} tu pedido</code> en Telegram o <code className="rounded bg-slate-100 px-1.5 py-0.5">vanta {currentAgent.id} tu pedido</code> en WhatsApp Admin.
                </span>
                <Button onClick={() => runPrompt()} disabled={loading || !prompt.trim()}>
                  {loading ? `Consultando a ${currentAgent.name}...` : `Enviar a ${currentAgent.name}`}
                </Button>
              </div>

              {statusMsg && (
                <div
                  className={`mt-4 rounded-2xl px-4 py-2.5 text-xs font-semibold ${
                    statusMsg.tone === 'ok'
                      ? 'bg-emerald-50 text-emerald-800 ring-1 ring-emerald-200'
                      : statusMsg.tone === 'err'
                        ? 'bg-rose-50 text-rose-800 ring-1 ring-rose-200'
                        : 'bg-amber-50 text-amber-800 ring-1 ring-amber-200'
                  }`}
                >
                  {statusMsg.text}
                </div>
              )}
            </div>

            {reply && (
              <div className="rounded-3xl border border-slate-200/80 bg-white p-5 shadow-sm">
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3">
                  <div className="font-black text-slate-900">
                    {replyAgent?.emoji} Respuesta de {replyAgent?.name}
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      navigator.clipboard?.writeText(reply)
                      setStatusMsg({ tone: 'ok', text: 'Respuesta copiada al portapapeles.' })
                    }}
                    className="rounded-xl border border-slate-200 px-3 py-1.5 text-xs font-bold text-slate-700 hover:bg-slate-50"
                  >
                    📋 Copiar
                  </button>
                </div>

                <pre className="mt-3 max-h-[420px] overflow-auto whitespace-pre-wrap font-sans text-sm leading-relaxed text-slate-800">
                  {reply}
                </pre>

                {/* Despacho directo a WhatsApp o Telegram */}
                <div className="mt-4 flex flex-col gap-2.5 border-t border-slate-100 pt-4 sm:flex-row sm:items-center">
                  <input
                    type="text"
                    value={waPhone}
                    onChange={(e) => setWaPhone(e.target.value)}
                    placeholder="+569XXXXXXXX"
                    className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-semibold text-slate-900 sm:w-44"
                  />
                  <button
                    type="button"
                    disabled={sendingChannel !== ''}
                    onClick={dispatchWhatsApp}
                    className="rounded-xl bg-emerald-600 px-4 py-2 text-xs font-bold text-white transition hover:bg-emerald-700 disabled:opacity-50"
                  >
                    {sendingChannel === 'wa' ? 'Encolando...' : '💬 Enviar por WhatsApp (Bot)'}
                  </button>
                  <button
                    type="button"
                    disabled={sendingChannel !== ''}
                    onClick={dispatchTelegram}
                    className="rounded-xl bg-sky-600 px-4 py-2 text-xs font-bold text-white transition hover:bg-sky-700 disabled:opacity-50"
                  >
                    {sendingChannel === 'tg' ? 'Enviando...' : '🤖 Enviar a mi Telegram'}
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  )
}

import { useEffect, useState } from 'react'
import { API_URL, useStore } from '@/lib/store'
import { ROL_LABEL } from '@/lib/types'
import { Button } from '@/components/ui/button'

interface WhatsAppAutorizado {
  id: string
  telefono: string
  usuarioId: number
  usuarioNombre?: string
  activo: boolean
  notas?: string
}

interface WhatsAppConfig {
  botActivo: boolean
  botNombre: string
  apiKey: string
  modoClientes: boolean
  modoAdmin: boolean
  autoSilencioHumanoMinutos: number
  cooldownBienvenidaMinutos: number
  horarioTexto: string
  direccionTexto: string
  mensajeBienvenida: string
  autorizados: WhatsAppAutorizado[]
}

interface TinyStatus {
  online: boolean
  connected: boolean
  phone: string | null
  lastHeartbeat: number
  qrPending: boolean
}

const LOCAL_WA_KEY = 'pcg-whatsapp-config-v1'

const DEFAULT_CONFIG: WhatsAppConfig = {
  botActivo: true,
  botNombre: 'Luna',
  apiKey: 'pcg_wa_tiny_2026_secret_9842',
  modoClientes: true,
  modoAdmin: true,
  autoSilencioHumanoMinutos: 60,
  cooldownBienvenidaMinutos: 180,
  horarioTexto: 'Lunes a Viernes 09:30 a 19:00 hrs · Sábados 10:00 a 14:00 hrs',
  direccionTexto: 'Copiapó, Región de Atacama · Atención presencial y remota',
  mensajeBienvenida:
    'Soy *Luna*, Encargada de Atención al Cliente de *PCG SPA Informática & Desarrollo*.\n¿En qué te puedo ayudar hoy?\n\nPuedes escribirme tu consulta directo o responder con un número:\n*1.* 🔍 Consultar estado de mi equipo u OT\n*2.* 🛠️ Solicitar Soporte / Crear Ticket\n*3.* 💻 Servicios TI, Diseño y Páginas Web\n*4.* 📍 Horarios y contacto\n*5.* 👨‍🔧 Hablar con Brilan / Javier (atención humana)',
  autorizados: [],
}

export default function WhatsAppBotPage() {
  const { db } = useStore()
  const [cfg, setCfg] = useState<WhatsAppConfig>(DEFAULT_CONFIG)
  const [tiny, setTiny] = useState<TinyStatus>({
    online: false,
    connected: false,
    phone: null,
    lastHeartbeat: 0,
    qrPending: false,
  })
  const [outboxPending, setOutboxPending] = useState(0)
  const [mutedCount, setMutedCount] = useState(0)
  const [cargando, setCargando] = useState(true)
  const [guardando, setGuardando] = useState(false)
  const [showKey, setShowKey] = useState(false)
  const [statusMsg, setStatusMsg] = useState<{ tone: 'ok' | 'err' | 'info'; text: string } | null>(null)

  // Nuevo número admin autorizado
  const [telefono, setTelefono] = useState('')
  const [usuarioId, setUsuarioId] = useState<number>(db.usuarios[0]?.id ?? 1)
  const [notas, setNotas] = useState('')

  // Prueba rápida de envío saliente
  const [testPhone, setTestPhone] = useState('+569')
  const [testText, setTestText] = useState('¡Hola! Prueba desde el Bot WhatsApp PCG SPA conectado en Lenovo Tiny 🚀')
  const [enviandoTest, setEnviandoTest] = useState(false)

  const fetchStatus = async (silent = false) => {
    if (!silent) setCargando(true)
    try {
      const res = await fetch(`${API_URL}/whatsapp_webhook.php`, {
        headers: { Accept: 'application/json' },
      })
      const data = await res.json().catch(() => null)
      if (res.ok && data?.ok && data?.config) {
        const loaded: WhatsAppConfig = {
          ...DEFAULT_CONFIG,
          ...data.config,
          autorizados: Array.isArray(data.config.autorizados) ? data.config.autorizados : [],
        }
        setCfg(loaded)
        localStorage.setItem(LOCAL_WA_KEY, JSON.stringify(loaded))
        if (data.tinyStatus) setTiny(data.tinyStatus)
        if (typeof data.outboxPending === 'number') setOutboxPending(data.outboxPending)
        if (typeof data.mutedCount === 'number') setMutedCount(data.mutedCount)
        if (!silent) setCargando(false)
        return
      }
    } catch {
      // Fallback local
    }
    if (!silent) {
      try {
        const cached = localStorage.getItem(LOCAL_WA_KEY)
        if (cached) setCfg({ ...DEFAULT_CONFIG, ...JSON.parse(cached) })
      } catch {
        /* ignore */
      }
      setCargando(false)
    }
  }

  useEffect(() => {
    fetchStatus()
    const timer = setInterval(() => fetchStatus(true), 15000)
    return () => clearInterval(timer)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const persistConfig = async (nextCfg: WhatsAppConfig, successText?: string) => {
    setCfg(nextCfg)
    localStorage.setItem(LOCAL_WA_KEY, JSON.stringify(nextCfg))
    setGuardando(true)
    try {
      const res = await fetch(`${API_URL}/whatsapp_webhook.php`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify(nextCfg),
      })
      const data = await res.json().catch(() => null)
      if (res.ok && data?.ok) {
        if (successText) setStatusMsg({ tone: 'ok', text: successText })
      } else {
        setStatusMsg({ tone: 'err', text: data?.error || 'Guardado localmente, pero el servidor PHP no confirmó.' })
      }
    } catch {
      setStatusMsg({ tone: 'info', text: 'Guardado localmente (servidor PHP no disponible en este momento).' })
    } finally {
      setGuardando(false)
    }
  }

  const handleAddAutorizado = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!telefono.trim()) {
      setStatusMsg({ tone: 'err', text: 'Ingresa el número de WhatsApp (ej: +56930290082).' })
      return
    }
    const usr = db.usuarios.find((u) => u.id === usuarioId)
    const nuevo: WhatsAppAutorizado = {
      id: `wa-${Date.now()}`,
      telefono: telefono.trim(),
      usuarioId,
      usuarioNombre: usr?.nombre ?? 'Admin PCG',
      activo: true,
      notas: notas.trim() || undefined,
    }
    await persistConfig(
      { ...cfg, autorizados: [...cfg.autorizados, nuevo] },
      `✓ Número ${nuevo.telefono} autorizado en Modo Admin WhatsApp.`,
    )
    setTelefono('')
    setNotas('')
  }

  const handleSendTest = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!testPhone.trim() || !testText.trim()) return
    setEnviandoTest(true)
    setStatusMsg(null)
    try {
      const res = await fetch(`${API_URL}/whatsapp_webhook.php`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify({
          action: 'enqueue',
          to: testPhone.trim(),
          text: testText.trim(),
          source: 'web_test',
        }),
      })
      const data = await res.json().catch(() => null)
      if (res.ok && data?.ok) {
        setStatusMsg({
          tone: 'ok',
          text: '✓ Mensaje puesto en cola de salida. La Lenovo Tiny lo enviará en ~4 segundos.',
        })
        fetchStatus(true)
      } else {
        setStatusMsg({ tone: 'err', text: data?.error || 'No se pudo encolar el mensaje.' })
      }
    } catch {
      setStatusMsg({ tone: 'err', text: 'Error de red al conectar con el backend PHP.' })
    } finally {
      setEnviandoTest(false)
    }
  }

  const envSnippet = `PCG_API_URL=https://pcginformatica.cl/backend/api/whatsapp_webhook.php\nPCG_WA_KEY=${cfg.apiKey}\nPCG_SEND_DELAY_MS=2500`

  return (
    <div className="space-y-6">
      {/* Banner superior */}
      <div className="relative overflow-hidden rounded-3xl bg-gradient-to-br from-emerald-950 via-slate-900 to-teal-950 p-6 text-white shadow-xl">
        <div className="pointer-events-none absolute -right-12 -top-12 h-52 w-52 rounded-full bg-emerald-500/20 blur-3xl" />
        <div className="relative z-10 flex flex-wrap items-center justify-between gap-4">
          <div>
            <div className="inline-flex items-center gap-2 rounded-full bg-emerald-500/20 px-3 py-1 text-xs font-bold text-emerald-300 ring-1 ring-emerald-400/30">
              <span>💬 WhatsApp Business · Servidor Lenovo Tiny (Opción A)</span>
            </div>
            <h1 className="mt-2 text-2xl font-extrabold tracking-tight sm:text-3xl">
              Bot de WhatsApp PCG SPA
            </h1>
            <p className="mt-1 max-w-2xl text-sm text-slate-300">
              Conecta tu WhatsApp Business mediante QR desde tu Lenovo Tiny. Atiende clientes 24/7 (consulta de OT/equipos), te avisa cuando piden humano y se silencia automáticamente cuando respondes desde el celular.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <div
              className={`inline-flex items-center gap-2 rounded-2xl px-3.5 py-2 text-xs font-bold ring-1 ${
                tiny.connected
                  ? 'bg-emerald-500/20 text-emerald-200 ring-emerald-400/40'
                  : tiny.online
                    ? 'bg-amber-500/20 text-amber-200 ring-amber-400/40'
                    : 'bg-white/10 text-slate-300 ring-white/20'
              }`}
            >
              <span
                className={`h-2.5 w-2.5 rounded-full ${
                  tiny.connected
                    ? 'bg-emerald-400 animate-pulse'
                    : tiny.online
                      ? 'bg-amber-400 animate-ping'
                      : 'bg-slate-400'
                }`}
              />
              {tiny.connected
                ? `Tiny Conectada (+${tiny.phone || 'OK'})`
                : tiny.qrPending
                  ? 'Tiny esperando escaneo QR'
                  : tiny.online
                    ? 'Tiny Online (desconectado de WA)'
                    : 'Lenovo Tiny sin conexión'}
            </div>

            <button
              type="button"
              onClick={() =>
                persistConfig(
                  { ...cfg, botActivo: !cfg.botActivo },
                  !cfg.botActivo ? '✓ Bot WhatsApp activado.' : 'Bot WhatsApp pausado.',
                )
              }
              className={`rounded-2xl px-4 py-2 text-xs font-extrabold transition ${
                cfg.botActivo
                  ? 'bg-emerald-500 text-slate-950 hover:bg-emerald-400'
                  : 'bg-rose-500/30 text-rose-100 ring-1 ring-rose-400/40 hover:bg-rose-500/40'
              }`}
            >
              {cfg.botActivo ? '🟢 Bot ACTIVO' : '⏸️ Bot PAUSADO'}
            </button>
          </div>
        </div>
      </div>

      {statusMsg && (
        <div
          className={`rounded-2xl border px-4 py-3 text-xs font-bold ${
            statusMsg.tone === 'ok'
              ? 'border-emerald-300 bg-emerald-50 text-emerald-900'
              : statusMsg.tone === 'err'
                ? 'border-rose-300 bg-rose-50 text-rose-900'
                : 'border-sky-300 bg-sky-50 text-sky-900'
          }`}
        >
          {statusMsg.text}
        </div>
      )}

      {/* Métricas rápidas */}
      <div className="grid gap-3 sm:grid-cols-4">
        <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs">
          <div className="text-[11px] font-bold uppercase text-slate-400">Estado Lenovo Tiny</div>
          <div className="mt-1 text-lg font-extrabold text-slate-900">
            {tiny.connected ? '🟢 Online & Vinculado' : tiny.online ? '🟡 Esperando QR' : '⚪ Desconectado'}
          </div>
          <div className="mt-0.5 text-[11px] text-slate-500">
            {tiny.lastHeartbeat
              ? `Último latido: ${new Date(tiny.lastHeartbeat * 1000).toLocaleTimeString()}`
              : 'Aún no se conecta la Lenovo Tiny'}
          </div>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs">
          <div className="text-[11px] font-bold uppercase text-slate-400">Cola de Salida</div>
          <div className="mt-1 text-lg font-extrabold text-slate-900">{outboxPending} pendiente(s)</div>
          <div className="mt-0.5 text-[11px] text-slate-500">Envío seguro cada 2.5s</div>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs">
          <div className="text-[11px] font-bold uppercase text-slate-400">Chats en Atención Humana</div>
          <div className="mt-1 flex items-center justify-between gap-2">
            <span className="text-lg font-extrabold text-slate-900">{mutedCount} silenciado(s)</span>
            {mutedCount > 0 && (
              <button
                type="button"
                onClick={async () => {
                  await fetch(`${API_URL}/whatsapp_webhook.php`, {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ action: 'clear_muted' }),
                  }).catch(() => {})
                  setStatusMsg({ tone: 'ok', text: '✓ Chats silenciados reactivados.' })
                  fetchStatus(true)
                }}
                className="rounded-lg bg-emerald-100 px-2 py-1 text-[11px] font-bold text-emerald-800 hover:bg-emerald-200"
              >
                Reactivar
              </button>
            )}
          </div>
          <div className="mt-0.5 text-[11px] text-slate-500">Bot pausado {cfg.autoSilencioHumanoMinutos}m al responder tú</div>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs">
          <div className="text-[11px] font-bold uppercase text-slate-400">Admins Autorizados</div>
          <div className="mt-1 text-lg font-extrabold text-slate-900">{cfg.autorizados.filter((a) => a.activo).length}</div>
          <div className="mt-0.5 text-[11px] text-slate-500">Comandos de Caja, OTs y Búsqueda</div>
        </div>
      </div>

      {cargando ? (
        <div className="rounded-2xl border border-slate-200 bg-white p-6 text-center text-sm text-slate-500">
          Cargando configuración de WhatsApp...
        </div>
      ) : (
        <div className="grid gap-6 lg:grid-cols-2">
          {/* Columna 1: Configuración del Bot y Comportamiento */}
          <div className="space-y-6">
            <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs space-y-4">
              <h2 className="text-base font-extrabold text-slate-900">⚙️ 1. Modos y Reglas del Bot</h2>

              <label className="block text-xs">
                <span className="font-bold text-slate-700">🤖 Nombre del Asistente Virtual (cómo se presenta en WhatsApp)</span>
                <input
                  type="text"
                  value={cfg.botNombre}
                  onChange={(e) => setCfg({ ...cfg, botNombre: e.target.value })}
                  placeholder="Ej: Fernanda Saúl"
                  className="mt-1 w-full rounded-xl border border-emerald-200 bg-emerald-50/40 px-3 py-2 text-xs font-bold text-slate-900"
                />
              </label>

              <div className="grid gap-3 sm:grid-cols-2">
                <label className="flex items-center justify-between rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-xs font-bold text-slate-800">
                  <span>👥 Atención a Clientes</span>
                  <input
                    type="checkbox"
                    checked={cfg.modoClientes}
                    onChange={(e) => setCfg({ ...cfg, modoClientes: e.target.checked })}
                  />
                </label>
                <label className="flex items-center justify-between rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-xs font-bold text-slate-800">
                  <span>🔐 Comandos Admin</span>
                  <input
                    type="checkbox"
                    checked={cfg.modoAdmin}
                    onChange={(e) => setCfg({ ...cfg, modoAdmin: e.target.checked })}
                  />
                </label>
              </div>

              <div className="grid gap-3 sm:grid-cols-2">
                <label className="block text-xs">
                  <span className="font-bold text-slate-700">Auto-silencio si respondes tú (min)</span>
                  <input
                    type="number"
                    min={5}
                    max={1440}
                    value={cfg.autoSilencioHumanoMinutos}
                    onChange={(e) => setCfg({ ...cfg, autoSilencioHumanoMinutos: Number(e.target.value) })}
                    className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-xs"
                  />
                </label>
                <label className="block text-xs">
                  <span className="font-bold text-slate-700">Cooldown menú bienvenida (min)</span>
                  <input
                    type="number"
                    min={5}
                    max={1440}
                    value={cfg.cooldownBienvenidaMinutos}
                    onChange={(e) => setCfg({ ...cfg, cooldownBienvenidaMinutos: Number(e.target.value) })}
                    className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-xs"
                  />
                </label>
              </div>

              <label className="block text-xs">
                <span className="font-bold text-slate-700">Horario de atención</span>
                <input
                  type="text"
                  value={cfg.horarioTexto}
                  onChange={(e) => setCfg({ ...cfg, horarioTexto: e.target.value })}
                  className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-xs"
                />
              </label>

              <label className="block text-xs">
                <span className="font-bold text-slate-700">Dirección / Cobertura</span>
                <input
                  type="text"
                  value={cfg.direccionTexto}
                  onChange={(e) => setCfg({ ...cfg, direccionTexto: e.target.value })}
                  className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-xs"
                />
              </label>

              <label className="block text-xs">
                <span className="font-bold text-slate-700">Mensaje de bienvenida y menú principal</span>
                <textarea
                  rows={6}
                  value={cfg.mensajeBienvenida}
                  onChange={(e) => setCfg({ ...cfg, mensajeBienvenida: e.target.value })}
                  className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 font-mono text-xs"
                />
              </label>

              <div className="flex justify-end">
                <Button
                  type="button"
                  disabled={guardando}
                  onClick={() => persistConfig(cfg, '✓ Configuración de WhatsApp guardada.')}
                >
                  {guardando ? 'Guardando...' : '💾 Guardar Configuración'}
                </Button>
              </div>
            </div>

            {/* Prueba rápida de envío */}
            <form onSubmit={handleSendTest} className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs space-y-3">
              <h2 className="text-base font-extrabold text-slate-900">📤 2. Enviar WhatsApp de Prueba</h2>
              <p className="text-xs text-slate-500">
                Encola un mensaje para verificar que tu Lenovo Tiny está enviando correctamente.
              </p>
              <div className="grid gap-3 sm:grid-cols-3">
                <input
                  type="text"
                  placeholder="+56930290082"
                  value={testPhone}
                  onChange={(e) => setTestPhone(e.target.value)}
                  className="rounded-xl border border-slate-200 px-3 py-2 text-xs sm:col-span-1"
                  required
                />
                <input
                  type="text"
                  placeholder="Mensaje de prueba..."
                  value={testText}
                  onChange={(e) => setTestText(e.target.value)}
                  className="rounded-xl border border-slate-200 px-3 py-2 text-xs sm:col-span-2"
                  required
                />
              </div>
              <div className="flex justify-end">
                <Button type="submit" disabled={enviandoTest}>
                  {enviandoTest ? 'Encolando...' : '📲 Enviar Prueba por Tiny'}
                </Button>
              </div>
            </form>
          </div>

          {/* Columna 2: Conexión Lenovo Tiny + Admins Autorizados */}
          <div className="space-y-6">
            <div className="rounded-2xl border border-emerald-200 bg-emerald-50/50 p-5 shadow-xs space-y-3">
              <h2 className="text-base font-extrabold text-emerald-950">🖥️ 3. Conectar tu Lenovo Tiny</h2>
              <p className="text-xs text-emerald-900">
                En la carpeta <code className="rounded bg-white px-1.5 py-0.5 font-mono">whatsapp-bot/</code> del proyecto está el servicio listo para Node.js / PM2 o Docker. Solo crea el archivo <code className="rounded bg-white px-1.5 py-0.5 font-mono">.env</code> con estos datos:
              </p>

              <div className="flex items-center gap-2">
                <input
                  type={showKey ? 'text' : 'password'}
                  value={cfg.apiKey}
                  onChange={(e) => setCfg({ ...cfg, apiKey: e.target.value })}
                  className="flex-1 rounded-xl border border-emerald-200 bg-white px-3 py-2 font-mono text-xs"
                />
                <button
                  type="button"
                  onClick={() => setShowKey((v) => !v)}
                  className="rounded-xl border border-emerald-200 bg-white px-3 py-2 text-xs font-bold text-emerald-900"
                >
                  {showKey ? 'Ocultar' : 'Ver Key'}
                </button>
              </div>

              <pre className="overflow-x-auto rounded-xl bg-slate-950 p-3 font-mono text-[11px] text-emerald-300">
                {envSnippet}
              </pre>

              <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-emerald-900">
                <span>1) <code className="font-mono">npm install && npm start</code> · 2) Escanea el QR con WhatsApp Business</span>
                <button
                  type="button"
                  onClick={() => {
                    navigator.clipboard?.writeText(envSnippet)
                    setStatusMsg({ tone: 'ok', text: '✓ Variables .env copiadas al portapapeles.' })
                  }}
                  className="rounded-lg bg-emerald-600 px-3 py-1.5 font-bold text-white hover:bg-emerald-700"
                >
                  📋 Copiar .env
                </button>
              </div>
            </div>

            <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs space-y-4">
              <div>
                <h2 className="text-base font-extrabold text-slate-900">🔐 4. Números Admin Autorizados</h2>
                <p className="text-xs text-slate-500">
                  Los mensajes que lleguen desde estos números entran en Modo Admin (consultar Caja, OTs activas, Programas Preventivos o buscar clientes).
                </p>
              </div>

              <form onSubmit={handleAddAutorizado} className="grid gap-2.5 sm:grid-cols-3">
                <input
                  type="text"
                  placeholder="+56930290082"
                  value={telefono}
                  onChange={(e) => setTelefono(e.target.value)}
                  className="rounded-xl border border-slate-200 px-3 py-2 text-xs"
                  required
                />
                <select
                  value={usuarioId}
                  onChange={(e) => setUsuarioId(Number(e.target.value))}
                  className="rounded-xl border border-slate-200 px-3 py-2 text-xs"
                >
                  {db.usuarios
                    .filter((u) => ['ADMIN', 'DOC_PROCESS', 'WORKER'].includes(u.rol))
                    .map((u) => (
                      <option key={u.id} value={u.id}>
                        {u.nombre} ({ROL_LABEL[u.rol]})
                      </option>
                    ))}
                </select>
                <div className="flex gap-2">
                  <input
                    type="text"
                    placeholder="Nota (ej: CEO)"
                    value={notas}
                    onChange={(e) => setNotas(e.target.value)}
                    className="min-w-0 flex-1 rounded-xl border border-slate-200 px-3 py-2 text-xs"
                  />
                  <Button type="submit" size="sm">
                    + Agregar
                  </Button>
                </div>
              </form>

              <div className="space-y-2">
                {cfg.autorizados.map((a) => (
                  <div
                    key={a.id}
                    className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-xs"
                  >
                    <div>
                      <div className="font-bold text-slate-900">
                        {a.usuarioNombre} · <span className="font-mono text-emerald-700">{a.telefono}</span>
                      </div>
                      {a.notas && <div className="text-[11px] text-slate-500">{a.notas}</div>}
                    </div>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() =>
                          persistConfig(
                            {
                              ...cfg,
                              autorizados: cfg.autorizados.map((x) =>
                                x.id === a.id ? { ...x, activo: !x.activo } : x,
                              ),
                            },
                            '✓ Estado de autorización actualizado.',
                          )
                        }
                        className={`rounded-lg px-2.5 py-1 font-bold ${
                          a.activo ? 'bg-emerald-100 text-emerald-800' : 'bg-slate-200 text-slate-600'
                        }`}
                      >
                        {a.activo ? 'Activo' : 'Pausado'}
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          persistConfig(
                            { ...cfg, autorizados: cfg.autorizados.filter((x) => x.id !== a.id) },
                            'Número eliminado.',
                          )
                        }
                        className="rounded-lg bg-rose-50 px-2 py-1 font-bold text-rose-700 hover:bg-rose-100"
                      >
                        🗑️
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}

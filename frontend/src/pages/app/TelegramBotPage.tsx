import { useEffect, useState } from 'react'
import { API_URL, useStore } from '@/lib/store'
import { ROL_LABEL } from '@/lib/types'
import { Button } from '@/components/ui/button'

interface TelegramAutorizado {
  id: string
  telefono: string
  chatId: string
  telegramUser?: string
  usuarioId: number
  usuarioNombre?: string
  activo: boolean
  notas?: string
  creadoEn?: string
}

interface TelegramConfig {
  botToken: string
  geminiApiKey?: string
  iaToken?: string
  botActivo: boolean
  defaultTecnicoId: number
  webhookUrl: string
  autorizados: TelegramAutorizado[]
}

const LOCAL_TG_KEY = 'pcg-telegram-config-v1'

const DEFAULT_CONFIG: TelegramConfig = {
  botToken: '',
  geminiApiKey: '',
  iaToken: '',
  botActivo: true,
  defaultTecnicoId: 1,
  webhookUrl: 'https://pcginformatica.cl/backend/api/telegram_webhook.php',
  autorizados: [],
}

export default function TelegramBotPage() {
  const { db } = useStore()
  const [cfg, setCfg] = useState<TelegramConfig>(DEFAULT_CONFIG)
  const [cargando, setCargando] = useState(true)
  const [guardando, setGuardando] = useState(false)
  const [conectando, setConectando] = useState(false)
  const [showToken, setShowToken] = useState(false)
  const [statusMsg, setStatusMsg] = useState<{ tone: 'ok' | 'err' | 'info'; text: string } | null>(null)

  // Formulario de nuevo número autorizado
  const [telefono, setTelefono] = useState('')
  const [chatId, setChatId] = useState('')
  const [usuarioId, setUsuarioId] = useState<number>(db.usuarios[0]?.id ?? 1)
  const [notas, setNotas] = useState('')

  useEffect(() => {
    let active = true
    const loadConfig = async () => {
      setCargando(true)
      try {
        const res = await fetch(`${API_URL}/telegram_webhook.php`, {
          headers: { Accept: 'application/json' },
        })
        const data = await res.json().catch(() => null)
        if (active && res.ok && data?.ok && data?.config) {
          const loaded: TelegramConfig = {
            ...DEFAULT_CONFIG,
            ...data.config,
            autorizados: Array.isArray(data.config.autorizados) ? data.config.autorizados : [],
          }
          setCfg(loaded)
          localStorage.setItem(LOCAL_TG_KEY, JSON.stringify(loaded))
          setCargando(false)
          return
        }
      } catch {
        // Fallback local
      }
      if (active) {
        try {
          const cached = localStorage.getItem(LOCAL_TG_KEY)
          if (cached) setCfg({ ...DEFAULT_CONFIG, ...JSON.parse(cached) })
        } catch {
          /* ignore */
        }
        setCargando(false)
      }
    }
    loadConfig()
    return () => {
      active = false
    }
  }, [])

  const persistConfig = async (nextCfg: TelegramConfig, successText?: string) => {
    setCfg(nextCfg)
    localStorage.setItem(LOCAL_TG_KEY, JSON.stringify(nextCfg))
    setGuardando(true)
    try {
      const res = await fetch(`${API_URL}/telegram_webhook.php`, {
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

  const handleConnectWebhook = async () => {
    if (!cfg.botToken.trim()) {
      setStatusMsg({ tone: 'err', text: 'Primero pega el Token entregado por @BotFather.' })
      return
    }
    setConectando(true)
    setStatusMsg(null)
    try {
      const res = await fetch(`${API_URL}/telegram_webhook.php`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify({
          adminAction: 'set_webhook',
          botToken: cfg.botToken.trim(),
          webhookUrl: cfg.webhookUrl.trim(),
        }),
      })
      const data = await res.json().catch(() => null)
      if (res.ok && data?.ok) {
        const handle = data.botUsername ? ` (@${data.botUsername})` : ''
        setStatusMsg({
          tone: 'ok',
          text: `🎉 ¡Webhook conectado exitosamente${handle}! Ya puedes escribirle /start a tu bot en Telegram.`,
        })
      } else {
        setStatusMsg({
          tone: 'err',
          text: data?.description || data?.error || 'No se pudo conectar el webhook. Verifica el Token.',
        })
      }
    } catch {
      setStatusMsg({ tone: 'err', text: 'Error de red al conectar con Telegram API.' })
    } finally {
      setConectando(false)
    }
  }

  const handleAddAutorizado = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!telefono.trim() && !chatId.trim()) {
      setStatusMsg({ tone: 'err', text: 'Ingresa al menos un número de teléfono o un Chat ID de Telegram.' })
      return
    }
    const usr = db.usuarios.find((u) => u.id === usuarioId)
    const nuevo: TelegramAutorizado = {
      id: `tg-${Date.now()}`,
      telefono: telefono.trim(),
      chatId: chatId.trim(),
      usuarioId,
      usuarioNombre: usr?.nombre || 'Usuario PCG',
      activo: true,
      notas: notas.trim(),
      creadoEn: new Date().toISOString().slice(0, 10),
    }
    const nextCfg: TelegramConfig = {
      ...cfg,
      autorizados: [nuevo, ...cfg.autorizados],
    }
    setTelefono('')
    setChatId('')
    setNotas('')
    await persistConfig(nextCfg, `✅ Número ${nuevo.telefono || nuevo.chatId} autorizado y asociado a ${nuevo.usuarioNombre}.`)
  }

  const handleToggleNumero = async (id: string) => {
    const target = cfg.autorizados.find((a) => a.id === id)
    if (!target) return
    const nextActivo = !target.activo
    const nextCfg: TelegramConfig = {
      ...cfg,
      autorizados: cfg.autorizados.map((a) => (a.id === id ? { ...a, activo: nextActivo } : a)),
    }
    await persistConfig(
      nextCfg,
      nextActivo
        ? `🟢 Acceso ACTIVADO para ${target.usuarioNombre || target.telefono}.`
        : `🔴 Acceso DESACTIVADO para ${target.usuarioNombre || target.telefono}.`,
    )
  }

  const handleChangeAccount = async (id: string, newUid: number) => {
    const usr = db.usuarios.find((u) => u.id === newUid)
    const nextCfg: TelegramConfig = {
      ...cfg,
      autorizados: cfg.autorizados.map((a) =>
        a.id === id ? { ...a, usuarioId: newUid, usuarioNombre: usr?.nombre || a.usuarioNombre } : a,
      ),
    }
    await persistConfig(nextCfg, `🔗 Cuenta asociada actualizada a ${usr?.nombre || 'Usuario'}.`)
  }

  const handleDeleteNumero = async (id: string) => {
    const nextCfg: TelegramConfig = {
      ...cfg,
      autorizados: cfg.autorizados.filter((a) => a.id !== id),
    }
    await persistConfig(nextCfg, '🗑️ Número eliminado de la lista autorizada.')
  }

  const handleTestMessage = async (entry: TelegramAutorizado) => {
    if (!entry.chatId) {
      setStatusMsg({
        tone: 'info',
        text: `⏳ ${entry.telefono} aún no tiene Chat ID vinculado. Pídele que escriba /start al bot y toque "📱 Verificar mi número autorizado".`,
      })
      return
    }
    try {
      const res = await fetch(`${API_URL}/telegram_webhook.php`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify({
          adminAction: 'test_message',
          chatId: entry.chatId,
          nombre: entry.usuarioNombre || 'Equipo PCG',
        }),
      })
      const data = await res.json().catch(() => null)
      if (res.ok && data?.ok) {
        setStatusMsg({ tone: 'ok', text: `📨 Mensaje de prueba enviado a ${entry.usuarioNombre || entry.telefono}.` })
      } else {
        setStatusMsg({ tone: 'err', text: data?.description || data?.error || 'No se pudo enviar el mensaje de prueba.' })
      }
    } catch {
      setStatusMsg({ tone: 'err', text: 'Error al enviar mensaje de prueba.' })
    }
  }

  const activosCount = cfg.autorizados.filter((a) => a.activo).length

  return (
    <div className="space-y-6">
      {/* Encabezado */}
      <div className="flex flex-wrap items-center justify-between gap-4 rounded-3xl bg-gradient-to-r from-slate-900 via-sky-950 to-emerald-950 p-6 text-white shadow-lg">
        <div>
          <span className="inline-flex items-center gap-1.5 rounded-full bg-white/10 px-3 py-1 text-xs font-semibold text-sky-200">
            🤖 Automatización &amp; Finanzas en Tiempo Real
          </span>
          <h1 className="mt-2 text-2xl font-bold tracking-tight">Bot de Telegram — Control de Accesos</h1>
          <p className="mt-1 text-sm text-slate-300">
            Administra los números autorizados para registrar servicios y gastos por Telegram, actívalos o desactívalos en 1 clic y asócialos a cada cuenta del equipo.
          </p>
        </div>

        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={() =>
              persistConfig(
                { ...cfg, botActivo: !cfg.botActivo },
                !cfg.botActivo ? '🟢 Bot de Telegram ACTIVADO globalmente.' : '⏸️ Bot de Telegram PAUSADO globalmente.',
              )
            }
            className={`flex items-center gap-2 rounded-2xl px-4 py-2.5 text-sm font-bold shadow transition ${
              cfg.botActivo
                ? 'bg-emerald-500 text-white hover:bg-emerald-600'
                : 'bg-rose-500/90 text-white hover:bg-rose-600'
            }`}
          >
            <span>{cfg.botActivo ? '🟢 Bot Activo' : '🔴 Bot Pausado'}</span>
          </button>
        </div>
      </div>

      {statusMsg && (
        <div
          className={`rounded-2xl border px-4 py-3 text-sm font-medium ${
            statusMsg.tone === 'ok'
              ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
              : statusMsg.tone === 'err'
                ? 'border-rose-200 bg-rose-50 text-rose-800'
                : 'border-sky-200 bg-sky-50 text-sky-800'
          }`}
        >
          {statusMsg.text}
        </div>
      )}

      {/* Tarjeta 1: Números autorizados y asociación de cuentas */}
      <section className="rounded-3xl border border-slate-200 bg-white p-6 shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-lg font-bold text-slate-900">📱 Números Autorizados y Cuentas Asociadas</h2>
            <p className="text-xs text-slate-500">
              Solo los números activos en esta lista podrán hablar con el bot y modificar Finanzas. Cada movimiento quedará asociado a su cuenta PCG.
            </p>
          </div>
          <span className="rounded-full bg-emerald-50 px-3 py-1 text-xs font-semibold text-emerald-700">
            {activosCount} activo{activosCount === 1 ? '' : 's'} de {cfg.autorizados.length}
          </span>
        </div>

        {/* Formulario agregar nuevo número */}
        <form onSubmit={handleAddAutorizado} className="mt-4 grid grid-cols-1 gap-3 rounded-2xl border border-slate-200 bg-slate-50 p-4 md:grid-cols-12">
          <div className="md:col-span-3">
            <label className="mb-1 block text-xs font-semibold text-slate-700">Número de Teléfono</label>
            <input
              type="text"
              placeholder="+56 9 1234 5678"
              value={telefono}
              onChange={(e) => setTelefono(e.target.value)}
              className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-emerald-500 focus:outline-none"
            />
          </div>

          <div className="md:col-span-3">
            <label className="mb-1 block text-xs font-semibold text-slate-700">Asociar a Cuenta PCG</label>
            <select
              value={usuarioId}
              onChange={(e) => setUsuarioId(Number(e.target.value))}
              className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-emerald-500 focus:outline-none"
            >
              {db.usuarios.map((u) => (
                <option key={u.id} value={u.id}>
                  {u.nombre} ({ROL_LABEL[u.rol]})
                </option>
              ))}
            </select>
          </div>

          <div className="md:col-span-2">
            <label className="mb-1 block text-xs font-semibold text-slate-700">Chat ID (opcional)</label>
            <input
              type="text"
              placeholder="Se vincula solo"
              value={chatId}
              onChange={(e) => setChatId(e.target.value)}
              className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-emerald-500 focus:outline-none"
            />
          </div>

          <div className="md:col-span-2">
            <label className="mb-1 block text-xs font-semibold text-slate-700">Etiqueta / Nota</label>
            <input
              type="text"
              placeholder="Ej: Celular Brilan"
              value={notas}
              onChange={(e) => setNotas(e.target.value)}
              className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-emerald-500 focus:outline-none"
            />
          </div>

          <div className="flex items-end md:col-span-2">
            <Button type="submit" disabled={guardando} className="w-full rounded-xl bg-pcg-green text-white hover:bg-pcg-green/90">
              ➕ Autorizar
            </Button>
          </div>
        </form>

        {/* Lista de números autorizados */}
        <div className="mt-4 space-y-3">
          {cargando ? (
            <p className="py-6 text-center text-sm text-slate-500">Cargando números autorizados...</p>
          ) : cfg.autorizados.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-slate-300 p-6 text-center text-sm text-slate-500">
              Aún no has agregado números autorizados. Agrega tu número arriba y asócialo a la cuenta de <strong>Brilan</strong> para empezar.
            </div>
          ) : (
            cfg.autorizados.map((item) => {
              const linkedUser = db.usuarios.find((u) => u.id === item.usuarioId)
              return (
                <div
                  key={item.id}
                  className={`flex flex-wrap items-center justify-between gap-4 rounded-2xl border p-4 transition ${
                    item.activo ? 'border-emerald-200 bg-white' : 'border-slate-200 bg-slate-50 opacity-75'
                  }`}
                >
                  <div className="min-w-[220px] flex-1 space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-base font-bold text-slate-900">
                        📱 {item.telefono || 'Sin teléfono'}
                      </span>
                      {item.chatId ? (
                        <span className="rounded-full bg-emerald-100 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-800">
                          ✅ Vinculado (ID: {item.chatId}{item.telegramUser ? ` · ${item.telegramUser}` : ''})
                        </span>
                      ) : (
                        <span className="rounded-full bg-amber-100 px-2.5 py-0.5 text-[11px] font-semibold text-amber-800">
                          ⏳ Pendiente (se vincula al escribir /start al bot)
                        </span>
                      )}
                    </div>
                    {item.notas && <p className="text-xs text-slate-500">{item.notas}</p>}
                  </div>

                  {/* Selector para asociar/cambiar cuenta PCG */}
                  <div className="flex items-center gap-2">
                    <span className="text-xs font-medium text-slate-500">Cuenta:</span>
                    <select
                      value={item.usuarioId}
                      onChange={(e) => handleChangeAccount(item.id, Number(e.target.value))}
                      className="rounded-xl border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-800 focus:border-emerald-500 focus:outline-none"
                    >
                      {db.usuarios.map((u) => (
                        <option key={u.id} value={u.id}>
                          {u.nombre} ({ROL_LABEL[u.rol]})
                        </option>
                      ))}
                    </select>
                    {linkedUser && (
                      <span className="hidden rounded-lg bg-slate-100 px-2 py-1 text-[11px] text-slate-600 xl:inline">
                        {linkedUser.email}
                      </span>
                    )}
                  </div>

                  {/* Controles: Toggle Activar/Desactivar, Probar y Eliminar */}
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => handleToggleNumero(item.id)}
                      className={`rounded-xl px-3.5 py-2 text-xs font-bold transition ${
                        item.activo
                          ? 'bg-emerald-600 text-white hover:bg-emerald-700'
                          : 'bg-slate-300 text-slate-700 hover:bg-slate-400'
                      }`}
                    >
                      {item.activo ? '🟢 Activo (Desactivar)' : '🔴 Desactivado (Activar)'}
                    </button>

                    <button
                      type="button"
                      onClick={() => handleTestMessage(item)}
                      className="rounded-xl border border-sky-200 bg-sky-50 px-3 py-2 text-xs font-semibold text-sky-700 hover:bg-sky-100"
                      title="Enviar mensaje de prueba por Telegram"
                    >
                      📨 Probar
                    </button>

                    <button
                      type="button"
                      onClick={() => handleDeleteNumero(item.id)}
                      className="rounded-xl border border-rose-200 bg-rose-50 px-2.5 py-2 text-xs font-semibold text-rose-700 hover:bg-rose-100"
                      title="Eliminar número"
                    >
                      🗑️
                    </button>
                  </div>
                </div>
              )
            })
          )}
        </div>
      </section>

      {/* Tarjeta 2: Conexión con @BotFather */}
      <section className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <div className="rounded-3xl border border-slate-200 bg-white p-6 shadow-sm">
          <h2 className="text-lg font-bold text-slate-900">🔑 Configuración del Bot (@BotFather)</h2>
          <p className="mt-1 text-xs text-slate-500">
            Pega el Token que te entregó <strong>@BotFather</strong> y haz clic en conectar para enlazar Telegram con tu servidor.
          </p>

          <div className="mt-4 space-y-3">
            <div>
              <div className="mb-1 flex items-center justify-between">
                <label className="text-xs font-semibold text-slate-700">Token del Bot de Telegram</label>
                <button
                  type="button"
                  onClick={() => setShowToken(!showToken)}
                  className="text-xs font-medium text-emerald-600 hover:underline"
                >
                  {showToken ? '🙈 Ocultar' : '👁️ Mostrar'}
                </button>
              </div>
              <input
                type={showToken ? 'text' : 'password'}
                placeholder="1234567890:AAHxxxxxxxxxxxxxxxxxxxxxxxxxxxxx"
                value={cfg.botToken}
                onChange={(e) => setCfg({ ...cfg, botToken: e.target.value })}
                className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 font-mono text-sm text-slate-900 focus:border-emerald-500 focus:outline-none"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700">
                🤖 Gemini API Key (para Informes y Análisis Libre IA en Telegram)
              </label>
              <input
                type={showToken ? 'text' : 'password'}
                placeholder="AIza... (opcional: permite pedir cualquier análisis libre por Telegram)"
                value={cfg.geminiApiKey ?? ''}
                onChange={(e) => setCfg({ ...cfg, geminiApiKey: e.target.value })}
                className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 font-mono text-xs text-slate-900 focus:border-emerald-500 focus:outline-none"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700">
                🔐 Token Lectura IA para n8n (X-PCG-Token en resumen_ia.php)
              </label>
              <input
                type={showToken ? 'text' : 'password'}
                placeholder="Token secreto compartido con n8n (si no subiste ia_token.php)"
                value={cfg.iaToken ?? ''}
                onChange={(e) => setCfg({ ...cfg, iaToken: e.target.value })}
                className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 font-mono text-xs text-slate-900 focus:border-emerald-500 focus:outline-none"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700">URL del Webhook (Producción HTTPS)</label>
              <input
                type="text"
                value={cfg.webhookUrl}
                onChange={(e) => setCfg({ ...cfg, webhookUrl: e.target.value })}
                className="w-full rounded-xl border border-slate-300 bg-slate-50 px-3 py-2 font-mono text-xs text-slate-700 focus:border-emerald-500 focus:outline-none"
              />
            </div>

            <div className="flex flex-wrap gap-2 pt-2">
              <Button
                type="button"
                disabled={guardando}
                onClick={() => persistConfig(cfg, '✅ Configuración guardada correctamente.')}
                className="rounded-xl bg-slate-900 text-white hover:bg-slate-800"
              >
                {guardando ? 'Guardando...' : '💾 Guardar Configuración'}
              </Button>
              <Button
                type="button"
                disabled={conectando}
                onClick={handleConnectWebhook}
                className="rounded-xl bg-pcg-green text-white hover:bg-pcg-green/90"
              >
                {conectando ? 'Conectando...' : '🔗 Conectar Webhook en Telegram'}
              </Button>
            </div>
          </div>
        </div>

        {/* Guía rápida visual */}
        <div className="rounded-3xl border border-slate-200 bg-slate-900 p-6 text-slate-100 shadow-sm">
          <h2 className="text-lg font-bold text-white">🚀 ¿Cómo activar tu bot en 3 pasos?</h2>
          <ol className="mt-4 space-y-3 text-sm text-slate-300">
            <li className="flex gap-3">
              <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-emerald-500/20 text-xs font-bold text-emerald-300">1</span>
              <span>
                Abre Telegram, busca a <strong className="text-white">@BotFather</strong>, envíale <code className="rounded bg-white/10 px-1.5 py-0.5 text-emerald-300">/newbot</code>, ponle nombre (ej. <em>PCG Finanzas</em>) y copia el <strong>Token</strong>.
              </span>
            </li>
            <li className="flex gap-3">
              <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-emerald-500/20 text-xs font-bold text-emerald-300">2</span>
              <span>
                Pega el Token a la izquierda y pulsa <strong className="text-emerald-300">🔗 Conectar Webhook en Telegram</strong>.
              </span>
            </li>
            <li className="flex gap-3">
              <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-emerald-500/20 text-xs font-bold text-emerald-300">3</span>
              <span>
                Agrega tu número arriba asociado a <strong className="text-white">Brilan</strong>, abre tu bot en Telegram, envía <code className="rounded bg-white/10 px-1.5 py-0.5 text-emerald-300">/start</code> y toca <strong className="text-white">📱 Verificar mi número autorizado</strong>. ¡Quedará vinculado al instante!
              </span>
            </li>
            <li className="flex gap-3">
              <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-sky-500/20 text-xs font-bold text-sky-300">📈</span>
              <span>
                Toca <strong className="text-white">📈 Informes y Análisis IA</strong> en el menú (o envía <code className="rounded bg-white/10 px-1.5 py-0.5 text-sky-300">/informe tu consulta</code>) para pedir reportes de OTs, finanzas, facturas o análisis personalizados.
              </span>
            </li>
          </ol>
        </div>
      </section>
    </div>
  )
}

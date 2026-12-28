import { useEffect, useState } from 'react'
import { useParams, useSearchParams } from 'react-router-dom'

type ClipFile = {
  name: string
  kind: 'video' | 'image' | 'audio' | 'file'
  size: number
  mtime: string
  url: string
}

type ClipProject = {
  cliente: {
    slug: string
    nombre: string
    rubro: string
    whatsapp: string
    promo: string
    direccion: string
    notas: string
    token: string
    created_at: string
  }
  manifest_url: string
  upload_api_url: string
  client_portal_url: string
  logo: ClipFile | null
  brutos: ClipFile[]
  entregas: ClipFile[]
}

const API_URL = '/backend/api/clips_clientes.php'
const JOBS_API_URL = '/backend/api/vanta_jobs.php'

type OmvJob = {
  id: string
  type: string
  status: 'queued' | 'running' | 'done' | 'failed'
  created_at: string
  finished_at?: string | null
  error?: string | null
}

function formatBytes(bytes: number) {
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`
}

export default function ClipsClientesPage({ publicMode = false }: { publicMode?: boolean }) {
  const { slug: routeSlug } = useParams()
  const [searchParams] = useSearchParams()
  const routeToken = searchParams.get('t') || ''

  const [proyectos, setProyectos] = useState<ClipProject[]>([])
  const [selectedSlug, setSelectedSlug] = useState<string>(routeSlug || '')
  const [loading, setLoading] = useState(true)
  const [uploading, setUploading] = useState(false)
  const [statusMsg, setStatusMsg] = useState('')
  const [copiedKey, setCopiedKey] = useState('')
  const [omvOnline, setOmvOnline] = useState(false)
  const [omvJobs, setOmvJobs] = useState<OmvJob[]>([])
  const [sendingOmv, setSendingOmv] = useState(false)

  // Nuevo proyecto
  const [showNew, setShowNew] = useState(false)
  const [nombre, setNombre] = useState('')
  const [rubro, setRubro] = useState('')
  const [whatsapp, setWhatsapp] = useState('')
  const [promo, setPromo] = useState('')
  const [direccion, setDireccion] = useState('')
  const [notas, setNotas] = useState('')

  const active = proyectos.find((p) => p.cliente.slug === selectedSlug) || proyectos[0] || null

  async function loadData() {
    setLoading(true)
    try {
      if (publicMode && routeSlug && routeToken) {
        const res = await fetch(`${API_URL}?action=manifest&slug=${encodeURIComponent(routeSlug)}&t=${encodeURIComponent(routeToken)}`)
        const data = await res.json()
        if (data.ok) {
          setProyectos([data])
          setSelectedSlug(data.cliente.slug)
        } else {
          setStatusMsg(data.error || 'Enlace inválido o expirado.')
        }
      } else {
        const res = await fetch(`${API_URL}?action=list`)
        const data = await res.json()
        if (data.ok && Array.isArray(data.proyectos)) {
          setProyectos(data.proyectos)
          if (!selectedSlug && data.proyectos[0]) {
            setSelectedSlug(data.proyectos[0].cliente.slug)
          }
        }
      }
    } catch {
      setStatusMsg('No se pudo conectar con el buzón de clips.')
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    loadData()
  }, [publicMode, routeSlug, routeToken])

  useEffect(() => {
    if (publicMode || !active?.cliente?.slug) return
    let alive = true
    async function pollJobs() {
      try {
        const r = await fetch(`${JOBS_API_URL}?action=list&slug=${encodeURIComponent(active!.cliente.slug)}`)
        const d = await r.json()
        if (alive && d.ok) {
          setOmvOnline(!!d.worker_online)
          setOmvJobs(Array.isArray(d.jobs) ? d.jobs.slice(0, 5) : [])
        }
      } catch {}
    }
    pollJobs()
    const id = setInterval(pollJobs, 10000)
    return () => { alive = false; clearInterval(id) }
  }, [publicMode, active?.cliente?.slug])

  async function handleSendToOmv() {
    if (!active) return
    if (!active.brutos.length) {
      setStatusMsg('Primero sube al menos 1 video o foto en "Material crudo".')
      return
    }
    setSendingOmv(true)
    setStatusMsg('')
    try {
      const r = await fetch(`${JOBS_API_URL}?action=enqueue`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          type: 'editar_reel_cliente',
          payload: {
            slug: active.cliente.slug,
            nombre: active.cliente.nombre,
            manifest_url: active.manifest_url,
            voz: 'es-CL-LorenzoNeural',
            audio: 'voz_off',
          },
        }),
      })
      const d = await r.json()
      if (d.ok && d.job) {
        setOmvJobs((prev) => [d.job, ...prev].slice(0, 5))
        setStatusMsg('🚀 Trabajo enviado a tu servidor OpenMediaVault 24/7. Cuando termine, el Reel aparecerá abajo automáticamente.')
      } else {
        setStatusMsg(d.error || 'No se pudo encolar el trabajo en OMV.')
      }
    } catch {
      setStatusMsg('Error de red al encolar trabajo para OMV.')
    } finally {
      setSendingOmv(false)
    }
  }

  async function handleCreate(e: React.FormEvent) {
    e.preventDefault()
    if (!nombre.trim()) return
    setStatusMsg('')
    try {
      const res = await fetch(`${API_URL}?action=create`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ nombre, rubro, whatsapp, promo, direccion, notas }),
      })
      const data = await res.json()
      if (data.ok) {
        setProyectos((prev) => [data, ...prev])
        setSelectedSlug(data.cliente.slug)
        setShowNew(false)
        setNombre('')
        setRubro('')
        setWhatsapp('')
        setPromo('')
        setDireccion('')
        setNotas('')
        setStatusMsg(`Proyecto "${data.cliente.nombre}" creado. Ya puedes subir clips o enviar el link al cliente.`)
      } else {
        setStatusMsg(data.error || 'Error al crear proyecto')
      }
    } catch {
      setStatusMsg('Error de red al crear proyecto')
    }
  }

  async function handleUpload(files: FileList | null, tipo: 'bruto' | 'logo' | 'entrega') {
    if (!files || !files.length || !active) return
    setUploading(true)
    setStatusMsg(`Subiendo ${files.length} archivo(s)...`)
    try {
      const fd = new FormData()
      fd.append('action', 'upload')
      fd.append('slug', active.cliente.slug)
      fd.append('t', active.cliente.token)
      fd.append('tipo', tipo)
      Array.from(files).forEach((f) => fd.append('archivos[]', f))

      const res = await fetch(API_URL, { method: 'POST', body: fd })
      const data = await res.json()
      if (data.ok) {
        setProyectos((prev) => prev.map((p) => (p.cliente.slug === data.cliente.slug ? data : p)))
        setStatusMsg(`Listo: se subieron ${(data.uploaded || []).length} archivo(s).`)
      } else {
        setStatusMsg(data.error || 'No se pudieron subir los archivos.')
      }
    } catch {
      setStatusMsg('Error de red al subir archivos (revisa tamaño máximo del servidor).')
    } finally {
      setUploading(false)
    }
  }

  async function handleDelete(folder: 'brutos' | 'entregas', file: string) {
    if (!active) return
    if (!window.confirm(`¿Eliminar "${file}"?`)) return
    const res = await fetch(`${API_URL}?action=delete_file`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ slug: active.cliente.slug, t: active.cliente.token, folder, file }),
    })
    const data = await res.json()
    if (data.ok) {
      setProyectos((prev) => prev.map((p) => (p.cliente.slug === data.cliente.slug ? data : p)))
    }
  }

  function copyText(key: string, text: string) {
    navigator.clipboard.writeText(text)
    setCopiedKey(key)
    setTimeout(() => setCopiedKey(''), 2000)
  }

  const leoPrompt = active
    ? `Leo, descarga y edita los clips reales de "${active.cliente.nombre}" desde ${active.manifest_url} — promo: "${active.cliente.promo || 'Consulta por WhatsApp'}", WhatsApp: ${active.cliente.whatsapp || '+56 9 7217 3317'}. Deja reel-final.mp4 + flyer.jpg y súbelo de vuelta al servidor.`
    : ''

  return (
    <div className={publicMode ? 'min-h-screen bg-slate-950 text-slate-100 p-4 md:p-8' : 'space-y-6'}>
      {/* Header */}
      <div className="rounded-3xl bg-gradient-to-r from-slate-900 via-purple-950/80 to-slate-900 border border-purple-500/30 p-6 shadow-xl">
        <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4">
          <div>
            <span className="inline-flex items-center gap-2 px-3 py-1 rounded-full text-xs font-bold bg-purple-500/20 text-purple-200 border border-purple-400/30 mb-2">
              🎥 PCG Marketing & Reels · Buzón de Clips
            </span>
            <h1 className="text-2xl md:text-3xl font-black text-white">
              {publicMode && active ? active.cliente.nombre : 'Buzón de Clips para Clientes'}
            </h1>
            <p className="text-sm text-slate-300 mt-1">
              {publicMode
                ? 'Sube aquí tus videos, fotos y logo desde el celular. Cuando tu Reel esté editado aparecerá abajo listo para descargar.'
                : 'Sube clips desde el celular o envía el link al cliente. Luego pásale la URL a LEO en Antigravity para editar el Reel en tu PC y devolverlo aquí.'}
            </p>
          </div>
          {!publicMode && (
            <button
              onClick={() => setShowNew((v) => !v)}
              className="px-5 py-3 rounded-2xl bg-purple-600 hover:bg-purple-500 text-white font-bold text-sm shadow-lg transition cursor-pointer"
            >
              {showNew ? 'Cerrar formulario' : '+ Nuevo Cliente / Campaña'}
            </button>
          )}
        </div>

        {statusMsg && (
          <div className="mt-4 px-4 py-2.5 rounded-xl bg-emerald-500/15 border border-emerald-400/30 text-emerald-200 text-sm">
            {statusMsg}
          </div>
        )}
      </div>

      {/* Formulario Nuevo Cliente */}
      {!publicMode && showNew && (
        <form
          onSubmit={handleCreate}
          className="rounded-3xl bg-slate-900/90 border border-slate-700 p-6 grid grid-cols-1 md:grid-cols-2 gap-4"
        >
          <div className="md:col-span-2">
            <h2 className="text-lg font-bold text-white">Crear carpeta de cliente</h2>
          </div>
          <input
            required
            value={nombre}
            onChange={(e) => setNombre(e.target.value)}
            placeholder="Nombre del negocio (ej: Mascotas Copiapó)"
            className="px-4 py-3 rounded-xl bg-slate-950 border border-slate-700 text-white text-sm"
          />
          <input
            value={rubro}
            onChange={(e) => setRubro(e.target.value)}
            placeholder="Rubro (ej: Alimento y accesorios para perros)"
            className="px-4 py-3 rounded-xl bg-slate-950 border border-slate-700 text-white text-sm"
          />
          <input
            value={whatsapp}
            onChange={(e) => setWhatsapp(e.target.value)}
            placeholder="WhatsApp del cliente (ej: +56 9 1234 5678)"
            className="px-4 py-3 rounded-xl bg-slate-950 border border-slate-700 text-white text-sm"
          />
          <input
            value={promo}
            onChange={(e) => setPromo(e.target.value)}
            placeholder="Promo / Oferta destacada (ej: Saco 15 kg desde $24.990)"
            className="px-4 py-3 rounded-xl bg-slate-950 border border-slate-700 text-white text-sm"
          />
          <input
            value={direccion}
            onChange={(e) => setDireccion(e.target.value)}
            placeholder="Dirección / Comuna (ej: Av. Copayapu 1234, Copiapó)"
            className="px-4 py-3 rounded-xl bg-slate-950 border border-slate-700 text-white text-sm"
          />
          <input
            value={notas}
            onChange={(e) => setNotas(e.target.value)}
            placeholder="Notas extra (ej: tono cercano, destacar despacho gratis)"
            className="px-4 py-3 rounded-xl bg-slate-950 border border-slate-700 text-white text-sm"
          />
          <div className="md:col-span-2 flex justify-end">
            <button
              type="submit"
              className="px-6 py-3 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-sm cursor-pointer"
            >
              Crear buzón del cliente
            </button>
          </div>
        </form>
      )}

      {loading ? (
        <div className="text-center py-12 text-slate-400">Cargando buzón de clips...</div>
      ) : (
        <div className={`grid grid-cols-1 ${publicMode ? '' : 'lg:grid-cols-12'} gap-6`}>
          {/* Lista de clientes (solo Admin) */}
          {!publicMode && (
            <div className="lg:col-span-4 space-y-3">
              <div className="text-xs font-bold uppercase tracking-wider text-slate-400 px-1">
                Clientes ({proyectos.length})
              </div>
              {proyectos.length === 0 ? (
                <div className="rounded-2xl border border-dashed border-slate-700 p-6 text-center text-sm text-slate-400">
                  Aún no hay clientes. Crea el primero arriba (ej: tienda de mascotas).
                </div>
              ) : (
                proyectos.map((p) => {
                  const isSel = active?.cliente.slug === p.cliente.slug
                  return (
                    <button
                      key={p.cliente.slug}
                      onClick={() => setSelectedSlug(p.cliente.slug)}
                      className={`w-full text-left rounded-2xl p-4 border transition cursor-pointer ${
                        isSel
                          ? 'bg-purple-950/50 border-purple-400 shadow-lg'
                          : 'bg-slate-900/70 border-slate-800 hover:border-slate-600'
                      }`}
                    >
                      <div className="font-bold text-white">{p.cliente.nombre}</div>
                      {p.cliente.rubro && <div className="text-xs text-slate-400 mt-0.5">{p.cliente.rubro}</div>}
                      <div className="flex gap-3 mt-2 text-xs text-slate-300">
                        <span>🎬 {p.brutos.length} crudos</span>
                        <span>✅ {p.entregas.length} entregas</span>
                      </div>
                    </button>
                  )
                })
              )}
            </div>
          )}

          {/* Detalle del proyecto activo */}
          {active && (
            <div className={publicMode ? 'max-w-4xl mx-auto w-full space-y-6' : 'lg:col-span-8 space-y-6'}>
              {/* Acciones rápidas y links (solo Admin) */}
              {!publicMode && (
                <div className="rounded-3xl bg-slate-900/90 border border-slate-800 p-5 space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <h2 className="text-xl font-black text-white">{active.cliente.nombre}</h2>
                      <p className="text-xs text-slate-400">
                        {active.cliente.rubro || 'Marketing pyme'} · {active.cliente.whatsapp || 'Sin WhatsApp'} · {active.cliente.promo || 'Sin promo definida'}
                      </p>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                    <button
                      onClick={handleSendToOmv}
                      disabled={sendingOmv}
                      className="px-4 py-3 rounded-2xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-black text-sm text-left cursor-pointer disabled:opacity-60"
                    >
                      {sendingOmv ? '⏳ Enviando a OMV...' : '🚀 Editar en mi servidor OMV (24/7)'}
                      <div className="text-[11px] font-semibold text-slate-900 mt-0.5">
                        {omvOnline ? '🟢 Servidor OMV conectado' : '⚪ Encola para tu OpenMediaVault'}
                      </div>
                    </button>

                    <button
                      onClick={() => copyText('leo', leoPrompt)}
                      className="px-4 py-3 rounded-2xl bg-purple-600 hover:bg-purple-500 text-white font-bold text-sm text-left cursor-pointer"
                    >
                      {copiedKey === 'leo' ? '✅ ¡Orden para LEO copiada!' : '✂️ Copiar orden para LEO (PC)'}
                      <div className="text-[11px] font-normal text-purple-100 mt-0.5">
                        Para editar desde Antigravity en tu PC
                      </div>
                    </button>

                    <button
                      onClick={() => copyText('client', active.client_portal_url)}
                      className="px-4 py-3 rounded-2xl bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-sm text-left cursor-pointer"
                    >
                      {copiedKey === 'client' ? '✅ ¡Link del cliente copiado!' : '📱 Copiar link móvil Cliente'}
                      <div className="text-[11px] font-normal text-emerald-100 mt-0.5">
                        Subir clips y descargar Reel editado
                      </div>
                    </button>
                  </div>

                  {omvJobs.length > 0 && (
                    <div className="pt-2 border-t border-slate-800 space-y-1.5">
                      <div className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
                        Cola de edición en OpenMediaVault
                      </div>
                      {omvJobs.map((j) => (
                        <div key={j.id} className="flex items-center justify-between text-xs bg-slate-950 px-3 py-2 rounded-xl border border-slate-800">
                          <span className="font-mono text-slate-300">{j.id}</span>
                          <span className={
                            j.status === 'done' ? 'text-emerald-400 font-bold'
                              : j.status === 'running' ? 'text-amber-300 font-bold'
                              : j.status === 'failed' ? 'text-rose-400 font-bold'
                              : 'text-sky-300 font-bold'
                          }>
                            {j.status === 'done' ? '✅ Editado y subido'
                              : j.status === 'running' ? '⚙️ Editando en OMV...'
                              : j.status === 'failed' ? `❌ Error: ${j.error || 'falló'}`
                              : '🕒 En cola OMV'}
                          </span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}

              {/* Zona de Subida */}
              <div className="rounded-3xl bg-slate-900/90 border border-slate-800 p-5 space-y-4">
                <h3 className="text-base font-bold text-white">1. Subir material crudo (videos, fotos y logo)</h3>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <label className="flex flex-col items-center justify-center rounded-2xl border-2 border-dashed border-purple-500/50 bg-purple-950/20 hover:bg-purple-950/40 p-5 cursor-pointer text-center transition">
                    <span className="text-2xl mb-1">📹</span>
                    <span className="font-bold text-sm text-white">
                      {uploading ? 'Subiendo...' : 'Subir Videos o Fotos del Local'}
                    </span>
                    <span className="text-xs text-slate-400 mt-1">MP4, MOV, JPG, PNG (puedes elegir varios)</span>
                    <input
                      type="file"
                      multiple
                      accept="video/*,image/*"
                      disabled={uploading}
                      className="hidden"
                      onChange={(e) => handleUpload(e.target.files, 'bruto')}
                    />
                  </label>

                  <label className="flex flex-col items-center justify-center rounded-2xl border-2 border-dashed border-cyan-500/50 bg-cyan-950/20 hover:bg-cyan-950/40 p-5 cursor-pointer text-center transition">
                    <span className="text-2xl mb-1">🏷️</span>
                    <span className="font-bold text-sm text-white">
                      {active.logo ? 'Cambiar Logo del Negocio' : 'Subir Logo del Negocio'}
                    </span>
                    <span className="text-xs text-slate-400 mt-1">PNG transparente o JPG</span>
                    <input
                      type="file"
                      accept="image/*"
                      disabled={uploading}
                      className="hidden"
                      onChange={(e) => handleUpload(e.target.files, 'logo')}
                    />
                  </label>
                </div>

                {/* Lista de crudos */}
                {active.brutos.length > 0 && (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-2">
                    {active.brutos.map((f) => (
                      <div
                        key={f.name}
                        className="flex items-center justify-between gap-2 px-3 py-2.5 rounded-xl bg-slate-950 border border-slate-800 text-xs"
                      >
                        <a
                          href={f.url}
                          target="_blank"
                          rel="noreferrer"
                          className="truncate text-slate-200 hover:text-purple-300 font-medium"
                        >
                          {f.kind === 'video' ? '🎞️' : f.kind === 'image' ? '🖼️' : '📄'} {f.name} ({formatBytes(f.size)})
                        </a>
                        {!publicMode && (
                          <button
                            onClick={() => handleDelete('brutos', f.name)}
                            className="text-rose-400 hover:text-rose-300 px-1.5 cursor-pointer"
                            title="Eliminar"
                          >
                            ✕
                          </button>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Zona de Entregas (Reels Editados) */}
              <div className="rounded-3xl bg-slate-900/90 border border-emerald-500/30 p-5 space-y-4">
                <div className="flex items-center justify-between">
                  <h3 className="text-base font-bold text-emerald-300">2. Reels Editados Listos para Descargar</h3>
                  {!publicMode && (
                    <label className="px-3 py-1.5 rounded-xl bg-emerald-600/20 hover:bg-emerald-600/40 border border-emerald-500/40 text-emerald-200 text-xs font-bold cursor-pointer">
                      + Subir entrega manual
                      <input
                        type="file"
                        multiple
                        accept="video/*,image/*,.md"
                        className="hidden"
                        onChange={(e) => handleUpload(e.target.files, 'entrega')}
                      />
                    </label>
                  )}
                </div>

                {active.entregas.length === 0 ? (
                  <div className="text-sm text-slate-400 py-4 text-center">
                    Todavía no hay Reels editados aquí. Cuando LEO termine la edición, aparecerá el video listo para ver y descargar.
                  </div>
                ) : (
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    {active.entregas.map((f) => (
                      <div key={f.name} className="rounded-2xl bg-slate-950 border border-slate-800 p-3 space-y-2">
                        {f.kind === 'video' && (
                          <video src={f.url} controls className="w-full max-h-80 rounded-xl bg-black" />
                        )}
                        {f.kind === 'image' && (
                          <img src={f.url} alt={f.name} className="w-full max-h-64 object-cover rounded-xl" />
                        )}
                        <div className="flex items-center justify-between gap-2 text-xs">
                          <span className="truncate font-bold text-white">{f.name}</span>
                          <a
                            href={f.url}
                            download={f.name}
                            className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white font-bold"
                          >
                            Descargar
                          </a>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  )
}

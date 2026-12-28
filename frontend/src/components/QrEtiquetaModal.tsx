import { useEffect, useState } from 'react'
import QRCode from 'qrcode'
import { API_URL } from '@/lib/store'
import { Btn, Modal, inputCls } from '@/components/kit'

interface QrEtiquetaModalProps {
  open: boolean
  onClose: () => void
  codigo: string
  titulo: string
  subtitulo?: string
  clienteEmail?: string
  clienteTelefono?: string
}

export default function QrEtiquetaModal({
  open,
  onClose,
  codigo,
  titulo,
  subtitulo,
  clienteEmail,
  clienteTelefono,
}: QrEtiquetaModalProps) {
  const [dataUrl, setDataUrl] = useState('')
  const [copied, setCopied] = useState(false)
  const [email, setEmail] = useState(clienteEmail || '')
  const [phone, setPhone] = useState(clienteTelefono || '')
  const [sendingEmail, setSendingEmail] = useState(false)
  const [sendingWa, setSendingWa] = useState(false)
  const [feedback, setFeedback] = useState<{ tone: 'ok' | 'err'; text: string } | null>(null)

  useEffect(() => {
    setEmail(clienteEmail || '')
    setPhone(clienteTelefono || '')
    setFeedback(null)
  }, [open, clienteEmail, clienteTelefono, codigo])

  const base =
    typeof window !== 'undefined' && window.location.origin.startsWith('http')
      ? window.location.origin
      : 'https://pcginformatica.cl'
  const trackingUrl = `${base}/#/estado?codigo=${encodeURIComponent(codigo)}`
  const qrPublicImg = `https://api.qrserver.com/v1/create-qr-code/?size=260x260&margin=8&data=${encodeURIComponent(trackingUrl)}`

  useEffect(() => {
    if (!open || !codigo) return
    QRCode.toDataURL(trackingUrl, {
      width: 320,
      margin: 2,
      color: { dark: '#0f172a', light: '#ffffff' },
    })
      .then(setDataUrl)
      .catch(() => setDataUrl(''))
  }, [open, codigo, trackingUrl])

  if (!open) return null

  const descargarPng = () => {
    if (!dataUrl) return
    const a = document.createElement('a')
    a.href = dataUrl
    a.download = `QR_${codigo.replace(/[^\w-]/g, '_')}.png`
    a.click()
  }

  const imprimirEtiqueta = () => {
    const w = window.open('', '_blank', 'width=420,height=520')
    if (!w) return
    w.document.write(`<!doctype html><html lang="es"><head><meta charset="utf-8"><title>Etiqueta QR ${codigo}</title>
<style>
  body{font-family:system-ui,-apple-system,Segoe UI,sans-serif;margin:0;padding:16px;display:grid;place-items:center}
  .label{border:2px solid #0f172a;border-radius:14px;padding:16px;width:270px;text-align:center}
  .brand{font-weight:900;font-size:13px;letter-spacing:.08em;color:#7e22ce;margin-bottom:4px}
  .code{font-weight:900;font-size:20px;color:#0f172a;margin:4px 0}
  .title{font-size:12px;color:#334155;margin-bottom:8px}
  img{width:190px;height:190px;display:block;margin:6px auto}
  .foot{font-size:10px;color:#475569;margin-top:6px;line-height:1.35}
</style></head><body>
  <div class="label">
    <div class="brand">PC-G SPA · COPIAPÓ</div>
    <div class="code">${codigo}</div>
    <div class="title">${titulo}${subtitulo ? `<br/>${subtitulo}` : ''}</div>
    <img src="${dataUrl}" alt="QR ${codigo}" />
    <div class="foot">Escanea para ver estado en línea<br/><strong>pcginformatica.cl</strong> · +56 9 7217 3317</div>
  </div>
  <script>window.onload=()=>{window.print();setTimeout(()=>window.close(),300)}</script>
</body></html>`)
    w.document.close()
  }

  const copiarLink = async () => {
    try {
      await navigator.clipboard.writeText(trackingUrl)
      setCopied(true)
      setTimeout(() => setCopied(false), 1800)
    } catch {}
  }

  const enviarCorreo = async () => {
    const dest = email.trim()
    if (!dest || !dest.includes('@')) {
      setFeedback({ tone: 'err', text: 'Ingresa un correo electrónico válido.' })
      return
    }
    setSendingEmail(true)
    setFeedback(null)
    const asunto = `Seguimiento en línea ${codigo} · PCG SpA`
    const cuerpo = `Hola,\n\nYa puedes hacer seguimiento en tiempo real de ${codigo} (${titulo}) en el siguiente enlace directo:\n${trackingUrl}\n\nTambién puedes escanear el código QR adjunto en este correo.\n\nSaludos,\nPCG SpA · Calama 1980, Copiapó · +56 9 7217 3317`
    const html = `
      <div style="font-family:Arial,sans-serif;max-width:540px;margin:0 auto;padding:24px;background:#0f172a;color:#f8fafc;border-radius:16px">
        <div style="font-size:12px;font-weight:bold;letter-spacing:1.5px;color:#c084fc;text-transform:uppercase">PC-G SPA · COPIAPÓ</div>
        <h2 style="margin:8px 0 4px;color:#ffffff">Seguimiento de tu equipo: ${codigo}</h2>
        <p style="margin:0 0 18px;color:#cbd5e1;font-size:14px">${titulo}${subtitulo ? ` · ${subtitulo}` : ''}</p>
        <div style="background:#ffffff;border-radius:14px;padding:18px;text-align:center;color:#0f172a">
          <img src="${qrPublicImg}" alt="Código QR ${codigo}" width="220" height="220" style="display:block;margin:0 auto 12px" />
          <div style="font-size:12px;color:#475569;margin-bottom:14px">Escanea este código QR con tu celular o toca el botón directo:</div>
          <a href="${trackingUrl}" style="display:inline-block;background:#7e22ce;color:#ffffff;text-decoration:none;font-weight:bold;padding:12px 22px;border-radius:10px;font-size:14px">🔍 Ver estado de mi equipo en vivo</a>
          <div style="margin-top:12px;font-size:11px;color:#64748b;word-break:break-all">${trackingUrl}</div>
        </div>
        <p style="margin:18px 0 0;font-size:12px;color:#94a3b8;text-align:center">
          PCG SpA · Calama 1980, Copiapó · WhatsApp +56 9 7217 3317 · Garantía técnica escrita de 30 días
        </p>
      </div>`
    try {
      const res = await fetch(`${API_URL}/send_email.php`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify({ para: dest, asunto, cuerpo, html, tipo: 'SEGUIMIENTO_QR' }),
      })
      const data = await res.json().catch(() => null)
      if (res.ok && data?.ok) {
        setFeedback({ tone: 'ok', text: `Correo con QR y link directo enviado a ${dest}.` })
      } else {
        setFeedback({ tone: 'err', text: data?.error || 'No se pudo enviar el correo.' })
      }
    } catch {
      setFeedback({ tone: 'err', text: 'Error de red enviando el correo.' })
    } finally {
      setSendingEmail(false)
    }
  }

  const enviarWhatsApp = async () => {
    const dest = phone.trim()
    const msg = `👋 ¡Hola! Soy *Luna* de *PCG SpA*.\n\nAquí tienes tu enlace directo para seguir en tiempo real el estado de *${codigo}* (${titulo}):\n🔗 ${trackingUrl}\n\nCualquier duda nos escribes por aquí. 📍 Calama 1980, Copiapó.`
    if (!dest) {
      window.open(`https://wa.me/?text=${encodeURIComponent(msg)}`, '_blank', 'noopener,noreferrer')
      return
    }
    setSendingWa(true)
    setFeedback(null)
    try {
      const res = await fetch(`${API_URL}/whatsapp_webhook.php`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'enqueue', to: dest, text: msg, source: 'qr_tracking' }),
      })
      const data = await res.json().catch(() => null)
      if (res.ok && data?.ok) {
        setFeedback({ tone: 'ok', text: `Link de seguimiento encolado en el Bot WhatsApp para ${dest}.` })
      } else {
        setFeedback({ tone: 'err', text: data?.error || 'No se pudo encolar en WhatsApp.' })
      }
    } catch {
      setFeedback({ tone: 'err', text: 'Error al enviar por WhatsApp.' })
    } finally {
      setSendingWa(false)
    }
  }

  return (
    <Modal open={open} onClose={onClose} title={`Etiqueta QR & Seguimiento · ${codigo}`}>
      <div className="flex flex-col items-center text-center">
        <div className="w-full max-w-xs rounded-2xl border-2 border-slate-900 bg-white p-5 shadow-md">
          <div className="text-[11px] font-black uppercase tracking-widest text-purple-700">
            PC-G SPA · Seguimiento OT / Equipo
          </div>
          <div className="mt-1 text-xl font-black text-slate-900">{codigo}</div>
          <div className="mt-0.5 text-xs font-medium text-slate-600">{titulo}</div>
          {subtitulo && <div className="text-[11px] text-slate-500">{subtitulo}</div>}

          {dataUrl ? (
            <img src={dataUrl} alt={`Código QR ${codigo}`} className="mx-auto my-3 h-48 w-48 rounded-lg" />
          ) : (
            <div className="my-6 text-xs text-slate-400">Generando código QR...</div>
          )}

          <div className="text-[11px] text-slate-500">
            Escanea con la cámara o abre el link directo para ver el estado en tiempo real
          </div>
        </div>

        <div className="mt-3 w-full rounded-xl bg-slate-100 px-3 py-2 text-left text-[11px] text-slate-600 break-all">
          {trackingUrl}
        </div>

        <div className="mt-3 flex flex-wrap justify-center gap-2">
          <Btn onClick={imprimirEtiqueta}>🖨️ Imprimir etiqueta</Btn>
          <Btn variant="secondary" onClick={descargarPng}>⬇️ Descargar PNG</Btn>
          <Btn variant="secondary" onClick={copiarLink}>{copied ? '✓ Link copiado' : '📋 Copiar link'}</Btn>
        </div>

        {/* Envío directo por Correo (con QR + botón) y por WhatsApp */}
        <div className="mt-4 w-full space-y-2.5 rounded-2xl border border-slate-200 bg-slate-50 p-3.5 text-left">
          <div className="text-xs font-extrabold text-slate-800">Enviar QR + link directo al cliente</div>
          <div className="flex flex-col gap-2 sm:flex-row">
            <input
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="correo@cliente.cl"
              className={`${inputCls} flex-1 !py-1.5 text-xs`}
            />
            <Btn size="sm" onClick={enviarCorreo} disabled={sendingEmail}>
              {sendingEmail ? 'Enviando...' : '✉️ Enviar QR por correo'}
            </Btn>
          </div>
          <div className="flex flex-col gap-2 sm:flex-row">
            <input
              type="text"
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              placeholder="+569XXXXXXXX (WhatsApp)"
              className={`${inputCls} flex-1 !py-1.5 text-xs`}
            />
            <Btn size="sm" variant="secondary" onClick={enviarWhatsApp} disabled={sendingWa}>
              {sendingWa ? 'Enviando...' : '💬 Enviar link por WhatsApp'}
            </Btn>
          </div>
          {feedback && (
            <div
              className={`rounded-xl px-3 py-2 text-xs font-semibold ${
                feedback.tone === 'ok' ? 'bg-emerald-50 text-emerald-800' : 'bg-rose-50 text-rose-800'
              }`}
            >
              {feedback.text}
            </div>
          )}
        </div>
      </div>
    </Modal>
  )
}

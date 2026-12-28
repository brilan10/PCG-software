import { useEffect, useState } from 'react'
import QRCode from 'qrcode'
import { Btn, Modal } from '@/components/kit'

interface QrEtiquetaModalProps {
  open: boolean
  onClose: () => void
  codigo: string
  titulo: string
  subtitulo?: string
}

export default function QrEtiquetaModal({ open, onClose, codigo, titulo, subtitulo }: QrEtiquetaModalProps) {
  const [dataUrl, setDataUrl] = useState('')
  const [copied, setCopied] = useState(false)

  const base =
    typeof window !== 'undefined' && window.location.origin.startsWith('http')
      ? window.location.origin
      : 'https://pcginformatica.cl'
  const trackingUrl = `${base}/#/estado?codigo=${encodeURIComponent(codigo)}`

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

  return (
    <Modal open={open} onClose={onClose} title={`Etiqueta QR · ${codigo}`}>
      <div className="flex flex-col items-center text-center">
        <div className="w-full max-w-xs rounded-2xl border-2 border-slate-900 bg-white p-5 shadow-md">
          <div className="text-[11px] font-black uppercase tracking-widest text-purple-700">
            PC-G SPA · Seguimiento OT / Equipo
          </div>
          <div className="mt-1 text-xl font-black text-slate-900">{codigo}</div>
          <div className="mt-0.5 text-xs font-medium text-slate-600">{titulo}</div>
          {subtitulo && <div className="text-[11px] text-slate-500">{subtitulo}</div>}

          {dataUrl ? (
            <img src={dataUrl} alt={`Código QR ${codigo}`} className="mx-auto my-3 h-52 w-52 rounded-lg" />
          ) : (
            <div className="my-6 text-xs text-slate-400">Generando código QR...</div>
          )}

          <div className="text-[11px] text-slate-500">
            Escanea con la cámara del celular para ver el estado en tiempo real
          </div>
        </div>

        <div className="mt-4 w-full rounded-xl bg-slate-100 px-3 py-2 text-left text-[11px] text-slate-600 break-all">
          {trackingUrl}
        </div>

        <div className="mt-4 flex flex-wrap justify-center gap-2">
          <Btn onClick={imprimirEtiqueta}>🖨️ Imprimir etiqueta</Btn>
          <Btn variant="secondary" onClick={descargarPng}>⬇️ Descargar PNG</Btn>
          <Btn variant="secondary" onClick={copiarLink}>{copied ? '✓ Link copiado' : '📋 Copiar link'}</Btn>
        </div>
      </div>
    </Modal>
  )
}

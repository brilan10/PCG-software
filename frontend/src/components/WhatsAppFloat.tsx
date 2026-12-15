export default function WhatsAppFloat() {
  const url = `https://wa.me/56972173317?text=${encodeURIComponent(
    'Hola, necesito cotizar un servicio técnico / proyecto web con PCG SPA.',
  )}`

  return (
    <a
      href={url}
      target="_blank"
      rel="noopener noreferrer"
      aria-label="Contactar por WhatsApp a PCG SPA"
      className="group fixed bottom-5 right-5 z-50 flex min-h-[52px] items-center gap-2.5 rounded-full bg-emerald-500 px-4 py-3 text-sm font-extrabold text-slate-950 shadow-2xl shadow-emerald-500/35 ring-2 ring-white/20 transition hover:scale-105 hover:bg-emerald-400 active:scale-95 print:hidden"
    >
      <span className="relative flex h-3 w-3">
        <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-slate-950 opacity-40" />
        <span className="relative inline-flex h-3 w-3 rounded-full bg-slate-950" />
      </span>
      <span>💬 WhatsApp PCG</span>
    </a>
  )
}

import { Link } from 'react-router-dom'

export default function Footer() {
  return (
    <footer className="border-t border-white/10 bg-slate-950 px-4 py-12 text-sm text-slate-400">
      <div className="mx-auto flex max-w-7xl flex-col items-center justify-between gap-6 text-center md:flex-row md:text-left">
        <div>
          <div className="text-base font-extrabold text-white">
            PCG SPA · Servicio Técnico, Microsoldadura &amp; Software en Copiapó
          </div>
          <p className="mt-1 text-slate-400">
            Copiapó, Región de Atacama, Chile · Garantía técnica escrita de 30 días en todos los trabajos.
          </p>
        </div>

        <div className="flex flex-wrap items-center justify-center gap-3">
          <Link
            to="/estado"
            className="rounded-xl border border-emerald-400/30 bg-emerald-500/10 px-3.5 py-2 text-xs font-bold text-emerald-300 transition hover:bg-emerald-500/20"
          >
            🔍 Seguimiento OT
          </Link>
          <a
            href="https://www.google.com/maps/search/PCG+SPA+Copiapo"
            target="_blank"
            rel="noopener noreferrer"
            className="rounded-xl border border-white/15 bg-white/5 px-3.5 py-2 text-xs font-bold text-slate-200 transition hover:bg-white/10"
          >
            📍 Google Business
          </a>
          <a
            href="https://instagram.com/pcg.informatica"
            target="_blank"
            rel="noopener noreferrer"
            className="rounded-xl border border-white/15 bg-white/5 px-3.5 py-2 text-xs font-bold text-slate-200 transition hover:bg-white/10"
          >
            📸 Instagram
          </a>
          <a
            href="https://wa.me/56972173317"
            target="_blank"
            rel="noopener noreferrer"
            className="rounded-xl bg-emerald-500 px-3.5 py-2 text-xs font-extrabold text-slate-950 transition hover:bg-emerald-400"
          >
            💬 +56 9 7217 3317
          </a>
        </div>
      </div>
      <div className="mx-auto mt-6 max-w-7xl border-t border-white/10 pt-5 text-center text-xs text-slate-500">
        © {new Date().getFullYear()} PCG SPA · pcginformatica.cl · Todos los derechos reservados.
      </div>
    </footer>
  )
}

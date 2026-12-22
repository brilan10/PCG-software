import { useState } from 'react'
import { Link } from 'react-router-dom'
import { Button } from '@/components/ui/button'

const links = [
  { href: '#rutas', label: 'Servicios' },
  { href: '#trabajos', label: 'Especialidades' },
  { href: '#proceso', label: 'Cómo trabajamos' },
  { href: '#equipo', label: 'Equipo' },
]

export default function Navbar() {
  const [menuOpen, setMenuOpen] = useState(false)

  return (
    <header className="fixed inset-x-0 top-0 z-50 border-b border-white/10 bg-[#131217]/90 backdrop-blur-xl">
      <div className="mx-auto flex h-16 max-w-7xl items-center justify-between gap-2 px-3 sm:gap-4 sm:px-4">
        <a href="#top" className="flex shrink-0 items-center gap-2.5">
          <img
            src="/img/logo-pcg.png?v=3"
            alt="PC-G"
            className="h-9 w-9 shrink-0 rounded-full object-cover ring-2 ring-[#7b2cbf]/60 shadow-[0_0_14px_rgba(123,44,191,0.4)] sm:h-10 sm:w-10"
          />
          <div className="hidden flex-col leading-tight xl:flex">
            <span className="text-xs font-extrabold tracking-wider text-white">PCG SPA</span>
            <span className="whitespace-nowrap text-[10px] font-semibold tracking-wider text-purple-300">
              INGENIERÍA & SERVICIOS TI
            </span>
          </div>
        </a>

        <nav className="hidden items-center gap-5 text-sm text-slate-300 lg:flex">
          {links.map((l) => (
            <a key={l.href} href={l.href} className="whitespace-nowrap transition hover:text-white">
              {l.label}
            </a>
          ))}
        </nav>

        <div className="flex shrink-0 items-center gap-1.5 sm:gap-2">
          <Link
            to="/estado"
            className="inline-flex min-h-[38px] items-center gap-1.5 whitespace-nowrap rounded-xl border border-[#d0143c]/55 bg-[#d0143c]/15 px-2.5 text-xs font-extrabold text-rose-200 shadow-xs transition duration-150 hover:bg-[#d0143c]/25 active:scale-[0.97] sm:px-3.5 sm:text-sm"
            title="Consultar estado de tu Orden de Trabajo por código o QR"
          >
            <span>🔍</span>
            <span className="hidden sm:inline">Seguimiento OT</span>
            <span className="sm:hidden">Mi OT</span>
          </Link>
          <Button
            variant="ghost"
            size="sm"
            className="hidden min-h-[38px] whitespace-nowrap border border-white/15 px-2.5 text-xs text-slate-100 hover:bg-white/10 sm:inline-flex sm:px-3 sm:text-sm"
            render={<Link to="/registro" />}
          >
            Crear cuenta
          </Button>
          <Button
            size="sm"
            className="min-h-[38px] whitespace-nowrap bg-gradient-to-r from-[#7b2cbf] to-[#d0143c] px-2.5 text-xs text-white shadow-md shadow-purple-900/30 transition duration-150 hover:brightness-110 active:scale-[0.97] sm:px-3 sm:text-sm"
            render={<Link to="/login" />}
          >
            Iniciar sesión
          </Button>
          <button
            type="button"
            onClick={() => setMenuOpen((v) => !v)}
            className="flex h-10 w-10 items-center justify-center rounded-xl border border-white/10 bg-white/5 text-lg text-slate-200 transition hover:bg-white/10 lg:hidden"
            aria-label="Abrir menú"
          >
            {menuOpen ? '✕' : '☰'}
          </button>
        </div>
      </div>

      {/* Menú desplegable para Celular e iPad Portrait (768px - 1023px) */}
      {menuOpen && (
        <div className="border-t border-white/10 bg-slate-950/95 px-4 py-3 backdrop-blur-xl lg:hidden">
          <nav className="flex flex-col gap-1 text-sm">
            {links.map((l) => (
              <a
                key={l.href}
                href={l.href}
                onClick={() => setMenuOpen(false)}
                className="rounded-xl px-3 py-2.5 font-medium text-slate-200 transition hover:bg-white/10 hover:text-white"
              >
                {l.label}
              </a>
            ))}
            <Link
              to="/estado"
              onClick={() => setMenuOpen(false)}
              className="rounded-xl px-3 py-2.5 font-semibold text-emerald-400 transition hover:bg-emerald-500/10"
            >
              Estado de equipo →
            </Link>
          </nav>
        </div>
      )}
    </header>
  )
}

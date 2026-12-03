import { useState } from 'react'
import { Link } from 'react-router-dom'
import { Button } from '@/components/ui/button'

const links = [
  { href: '#equipo', label: 'Nuestro Personal' },
  { href: '#accesos', label: 'Tickets y Servicios' },
  { href: '#plataforma', label: 'Plataforma' },
  { href: '#proceso', label: 'Cómo trabajamos' },
]

export default function Navbar() {
  const [menuOpen, setMenuOpen] = useState(false)

  return (
    <header className="fixed inset-x-0 top-0 z-50 border-b border-white/10 bg-slate-900/85 backdrop-blur-xl">
      <div className="mx-auto flex h-16 max-w-7xl items-center justify-between gap-2 px-3 sm:gap-4 sm:px-4">
        <a href="#top" className="flex shrink-0 items-center gap-2">
          <img
            src="/img/logo-pcg.png"
            alt="PC-G"
            className="h-8 shrink-0 rounded-md bg-white px-1.5 sm:h-9 sm:px-2"
          />
          <span className="hidden whitespace-nowrap text-[11px] font-semibold tracking-wider text-slate-300 xl:inline">
            INGENIERÍA & SERVICIOS TI
          </span>
        </a>

        <nav className="hidden items-center gap-5 text-sm text-slate-300 lg:flex">
          {links.map((l) => (
            <a key={l.href} href={l.href} className="whitespace-nowrap transition hover:text-white">
              {l.label}
            </a>
          ))}
          <Link to="/estado" className="whitespace-nowrap font-medium text-emerald-400 transition hover:text-emerald-300">
            Estado de equipo
          </Link>
        </nav>

        <div className="flex shrink-0 items-center gap-1.5 sm:gap-2">
          <Button
            variant="ghost"
            size="sm"
            className="min-h-[38px] whitespace-nowrap border border-white/15 px-2.5 text-xs text-slate-100 hover:bg-white/10 sm:px-3 sm:text-sm"
            render={<Link to="/registro" />}
          >
            Crear cuenta
          </Button>
          <Button
            size="sm"
            className="min-h-[38px] whitespace-nowrap bg-pcg-green px-2.5 text-xs text-white hover:bg-pcg-green/90 sm:px-3 sm:text-sm"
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

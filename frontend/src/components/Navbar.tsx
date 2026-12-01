import { Link } from 'react-router-dom'
import { Button } from '@/components/ui/button'

const links = [
  { href: '#equipo', label: 'Nuestro Personal' },
  { href: '#accesos', label: 'Tickets y Servicios' },
  { href: '#plataforma', label: 'Plataforma' },
  { href: '#proceso', label: 'Cómo trabajamos' },
]

export default function Navbar() {
  return (
    <header className="fixed inset-x-0 top-0 z-50 border-b border-white/10 bg-slate-900/80 backdrop-blur-xl">
      <div className="mx-auto flex h-16 max-w-7xl items-center justify-between gap-4 px-4">
        <a href="#top" className="flex shrink-0 items-center gap-2.5">
          <img
            src="/img/logo-pcg.png"
            alt="PC-G"
            className="h-9 shrink-0 rounded-md bg-white px-2"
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

        <div className="flex shrink-0 items-center gap-2">
          <Button
            variant="ghost"
            size="sm"
            className="whitespace-nowrap border border-white/15 text-slate-100 hover:bg-white/10"
            render={<Link to="/registro" />}
          >
            Crear cuenta
          </Button>
          <Button
            size="sm"
            className="whitespace-nowrap bg-pcg-green text-white hover:bg-pcg-green/90"
            render={<Link to="/login" />}
          >
            Iniciar sesión
          </Button>
        </div>
      </div>
    </header>
  )
}

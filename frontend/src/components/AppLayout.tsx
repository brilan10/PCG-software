import { useEffect, useState } from 'react'
import { Link, NavLink, Navigate, Outlet, useLocation } from 'react-router-dom'
import { AnimatePresence, motion } from 'framer-motion'
import { useStore } from '@/lib/store'
import { ESPECIALIDAD_WORKER_META, getWorkerEspecialidad, isAptoDesarrollador, isAptoTecnico, ROL_LABEL } from '@/lib/types'
import type { Usuario } from '@/lib/types'
import { Avatar, cx } from './kit'

interface NavItem {
  to: string
  label: string
  icon: string
  color: string
  end?: boolean
}

interface NavGroup {
  section: string
  items: NavItem[]
}

function getSectionBg(section: string): string {
  const s = section.toLowerCase()
  if (s.includes('taller') || s.includes('operaciones') || s.includes('trabajo')) return '/img/bg-taller.jpg'
  if (s.includes('finanzas') || s.includes('comercial') || s.includes('pagos') || s.includes('documentos')) return '/img/bg-finanzas.jpg'
  if (s.includes('administraci') || s.includes('sistema') || s.includes('cuenta')) return '/img/bg-sistema.jpg'
  return '/img/bg-principal.jpg'
}

function getNavigationGroupsForUser(user: Usuario): NavGroup[] {
  if (user.rol === 'ADMIN') {
    return [
      {
        section: 'Principal',
        items: [
          { to: '/app', label: 'Dashboard General', icon: '▦', color: 'from-emerald-400 to-teal-500', end: true },
          { to: '/app/analitica', label: 'Analítica & Métricas', icon: '📈', color: 'from-blue-500 to-indigo-600' },
        ],
      },
      {
        section: 'Operaciones & Taller',
        items: [
          { to: '/app/ot', label: 'Órdenes de trabajo', icon: '▤', color: 'from-violet-400 to-indigo-500' },
          { to: '/app/tickets', label: 'Tickets de Soporte', icon: '✉', color: 'from-sky-400 to-blue-500' },
          { to: '/app/equipos', label: 'Equipos y Servicios', icon: '▣', color: 'from-blue-400 to-indigo-500' },
          { to: '/app/informes', label: 'Informes Técnicos', icon: '▥', color: 'from-teal-400 to-emerald-500' },
          { to: '/app/alertas', label: 'Alertas preventivas', icon: '◔', color: 'from-rose-400 to-orange-500' },
          { to: '/app/proyectos', label: 'Proyectos y Portafolio', icon: '🚀', color: 'from-emerald-400 to-cyan-500' },
        ],
      },
      {
        section: 'Comercial & Finanzas',
        items: [
          { to: '/app/finanzas', label: 'Finanzas y Facturas', icon: '◈', color: 'from-emerald-500 to-lime-500' },
          { to: '/app/cotizaciones', label: 'Cotizaciones', icon: '$', color: 'from-amber-400 to-orange-500' },
          { to: '/app/empresas', label: 'Cartera / Empresas B2B', icon: '⌂', color: 'from-cyan-400 to-sky-500' },
          { to: '/app/catalogo', label: 'Catálogo y Precios', icon: '≡', color: 'from-lime-400 to-emerald-500' },
          { to: '/app/inventario', label: 'Inventario y Licencias', icon: '📦', color: 'from-violet-500 to-fuchsia-500' },
        ],
      },
      {
        section: 'Administración & Sistema',
        items: [
          { to: '/app/personal', label: 'Personal & Roles', icon: '☺', color: 'from-fuchsia-400 to-pink-500' },
          { to: '/app/telegram', label: 'Bot Telegram', icon: '🤖', color: 'from-sky-400 to-emerald-500' },
          { to: '/app/whatsapp', label: 'Bot WhatsApp', icon: '💬', color: 'from-emerald-400 to-green-600' },
          { to: '/app/vanta', label: 'Oficina Virtual 3D', icon: '🏢', color: 'from-rose-500 to-purple-600' },
          { to: '/app/clips', label: 'Buzón Clips Reels', icon: '🎥', color: 'from-amber-400 to-purple-600' },
          { to: '/app/correos', label: 'Auditoría Correos', icon: '✓', color: 'from-indigo-400 to-violet-500' },
          { to: '/app/equipo', label: 'Nuestro Equipo PCG', icon: '★', color: 'from-emerald-400 to-cyan-500' },
          { to: '/app/seguridad', label: 'Cambiar Contraseña', icon: '🔑', color: 'from-amber-400 to-rose-500' },
        ],
      },
    ]
  }

  if (user.rol === 'DOC_PROCESS') {
    return [
      {
        section: 'Principal',
        items: [
          { to: '/app', label: 'Dashboard Sucursal', icon: '▦', color: 'from-emerald-400 to-teal-500', end: true },
          { to: '/app/analitica', label: 'Analítica Sucursal', icon: '📈', color: 'from-blue-500 to-indigo-600' },
        ],
      },
      {
        section: 'Comercial & Finanzas',
        items: [
          { to: '/app/finanzas', label: 'Finanzas y Facturas', icon: '◈', color: 'from-emerald-500 to-lime-500' },
          { to: '/app/cotizaciones', label: 'Cotizaciones', icon: '$', color: 'from-amber-400 to-orange-500' },
          { to: '/app/empresas', label: 'Cartera Clientes B2B', icon: '⌂', color: 'from-cyan-400 to-sky-500' },
          { to: '/app/catalogo', label: 'Catálogo y Tarifas', icon: '≡', color: 'from-lime-400 to-emerald-500' },
          { to: '/app/inventario', label: 'Inventario / Repuestos', icon: '📦', color: 'from-violet-500 to-fuchsia-500' },
        ],
      },
      {
        section: 'Operaciones',
        items: [
          { to: '/app/ot', label: 'Órdenes de Trabajo', icon: '▤', color: 'from-violet-400 to-indigo-500' },
          { to: '/app/tickets', label: 'Mesa de Tickets', icon: '✉', color: 'from-sky-400 to-blue-500' },
          { to: '/app/equipos', label: 'Equipos y Servicios', icon: '▣', color: 'from-blue-400 to-indigo-500' },
          { to: '/app/informes', label: 'Informes', icon: '▥', color: 'from-teal-400 to-emerald-500' },
        ],
      },
      {
        section: 'Sistema',
        items: [
          { to: '/app/correos', label: 'Historial Correos', icon: '✓', color: 'from-indigo-400 to-violet-500' },
          { to: '/app/vanta', label: 'Oficina Virtual 3D', icon: '🏢', color: 'from-rose-500 to-purple-600' },
          { to: '/app/clips', label: 'Buzón Clips Reels', icon: '🎥', color: 'from-amber-400 to-purple-600' },
          { to: '/app/equipo', label: 'Nuestro Equipo PCG', icon: '★', color: 'from-emerald-400 to-cyan-500' },
          { to: '/app/seguridad', label: 'Cambiar Contraseña', icon: '🔑', color: 'from-amber-400 to-rose-500' },
        ],
      },
    ]
  }

  if (user.rol === 'WORKER') {
    const aptoTec = isAptoTecnico(user)
    const aptoDev = isAptoDesarrollador(user)
    const esp = getWorkerEspecialidad(user)
    const espMeta = ESPECIALIDAD_WORKER_META[esp]

    const principal: NavItem[] = [
      {
        to: '/app',
        label: aptoDev && !aptoTec ? 'Panel Creativo' : 'Panel Técnico Operativo',
        icon: espMeta.icon,
        color: 'from-emerald-400 to-teal-500',
        end: true,
      },
      { to: '/app/analitica', label: 'Métricas & Rendimiento', icon: '📈', color: 'from-blue-500 to-indigo-600' },
    ]

    const trabajo: NavItem[] = [
      ...(aptoDev ? [{ to: '/app/proyectos', label: 'Proyectos, Logos & Web', icon: '🚀', color: 'from-emerald-400 to-cyan-500' }] : []),
      { to: '/app/tareas', label: 'Mis Tareas', icon: '✔', color: 'from-sky-400 to-blue-500' },
      { to: '/app/ot', label: 'Planner de OT', icon: '▤', color: 'from-violet-400 to-indigo-500' },
      ...(aptoTec
        ? [
          { to: '/app/equipos', label: 'Equipos y Servicios', icon: '▣', color: 'from-amber-400 to-orange-500' },
          { to: '/app/tickets', label: 'Tickets Asignados', icon: '✉', color: 'from-sky-400 to-blue-500' },
          { to: '/app/informes', label: 'Informes Técnicos', icon: '▥', color: 'from-teal-400 to-emerald-500' },
          { to: '/app/alertas', label: 'Alertas Preventivas', icon: '◔', color: 'from-rose-400 to-orange-500' },
          { to: '/app/inventario', label: 'Herramientas de Taller', icon: '📦', color: 'from-violet-500 to-fuchsia-500' },
        ]
        : []),
    ]

    return [
      { section: 'Principal', items: principal },
      { section: 'Mi Trabajo', items: trabajo },
      {
        section: 'Cuenta',
        items: [
          { to: '/app/equipo', label: 'Nuestro Equipo PCG', icon: '★', color: 'from-emerald-400 to-cyan-500' },
          { to: '/app/seguridad', label: 'Cambiar Contraseña', icon: '🔑', color: 'from-amber-400 to-rose-500' },
        ],
      },
    ]
  }

  if (user.rol === 'CLIENTE_EMPRESA') {
    return [
      {
        section: 'Mi Portal',
        items: [
          { to: '/app', label: 'Resumen Empresa', icon: '▦', color: 'from-emerald-400 to-teal-500', end: true },
          { to: '/app/equipos', label: 'Mis Equipos y Servicios', icon: '▣', color: 'from-sky-400 to-blue-500' },
          { to: '/app/ot', label: 'Mis trabajos', icon: '▤', color: 'from-cyan-400 to-sky-500' },
          { to: '/app/tickets', label: 'Mis tickets', icon: '✉', color: 'from-violet-400 to-indigo-500' },
          { to: '/app/proyectos', label: 'Mis Proyectos Web/TI', icon: '🚀', color: 'from-emerald-400 to-cyan-500' },
        ],
      },
      {
        section: 'Documentos & Pagos',
        items: [
          { to: '/app/finanzas', label: 'Mis Facturas', icon: '◈', color: 'from-emerald-500 to-lime-500' },
          { to: '/app/cotizaciones', label: 'Cotizaciones', icon: '$', color: 'from-amber-400 to-orange-500' },
          { to: '/app/informes', label: 'Informes', icon: '▥', color: 'from-teal-400 to-emerald-500' },
          { to: '/app/alertas', label: 'Próximas mantenciones', icon: '◔', color: 'from-rose-400 to-orange-500' },
        ],
      },
      {
        section: 'Cuenta',
        items: [
          { to: '/app/equipo', label: 'Nuestro Equipo PCG', icon: '★', color: 'from-emerald-400 to-cyan-500' },
          { to: '/app/seguridad', label: 'Cambiar Contraseña', icon: '🔑', color: 'from-amber-400 to-rose-500' },
        ],
      },
    ]
  }

  // CLIENTE_PERSONA
  return [
    {
      section: 'Mi Portal',
      items: [
        { to: '/app', label: 'Inicio', icon: '▦', color: 'from-emerald-400 to-teal-500', end: true },
        { to: '/app/equipos', label: 'Mis Equipos y Servicios', icon: '▣', color: 'from-sky-400 to-blue-500' },
        { to: '/app/ot', label: 'Mis trabajos', icon: '▤', color: 'from-cyan-400 to-sky-500' },
        { to: '/app/tickets', label: 'Mis tickets', icon: '✉', color: 'from-violet-400 to-indigo-500' },
        { to: '/app/proyectos', label: 'Mis Proyectos Web', icon: '🚀', color: 'from-emerald-400 to-cyan-500' },
      ],
    },
    {
      section: 'Documentos & Pagos',
      items: [
        { to: '/app/finanzas', label: 'Mis Boletas / Pagos', icon: '◈', color: 'from-emerald-500 to-lime-500' },
        { to: '/app/cotizaciones', label: 'Cotizaciones', icon: '$', color: 'from-amber-400 to-orange-500' },
        { to: '/app/informes', label: 'Informes', icon: '▥', color: 'from-teal-400 to-emerald-500' },
      ],
    },
    {
      section: 'Cuenta',
      items: [
        { to: '/app/equipo', label: 'Nuestro Equipo PCG', icon: '★', color: 'from-emerald-400 to-cyan-500' },
        { to: '/app/seguridad', label: 'Cambiar Contraseña', icon: '🔑', color: 'from-amber-400 to-rose-500' },
      ],
    },
  ]
}

export default function AppLayout() {
  const { user, backendStatus, backendMessage, liveNotice, dismissLiveNotice, syncWithMySQL, logout, reset, exportBackup, importBackup } = useStore()
  const loc = useLocation()
  const [open, setOpen] = useState(false)
  const [compact, setCompact] = useState(false)
  const [openSections, setOpenSections] = useState<Record<string, boolean>>({
    Principal: true,
    'Mi Portal': true,
  })

  const navGroups = user ? getNavigationGroupsForUser(user) : []

  const isItemActive = (item: NavItem) => {
    if (item.end) return loc.pathname === item.to
    return loc.pathname === item.to || loc.pathname.startsWith(`${item.to}/`)
  }

  // Asegurar que el apartado de la ruta actual esté desplegado automáticamente al navegar
  useEffect(() => {
    if (!user) return
    const activeGroup = navGroups.find((g) => g.items.some(isItemActive))
    if (activeGroup) {
      setOpenSections((prev) => (prev[activeGroup.section] ? prev : { ...prev, [activeGroup.section]: true }))
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [loc.pathname, user?.rol])

  if (!user) return <Navigate to={`/login?next=${encodeURIComponent(loc.pathname + loc.search)}`} replace />

  const nav = navGroups.flatMap((g) => g.items)
  const quickMobileNav = nav.filter((n) => ['/app', '/app/equipos', '/app/ot', '/app/finanzas'].includes(n.to)).slice(0, 4)
  const activeGroup = navGroups.find((g) => g.items.some(isItemActive))
  const activeBg = getSectionBg(activeGroup?.section ?? 'Principal')

  const toggleSection = (section: string) => {
    setOpenSections((prev) => ({ ...prev, [section]: !prev[section] }))
  }

  return (
    <div className="relative flex min-h-dvh bg-[#131217] text-slate-900">
      <aside
        className={cx(
          'fixed inset-y-0 left-0 z-40 flex max-w-[85vw] flex-col border-r border-white/10 bg-gradient-to-b from-[#131217] via-[#18141f] to-[#110e15] text-slate-200 shadow-2xl transition-all duration-200 ease-[cubic-bezier(0.23,1,0.32,1)] print:hidden lg:sticky lg:top-0 lg:h-dvh lg:translate-x-0',
          compact ? 'w-72 lg:w-20' : 'w-72 lg:w-64',
          open ? 'translate-x-0' : '-translate-x-full',
        )}
      >
        <div className="flex h-16 shrink-0 items-center justify-between border-b border-white/10 px-4">
          <Link to="/" className="flex min-w-0 items-center gap-3">
            <img
              src="/img/logo-pcg.png?v=3"
              alt="PC-G"
              className="h-10 w-10 shrink-0 rounded-full object-cover ring-2 ring-[#7b2cbf]/70 shadow-[0_0_16px_rgba(123,44,191,0.45)]"
            />
            {!compact && (
              <div className="min-w-0">
                <div className="truncate text-xs font-extrabold tracking-wider text-white">PCG SPA</div>
                <div className="truncate text-[10px] font-semibold tracking-wide text-purple-300">PORTAL INTELIGENTE</div>
              </div>
            )}
          </Link>
          <button
            type="button"
            onClick={() => setOpen(false)}
            className="flex h-9 w-9 items-center justify-center rounded-xl bg-white/5 text-slate-300 hover:bg-white/10 lg:hidden"
            aria-label="Cerrar menú"
          >
            ✕
          </button>
          <button
            type="button"
            onClick={() => setCompact((c) => !c)}
            className="hidden h-8 w-8 items-center justify-center rounded-lg bg-white/5 text-xs text-slate-300 transition hover:bg-white/15 hover:text-white lg:flex"
            title={compact ? 'Expandir barra lateral' : 'Modo compacto (ideal para iPad)'}
          >
            {compact ? '»' : '«'}
          </button>
        </div>

        <nav className="flex-1 space-y-2.5 overflow-y-auto p-3 [&::-webkit-scrollbar]:w-1.5 [&::-webkit-scrollbar-track]:bg-transparent [&::-webkit-scrollbar-thumb]:rounded-full [&::-webkit-scrollbar-thumb]:bg-white/15 hover:[&::-webkit-scrollbar-thumb]:bg-white/30">
          {navGroups.map((group, gi) => {
            const isSectionOpen = compact || !!openSections[group.section]
            const hasActiveChild = group.items.some(isItemActive)
            const sectionBg = getSectionBg(group.section)

            return (
              <div
                key={group.section}
                className={cx(
                  'relative overflow-hidden rounded-2xl border transition-colors duration-200',
                  gi > 0 && 'mt-2',
                  hasActiveChild
                    ? 'border-[#7b2cbf]/35 bg-[#1b1525]/85'
                    : 'border-white/5 bg-white/[0.02]',
                  compact && 'lg:border-transparent lg:bg-transparent',
                )}
              >
                {/* Fondo temático desenfocado propio de cada apartado del menú */}
                {!compact && (
                  <div className="pointer-events-none absolute inset-0 overflow-hidden">
                    <img
                      src={sectionBg}
                      alt=""
                      aria-hidden
                      className={cx(
                        'h-full w-full scale-110 object-cover blur-[1.5px] transition-opacity duration-300',
                        hasActiveChild ? 'opacity-65' : isSectionOpen ? 'opacity-45' : 'opacity-35',
                      )}
                    />
                    <div className="absolute inset-0 bg-gradient-to-b from-[#131217]/55 via-[#181024]/65 to-[#131217]/82" />
                  </div>
                )}

                <div className="relative z-10 p-1.5">
                <button
                  type="button"
                  onClick={() => toggleSection(group.section)}
                  aria-expanded={isSectionOpen}
                  className={cx(
                    'group flex w-full items-center justify-between rounded-xl px-2.5 py-1.5 text-left transition hover:bg-white/5',
                    compact && 'lg:hidden',
                  )}
                >
                  <span className="flex items-center gap-2 text-[10px] font-extrabold uppercase tracking-widest text-slate-300 group-hover:text-white">
                    {hasActiveChild && (
                      <span className="h-1.5 w-1.5 rounded-full bg-[#d0143c] shadow-[0_0_8px_#d0143c]" />
                    )}
                    <span>{group.section}</span>
                  </span>
                  <span className="flex items-center gap-1.5">
                    <span className="rounded-md bg-white/10 px-1.5 py-0.5 text-[9px] font-bold text-slate-300">
                      {group.items.length}
                    </span>
                    <motion.span
                      animate={{ rotate: isSectionOpen ? 0 : -90 }}
                      transition={{ duration: 0.16, ease: [0.23, 1, 0.32, 1] }}
                      className="text-[11px] font-bold text-slate-400 group-hover:text-white"
                    >
                      ▾
                    </motion.span>
                  </span>
                </button>

                <AnimatePresence initial={false}>
                  {isSectionOpen && (
                    <motion.div
                      key="content"
                      initial={compact ? false : { height: 0, opacity: 0 }}
                      animate={{ height: 'auto', opacity: 1 }}
                      exit={compact ? undefined : { height: 0, opacity: 0 }}
                      transition={{ duration: 0.2, ease: [0.23, 1, 0.32, 1] }}
                      className="overflow-hidden"
                    >
                      <div className="mt-1 space-y-1">
                        {group.items.map((n) => (
                          <NavLink
                            key={n.to}
                            to={n.to}
                            end={n.end}
                            title={n.label}
                            onClick={() => setOpen(false)}
                            className={({ isActive }) =>
                              cx(
                                'group relative flex min-h-[40px] items-center gap-3 rounded-xl px-2.5 py-2 text-sm font-medium transition-colors duration-150',
                                compact && 'lg:justify-center lg:px-2',
                                isActive
                                  ? 'text-white'
                                  : 'text-slate-300/85 hover:bg-white/8 hover:text-white',
                              )
                            }
                          >
                            {({ isActive }) => (
                              <>
                                {isActive && (
                                  <motion.span
                                    layoutId="sidebar-active-pill"
                                    transition={{ duration: 0.22, ease: [0.23, 1, 0.32, 1] }}
                                    className="pointer-events-none absolute inset-0 rounded-xl bg-gradient-to-r from-[#7b2cbf]/35 via-[#7b2cbf]/18 to-[#d0143c]/25 shadow-xs ring-1 ring-[#a855f7]/45"
                                  >
                                    <span className="absolute inset-y-2 left-0 w-1 rounded-r-full bg-gradient-to-b from-[#a855f7] to-[#d0143c] shadow-[0_0_10px_#d0143c]" />
                                  </motion.span>
                                )}
                                <span
                                  className={cx(
                                    'relative z-10 flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-gradient-to-br text-xs font-bold text-white shadow-sm transition-transform duration-150 ease-[cubic-bezier(0.23,1,0.32,1)] group-hover:scale-105',
                                    n.color,
                                  )}
                                >
                                  {n.icon}
                                </span>
                                <span className={cx('relative z-10 truncate', compact && 'lg:hidden')}>{n.label}</span>
                              </>
                            )}
                          </NavLink>
                        ))}
                      </div>
                    </motion.div>
                  )}
                </AnimatePresence>
                </div>
              </div>
            )
          })}
        </nav>

        <div className="border-t border-white/10 bg-[#110e15]/80 p-3 pb-safe">
          <div className={cx('flex items-center gap-3 rounded-xl bg-white/5 px-3 py-2.5 ring-1 ring-white/10', compact && 'lg:justify-center lg:px-2')}>
            <Avatar name={user.nombre} color={user.color ?? '#7b2cbf'} size={36} />
            <div className={cx('min-w-0 flex-1', compact && 'lg:hidden')}>
              <div className="truncate text-sm font-semibold text-white">{user.nombre}</div>
              <div className="truncate text-xs text-purple-300">{user.rolEtiqueta ?? ROL_LABEL[user.rol]}</div>
              {(user.rol === 'WORKER' || user.especialidad || user.id === 1) && (
                <div className="mt-1 inline-flex max-w-full items-center gap-1 truncate rounded-md bg-white/10 px-1.5 py-0.5 text-[10px] font-bold text-amber-300">
                  {ESPECIALIDAD_WORKER_META[getWorkerEspecialidad(user)].icon} {ESPECIALIDAD_WORKER_META[getWorkerEspecialidad(user)].label}
                </div>
              )}
            </div>
          </div>
          <div className={cx('mt-2 flex gap-1', compact && 'lg:flex-col')}>
            <Link
              to="/app/seguridad"
              onClick={() => setOpen(false)}
              className="flex min-h-[36px] flex-1 items-center justify-center gap-1 rounded-lg bg-white/5 px-2.5 py-1.5 text-center text-xs font-medium text-amber-300 transition hover:bg-amber-500/20 hover:text-amber-200"
              title="Cambiar mi contraseña de acceso"
            >
              🔑 {!compact && 'Clave'}
            </Link>
            <button
              onClick={logout}
              className="min-h-[36px] flex-1 rounded-lg bg-white/5 px-3 py-1.5 text-xs font-medium text-slate-300 transition hover:bg-rose-500/20 hover:text-rose-200"
              title="Cerrar sesión"
            >
              {compact ? '🚪' : 'Salir'}
            </button>
            {user.rol === 'ADMIN' && !compact && (
              <>
                <button
                  onClick={exportBackup}
                  className="min-h-[36px] rounded-lg bg-white/5 px-2.5 py-1.5 text-xs text-slate-300 transition hover:bg-emerald-500/20 hover:text-emerald-300"
                  title="Descargar respaldo completo (JSON)"
                >
                  💾
                </button>
                <label
                  className="flex min-h-[36px] cursor-pointer items-center rounded-lg bg-white/5 px-2.5 py-1.5 text-xs text-slate-300 transition hover:bg-sky-500/20 hover:text-sky-300"
                  title="Restaurar base de datos desde respaldo JSON"
                >
                  📥
                  <input
                    type="file"
                    accept=".json"
                    className="hidden"
                    onChange={(e) => {
                      const file = e.target.files?.[0]
                      if (!file) return
                      const reader = new FileReader()
                      reader.onload = (ev) => {
                        const content = ev.target?.result as string
                        if (content && importBackup(content)) {
                          alert('✓ Respaldo restaurado con éxito')
                        } else {
                          alert('✕ Error: el archivo no es un respaldo válido de PCG SPA')
                        }
                      }
                      reader.readAsText(file)
                      e.target.value = ''
                    }}
                  />
                </label>
                <button
                  onClick={() => confirm('¿Restablecer la base de datos inicial?') && reset()}
                  className="min-h-[36px] rounded-lg bg-white/5 px-2.5 py-1.5 text-xs text-slate-400 transition hover:bg-white/10 hover:text-white"
                  title="Restablecer base de datos inicial"
                >
                  ↺
                </button>
              </>
            )}
          </div>
        </div>
      </aside>
      <AnimatePresence>
        {open && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.2 }}
            className="fixed inset-0 z-30 bg-slate-950/60 backdrop-blur-xs lg:hidden"
            onClick={() => setOpen(false)}
          />
        )}
      </AnimatePresence>

      <div className="relative flex min-w-0 flex-1 flex-col">
        {/* Fondo ambiental desenfocado visible según el apartado activo (Analítica, Taller, Finanzas, Sistema) */}
        <div className={cx('pointer-events-none fixed inset-0 z-0 overflow-hidden bg-[#131217] print:hidden', compact ? 'lg:left-20' : 'lg:left-64')}>
          <AnimatePresence mode="wait">
            <motion.img
              key={activeBg}
              src={activeBg}
              alt=""
              aria-hidden
              initial={{ opacity: 0, scale: 1.08 }}
              animate={{ opacity: 0.82, scale: 1.04 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.28, ease: [0.23, 1, 0.32, 1] }}
              className="h-full w-full object-cover blur-[7px] brightness-[0.62] contrast-110 saturate-125"
            />
          </AnimatePresence>
          <div className="absolute inset-0 bg-gradient-to-br from-[#131217]/55 via-[#221036]/42 to-[#330b1d]/55" />
        </div>

        <header className="sticky top-0 z-20 flex h-14 items-center justify-between gap-2 border-b border-white/10 bg-[#131217]/75 px-3 text-white backdrop-blur-xl print:hidden sm:h-16 sm:px-5 lg:px-6">
          <div className="flex min-w-0 items-center gap-2 sm:gap-3">
            <button
              className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl text-xl text-slate-200 hover:bg-white/10 lg:hidden"
              onClick={() => setOpen(true)}
              aria-label="Menú"
            >
              ☰
            </button>
            {backendStatus === 'connected' && (
              <span
                onClick={() => syncWithMySQL()}
                className="inline-flex cursor-pointer items-center gap-1.5 rounded-full bg-emerald-500/20 px-2.5 py-1 text-[11px] font-semibold text-emerald-200 ring-1 ring-emerald-400/35 transition hover:bg-emerald-500/30 sm:px-3 sm:text-xs"
                title="Conectado a MySQL (Haz clic para refrescar)"
              >
                <span className="relative flex h-2 w-2 shrink-0">
                  <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-emerald-400 opacity-75"></span>
                  <span className="relative inline-flex h-2 w-2 rounded-full bg-emerald-400"></span>
                </span>
                <span className="truncate">MySQL Conectado</span>
                <span className="hidden text-[10px] text-emerald-300/90 md:inline">· BD en vivo</span>
              </span>
            )}
            {backendStatus === 'syncing' && (
              <span className="inline-flex items-center gap-1.5 rounded-full bg-sky-500/20 px-2.5 py-1 text-[11px] font-semibold text-sky-200 ring-1 ring-sky-400/35 sm:px-3 sm:text-xs">
                <span className="h-2.5 w-2.5 animate-spin rounded-full border-2 border-sky-400 border-t-transparent" />
                <span className="truncate">Sincronizando...</span>
              </span>
            )}
            {backendStatus === 'offline' && (
              <span
                onClick={() => syncWithMySQL()}
                className="inline-flex cursor-pointer items-center gap-1.5 rounded-full bg-amber-500/20 px-2.5 py-1 text-[11px] font-semibold text-amber-200 ring-1 ring-amber-400/35 transition hover:bg-amber-500/30 sm:px-3 sm:text-xs"
                title="Modo local (Haz clic para conectar a MySQL)"
              >
                <span className="h-2 w-2 shrink-0 rounded-full bg-amber-400" />
                <span>Modo Local</span>
              </span>
            )}
            {backendStatus === 'error' && (
              <span
                onClick={() => syncWithMySQL()}
                className="inline-flex cursor-pointer items-center gap-1.5 rounded-full bg-rose-500/20 px-2.5 py-1 text-[11px] font-semibold text-rose-200 ring-1 ring-rose-400/35 transition hover:bg-rose-500/30 sm:px-3 sm:text-xs"
                title={backendMessage || 'Error al sincronizar (Haz clic para reintentar)'}
              >
                <span className="h-2 w-2 shrink-0 rounded-full bg-rose-400" />
                <span>{backendMessage?.includes('406') ? 'Error 406 (ModSecurity cPanel)' : 'Error MySQL'}</span>
              </span>
            )}
          </div>

          <div className="flex shrink-0 items-center gap-2 text-xs">
            <span className="max-w-[110px] truncate font-semibold text-white sm:max-w-none">{user.nombre}</span>
            <span className="hidden rounded-full bg-white/10 px-2.5 py-0.5 text-[11px] font-bold text-purple-200 ring-1 ring-white/15 md:inline-block">
              {user.rolEtiqueta ?? ROL_LABEL[user.rol]}
            </span>
          </div>
        </header>

        <motion.main
          key={loc.pathname + String(user.id)}
          initial={{ opacity: 0, y: 8 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.2, ease: [0.23, 1, 0.32, 1] }}
          className="pcg-glass-workspace relative z-10 flex-1 p-3 pb-24 sm:p-5 md:pb-6 lg:p-6 xl:p-8"
        >
          <AnimatePresence>
            {liveNotice && (
              <motion.div
                initial={{ opacity: 0, y: -16, scale: 0.96 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                exit={{ opacity: 0, y: -12, scale: 0.96 }}
                className={`fixed top-3 inset-x-3 sm:inset-x-auto sm:top-4 sm:right-4 z-50 sm:max-w-md flex flex-col gap-2 rounded-2xl border-2 px-4 py-3 text-xs shadow-2xl backdrop-blur-md ${
                  liveNotice.tone === 'amber'
                    ? 'border-amber-400 bg-gradient-to-r from-amber-50 via-orange-50 to-white text-amber-950'
                    : liveNotice.tone === 'rose'
                      ? 'border-rose-400 bg-gradient-to-r from-rose-50 via-red-50 to-white text-rose-950'
                      : 'border-emerald-400 bg-gradient-to-r from-emerald-50 via-teal-50 to-white text-emerald-950'
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="space-y-0.5">
                    <div className="font-black text-sm leading-snug">{liveNotice.title}</div>
                    {liveNotice.subtitle && (
                      <div className="text-[11px] font-semibold opacity-80 leading-snug">
                        {liveNotice.subtitle}
                      </div>
                    )}
                  </div>
                  <button
                    type="button"
                    onClick={dismissLiveNotice}
                    className="shrink-0 rounded-lg px-2 py-1 text-slate-500 hover:bg-slate-200/60 hover:text-slate-800"
                    aria-label="Cerrar aviso"
                  >
                    ✕
                  </button>
                </div>
                <div className="flex justify-end">
                  <Link
                    to={liveNotice.to}
                    onClick={dismissLiveNotice}
                    className={`rounded-xl px-3 py-1.5 text-xs font-extrabold text-white transition ${
                      liveNotice.tone === 'amber'
                        ? 'bg-amber-600 hover:bg-amber-700'
                        : liveNotice.tone === 'rose'
                          ? 'bg-rose-600 hover:bg-rose-700'
                          : 'bg-emerald-600 hover:bg-emerald-700'
                    }`}
                  >
                    Ir a ver →
                  </Link>
                </div>
              </motion.div>
            )}
          </AnimatePresence>
          <Outlet />
        </motion.main>

        {/* Barra de navegación inferior táctil animada exclusiva para celulares (< 768px) */}
        <nav className="fixed inset-x-0 bottom-0 z-30 flex items-center justify-around border-t border-slate-200/90 bg-white/95 px-1.5 pt-1.5 pb-safe shadow-[0_-8px_24px_rgba(15,23,42,0.10)] backdrop-blur-xl md:hidden print:hidden">
          {quickMobileNav.map((item) => (
            <NavLink
              key={item.to}
              to={item.to}
              end={item.end}
              className="relative flex min-h-[50px] flex-1 flex-col items-center justify-center rounded-xl px-1 py-1"
            >
              {({ isActive }) => (
                <>
                  {isActive && (
                    <motion.span
                      layoutId="mobile-bottom-active-pill"
                      transition={{ duration: 0.2, ease: [0.23, 1, 0.32, 1] }}
                      className="pointer-events-none absolute inset-1 rounded-xl bg-gradient-to-r from-[#7b2cbf]/15 to-[#d0143c]/12 ring-1 ring-[#7b2cbf]/35"
                    />
                  )}
                  <motion.span
                    whileTap={{ scale: 0.9 }}
                    className={cx(
                      'relative z-10 text-base leading-none transition-transform',
                      isActive ? 'scale-110 text-[#7b2cbf]' : 'text-slate-500',
                    )}
                  >
                    {item.icon}
                  </motion.span>
                  <span
                    className={cx(
                      'relative z-10 mt-0.5 max-w-[68px] truncate text-[10px] font-bold',
                      isActive ? 'text-[#5b21b6]' : 'text-slate-500',
                    )}
                  >
                    {item.label.split(' ')[0]}
                  </span>
                </>
              )}
            </NavLink>
          ))}
          <motion.button
            type="button"
            whileTap={{ scale: 0.88 }}
            onClick={() => setOpen(true)}
            className="flex min-h-[50px] flex-1 flex-col items-center justify-center gap-0.5 rounded-xl px-1 py-1 text-[10px] font-bold text-slate-600"
          >
            <span className="text-base leading-none">☰</span>
            <span>Menú</span>
          </motion.button>
        </nav>
      </div>
    </div>
  )
}

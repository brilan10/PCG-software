import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { useStore } from '@/lib/store'
import {
  isAptoDesarrollador,
  isAptoPmo,
  isAptoTecnico,
  ESTADO_OT_LABEL,
} from '@/lib/types'
import { otTone } from '@/lib/tones'
import type {
  EstadoCobroProyecto,
  EstadoFactura,
  EstadoProyectoWeb,
  ModalidadEjecucion,
  PersonaExternaParticipante,
  ProyectoWebSoftware,
  TipoProyectoWeb,
} from '@/lib/types'
import {
  ESTADO_COBRO_META,
  ESTADO_PROYECTO_WEB_META,
  MODALIDAD_EJECUCION_META,
  TIPO_PROYECTO_WEB_META,
  recurrenteWeb,
} from '@/lib/inventarioMeta'
import ModalCobrarMensualidad from '@/components/ModalCobrarMensualidad'
import { addDays, diffDays, fmtCLP, fmtFecha, nextId, today } from '@/lib/util'
import { Avatar, Badge, Btn, Card, Empty, Field, Modal, Table, cx, inputCls, td } from '@/components/kit'
import OTDrawer from '@/components/OTDrawer'
import {
  AnimatedNumber,
  AnimatedPillTabs,
  BackgroundBeamsHeader,
  MovingBorderBtn,
  SpotlightCard,
  Tilt3DCard,
} from '@/components/aceternity'

export default function ProyectosPage() {
  const { db, user, mutate } = useStore()
  const isClient = user?.rol === 'CLIENTE_EMPRESA' || user?.rol === 'CLIENTE_PERSONA'
  const [selectedOtId, setSelectedOtId] = useState<number | null>(null)

  const proyectos = useMemo(() => {
    const raw = db.proyectosWeb ?? []
    if (user?.rol === 'CLIENTE_EMPRESA') {
      const emp = db.empresas.find((e) => e.id === user.empresaId)
      return raw.filter((p) =>
        p.empresaId === user.empresaId ||
        p.usuarioId === user.id ||
        (emp && p.clienteNombre.toLowerCase().includes(emp.razonSocial.toLowerCase()))
      )
    }
    if (user?.rol === 'CLIENTE_PERSONA') {
      return raw.filter((p) => p.usuarioId === user.id)
    }
    return raw
  }, [db.proyectosWeb, user, db.empresas])

  const hoy = today()
  const esStaff = user && ['ADMIN', 'DOC_PROCESS', 'WORKER'].includes(user.rol)

  const [tabTipo, setTabTipo] = useState<string>('TODOS')
  const [filtroModalidad, setFiltroModalidad] = useState<'TODOS' | ModalidadEjecucion>('TODOS')
  const [filtroParticipante, setFiltroParticipante] = useState<string>('TODOS')
  const [vista, setVista] = useState<'CARDS' | 'TABLA'>('CARDS')
  const [q, setQ] = useState('')

  const [modalForm, setModalForm] = useState<{
    proyecto?: ProyectoWebSoftware
    empresaIdInicial?: number
  } | null>(null)
  const [modalCobrarMensualidad, setModalCobrarMensualidad] = useState<ProyectoWebSoftware | null>(null)
  const [avisoMensualidad, setAvisoMensualidad] = useState<string | null>(null)

  const staff = useMemo(
    () => db.usuarios.filter((u) => ['ADMIN', 'DOC_PROCESS', 'WORKER'].includes(u.rol)),
    [db.usuarios],
  )

  // KPIs Financieros y Comerciales de los Proyectos
  const kpis = useMemo(() => {
    const totalVendido = proyectos.reduce((acc, p) => acc + (p.valorProyecto || 0), 0)
    const totalCobrado = proyectos.reduce((acc, p) => acc + (p.montoCobrado ?? p.valorProyecto ?? 0), 0)
    const porCobrar = Math.max(0, totalVendido - totalCobrado)

    const conExterna = proyectos.filter(
      (p) => p.modalidadEjecucion === 'CON_EMPRESA_EXTERNA' || p.modalidadEjecucion === 'SUBCONTRATO_EXTERNO',
    ).length
    const soloPCG = proyectos.length - conExterna

    const costoExternoTotal = proyectos.reduce(
      (acc, p) => acc + (p.empresaExterna?.costoPagado || 0),
      0,
    )
    const gananciaNetaProyectos = totalVendido - costoExternoTotal

    const ingresoRecurrente = recurrenteWeb(proyectos)
    const conMantencionCount = proyectos.filter(
      (p) => p.incluyeMantencionWeb && p.planMantencion !== 'SIN_MENSUALIDAD',
    ).length
    const soloVentaCount = proyectos.filter(
      (p) => !p.incluyeMantencionWeb || p.planMantencion === 'SIN_MENSUALIDAD',
    ).length

    // OTs vinculadas a estos proyectos
    const proyIds = new Set(proyectos.map((p) => p.id))
    const otsProyecto = (db.ots ?? []).filter((o) => o.proyectoId && proyIds.has(o.proyectoId))
    const otsTerminadas = otsProyecto.filter((o) => o.estado === 'ENTREGADO').length

    return {
      totalVendido,
      totalCobrado,
      porCobrar,
      soloPCG,
      conExterna,
      costoExternoTotal,
      gananciaNetaProyectos,
      ingresoRecurrente,
      conMantencionCount,
      soloVentaCount,
      totalProyectos: proyectos.length,
      otsProyectoCount: otsProyecto.length,
      otsTerminadas,
    }
  }, [proyectos, db.ots])

  // Colaboradores y Personas Externas únicas registradas en los proyectos
  const personasExternasUnicas = useMemo(() => {
    const map = new Map<string, PersonaExternaParticipante>()
    proyectos.forEach((p) => {
      const list = p.personasExternas ?? p.empresaExterna?.personasParticipantes ?? []
      list.forEach((pe) => {
        if (pe.nombre?.trim()) {
          map.set(pe.nombre.trim().toLowerCase(), pe)
        }
      })
    })
    return Array.from(map.values())
  }, [proyectos])

  // Filtrado de Proyectos
  const proyectosFiltrados = useMemo(() => {
    return proyectos.filter((p) => {
      if (tabTipo !== 'TODOS' && p.tipo !== tabTipo) return false
      if (filtroModalidad !== 'TODOS' && (p.modalidadEjecucion ?? 'SOLO_PCG') !== filtroModalidad) return false
      if (filtroParticipante !== 'TODOS') {
        if (filtroParticipante.startsWith('EXT:')) {
          const nom = filtroParticipante.replace('EXT:', '').toLowerCase().trim()
          const list = p.personasExternas ?? p.empresaExterna?.personasParticipantes ?? []
          if (!list.some((pe) => pe.nombre.toLowerCase().trim() === nom)) return false
        } else {
          const idNum = Number(filtroParticipante)
          const part = p.participantesIds ?? [p.responsableId]
          if (!part.includes(idNum)) return false
        }
      }
      if (q.trim()) {
        const term = q.toLowerCase()
        const emp = p.empresaId ? db.empresas.find((e) => e.id === p.empresaId) : undefined
        const ext = p.empresaExterna?.nombre ?? ''
        const persExt = (p.personasExternas ?? p.empresaExterna?.personasParticipantes ?? [])
          .map((pe) => `${pe.nombre} ${pe.rolOParte} ${pe.empresa ?? ''}`)
          .join(' ')
        const hay = `${p.codigo} ${p.clienteNombre} ${p.nombreProyecto} ${p.descripcion ?? ''} ${p.urlDominio ?? ''} ${p.stackTecnologico ?? ''} ${ext} ${persExt} ${emp?.razonSocial ?? ''} ${emp?.rut ?? ''}`.toLowerCase()
        if (!hay.includes(term)) return false
      }
      return true
    })
  }, [proyectos, tabTipo, filtroModalidad, filtroParticipante, q, db.empresas])

  return (
    <div className="space-y-6">
      {/* =====================================================================
          HEADER ANIMADO CON ACETERNITY BEAMS
         ===================================================================== */}
      <BackgroundBeamsHeader
        badge={isClient ? '🚀 TUS PLATAFORMAS WEB, SISTEMAS & SOFTWARE' : '🚀 PROYECTOS VENDIDOS, DESARROLLOS WEB, SOFTWARE & INFRAESTRUCTURA'}
        title={isClient ? 'Mis Proyectos Web y Sistemas de Software' : 'Proyectos Realizados y Portafolio Comercial de PCG SPA'}
        subtitle={
          isClient
            ? 'Seguimiento en vivo y en tiempo real del desarrollo, fases planificadas, órdenes de trabajo (OT) y mantención de tus plataformas.'
            : 'Registro de proyectos vendidos a empresas y clientes: montos de venta, participación de tu equipo (Brilan, Javier, Yovylin), alianzas con empresas externas y cobros de mantención web.'
        }
        actions={
          isClient ? (
            <div className="flex flex-wrap items-center gap-2">
              <Link to="/app/tickets?nuevo=1">
                <MovingBorderBtn>
                  📅 Agendar Reunión de Avance
                </MovingBorderBtn>
              </Link>
              <Link to="/app/ot">
                <Btn variant="secondary">📋 Mis Trabajos y OTs</Btn>
              </Link>
            </div>
          ) : (
            <div className="flex flex-wrap items-center gap-2">
              <MovingBorderBtn onClick={() => setModalForm({})}>
                🚀 + Registrar Proyecto Vendido
              </MovingBorderBtn>
              <Link to="/app/empresas">
                <Btn variant="secondary">🏢 Cartera Clientes</Btn>
              </Link>
              <Link to="/app/finanzas">
                <Btn variant="secondary">💰 Ver en Finanzas</Btn>
              </Link>
            </div>
          )
        }
      />

      {/* =====================================================================
          KPIs SPOTLIGHT CARDS
         ===================================================================== */}
      {isClient ? (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <SpotlightCard spotlightColor="rgba(16, 185, 129, 0.22)" className="p-5">
            <div className="flex items-center justify-between">
              <span className="text-xs font-extrabold tracking-wider text-emerald-700 uppercase">
                🚀 Proyectos Contratados
              </span>
              <Badge tone="green">{kpis.totalProyectos} activos</Badge>
            </div>
            <div className="mt-2 text-2xl font-black text-slate-900">
              <AnimatedNumber value={kpis.totalProyectos} suffix=" proyectos" />
            </div>
            <div className="mt-1 text-xs text-slate-500">
              Sistemas web, e-commerce y software a medida
            </div>
          </SpotlightCard>

          <SpotlightCard spotlightColor="rgba(14, 165, 233, 0.2)" className="p-5">
            <div className="flex items-center justify-between">
              <span className="text-xs font-extrabold tracking-wider text-sky-700 uppercase">
                📋 Órdenes de Trabajo del Proyecto
              </span>
              <Badge tone="blue">{kpis.otsProyectoCount} OTs en vivo</Badge>
            </div>
            <div className="mt-2 text-2xl font-black text-slate-900">
              <AnimatedNumber value={kpis.otsProyectoCount} suffix=" OTs asociadas" />
            </div>
            <div className="mt-1 text-xs text-slate-500">
              {kpis.otsTerminadas} fase(s) entregada(s) conforme
            </div>
          </SpotlightCard>

          <SpotlightCard spotlightColor="rgba(139, 92, 246, 0.2)" className="p-5">
            <div className="flex items-center justify-between">
              <span className="text-xs font-extrabold tracking-wider text-violet-700 uppercase">
                👥 Equipo Técnico PCG
              </span>
              <Badge tone="violet">Asignado</Badge>
            </div>
            <div className="mt-2 text-2xl font-black text-slate-900">
              <AnimatedNumber value={staff.length} suffix=" profesionales" />
            </div>
            <div className="mt-1 text-xs text-slate-500">
              Desarrolladores, diseñadores y soporte técnico
            </div>
          </SpotlightCard>

          <SpotlightCard spotlightColor="rgba(245, 158, 11, 0.2)" className="p-5">
            <div className="flex items-center justify-between">
              <span className="text-xs font-extrabold tracking-wider text-amber-700 uppercase">
                🛡️ Soporte y Mantención
              </span>
              <Badge tone={kpis.conMantencionCount > 0 ? 'green' : 'amber'}>
                {kpis.conMantencionCount > 0 ? 'Activo' : 'Solo Venta'}
              </Badge>
            </div>
            <div className="mt-2 text-xl font-black text-slate-900">
              {kpis.conMantencionCount > 0 ? 'Mantención Activa' : 'Solo Venta de Sistema'}
            </div>
            <div className="mt-1 text-xs text-slate-500">
              Monitoreo continuo, servidores y copias de seguridad
            </div>
          </SpotlightCard>
        </div>
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <SpotlightCard spotlightColor="rgba(16, 185, 129, 0.22)" className="p-5">
            <div className="flex items-center justify-between">
              <span className="text-xs font-extrabold tracking-wider text-emerald-700 uppercase">
                💰 Total Vendido en Proyectos
              </span>
              <Badge tone="green">{kpis.totalProyectos} proyectos</Badge>
            </div>
            <div className="mt-2 text-2xl font-black text-slate-900">
              <AnimatedNumber value={kpis.totalVendido} formatCLP />
            </div>
            <div className="mt-1 flex items-center justify-between text-xs text-slate-500">
              <span>Cobrado: <strong className="text-emerald-700">{fmtCLP(kpis.totalCobrado)}</strong></span>
              {kpis.porCobrar > 0 && (
                <span className="font-semibold text-amber-700">Pendiente: {fmtCLP(kpis.porCobrar)}</span>
              )}
            </div>
          </SpotlightCard>

          <SpotlightCard spotlightColor="rgba(14, 165, 233, 0.2)" className="p-5">
            <div className="flex items-center justify-between">
              <span className="text-xs font-extrabold tracking-wider text-sky-700 uppercase">
                ⚡ Ejecución del Equipo PCG
              </span>
              <Badge tone="blue">{kpis.soloPCG} solo PCG</Badge>
            </div>
            <div className="mt-2 text-2xl font-black text-slate-900">
              <AnimatedNumber value={kpis.soloPCG} suffix=" proyectos 100% PCG" />
            </div>
            <div className="mt-1 text-xs text-slate-500">
              {kpis.conExterna > 0 ? (
                <span>🤝 {kpis.conExterna} en alianza o subcontratados con empresas externas</span>
              ) : (
                <span>Todos los proyectos ejecutados con staff propio</span>
              )}
            </div>
          </SpotlightCard>

          <SpotlightCard spotlightColor="rgba(139, 92, 246, 0.2)" className="p-5">
            <div className="flex items-center justify-between">
              <span className="text-xs font-extrabold tracking-wider text-violet-700 uppercase">
                🤝 Alianzas y Empresas Externas
              </span>
              <Badge tone={kpis.conExterna > 0 ? 'violet' : 'slate'}>
                {kpis.conExterna} con externa
              </Badge>
            </div>
            <div className="mt-2 text-2xl font-black text-slate-900">
              <AnimatedNumber value={kpis.costoExternoTotal} formatCLP />
            </div>
            <div className="mt-1 text-xs text-slate-500">
              Costo pagado a partners externos · Ganancia PCG:{' '}
              <strong className="text-emerald-700">{fmtCLP(kpis.gananciaNetaProyectos)}</strong>
            </div>
          </SpotlightCard>

          <SpotlightCard spotlightColor="rgba(245, 158, 11, 0.2)" className="p-5">
            <div className="flex items-center justify-between">
              <span className="text-xs font-extrabold tracking-wider text-amber-700 uppercase">
                🔄 Mantenciones Web Recurrentes
              </span>
              <div className="flex items-center gap-1.5">
                <Badge tone="green">{kpis.soloVentaCount} solo venta</Badge>
                <Badge tone="amber">{kpis.conMantencionCount} activas</Badge>
              </div>
            </div>
            <div className="mt-2 text-2xl font-black text-slate-900">
              <AnimatedNumber value={kpis.ingresoRecurrente} formatCLP suffix=" / ciclo" />
            </div>
            <div className="mt-1 text-xs text-slate-500">
              Ingreso recurrente por actualización web, hosting, backups y soporte
            </div>
          </SpotlightCard>
        </div>
      )}

      {/* =====================================================================
          TABS & FILTROS DE ANÁLISIS
         ===================================================================== */}
      <Card className="p-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <AnimatedPillTabs
            layoutId="proyectos-nav-tabs"
            active={tabTipo}
            onChange={setTabTipo}
            tabs={[
              { id: 'TODOS', label: '🚀 Todos los Proyectos', badge: proyectos.length },
              {
                id: 'PAGINA_WEB_CORPORATIVA',
                label: '🌐 Páginas Web',
                badge: proyectos.filter((p) => p.tipo === 'PAGINA_WEB_CORPORATIVA').length,
              },
              {
                id: 'TIENDA_ECOMMERCE',
                label: '🛒 E-Commerce',
                badge: proyectos.filter((p) => p.tipo === 'TIENDA_ECOMMERCE').length,
              },
              {
                id: 'SOFTWARE_A_MEDIDA',
                label: '💻 Software a Medida',
                badge: proyectos.filter((p) => p.tipo === 'SOFTWARE_A_MEDIDA').length,
              },
              {
                id: 'INFRAESTRUCTURA_REDES',
                label: '📡 Infraestructura TI',
                badge: proyectos.filter((p) => p.tipo === 'INFRAESTRUCTURA_REDES').length,
              },
              {
                id: 'LANDING_PAGE',
                label: '🚀 Landings',
                badge: proyectos.filter((p) => p.tipo === 'LANDING_PAGE').length,
              },
            ]}
          />

          <div className="flex flex-wrap items-center gap-2">
            <select
              className={cx(inputCls, 'w-auto py-1.5 text-xs font-semibold')}
              value={filtroModalidad}
              onChange={(e) => setFiltroModalidad(e.target.value as typeof filtroModalidad)}
            >
              <option value="TODOS">🏢 Modalidad: Todas</option>
              <option value="SOLO_PCG">⚡ Solo PCG SPA (100% interno)</option>
              <option value="CON_EMPRESA_EXTERNA">🤝 Alianza con Empresa Externa</option>
              <option value="SUBCONTRATO_EXTERNO">💼 Con Subcontratación Externa</option>
            </select>

            <select
              className={cx(inputCls, 'w-auto py-1.5 text-xs font-semibold')}
              value={filtroParticipante}
              onChange={(e) => setFiltroParticipante(e.target.value)}
            >
              <option value="TODOS">👤 Quién participó: Todos</option>
              <optgroup label="Equipo PCG SPA">
                {staff.map((u) => (
                  <option key={u.id} value={String(u.id)}>
                    {u.nombre} ({u.cargo ?? u.rolEtiqueta})
                  </option>
                ))}
              </optgroup>
              {personasExternasUnicas.length > 0 && (
                <optgroup label="Colaboradores y Personas Externas">
                  {personasExternasUnicas.map((pe) => (
                    <option key={pe.nombre} value={`EXT:${pe.nombre.trim().toLowerCase()}`}>
                      🏢 {pe.nombre} ({pe.rolOParte}{pe.empresa ? ` · ${pe.empresa}` : ''})
                    </option>
                  ))}
                </optgroup>
              )}
            </select>

            <input
              className={cx(inputCls, 'w-60 py-1.5 text-xs')}
              placeholder="Buscar proyecto, empresa, stack, externa..."
              value={q}
              onChange={(e) => setQ(e.target.value)}
            />

            <div className="flex rounded-xl border border-slate-200 bg-slate-50 p-0.5">
              <button
                type="button"
                onClick={() => setVista('CARDS')}
                className={cx(
                  'rounded-lg px-2.5 py-1 text-xs font-bold transition',
                  vista === 'CARDS' ? 'bg-white text-slate-900 shadow-2xs' : 'text-slate-500 hover:text-slate-900',
                )}
                title="Vista Portafolio 3D"
              >
                ▦ Portafolio
              </button>
              <button
                type="button"
                onClick={() => setVista('TABLA')}
                className={cx(
                  'rounded-lg px-2.5 py-1 text-xs font-bold transition',
                  vista === 'TABLA' ? 'bg-white text-slate-900 shadow-2xs' : 'text-slate-500 hover:text-slate-900',
                )}
                title="Vista Tabla Detallada"
              >
                ≡ Tabla
              </button>
            </div>
          </div>
        </div>
      </Card>

      {/* =====================================================================
          CONTENIDO: VISTA PORTAFOLIO 3D CARDS O TABLA DETALLADA
         ===================================================================== */}
      {avisoMensualidad && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border-2 border-emerald-400 bg-gradient-to-r from-emerald-50 via-teal-50 to-white p-3.5 shadow-sm text-xs font-bold text-emerald-950">
          <div className="flex items-center gap-2">
            <span className="text-xl">💰</span>
            <span>{avisoMensualidad}</span>
          </div>
          <div className="flex items-center gap-2">
            <Link
              to="/app/finanzas"
              className="rounded-xl bg-emerald-600 px-3 py-1.5 text-xs font-black text-white hover:bg-emerald-700 transition shadow-2xs"
            >
              Ver en Caja PCG →
            </Link>
            <button
              type="button"
              onClick={() => setAvisoMensualidad(null)}
              className="text-slate-400 hover:text-slate-600 font-black px-1"
            >
              ✕
            </button>
          </div>
        </div>
      )}

      {proyectosFiltrados.length === 0 ? (
        <Empty>
          No se encontraron proyectos con los filtros seleccionados. Usa el botón superior para registrar uno nuevo.
        </Empty>
      ) : vista === 'CARDS' ? (
        <div className="grid gap-5 md:grid-cols-2 xl:grid-cols-3">
          {proyectosFiltrados.map((p) => {
            const tMeta = TIPO_PROYECTO_WEB_META[p.tipo]
            const eMeta = ESTADO_PROYECTO_WEB_META[p.estado]
            const cobroMeta = ESTADO_COBRO_META[p.estadoCobro ?? 'PAGADO']
            const modMeta = MODALIDAD_EJECUCION_META[p.modalidadEjecucion ?? 'SOLO_PCG']

            const participantes = (p.participantesIds ?? [p.responsableId])
              .map((id) => db.usuarios.find((u) => u.id === id))
              .filter(Boolean)

            const diasMant = p.proximaMantencionWeb ? diffDays(p.proximaMantencionWeb, hoy) : null
            const emp = p.empresaId ? db.empresas.find((e) => e.id === p.empresaId) : undefined

            return (
              <Tilt3DCard
                key={p.id}
                spotlightColor="rgba(16, 185, 129, 0.18)"
                className="flex flex-col justify-between rounded-3xl border border-slate-200/90 bg-gradient-to-br from-white via-white to-emerald-50/25 p-5 shadow-sm transition hover:shadow-xl"
              >
                <div className="space-y-3.5">
                  {/* Top Bar: Código, Tipo de Proyecto y Estado */}
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="font-mono text-xs font-bold text-emerald-700">{p.codigo}</span>
                        <Badge tone={tMeta.tone}>
                          {tMeta.icon} {tMeta.short}
                        </Badge>
                      </div>
                      <h3 className="mt-1 text-base font-extrabold text-slate-900">{p.nombreProyecto}</h3>
                    </div>
                    {esStaff ? (
                      <div className="flex flex-col items-end gap-1">
                        <select
                          value={p.estado}
                          onChange={(e) => {
                            const nuevo = e.target.value as EstadoProyectoWeb
                            mutate((draft) => {
                              const pr = draft.proyectosWeb?.find((x) => x.id === p.id)
                              if (pr) pr.estado = nuevo
                            })
                          }}
                          className="rounded-xl border border-slate-300 bg-white px-2 py-1 text-xs font-bold text-slate-800 shadow-2xs hover:border-emerald-500 focus:outline-none focus:ring-1 focus:ring-emerald-500 cursor-pointer"
                          title="Cambiar estado del proyecto en 1 clic"
                        >
                          {Object.entries(ESTADO_PROYECTO_WEB_META).map(([k, meta]) => (
                            <option key={k} value={k}>
                              {meta.label}
                            </option>
                          ))}
                        </select>
                        <span className="text-[10px] font-semibold text-slate-400">Clic para cambiar estado</span>
                      </div>
                    ) : (
                      <Badge tone={eMeta.tone}>{eMeta.label}</Badge>
                    )}
                  </div>

                  {/* Cliente / Empresa con enlace a Cartera */}
                  <div className="flex items-center justify-between rounded-2xl border border-slate-200/80 bg-slate-50/80 p-3">
                    <div className="min-w-0">
                      <div className="text-[10px] font-bold tracking-wider text-slate-400 uppercase">
                        Empresa / Cliente Comprador
                      </div>
                      <div className="truncate font-extrabold text-slate-900">{p.clienteNombre}</div>
                      {emp && (
                        <div className="truncate font-mono text-xs text-slate-500">
                          RUT: {emp.rut} · {emp.ciudad}
                        </div>
                      )}
                    </div>
                    {p.empresaId ? (
                      <Link
                        to="/app/empresas"
                        className="rounded-xl border border-emerald-200 bg-white px-2.5 py-1 text-xs font-bold text-emerald-700 hover:bg-emerald-50"
                      >
                        Ver Cartera →
                      </Link>
                    ) : (
                      <span className="rounded-lg bg-white px-2 py-0.5 text-[11px] font-semibold text-slate-600">
                        Particular
                      </span>
                    )}
                  </div>

                  {/* Monto de Venta y Cobro */}
                  <div className="grid grid-cols-2 gap-2 rounded-2xl border border-emerald-200/80 bg-emerald-50/40 p-3">
                    <div>
                      <div className="text-[10px] font-bold text-emerald-800 uppercase">Monto de Venta</div>
                      <div className="text-lg font-black text-slate-900">{fmtCLP(p.valorProyecto)}</div>
                      <div className="mt-0.5">
                        <Badge tone={cobroMeta.tone}>{cobroMeta.label}</Badge>
                      </div>
                    </div>
                    <div>
                      <div className="text-[10px] font-bold text-slate-700 uppercase">
                        {p.incluyeMantencionWeb && p.planMantencion !== 'SIN_MENSUALIDAD'
                          ? `Mantención (${p.planMantencion ?? 'MES'})`
                          : 'Modalidad'}
                      </div>
                      <div className="text-base font-black text-slate-800">
                        {p.incluyeMantencionWeb && p.planMantencion !== 'SIN_MENSUALIDAD' ? (
                          <span className="text-emerald-700">{fmtCLP(p.valorMantencion)}</span>
                        ) : (
                          <span className="inline-block text-xs font-bold text-indigo-700 bg-indigo-50 px-2 py-0.5 rounded-md border border-indigo-200">
                            📦 Solo venta (Sin mensualidad)
                          </span>
                        )}
                      </div>
                      <div className="mt-0.5 text-[11px] text-slate-500">
                        {p.fechaInicio ? `Inicio: ${fmtFecha(p.fechaInicio)}` : ''}
                      </div>
                    </div>
                  </div>

                  {/* Quiénes participaron del equipo PCG SPA */}
                  <div>
                    <div className="mb-1.5 flex items-center justify-between text-xs font-bold text-slate-700">
                      <span>👥 Quiénes participaron (Equipo PCG):</span>
                      <span className="text-slate-400">{participantes.length} miembro(s)</span>
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      {participantes.map((u) => u && (
                        <div
                          key={u.id}
                          className="flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-2.5 py-1 text-xs shadow-2xs"
                        >
                          <Avatar name={u.nombre} color={u.color} size={20} />
                          <div>
                            <span className="font-extrabold text-slate-800">{u.nombre.split(' ')[0]}</span>
                            <span className="ml-1 text-[10px] text-slate-500">
                              ({u.id === 1 ? 'Tech Lead' : u.id === 4 ? 'UI/Diseño' : u.id === 3 ? 'Seguridad/Redes' : 'Procesos'})
                            </span>
                          </div>
                        </div>
                      ))}
                    </div>

                    {/* Colaboradores o personas externas que trabajaron */}
                    {((p.personasExternas && p.personasExternas.length > 0) || (p.empresaExterna?.personasParticipantes && p.empresaExterna.personasParticipantes.length > 0)) && (
                      <div className="mt-2.5 rounded-xl border border-sky-200 bg-sky-50/70 p-2.5 text-xs">
                        <div className="flex items-center justify-between text-[11px] font-extrabold text-sky-950 uppercase">
                          <span>🏢 Colaboradores Externos que trabajaron:</span>
                          <span className="text-sky-700 font-bold">{(p.personasExternas ?? p.empresaExterna?.personasParticipantes)?.length} persona(s)</span>
                        </div>
                        <div className="mt-1.5 flex flex-wrap gap-1.5">
                          {(p.personasExternas ?? p.empresaExterna?.personasParticipantes ?? []).map((pe, idx) => (
                            <div
                              key={idx}
                              className="inline-flex items-center gap-1.5 rounded-lg border border-sky-200 bg-white px-2 py-1 text-xs shadow-2xs"
                            >
                              <span>👤</span>
                              <div>
                                <span className="font-extrabold text-slate-900">{pe.nombre}</span>
                                <span className="text-[10px] text-slate-500"> · {pe.rolOParte}</span>
                                {pe.empresa && (
                                  <span className="ml-1 text-[10px] font-semibold text-sky-700">({pe.empresa})</span>
                                )}
                              </div>
                            </div>
                          ))}
                        </div>
                      </div>
                    )}
                    {/* Comisión por Venta / Desarrollo si aplica */}
                    {p.comisionTecnicoId && (
                      <div className="mt-2.5 flex flex-wrap items-center justify-between gap-1.5 rounded-xl border border-emerald-200 bg-emerald-50/70 p-2 text-xs">
                        <div className="flex items-center gap-1.5">
                          <span>💰</span>
                          <span className="font-extrabold text-emerald-950">Comisión:</span>
                          <span className="font-semibold text-slate-800">
                            {db.usuarios.find((u) => u.id === p.comisionTecnicoId)?.nombre || 'Colaborador'}
                          </span>
                          <span className="text-[11px] text-slate-500">
                            ({p.comisionModo === 'MONTO_FIJO' ? 'Fijo' : `${p.comisionPorcentaje ?? 30}%`})
                          </span>
                        </div>
                        <div className="flex items-center gap-1.5">
                          <span className="font-mono font-extrabold text-emerald-700">
                            {fmtCLP(
                              p.comisionModo === 'MONTO_FIJO'
                                ? (p.comisionMontoFijo || 0)
                                : Math.round((p.valorProyecto || 0) * ((p.comisionPorcentaje ?? 30) / 100)),
                            )}
                          </span>
                          {p.estadoCobro === 'PAGADO' || ((p.montoCobrado || 0) >= (p.valorProyecto || 0) && (p.valorProyecto || 0) > 0) ? (
                            <span className="rounded-full bg-emerald-100 border border-emerald-300 px-2 py-0.5 text-[10px] font-black text-emerald-800">
                              ✅ Habilitada
                            </span>
                          ) : (
                            <span className="rounded-full bg-amber-100 border border-amber-300 px-2 py-0.5 text-[10px] font-bold text-amber-800">
                              ⏳ Espera Pago Cliente
                            </span>
                          )}
                        </div>
                      </div>
                    )}
                  </div>

                  {/* Modalidad de Ejecución: ¿Solo PCG o participó empresa externa? */}
                  <div className="rounded-2xl border border-slate-200/80 bg-slate-50 p-3">
                    <div className="flex items-center justify-between gap-2">
                      <div className="text-[10px] font-extrabold tracking-wider text-slate-500 uppercase">
                        Modalidad de Ejecución
                      </div>
                      <Badge tone={modMeta.tone}>
                        {modMeta.icon} {modMeta.short}
                      </Badge>
                    </div>

                    {p.modalidadEjecucion !== 'SOLO_PCG' && p.empresaExterna ? (
                      <div className="mt-2 space-y-1.5 rounded-xl bg-white p-2.5 text-xs ring-1 ring-slate-200">
                        <div className="flex items-center justify-between font-bold text-slate-900">
                          <span>🏢 {p.empresaExterna.nombre}</span>
                          {p.empresaExterna.costoPagado && (
                            <span className="text-rose-600">Costo: {fmtCLP(p.empresaExterna.costoPagado)}</span>
                          )}
                        </div>
                        <div className="text-slate-600">
                          <span className="font-semibold text-slate-700">Parte realizada:</span>{' '}
                          {p.empresaExterna.rolOParte}
                        </div>
                        {p.empresaExterna.rut && (
                          <div className="font-mono text-[11px] text-slate-400">RUT Externa: {p.empresaExterna.rut}</div>
                        )}
                        {(p.empresaExterna.personasParticipantes ?? p.personasExternas) && (p.empresaExterna.personasParticipantes ?? p.personasExternas)!.length > 0 && (
                          <div className="mt-2 border-t border-slate-100 pt-1.5">
                            <div className="text-[10px] font-extrabold text-slate-600 uppercase">
                              Personas de la empresa externa que trabajaron:
                            </div>
                            <div className="mt-1 flex flex-wrap gap-1">
                              {(p.empresaExterna.personasParticipantes ?? p.personasExternas)!.map((pe, idx) => (
                                <span key={idx} className="rounded bg-sky-50 px-1.5 py-0.5 text-[10px] font-semibold text-sky-900 ring-1 ring-sky-200">
                                  👤 {pe.nombre} ({pe.rolOParte})
                                </span>
                              ))}
                            </div>
                          </div>
                        )}
                      </div>
                    ) : (
                      <div className="mt-1 text-xs font-semibold text-emerald-800">
                        ⚡ 100% desarrollado y ejecutado por el equipo interno de PCG SPA.
                      </div>
                    )}
                  </div>

                  {/* Dominio / URL y Stack Tecnológico (si aplica) */}
                  {p.urlDominio && (
                    <div className="flex items-center justify-between rounded-xl border border-slate-200 bg-slate-900 px-3 py-2 text-white">
                      <div className="min-w-0">
                        <div className="truncate font-mono text-xs font-bold text-sky-300">{p.urlDominio}</div>
                        <div className="truncate text-[10px] text-slate-400">
                          {p.stackTecnologico ?? 'Web / Software'} · {p.hostingProveedor ?? 'Cloud'}
                        </div>
                      </div>
                      <a
                        href={p.urlDominio.startsWith('http') ? p.urlDominio : `https://${p.urlDominio}`}
                        target="_blank"
                        rel="noreferrer"
                        className="rounded-lg bg-white/10 px-2 py-1 text-xs font-bold text-slate-200 hover:bg-white/20"
                      >
                        Abrir ↗
                      </a>
                    </div>
                  )}

                  {/* Órdenes de Trabajo (OT) y Planificador del Proyecto */}
                  {(() => {
                    const otsVinculadas = (db.ots ?? []).filter((o) => o.proyectoId === p.id)
                    return (
                      <div className="rounded-2xl border border-slate-200/90 bg-slate-50/70 p-3 space-y-2">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex items-center gap-1.5 text-xs font-extrabold text-slate-800">
                            <span>📋</span>
                            <span>Órdenes de Trabajo del Proyecto ({otsVinculadas.length})</span>
                            <span className="rounded-full bg-emerald-100 px-2 py-0.5 text-[10px] font-black text-emerald-800">
                              En Tiempo Real
                            </span>
                          </div>
                          {!isClient && (
                            <div className="flex flex-wrap items-center gap-1.5">
                              {/* Selector para asociar OT existente al proyecto */}
                              <select
                                className="rounded-xl border border-slate-300 bg-white px-2 py-1 text-xs font-bold text-slate-700 shadow-2xs hover:border-emerald-500 focus:outline-none"
                                defaultValue=""
                                onChange={(e) => {
                                  const otId = Number(e.target.value)
                                  if (!otId) return
                                  mutate((draft) => {
                                    const otToLink = draft.ots.find((o) => o.id === otId)
                                    if (otToLink) {
                                      otToLink.proyectoId = p.id
                                      if (p.empresaId && !otToLink.empresaId) otToLink.empresaId = p.empresaId
                                      if (p.usuarioId && !otToLink.usuarioId) otToLink.usuarioId = p.usuarioId
                                    }
                                  })
                                  e.target.value = ''
                                }}
                              >
                                <option value="">+ Asociar OT existente...</option>
                                {db.ots
                                  .filter((o) => o.proyectoId !== p.id)
                                  .map((o) => (
                                    <option key={o.id} value={o.id}>
                                      {o.codigo} - {o.titulo} {o.proyectoId ? `(Reasignar)` : ''}
                                    </option>
                                  ))}
                              </select>
                              <Link
                                to={`/app/ot?nueva=1&proyectoId=${p.id}`}
                                className="inline-flex items-center gap-1 rounded-xl bg-emerald-600 px-2.5 py-1 text-xs font-bold text-white shadow-2xs transition hover:bg-emerald-700"
                              >
                                + Planificar OT
                              </Link>
                            </div>
                          )}
                        </div>

                        {otsVinculadas.length === 0 ? (
                          <div className="rounded-xl border border-dashed border-slate-200 bg-white p-3 text-center text-xs text-slate-500">
                            {isClient
                              ? 'Aún no hay órdenes de trabajo activas asociadas a este proyecto. El equipo las publicará aquí en vivo con sus fases y avance.'
                              : 'Sin OT asociada. Haz clic en + Planificar OT o asocia una existente arriba.'}
                          </div>
                        ) : (
                          <div className="space-y-2">
                            {otsVinculadas.map((ot) => {
                              const tareas = (db.tareas ?? []).filter((t) => t.otId === ot.id)
                              const hechas = tareas.filter((t) => t.estado === 'HECHA').length
                              const pct = tareas.length > 0 ? Math.round((hechas / tareas.length) * 100) : (ot.estado === 'ENTREGADO' ? 100 : 0)
                              const tec = db.usuarios.find((u) => u.id === ot.tecnicoId)

                              return (
                                <div key={ot.id} className="rounded-xl border border-slate-200 bg-white p-3 shadow-2xs">
                                  <div className="flex flex-wrap items-center justify-between gap-1.5">
                                    <div className="flex items-center gap-1.5">
                                      <span className="font-mono text-xs font-black text-indigo-700">{ot.codigo}</span>
                                      <Badge tone={otTone[ot.estado]}>{ESTADO_OT_LABEL[ot.estado]}</Badge>
                                    </div>
                                    <div className="flex items-center gap-1">
                                      <button
                                        type="button"
                                        onClick={() => setSelectedOtId(ot.id)}
                                        className="rounded-lg bg-indigo-50 px-2 py-0.5 text-[11px] font-bold text-indigo-800 hover:bg-indigo-100 transition shadow-2xs"
                                        title="Ver fases y bitácora en vivo"
                                      >
                                        👁️ Ver Fases en Vivo →
                                      </button>
                                      <Link
                                        to={`/app/ot?ot=${ot.id}`}
                                        className="rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-bold text-slate-700 hover:bg-slate-200"
                                      >
                                        Ver OT →
                                      </Link>
                                      {!isClient && (
                                        <button
                                          type="button"
                                          title="Desvincular OT de este proyecto"
                                          onClick={() => {
                                            mutate((draft) => {
                                              const o = draft.ots.find((x) => x.id === ot.id)
                                              if (o) o.proyectoId = undefined
                                            })
                                          }}
                                          className="rounded bg-rose-50 px-1.5 py-0.5 text-[10px] font-bold text-rose-600 hover:bg-rose-100 transition"
                                        >
                                          ✕
                                        </button>
                                      )}
                                    </div>
                                  </div>
                                  <div className="mt-1.5 text-xs font-semibold text-slate-900 truncate">{ot.titulo}</div>
                                  {tareas.length > 0 && (
                                    <div className="mt-2 rounded-lg bg-slate-50 p-2 space-y-1">
                                      <div className="flex items-center justify-between text-[11px]">
                                        <span className="font-bold text-slate-600">Avance de ejecución de fases:</span>
                                        <span className="font-black text-emerald-700">{hechas} de {tareas.length} completadas ({pct}%)</span>
                                      </div>
                                      <div className="h-2 overflow-hidden rounded-full bg-slate-200">
                                        <div className="h-full bg-gradient-to-r from-emerald-500 to-teal-600 transition-all duration-300" style={{ width: `${pct}%` }} />
                                      </div>
                                    </div>
                                  )}
                                  {tec && (
                                    <div className="mt-1.5 flex items-center justify-between text-[11px] text-slate-500">
                                      <div>
                                        <span>Responsable: </span>
                                        <span className="font-semibold text-slate-700">{tec.nombre}</span>
                                      </div>
                                      {ot.fin && (
                                        <span>Entrega est.: <strong className="text-slate-700">{fmtFecha(ot.fin)}</strong></span>
                                      )}
                                    </div>
                                  )}
                                </div>
                              )
                            })}
                          </div>
                        )}
                      </div>
                    )
                  })()}

                  {/* Próxima Mantención Web (si tiene) */}
                  {p.incluyeMantencionWeb && p.planMantencion !== 'SIN_MENSUALIDAD' && (
                    <div className="flex flex-wrap items-center justify-between gap-1.5 text-xs">
                      <div className="flex flex-wrap items-center gap-1.5">
                        {p.diaCobroMensual && (
                          <span className="inline-flex items-center gap-1 rounded-lg border border-indigo-200 bg-indigo-50 px-2 py-0.5 text-[11px] font-extrabold text-indigo-700">
                            🗓️ Cobro: Día {p.diaCobroMensual} de cada mes
                          </span>
                        )}
                        {p.debeMensualidad ? (
                          <span className="inline-flex items-center gap-1 rounded-lg border-2 border-rose-400 bg-rose-50 px-2.5 py-0.5 text-[11px] font-black text-rose-800 animate-pulse shadow-xs">
                            ⚠️ DEBE MENSUALIDAD ({fmtCLP(p.valorMantencion || 30000)}) · En &quot;Me deben&quot;
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 rounded-lg border border-emerald-300 bg-emerald-50 px-2 py-0.5 text-[11px] font-bold text-emerald-800">
                            ✓ Mensualidad al día
                          </span>
                        )}
                        {p.proximaMantencionWeb && (
                          <Badge tone={diasMant !== null && diasMant <= 7 ? 'amber' : 'green'}>
                            🔧 Próx. Mantención Web: {fmtFecha(p.proximaMantencionWeb)}
                          </Badge>
                        )}
                      </div>
                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => setModalCobrarMensualidad(p)}
                          className="rounded-lg bg-emerald-600 px-2 py-0.5 text-[11px] font-black text-white hover:bg-emerald-500 shadow-2xs transition"
                          title="Cobrar mensualidad en caja PCG"
                        >
                          💰 Cobrar ({fmtCLP(p.valorMantencion || 30000)})
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            mutate((d) => {
                              const target = d.proyectosWeb?.find((x) => x.id === p.id)
                              if (!target || target.planMantencion === 'SIN_MENSUALIDAD') return
                              const stepDays =
                                target.planMantencion === 'MENSUAL'
                                  ? 30
                                  : target.planMantencion === 'TRIMESTRAL'
                                    ? 90
                                    : target.planMantencion === 'SEMESTRAL'
                                      ? 180
                                      : 365
                              target.proximaMantencionWeb = addDays(today(), stepDays)
                              target.estado = 'MANTENCION_ACTIVA'
                              target.debeMensualidad = false

                              if (d.facturas) {
                                const fac = d.facturas.find(
                                  (f) =>
                                    f.direccion === 'POR_COBRAR' &&
                                    f.estado !== 'PAGADA' &&
                                    f.estado !== 'ANULADA' &&
                                    ((f.concepto && f.concepto.toLowerCase().includes(p.nombreProyecto.toLowerCase().slice(0, 15))) ||
                                      (p.codigo && f.concepto.includes(p.codigo))) &&
                                    (f.concepto?.toLowerCase().includes('mantenci') || f.concepto?.toLowerCase().includes('mensual')),
                                )
                                if (fac) {
                                  fac.montoPagado = fac.montoTotal
                                  fac.estado = 'PAGADA'
                                  fac.fechaUltimoPago = today()
                                }
                              }
                            })
                            setAvisoMensualidad(`✓ Mantención de ${p.nombreProyecto} marcada al día sin deuda pendiente.`)
                          }}
                          className="rounded-lg bg-emerald-50 border border-emerald-200 px-2 py-0.5 text-[11px] font-bold text-emerald-800 hover:bg-emerald-100 transition"
                          title="Marcar ciclo realizado sin deuda pendiente"
                        >
                          ✓ Al día
                        </button>
                      </div>
                    </div>
                  )}

                  {/* Banner de Reunión de Avance sobre el Proyecto */}
                  <div className="flex items-center justify-between rounded-xl border border-indigo-200 bg-indigo-50/70 p-2.5">
                    <div className="min-w-0 pr-2">
                      <div className="text-xs font-bold text-indigo-950">
                        📅 Reunión de Avance / Dudas del Proyecto
                      </div>
                      <div className="text-[11px] text-indigo-700">
                        Agenda una sesión con el equipo de desarrollo de PCG vía Ticket de soporte.
                      </div>
                    </div>
                    <Link
                      to={`/app/tickets?nuevo=1&asunto=${encodeURIComponent(`Reunión de Avance: ${p.nombreProyecto} (${p.codigo})`)}`}
                      className="inline-flex shrink-0 items-center gap-1 rounded-xl bg-indigo-600 px-3 py-1.5 text-xs font-bold text-white shadow-2xs transition hover:bg-indigo-700"
                    >
                      📅 Agendar Reunión
                    </Link>
                  </div>
                </div>

                {/* Footer Acciones */}
                <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-3">
                  {isClient ? (
                    <div className="flex flex-wrap items-center justify-between w-full gap-2">
                      <Link
                        to={`/app/tickets?nuevo=1&asunto=${encodeURIComponent(`Reunión de Avance: ${p.nombreProyecto} (${p.codigo})`)}`}
                        className="rounded-xl border border-indigo-200 bg-indigo-50 px-3 py-1.5 text-xs font-bold text-indigo-800 hover:bg-indigo-100 transition shadow-2xs"
                      >
                        📅 Agendar Reunión de Avance
                      </Link>
                      <Link
                        to="/app/ot"
                        className="rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-bold text-slate-700 hover:bg-slate-50 transition shadow-2xs"
                      >
                        📋 Mis Trabajos y OTs →
                      </Link>
                    </div>
                  ) : (
                    <>
                      <div className="flex flex-wrap gap-1.5">
                        {p.incluyeMantencionWeb && (
                          <button
                            type="button"
                            onClick={() => setModalCobrarMensualidad(p)}
                            className="inline-flex items-center gap-1 rounded-xl bg-gradient-to-r from-emerald-600 via-teal-600 to-emerald-700 px-3 py-1.5 text-xs font-black text-white shadow-2xs hover:from-emerald-500 hover:to-teal-500 transition"
                            title="Cobrar mensualidad de mantención y registrar ingreso en Caja PCG"
                          >
                            <span>💰 Cobrar Mensualidad</span>
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => setModalForm({ proyecto: p })}
                          className="rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-bold text-slate-700 shadow-2xs hover:bg-slate-50"
                        >
                          ✎ Editar Proyecto
                        </button>
                        <Link
                          to={`/app/tickets?nuevo=1&asunto=${encodeURIComponent(`Reunión de Avance: ${p.nombreProyecto} (${p.codigo})`)}`}
                          className="rounded-xl border border-indigo-200 bg-indigo-50 px-2.5 py-1.5 text-xs font-bold text-indigo-800 hover:bg-indigo-100"
                        >
                          📅 Agendar Reunión
                        </Link>
                        <Link
                          to="/app/finanzas"
                          className="rounded-xl border border-emerald-200 bg-emerald-50 px-2.5 py-1.5 text-xs font-bold text-emerald-800 hover:bg-emerald-100"
                        >
                          $ Factura / Cobro
                        </Link>
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          if (!confirm(`¿Eliminar el proyecto "${p.nombreProyecto}" de ${p.clienteNombre}?`)) return
                          mutate((d) => {
                            d.proyectosWeb = (d.proyectosWeb ?? []).filter((x) => x.id !== p.id)
                          })
                        }}
                        className="rounded-xl border border-rose-200 bg-rose-50 px-2 py-1.5 text-xs font-bold text-rose-700 hover:bg-rose-100"
                        title="Eliminar"
                      >
                        ✕
                      </button>
                    </>
                  )}
                </div>
              </Tilt3DCard>
            )
          })}
        </div>
      ) : (
        /* =====================================================================
           VISTA TABLA DETALLADA
           ===================================================================== */
        <Table
          head={[
            'Código / Tipo',
            'Proyecto y Descripción',
            'Empresa / Cliente Comprador',
            'Monto Vendido & Cobro',
            'Participaron (PCG SPA)',
            'Modalidad (¿PCG o Externa?)',
            'OTs & Planner',
            'Mantención Web',
            'Acciones',
          ]}
        >
          {proyectosFiltrados.map((p) => {
            const tMeta = TIPO_PROYECTO_WEB_META[p.tipo]
            const eMeta = ESTADO_PROYECTO_WEB_META[p.estado]
            const cobroMeta = ESTADO_COBRO_META[p.estadoCobro ?? 'PAGADO']
            const modMeta = MODALIDAD_EJECUCION_META[p.modalidadEjecucion ?? 'SOLO_PCG']
            const emp = p.empresaId ? db.empresas.find((e) => e.id === p.empresaId) : undefined
            const participantes = (p.participantesIds ?? [p.responsableId])
              .map((id) => db.usuarios.find((u) => u.id === id))
              .filter(Boolean)

            return (
              <tr key={p.id} className="hover:bg-slate-50/70">
                <td className={td}>
                  <div className="font-mono text-xs font-extrabold text-emerald-700">{p.codigo}</div>
                  <div className="mt-1">
                    <Badge tone={tMeta.tone}>
                      {tMeta.icon} {tMeta.short}
                    </Badge>
                  </div>
                  <div className="mt-1">
                    {esStaff ? (
                      <div className="flex flex-col items-end gap-1">
                        <select
                          value={p.estado}
                          onChange={(e) => {
                            const nuevo = e.target.value as EstadoProyectoWeb
                            mutate((draft) => {
                              const pr = draft.proyectosWeb?.find((x) => x.id === p.id)
                              if (pr) pr.estado = nuevo
                            })
                          }}
                          className="rounded-xl border border-slate-300 bg-white px-2 py-1 text-xs font-bold text-slate-800 shadow-2xs hover:border-emerald-500 focus:outline-none focus:ring-1 focus:ring-emerald-500 cursor-pointer"
                          title="Cambiar estado del proyecto en 1 clic"
                        >
                          {Object.entries(ESTADO_PROYECTO_WEB_META).map(([k, meta]) => (
                            <option key={k} value={k}>
                              {meta.label}
                            </option>
                          ))}
                        </select>
                        <span className="text-[10px] font-semibold text-slate-400">Clic para cambiar estado</span>
                      </div>
                    ) : (
                      <Badge tone={eMeta.tone}>{eMeta.label}</Badge>
                    )}
                  </div>
                </td>

                <td className={td}>
                  <div className="font-extrabold text-slate-900">{p.nombreProyecto}</div>
                  {p.descripcion && <div className="max-w-xs text-xs text-slate-500">{p.descripcion}</div>}
                  {p.urlDominio && (
                    <div className="mt-1 font-mono text-[11px] text-sky-700">{p.urlDominio}</div>
                  )}
                </td>

                <td className={td}>
                  <div className="font-bold text-slate-900">{p.clienteNombre}</div>
                  {emp ? (
                    <div className="font-mono text-xs text-slate-500">RUT: {emp.rut}</div>
                  ) : (
                    <div className="text-xs text-slate-400">Cliente Particular</div>
                  )}
                </td>

                <td className={td}>
                  <div className="text-sm font-black text-slate-900">{fmtCLP(p.valorProyecto)}</div>
                  <div className="mt-1">
                    <Badge tone={cobroMeta.tone}>{cobroMeta.label}</Badge>
                  </div>
                  {p.montoCobrado && p.montoCobrado < p.valorProyecto && (
                    <div className="mt-0.5 text-[11px] text-amber-700">
                      Cobrado: {fmtCLP(p.montoCobrado)}
                    </div>
                  )}
                </td>

                <td className={td}>
                  <div className="flex flex-wrap gap-1">
                    {participantes.map((u) => u && (
                      <span
                        key={u.id}
                        className="inline-flex items-center gap-1 rounded-md bg-slate-100 px-2 py-0.5 text-[11px] font-semibold text-slate-800"
                        title={`${u.nombre} (${u.cargo ?? u.rol})`}
                      >
                        <Avatar name={u.nombre} color={u.color} size={16} />
                        {u.nombre.split(' ')[0]}
                      </span>
                    ))}
                    {(p.personasExternas ?? p.empresaExterna?.personasParticipantes ?? []).map((pe, idx) => (
                      <span
                        key={idx}
                        className="inline-flex items-center gap-1 rounded-md bg-sky-50 px-2 py-0.5 text-[11px] font-semibold text-sky-800 ring-1 ring-sky-200"
                        title={`Colaborador externo: ${pe.nombre} (${pe.rolOParte}${pe.empresa ? ` · ${pe.empresa}` : ''})`}
                      >
                        <span>🏢</span>
                        {pe.nombre.split(' ')[0]}
                      </span>
                    ))}
                  </div>
                </td>

                <td className={td}>
                  <Badge tone={modMeta.tone}>
                    {modMeta.icon} {modMeta.short}
                  </Badge>
                  {p.empresaExterna && (
                    <div className="mt-1 text-xs">
                      <strong className="text-slate-800">{p.empresaExterna.nombre}</strong>
                      <div className="text-[11px] text-slate-500">{p.empresaExterna.rolOParte}</div>
                      {(p.empresaExterna.personasParticipantes ?? p.personasExternas) && (p.empresaExterna.personasParticipantes ?? p.personasExternas)!.length > 0 && (
                        <div className="mt-0.5 text-[10px] text-sky-700">
                          👥 {(p.empresaExterna.personasParticipantes ?? p.personasExternas)!.map((x) => x.nombre).join(', ')}
                        </div>
                      )}
                    </div>
                  )}
                </td>

                <td className={td}>
                  {(() => {
                    const otsVinculadas = (db.ots ?? []).filter((o) => o.proyectoId === p.id)
                    return (
                      <div className="space-y-1.5 min-w-[140px]">
                        <div className="flex items-center justify-between gap-1">
                          <span className="text-[11px] font-bold text-slate-700">OTs ({otsVinculadas.length})</span>
                          {!isClient && (
                            <Link
                              to={`/app/ot?nueva=1&proyectoId=${p.id}`}
                              className="rounded bg-emerald-50 px-1.5 py-0.5 text-[10px] font-bold text-emerald-800 hover:bg-emerald-100"
                            >
                              + OT
                            </Link>
                          )}
                        </div>
                        {otsVinculadas.map((ot) => {
                          const tareas = (db.tareas ?? []).filter((t) => t.otId === ot.id)
                          const hechas = tareas.filter((t) => t.estado === 'HECHA').length
                          const pct = tareas.length > 0 ? Math.round((hechas / tareas.length) * 100) : (ot.estado === 'ENTREGADO' ? 100 : 0)

                          return (
                            <div key={ot.id} className="rounded-lg border border-slate-200 bg-white p-1.5 text-xs shadow-2xs">
                              <div className="flex items-center justify-between gap-1">
                                <button
                                  type="button"
                                  onClick={() => setSelectedOtId(ot.id)}
                                  className="font-mono text-[11px] font-bold text-indigo-700 hover:underline cursor-pointer"
                                  title="Ver detalle y fases en tiempo real"
                                >
                                  {ot.codigo}
                                </button>
                                <Badge tone={otTone[ot.estado]}>{ESTADO_OT_LABEL[ot.estado]}</Badge>
                              </div>
                              {tareas.length > 0 && (
                                <div className="mt-1">
                                  <div className="flex justify-between text-[10px] text-slate-500">
                                    <span>{hechas}/{tareas.length}</span>
                                    <span className="font-bold text-emerald-700">{pct}%</span>
                                  </div>
                                  <div className="h-1 overflow-hidden rounded-full bg-slate-100">
                                    <div className="h-full bg-emerald-500" style={{ width: `${pct}%` }} />
                                  </div>
                                </div>
                              )}
                            </div>
                          )
                        })}
                      </div>
                    )
                  })()}
                </td>

                <td className={td}>
                  {p.incluyeMantencionWeb && p.planMantencion !== 'SIN_MENSUALIDAD' ? (
                    <div>
                      <div className="font-extrabold text-emerald-700">
                        {fmtCLP(p.valorMantencion)} / {p.planMantencion ?? 'MES'}
                      </div>
                      {p.proximaMantencionWeb && (
                        <div className="text-[11px] text-slate-500">
                          Próx: {fmtFecha(p.proximaMantencionWeb)}
                        </div>
                      )}
                    </div>
                  ) : (
                    <span className="inline-flex items-center gap-1 rounded-md bg-indigo-50 border border-indigo-200/60 px-2 py-0.5 text-xs font-semibold text-indigo-800">
                      📦 Solo venta (Sin mensualidad)
                    </span>
                  )}
                </td>

                <td className={`${td} text-right`}>
                  <div className="flex flex-wrap justify-end gap-1">
                    <button
                      type="button"
                      onClick={() => setModalForm({ proyecto: p })}
                      className="rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-xs font-bold text-slate-700 hover:bg-slate-50"
                    >
                      ✎
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        if (!confirm(`¿Eliminar "${p.nombreProyecto}"?`)) return
                        mutate((d) => {
                          d.proyectosWeb = (d.proyectosWeb ?? []).filter((x) => x.id !== p.id)
                        })
                      }}
                      className="rounded-lg border border-rose-200 bg-rose-50 px-2 py-1 text-xs font-bold text-rose-700 hover:bg-rose-100"
                    >
                      ✕
                    </button>
                  </div>
                </td>
              </tr>
            )
          })}
        </Table>
      )}

      {/* =====================================================================
          MODAL DE REGISTRO / EDICIÓN DE PROYECTO VENDIDO
         ===================================================================== */}
      {modalForm && (
        <ModalProyectoCompleto
          proyecto={modalForm.proyecto}
          empresaIdInicial={modalForm.empresaIdInicial}
          onClose={() => setModalForm(null)}
        />
      )}

      {/* MODAL COBRAR MENSUALIDAD DIRECTO A CAJA PCG */}
      {modalCobrarMensualidad && (
        <ModalCobrarMensualidad
          proyecto={modalCobrarMensualidad}
          onClose={() => setModalCobrarMensualidad(null)}
          onSuccess={(msg) => setAvisoMensualidad(msg)}
        />
      )}

      {/* Drawer de Seguimiento de OT y Fases en Tiempo Real */}
      {selectedOtId && (
        <OTDrawer otId={selectedOtId} onClose={() => setSelectedOtId(null)} />
      )}
    </div>
  )
}

/* ============================================================================
   MODAL COMPLETO: REGISTRAR PROYECTO VENDIDO CON PARTICIPANTES Y EXTERNA
   ============================================================================ */
function ModalProyectoCompleto({
  proyecto,
  empresaIdInicial,
  onClose,
}: {
  proyecto?: ProyectoWebSoftware
  empresaIdInicial?: number
  onClose: () => void
}) {
  const { db, mutate } = useStore()
  const isEdit = !!proyecto
  const staff = db.usuarios.filter((u) => ['ADMIN', 'DOC_PROCESS', 'WORKER'].includes(u.rol))

  const empInicial = empresaIdInicial
    ? db.empresas.find((e) => e.id === empresaIdInicial)
    : undefined

  const [empresaId, setEmpresaId] = useState<string>(
    proyecto?.empresaId
      ? String(proyecto.empresaId)
      : empresaIdInicial
        ? String(empresaIdInicial)
        : '',
  )
  const [clienteNombre, setClienteNombre] = useState(
    proyecto?.clienteNombre ?? empInicial?.razonSocial ?? '',
  )
  const [tipo, setTipo] = useState<TipoProyectoWeb>(
    proyecto?.tipo ?? 'PAGINA_WEB_CORPORATIVA',
  )
  const [codigo, setCodigo] = useState(
    proyecto?.codigo ??
    `${(proyecto?.tipo ?? 'PAGINA_WEB_CORPORATIVA') === 'SOFTWARE_A_MEDIDA' ? 'SOFT' : (proyecto?.tipo ?? 'PAGINA_WEB_CORPORATIVA') === 'INFRAESTRUCTURA_REDES' ? 'INFRA' : 'WEB'}-2026-${String((db.proyectosWeb?.length ?? 0) + 1).padStart(3, '0')}`,
  )

  const handleTipoChange = (newTipo: TipoProyectoWeb) => {
    setTipo(newTipo)
    if (!isEdit) {
      const prefix = newTipo === 'SOFTWARE_A_MEDIDA' ? 'SOFT' : newTipo === 'INFRAESTRUCTURA_REDES' ? 'INFRA' : 'WEB'
      if (!codigo || /^(WEB|SOFT|INFRA)-2026-\d{3}$/.test(codigo)) {
        setCodigo(`${prefix}-2026-${String((db.proyectosWeb?.length ?? 0) + 1).padStart(3, '0')}`)
      }
    }
  }

  const [nombreProyecto, setNombreProyecto] = useState(
    proyecto?.nombreProyecto ?? 'Sitio Web Corporativo + Portal Comercial',
  )
  const [descripcion, setDescripcion] = useState(
    proyecto?.descripcion ?? '',
  )
  const [urlDominio, setUrlDominio] = useState(
    proyecto?.urlDominio ?? 'https://www.cliente.cl',
  )
  const [stackTecnologico, setStackTecnologico] = useState(
    proyecto?.stackTecnologico ?? 'React + Next.js + Tailwind + SSL',
  )
  const [hostingProveedor, setHostingProveedor] = useState(
    proyecto?.hostingProveedor ?? 'VPS Cloud PCG / NIC Chile (.cl)',
  )

  // Montos y Cobro
  const [valorProyecto, setValorProyecto] = useState(proyecto?.valorProyecto ?? 320000)
  const [montoCobrado, setMontoCobrado] = useState(
    proyecto?.montoCobrado ?? proyecto?.valorProyecto ?? 320000,
  )
  const [estadoCobro, setEstadoCobro] = useState<EstadoCobroProyecto>(
    proyecto?.estadoCobro ?? 'PAGADO',
  )

  // Participantes del Equipo PCG SPA
  const [participantesIds, setParticipantesIds] = useState<number[]>(
    proyecto?.participantesIds ?? [1, 4], // Por defecto Brilan y Javier
  )
  const [responsableId, setResponsableId] = useState<string>(
    String(proyecto?.responsableId ?? 1),
  )

  const [comisionModo, setComisionModo] = useState<'PORCENTAJE' | 'MONTO_FIJO'>(
    proyecto?.comisionModo ?? 'PORCENTAJE',
  )
  const [comisionPorcentaje, setComisionPorcentaje] = useState<number>(
    proyecto?.comisionPorcentaje ?? 30,
  )
  const [comisionMontoFijo, setComisionMontoFijo] = useState<number>(
    proyecto?.comisionMontoFijo ?? 0,
  )
  const [comisionTecnicoId, setComisionTecnicoId] = useState<number | undefined>(
    proyecto?.comisionTecnicoId ?? proyecto?.responsableId ?? 1,
  )

  // Modalidad: ¿Solo PCG o Empresa Externa?
  const [modalidadEjecucion, setModalidadEjecucion] = useState<ModalidadEjecucion>(
    proyecto?.modalidadEjecucion ?? 'SOLO_PCG',
  )
  const [externaNombre, setExternaNombre] = useState(
    proyecto?.empresaExterna?.nombre ?? '',
  )
  const [externaRut, setExternaRut] = useState(
    proyecto?.empresaExterna?.rut ?? '',
  )
  const [externaRol, setExternaRol] = useState(
    proyecto?.empresaExterna?.rolOParte ?? '',
  )
  const [externaCosto, setExternaCosto] = useState(
    proyecto?.empresaExterna?.costoPagado ?? 0,
  )

  // Colaboradores y personas externas (aunque no sean trabajadores de PCG)
  const [personasExternas, setPersonasExternas] = useState<PersonaExternaParticipante[]>(() => {
    if (proyecto?.personasExternas && proyecto.personasExternas.length > 0) {
      return proyecto.personasExternas
    }
    if (proyecto?.empresaExterna?.personasParticipantes && proyecto.empresaExterna.personasParticipantes.length > 0) {
      return proyecto.empresaExterna.personasParticipantes
    }
    return []
  })

  const handleAddPersonaExterna = (empresaDefecto?: string) => {
    setPersonasExternas((prev) => [
      ...prev,
      {
        nombre: '',
        rolOParte: '',
        empresa: empresaDefecto || (modalidadEjecucion !== 'SOLO_PCG' ? externaNombre.trim() : '') || '',
        contacto: '',
      },
    ])
  }

  const handleUpdatePersonaExterna = (idx: number, patch: Partial<PersonaExternaParticipante>) => {
    setPersonasExternas((prev) =>
      prev.map((p, i) => (i === idx ? { ...p, ...patch } : p)),
    )
  }

  const handleRemovePersonaExterna = (idx: number) => {
    setPersonasExternas((prev) => prev.filter((_, i) => i !== idx))
  }

  // Mantención Web
  const [incluyeMantencionWeb, setIncluyeMantencionWeb] = useState(
    proyecto ? (proyecto.incluyeMantencionWeb && proyecto.planMantencion !== 'SIN_MENSUALIDAD') : true,
  )
  const [planMantencion, setPlanMantencion] = useState<
    'SIN_MENSUALIDAD' | 'MENSUAL' | 'TRIMESTRAL' | 'SEMESTRAL' | 'ANUAL'
  >(
    proyecto?.planMantencion ?? (proyecto?.incluyeMantencionWeb === false ? 'SIN_MENSUALIDAD' : 'MENSUAL'),
  )
  const [valorMantencion, setValorMantencion] = useState(
    proyecto?.valorMantencion ?? (proyecto?.incluyeMantencionWeb === false ? 0 : 35000),
  )
  const [diaCobroMensual, setDiaCobroMensual] = useState<number>(
    proyecto?.diaCobroMensual ?? 15,
  )
  const [debeMensualidad, setDebeMensualidad] = useState<boolean>(
    proyecto?.debeMensualidad ?? false,
  )
  const [fechaInicio, setFechaInicio] = useState(proyecto?.fechaInicio ?? today())
  const [fechaEntrega, setFechaEntrega] = useState(proyecto?.fechaEntrega ?? addDays(today(), 15))
  const [proximaMantencionWeb, setProximaMantencionWeb] = useState(
    proyecto?.proximaMantencionWeb ?? addDays(today(), 30),
  )
  const [vencimientoDominioHosting, setVencimientoDominioHosting] = useState(
    proyecto?.vencimientoDominioHosting ?? addDays(today(), 365),
  )
  const [estado, setEstado] = useState<EstadoProyectoWeb>(
    proyecto?.estado ?? 'PRODUCCION_ACTIVO',
  )
  const [notas, setNotas] = useState(proyecto?.notas ?? '')
  const [registrarEnFinanzas, setRegistrarEnFinanzas] = useState(true)

  const handleToggleParticipante = (id: number) => {
    setParticipantesIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id],
    )
  }

  const handleSelectEmpresa = (idStr: string) => {
    setEmpresaId(idStr)
    const em = db.empresas.find((x) => String(x.id) === idStr)
    if (em) {
      setClienteNombre(em.razonSocial)
      if (!isEdit) {
        const slug = em.razonSocial
          .toLowerCase()
          .normalize('NFD')
          .replace(/[\u0300-\u036f]/g, '')
          .replace(/[^a-z0-9]/g, '')
          .slice(0, 16)
        setUrlDominio(`https://www.${slug}.cl`)
      }
    }
  }

  return (
    <Modal
      open
      onClose={onClose}
      title={
        isEdit
          ? `✎ Editar Proyecto Vendido: ${proyecto.nombreProyecto}`
          : '🚀 Registrar Proyecto Vendido (Página Web, Software, Infraestructura)'
      }
      wide
    >
      <form
        className="space-y-4"
        onSubmit={(e) => {
          e.preventDefault()
          mutate((d) => {
            if (!d.proyectosWeb) d.proyectosWeb = []
            const emp = empresaId ? d.empresas.find((x) => String(x.id) === empresaId) : undefined
            const finalCodigo = (
              codigo.trim() ||
              proyecto?.codigo ||
              `${tipo === 'SOFTWARE_A_MEDIDA' ? 'SOFT' : tipo === 'INFRAESTRUCTURA_REDES' ? 'INFRA' : 'WEB'}-2026-${String(d.proyectosWeb.length + 1).padStart(3, '0')}`
            ).toUpperCase()

            const valProyNum = Number(valorProyecto) || 0
            const montoCobradoNum = estadoCobro === 'PAGADO' ? valProyNum : (Number(montoCobrado) || 0)

            const payload: ProyectoWebSoftware = {
              id: proyecto?.id ?? nextId(d.proyectosWeb),
              codigo: finalCodigo,
              empresaId: emp?.id,
              usuarioId: emp?.contactoId,
              clienteNombre: clienteNombre.trim() || emp?.razonSocial || 'Cliente',
              tipo,
              nombreProyecto: nombreProyecto.trim(),
              descripcion: descripcion.trim() || undefined,
              urlDominio: urlDominio.trim() || undefined,
              stackTecnologico: stackTecnologico.trim() || undefined,
              hostingProveedor: hostingProveedor.trim() || undefined,
              valorProyecto: valProyNum,
              montoCobrado: montoCobradoNum,
              estadoCobro,
              incluyeMantencionWeb: planMantencion !== 'SIN_MENSUALIDAD' && incluyeMantencionWeb,
              planMantencion,
              valorMantencion:
                planMantencion === 'SIN_MENSUALIDAD' || !incluyeMantencionWeb
                  ? 0
                  : Number(valorMantencion) || 0,
              diaCobroMensual:
                planMantencion !== 'SIN_MENSUALIDAD' && incluyeMantencionWeb
                  ? Number(diaCobroMensual) || 15
                  : undefined,
              debeMensualidad:
                planMantencion !== 'SIN_MENSUALIDAD' && incluyeMantencionWeb
                  ? debeMensualidad
                  : false,
              fechaInicio,
              fechaEntrega,
              proximaMantencionWeb:
                planMantencion !== 'SIN_MENSUALIDAD' && incluyeMantencionWeb
                  ? proximaMantencionWeb
                  : undefined,
              vencimientoDominioHosting,
              estado,
              responsableId: Number(responsableId) || 1,
              participantesIds: participantesIds.length > 0 ? participantesIds : [Number(responsableId) || 1],
              personasExternas: personasExternas.filter((pe) => pe.nombre.trim()).length > 0
                ? personasExternas.filter((pe) => pe.nombre.trim())
                : undefined,
              modalidadEjecucion,
              empresaExterna:
                modalidadEjecucion !== 'SOLO_PCG' && externaNombre.trim()
                  ? {
                    nombre: externaNombre.trim(),
                    rut: externaRut.trim() || undefined,
                    rolOParte: externaRol.trim() || 'Servicios externos especializados',
                    costoPagado: Number(externaCosto) || 0,
                    personasParticipantes: personasExternas.filter((pe) => pe.nombre.trim()).length > 0
                      ? personasExternas.filter((pe) => pe.nombre.trim())
                      : undefined,
                  }
                  : undefined,
              notas: notas.trim() || undefined,
              comisionModo,
              comisionPorcentaje: comisionModo === 'PORCENTAJE' ? Number(comisionPorcentaje) || 0 : undefined,
              comisionMontoFijo: comisionModo === 'MONTO_FIJO' ? Number(comisionMontoFijo) || 0 : undefined,
              comisionTecnicoId: comisionTecnicoId ? Number(comisionTecnicoId) : undefined,
              comisionPagadaAlTecnico: proyecto?.comisionPagadaAlTecnico ?? false,
              comisionFechaPagoTecnico: proyecto?.comisionFechaPagoTecnico,
            }

            if (isEdit) {
              const idx = d.proyectosWeb.findIndex((x) => x.id === proyecto.id)
              if (idx >= 0) d.proyectosWeb[idx] = payload
            } else {
              d.proyectosWeb.unshift(payload)
            }

            // Sincronización automática con Finanzas (Facturación y Libro de Caja)
            if (registrarEnFinanzas) {
              if (!d.facturas) d.facturas = []
              if (!d.movimientos) d.movimientos = []

              const montoNeto = Math.round(valProyNum / 1.19)
              const montoIva = valProyNum - montoNeto
              const estadoFac: EstadoFactura =
                estadoCobro === 'PAGADO' || montoCobradoNum >= valProyNum
                  ? 'PAGADA'
                  : montoCobradoNum > 0
                    ? 'ABONADA'
                    : 'PENDIENTE'

              // 1. Sincronizar o crear Factura
              const facIdx = d.facturas.findIndex((f) =>
                (finalCodigo && f.concepto.includes(finalCodigo)) ||
                (proyecto?.codigo && f.concepto.includes(proyecto.codigo)) ||
                (proyecto?.nombreProyecto && f.concepto.toLowerCase().includes(proyecto.nombreProyecto.toLowerCase().slice(0, 20)))
              )

              let facRefId: number | undefined
              if (facIdx >= 0) {
                facRefId = d.facturas[facIdx].id
                d.facturas[facIdx] = {
                  ...d.facturas[facIdx],
                  empresaId: payload.empresaId ?? d.facturas[facIdx].empresaId,
                  usuarioId: payload.usuarioId ?? d.facturas[facIdx].usuarioId,
                  contraparteNombre: payload.clienteNombre,
                  concepto: `Proyecto ${payload.nombreProyecto} (${payload.codigo})`,
                  montoTotal: valProyNum,
                  montoNeto,
                  montoIva,
                  montoPagado: montoCobradoNum,
                  estado: estadoFac,
                  fechaUltimoPago: montoCobradoNum > 0 ? payload.fechaInicio : d.facturas[facIdx].fechaUltimoPago,
                }
              } else if (valProyNum > 0) {
                facRefId = nextId(d.facturas)
                d.facturas.push({
                  id: facRefId,
                  folio: `FAC-${1040 + d.facturas.length}`,
                  direccion: 'POR_COBRAR',
                  tipoDoc: 'FACTURA_AFECTA',
                  empresaId: payload.empresaId,
                  usuarioId: payload.usuarioId,
                  contraparteNombre: payload.clienteNombre,
                  contraparteRut: emp?.rut || '77.412.980-5',
                  concepto: `Proyecto ${payload.nombreProyecto} (${payload.codigo})`,
                  categoria: 'Desarrollo Web & Software',
                  fechaEmision: payload.fechaInicio,
                  fechaVencimiento: payload.fechaEntrega || addDays(payload.fechaInicio, 30),
                  montoNeto,
                  montoIva,
                  montoTotal: valProyNum,
                  montoPagado: montoCobradoNum,
                  estado: estadoFac,
                  metodoPago: 'TRANSFERENCIA',
                  fechaUltimoPago: montoCobradoNum > 0 ? payload.fechaInicio : undefined,
                  notas: `Factura vinculada a proyecto ${payload.codigo}`,
                })
              }

              // 2. Sincronizar o crear Movimiento de Caja
              const facTarget = facIdx >= 0 ? d.facturas[facIdx] : undefined
              const movIdx = d.movimientos.findIndex((m) =>
                (facRefId && m.facturaId === facRefId) ||
                (facTarget && m.concepto.includes(facTarget.folio)) ||
                (finalCodigo && m.concepto.includes(finalCodigo)) ||
                (proyecto?.codigo && m.concepto.includes(proyecto.codigo)) ||
                (proyecto?.nombreProyecto && m.concepto.toLowerCase().includes(proyecto.nombreProyecto.toLowerCase().slice(0, 20)))
              )

              if (movIdx >= 0) {
                if (montoCobradoNum > 0) {
                  d.movimientos[movIdx] = {
                    ...d.movimientos[movIdx],
                    monto: montoCobradoNum,
                    contraparte: payload.clienteNombre,
                    concepto: `Cobro Venta Proyecto (${payload.codigo}): ${payload.nombreProyecto} — ${payload.clienteNombre}`,
                    fecha: payload.fechaInicio,
                  }
                } else {
                  d.movimientos.splice(movIdx, 1)
                }
              } else if (montoCobradoNum > 0) {
                d.movimientos.push({
                  id: nextId(d.movimientos),
                  fecha: payload.fechaInicio,
                  tipo: 'INGRESO',
                  rubro: 'INGRESO_OT',
                  categoria: 'Desarrollo Web & Proyectos',
                  concepto: `Cobro Venta Proyecto (${payload.codigo}): ${payload.nombreProyecto} — ${payload.clienteNombre}`,
                  contraparte: payload.clienteNombre,
                  monto: montoCobradoNum,
                  metodo: 'TRANSFERENCIA',
                  conciliadoBanco: true,
                  facturaId: facRefId,
                })
              }
            }

            // Sincronizar 'Me deben' (Facturas por cobrar) para la mensualidad
            if (!d.facturas) d.facturas = []
            const valMantNum = payload.valorMantencion
            const mantNeto = Math.round(valMantNum / 1.19)
            const mantIva = valMantNum - mantNeto

            if (payload.debeMensualidad && valMantNum > 0) {
              const facMantIdx = d.facturas.findIndex(
                (f) =>
                  f.direccion === 'POR_COBRAR' &&
                  f.estado !== 'PAGADA' &&
                  f.estado !== 'ANULADA' &&
                  ((f.concepto && f.concepto.toLowerCase().includes(payload.nombreProyecto.toLowerCase().slice(0, 15))) ||
                    (payload.codigo && f.concepto.includes(payload.codigo))) &&
                  (f.concepto?.toLowerCase().includes('mantenci') || f.concepto?.toLowerCase().includes('mensual')),
              )
              if (facMantIdx >= 0) {
                d.facturas[facMantIdx] = {
                  ...d.facturas[facMantIdx],
                  montoTotal: valMantNum,
                  montoNeto: mantNeto,
                  montoIva: mantIva,
                  contraparteNombre: payload.clienteNombre,
                  fechaVencimiento: payload.proximaMantencionWeb || today(),
                }
              } else {
                d.facturas.unshift({
                  id: nextId(d.facturas),
                  folio: `FAC-${1040 + d.facturas.length}`,
                  direccion: 'POR_COBRAR',
                  tipoDoc: 'FACTURA_AFECTA',
                  empresaId: payload.empresaId,
                  usuarioId: payload.usuarioId,
                  contraparteNombre: payload.clienteNombre,
                  contraparteRut: emp?.rut || '77.892.450-1',
                  concepto: `Mensualidad Mantención Web y Hosting: ${payload.nombreProyecto} (${payload.clienteNombre})`,
                  categoria: 'Mantención Web & Hosting',
                  fechaEmision: today(),
                  fechaVencimiento: payload.proximaMantencionWeb || today(),
                  montoNeto: mantNeto,
                  montoIva: mantIva,
                  montoTotal: valMantNum,
                  montoPagado: 0,
                  estado: 'PENDIENTE',
                  notas: `Cobro mensualidad pactado los días ${payload.diaCobroMensual ?? 15} de cada mes. Generado desde módulo de Proyectos.`,
                })
              }
            } else if (!payload.debeMensualidad) {
              const facMantPend = d.facturas.find(
                (f) =>
                  f.direccion === 'POR_COBRAR' &&
                  f.estado !== 'PAGADA' &&
                  f.estado !== 'ANULADA' &&
                  ((f.concepto && f.concepto.toLowerCase().includes(payload.nombreProyecto.toLowerCase().slice(0, 15))) ||
                    (payload.codigo && f.concepto.includes(payload.codigo))) &&
                  (f.concepto?.toLowerCase().includes('mantenci') || f.concepto?.toLowerCase().includes('mensual')),
              )
              if (facMantPend) {
                facMantPend.montoPagado = facMantPend.montoTotal
                facMantPend.estado = 'PAGADA'
                facMantPend.fechaUltimoPago = today()
              }
            }
          })
          onClose()
        }}
      >
        {/* =====================================================================
            SECCIÓN 1: CLIENTE Y DATOS GENERALES DEL PROYECTO
           ===================================================================== */}
        <div className="grid gap-3 sm:grid-cols-3">
          <Field label="Seleccionar Empresa de Cartera (opcional)">
            <select
              className={inputCls}
              value={empresaId}
              onChange={(e) => handleSelectEmpresa(e.target.value)}
            >
              <option value="">— Cliente Particular / Otro —</option>
              {db.empresas.map((em) => (
                <option key={em.id} value={String(em.id)}>
                  {em.razonSocial} ({em.rut})
                </option>
              ))}
            </select>
          </Field>
          <div className="sm:col-span-2">
            <Field label="Razón Social / Nombre del Cliente">
              <input
                className={inputCls}
                value={clienteNombre}
                onChange={(e) => setClienteNombre(e.target.value)}
                placeholder="Ej: Constructora Andes SpA o Particular"
                required
              />
            </Field>
          </div>
        </div>

        <div className="grid gap-3 sm:grid-cols-4">
          <Field label="Tipo de Proyecto">
            <select
              className={inputCls}
              value={tipo}
              onChange={(e) => handleTipoChange(e.target.value as TipoProyectoWeb)}
            >
              <option value="PAGINA_WEB_CORPORATIVA">🌐 Página Web Corporativa + SEO</option>
              <option value="TIENDA_ECOMMERCE">🛒 Tienda E-Commerce / Catálogo Online</option>
              <option value="SOFTWARE_A_MEDIDA">💻 Software / Sistema Web a Medida</option>
              <option value="INFRAESTRUCTURA_REDES">📡 Infraestructura TI / Servidores / Redes</option>
              <option value="LANDING_PAGE">🚀 Landing Page Comercial</option>
              <option value="APP_MOVIL">📱 Aplicación Móvil (iOS / Android)</option>
              <option value="CONSULTORIA_SISTEMAS">📑 Consultoría y Auditoría de Sistemas</option>
            </select>
          </Field>
          <Field label="Código del Proyecto">
            <input
              className={cx(inputCls, 'font-mono font-bold uppercase')}
              value={codigo}
              onChange={(e) => setCodigo(e.target.value.toUpperCase())}
              placeholder="Ej: SOFT-2026-008"
              required
            />
          </Field>
          <div className="sm:col-span-2">
            <Field label="Nombre del Proyecto Vendido">
              <input
                className={inputCls}
                value={nombreProyecto}
                onChange={(e) => setNombreProyecto(e.target.value)}
                placeholder="Ej: Sitio Web Corporativo + Portal de Obras y Licitaciones"
                required
              />
            </Field>
          </div>
        </div>

        <Field label="Descripción de los entregables y alcance acordado">
          <input
            className={inputCls}
            value={descripcion}
            onChange={(e) => setDescripcion(e.target.value)}
            placeholder="Ej: Desarrollo full-stack responsive, catálogo de proyectos, integración con correos y pasarela de pago"
          />
        </Field>

        {/* =====================================================================
            SECCIÓN 2: MONTO EN EL CUAL SE VENDIÓ Y ESTADO DE COBRO
           ===================================================================== */}
        <div className="rounded-2xl border border-emerald-200 bg-emerald-50/60 p-4 space-y-3">
          <div className="text-xs font-extrabold tracking-wider text-emerald-950 uppercase">
            💰 Valor de Venta y Estado Financiero del Proyecto
          </div>
          <div className="grid gap-3 sm:grid-cols-4">
            <Field label="Monto en que se Vendió ($ CLP)">
              <input
                type="number"
                min={1}
                className={cx(inputCls, 'font-bold text-slate-900')}
                value={valorProyecto}
                onChange={(e) => {
                  const val = Number(e.target.value)
                  setValorProyecto(val)
                  if (estadoCobro === 'PAGADO') {
                    setMontoCobrado(val)
                  }
                }}
                required
              />
            </Field>
            <Field label="Monto Cobrado a la fecha ($ CLP)">
              <input
                type="number"
                min={0}
                className={inputCls}
                value={montoCobrado}
                onChange={(e) => setMontoCobrado(Number(e.target.value))}
              />
            </Field>
            <Field label="Estado de Cobro">
              <select
                className={inputCls}
                value={estadoCobro}
                onChange={(e) => {
                  const st = e.target.value as EstadoCobroProyecto
                  setEstadoCobro(st)
                  if (st === 'PAGADO') {
                    setMontoCobrado(valorProyecto)
                  } else if (st === 'ANTICIPO_50') {
                    setMontoCobrado(Math.round(valorProyecto * 0.5))
                  } else if (st === 'PENDIENTE') {
                    setMontoCobrado(0)
                  }
                }}
              >
                <option value="PAGADO">✓ 100% Pagado</option>
                <option value="ANTICIPO_50">⏳ Anticipo 50% Recibido</option>
                <option value="EN_CUOTAS">📅 Pago en Cuotas</option>
                <option value="PENDIENTE">⚠️ Cobro Pendiente</option>
              </select>
            </Field>
            <Field label="Estado de Ejecución">
              <select
                className={inputCls}
                value={estado}
                onChange={(e) => setEstado(e.target.value as EstadoProyectoWeb)}
              >
                <option value="EN_DESARROLLO">🛠️ En Desarrollo / QA</option>
                <option value="EN_PROCESO">🔄 En Proceso</option>
                <option value="EN_ACTUALIZACION">⚙️ En Actualización</option>
                <option value="PRODUCCION_ACTIVO">🚀 En Producción (Online)</option>
                <option value="MANTENCION_ACTIVA">⚡ Con Mantención Activa</option>
                <option value="ENTREGADO">✓ Entregado Conforme</option>
                <option value="PENDIENTE_RENOVACION">⚠️ Pendiente Renovación</option>
                <option value="PAUSADO">⏸️ Pausado</option>
              </select>
            </Field>
          </div>
        </div>

        {/* =====================================================================
            SECCIÓN 3: QUIÉNES PARTICIPARON DEL EQUIPO PCG SPA Y EXTERNOS
           ===================================================================== */}
        <div className="rounded-2xl border border-slate-200 bg-slate-50/80 p-4 space-y-3">
          <div className="flex items-center justify-between">
            <span className="text-xs font-extrabold tracking-wider text-slate-800 uppercase">
              👥 1. Miembros del Equipo PCG SPA que participaron en el proyecto
            </span>
            <span className="text-xs text-slate-500">Marca las casillas de quienes trabajaron</span>
          </div>

          <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
            {staff.map((u) => {
              const active = participantesIds.includes(u.id)
              const aptoTec = isAptoTecnico(u)
              const aptoDev = isAptoDesarrollador(u)
              return (
                <label
                  key={u.id}
                  className={cx(
                    'flex cursor-pointer items-start gap-2.5 rounded-xl border p-2.5 transition',
                    active
                      ? 'border-emerald-500 bg-emerald-50/90 shadow-2xs ring-1 ring-emerald-400'
                      : 'border-slate-200 bg-white hover:bg-slate-50',
                  )}
                >
                  <input
                    type="checkbox"
                    checked={active}
                    onChange={() => handleToggleParticipante(u.id)}
                    className="mt-1 h-4 w-4 rounded accent-emerald-600"
                  />
                  <Avatar name={u.nombre} color={u.color} size={28} />
                  <div className="min-w-0 flex-1">
                    <div className="truncate text-xs font-extrabold text-slate-900">{u.nombre}</div>
                    <div className="truncate text-[10px] text-slate-500">{u.cargo ?? u.rolEtiqueta}</div>
                    <div className="mt-1 flex flex-wrap gap-1">
                      {aptoDev && (
                        <span className="rounded bg-violet-100 px-1.5 py-0.5 text-[9px] font-bold text-violet-800">
                          💻 Apto Web/Dev
                        </span>
                      )}
                      {aptoTec && (
                        <span className="rounded bg-emerald-100 px-1.5 py-0.5 text-[9px] font-bold text-emerald-800">
                          🛠️ Apto Técnico
                        </span>
                      )}
                    </div>
                  </div>
                </label>
              )
            })}
          </div>

          {/* Colaboradores o Personas Externas que trabajaron en el proyecto */}
          <div className="mt-3 rounded-xl border border-sky-200 bg-sky-50/70 p-3.5 space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <div className="text-xs font-extrabold text-sky-950 flex items-center gap-1.5">
                  <span>👥</span>
                  <span>2. Personas y Colaboradores Externos ({personasExternas.length})</span>
                </div>
                <div className="text-[11px] text-slate-500">
                  Deja constancia de quién trabajó aunque no sean tus trabajadores internos (diseñadores freelance, fotógrafos, redactores, partners).
                </div>
              </div>
              <button
                type="button"
                onClick={() => handleAddPersonaExterna()}
                className="inline-flex items-center gap-1 rounded-lg bg-sky-600 px-2.5 py-1 text-xs font-bold text-white shadow-2xs hover:bg-sky-500 transition"
              >
                <span>+</span>
                <span>Añadir persona externa</span>
              </button>
            </div>

            {personasExternas.length > 0 ? (
              <div className="space-y-2">
                {personasExternas.map((pe, idx) => (
                  <div
                    key={idx}
                    className="grid grid-cols-1 gap-2 rounded-xl border border-slate-200 bg-white p-2.5 text-xs sm:grid-cols-12 items-center shadow-2xs"
                  >
                    <div className="sm:col-span-3">
                      <label className="text-[10px] font-bold text-slate-600">Nombre completo</label>
                      <input
                        type="text"
                        className={`${inputCls} !text-xs !py-1`}
                        placeholder="Ej: Carlos Muñoz"
                        value={pe.nombre}
                        onChange={(e) => handleUpdatePersonaExterna(idx, { nombre: e.target.value })}
                        required
                      />
                    </div>
                    <div className="sm:col-span-3">
                      <label className="text-[10px] font-bold text-slate-600">Rol / Especialidad</label>
                      <input
                        type="text"
                        className={`${inputCls} !text-xs !py-1`}
                        placeholder="Ej: Fotógrafo & Drone"
                        value={pe.rolOParte}
                        onChange={(e) => handleUpdatePersonaExterna(idx, { rolOParte: e.target.value })}
                        required
                      />
                    </div>
                    <div className="sm:col-span-3">
                      <label className="text-[10px] font-bold text-slate-600">Empresa de procedencia</label>
                      <input
                        type="text"
                        className={`${inputCls} !text-xs !py-1`}
                        placeholder={externaNombre || 'Ej: Freelance / Agencia Externa'}
                        value={pe.empresa ?? ''}
                        onChange={(e) => handleUpdatePersonaExterna(idx, { empresa: e.target.value })}
                      />
                    </div>
                    <div className="sm:col-span-2">
                      <label className="text-[10px] font-bold text-slate-600">Contacto / Teléfono</label>
                      <input
                        type="text"
                        className={`${inputCls} !text-xs !py-1`}
                        placeholder="+56 9 ... / email"
                        value={pe.contacto ?? ''}
                        onChange={(e) => handleUpdatePersonaExterna(idx, { contacto: e.target.value })}
                      />
                    </div>
                    <div className="sm:col-span-1 flex justify-end items-center pt-2 sm:pt-4">
                      <button
                        type="button"
                        onClick={() => handleRemovePersonaExterna(idx)}
                        className="rounded p-1 text-rose-500 hover:bg-rose-50 hover:text-rose-700"
                        title="Quitar persona"
                      >
                        🗑️
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            ) : (
              <div className="rounded-lg border border-dashed border-sky-200 bg-white/60 p-2 text-center text-xs text-slate-500">
                No hay personas externas añadidas.{' '}
                <button
                  type="button"
                  onClick={() => handleAddPersonaExterna()}
                  className="font-bold text-sky-700 hover:underline"
                >
                  Haz clic aquí en + para registrar colaboradores externos.
                </button>
              </div>
            )}
          </div>

          <div className="grid gap-3 sm:grid-cols-3 pt-1">
            <Field label="Líder Técnico Responsable en PCG SPA">
              <select
                className={inputCls}
                value={responsableId}
                onChange={(e) => setResponsableId(e.target.value)}
              >
                {staff.map((u) => (
                  <option key={u.id} value={String(u.id)}>
                    {u.nombre} — {isAptoPmo(u) ? '📊 PMO · ' : ''}{u.cargo ?? u.rolEtiqueta}
                  </option>
                ))}
              </select>
            </Field>
            <Field label="Fecha de Inicio">
              <input
                type="date"
                className={inputCls}
                value={fechaInicio}
                onChange={(e) => setFechaInicio(e.target.value)}
              />
            </Field>
            <Field label="Fecha de Entrega Estimada / Real">
              <input
                type="date"
                className={inputCls}
                value={fechaEntrega}
                onChange={(e) => setFechaEntrega(e.target.value)}
              />
            </Field>
          </div>
        </div>

        {/* =====================================================================
            SECCIÓN 4: ¿PARTICIPÓ SOLO PCG SPA O UNA EMPRESA EXTERNA?
           ===================================================================== */}
        <div className="rounded-2xl border border-sky-200 bg-sky-50/60 p-4 space-y-3">
          <div className="text-xs font-extrabold tracking-wider text-sky-950 uppercase">
            🏢 Modalidad de Ejecución: ¿Participó solo PCG SPA o una Empresa Externa?
          </div>

          <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
            {[
              ['SOLO_PCG', '⚡ 100% PCG SPA', 'Ejecutado enteramente con nuestro personal interno.'],
              ['CON_EMPRESA_EXTERNA', '🤝 Alianza con Empresa Externa', 'Trabajo conjunto con un partner / agencia.'],
              ['SUBCONTRATO_EXTERNO', '💼 Subcontrato Externo', 'Se tercerizó una parte específica del proyecto.'],
            ].map(([k, label, desc]) => {
              const active = modalidadEjecucion === k
              return (
                <button
                  key={k}
                  type="button"
                  onClick={() => setModalidadEjecucion(k as ModalidadEjecucion)}
                  className={cx(
                    'rounded-xl border p-3 text-left transition',
                    active
                      ? 'border-sky-600 bg-sky-600 text-white shadow-xs'
                      : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50',
                  )}
                >
                  <div className="font-extrabold text-xs">{label}</div>
                  <div className={cx('mt-1 text-[11px]', active ? 'text-sky-100' : 'text-slate-500')}>
                    {desc}
                  </div>
                </button>
              )
            })}
          </div>

          {modalidadEjecucion !== 'SOLO_PCG' && (
            <div className="grid gap-3 rounded-2xl border border-sky-200 bg-white p-3.5 sm:grid-cols-3">
              <Field label="Nombre / Razón Social de la Empresa Externa">
                <input
                  className={inputCls}
                  value={externaNombre}
                  onChange={(e) => setExternaNombre(e.target.value)}
                  placeholder="Ej: Agencia Andes Audiovisual SpA"
                  required
                />
              </Field>
              <Field label="RUT Empresa Externa (opcional)">
                <input
                  className={inputCls}
                  value={externaRut}
                  onChange={(e) => setExternaRut(e.target.value)}
                  placeholder="76.123.456-K"
                />
              </Field>
              <Field label="Costo Pagado a la Externa ($ CLP)">
                <input
                  type="number"
                  min={0}
                  className={inputCls}
                  value={externaCosto}
                  onChange={(e) => setExternaCosto(Number(e.target.value))}
                />
              </Field>
              <div className="sm:col-span-3">
                <Field label="¿Qué parte o servicios realizó la empresa externa?">
                  <input
                    className={inputCls}
                    value={externaRol}
                    onChange={(e) => setExternaRol(e.target.value)}
                    placeholder="Ej: Producción de fotografía profesional, video institucional y redacción de copy"
                    required
                  />
                </Field>
              </div>

              {/* Personas de la Empresa Externa que participaron */}
              <div className="sm:col-span-3 border-t border-sky-100 pt-3">
                <div className="flex flex-wrap items-center justify-between gap-2 mb-2.5">
                  <div>
                    <div className="text-xs font-extrabold text-sky-950 flex items-center gap-1.5">
                      <span>👥</span>
                      <span>Personas de {externaNombre.trim() || 'la empresa externa'} que trabajaron ({personasExternas.length}):</span>
                    </div>
                    <p className="text-[11px] text-slate-500">
                      Deja constancia de qué personas de la empresa colaboradora trabajaron y su especialidad.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleAddPersonaExterna(externaNombre)}
                    className="inline-flex items-center gap-1 rounded-lg bg-sky-600 px-3 py-1.5 text-xs font-bold text-white shadow-2xs hover:bg-sky-500 transition"
                  >
                    <span>+</span>
                    <span>Añadir persona que trabajó</span>
                  </button>
                </div>

                {personasExternas.length > 0 ? (
                  <div className="space-y-2">
                    {personasExternas.map((pe, idx) => (
                      <div
                        key={idx}
                        className="grid grid-cols-1 gap-2 rounded-xl border border-sky-200 bg-sky-50/50 p-2.5 text-xs sm:grid-cols-12 items-center"
                      >
                        <div className="sm:col-span-3">
                          <label className="text-[10px] font-bold text-slate-600">Nombre completo</label>
                          <input
                            type="text"
                            className={`${inputCls} !text-xs !py-1 bg-white`}
                            placeholder="Ej: Carlos Muñoz"
                            value={pe.nombre}
                            onChange={(e) => handleUpdatePersonaExterna(idx, { nombre: e.target.value })}
                            required
                          />
                        </div>
                        <div className="sm:col-span-3">
                          <label className="text-[10px] font-bold text-slate-600">Rol / Especialidad</label>
                          <input
                            type="text"
                            className={`${inputCls} !text-xs !py-1 bg-white`}
                            placeholder="Ej: Fotógrafo & Drone"
                            value={pe.rolOParte}
                            onChange={(e) => handleUpdatePersonaExterna(idx, { rolOParte: e.target.value })}
                            required
                          />
                        </div>
                        <div className="sm:col-span-3">
                          <label className="text-[10px] font-bold text-slate-600">Empresa de procedencia</label>
                          <input
                            type="text"
                            className={`${inputCls} !text-xs !py-1 bg-white`}
                            placeholder={externaNombre || 'Nombre de la empresa'}
                            value={pe.empresa ?? ''}
                            onChange={(e) => handleUpdatePersonaExterna(idx, { empresa: e.target.value })}
                          />
                        </div>
                        <div className="sm:col-span-2">
                          <label className="text-[10px] font-bold text-slate-600">Contacto / Teléfono</label>
                          <input
                            type="text"
                            className={`${inputCls} !text-xs !py-1 bg-white`}
                            placeholder="+56 9 ... / email"
                            value={pe.contacto ?? ''}
                            onChange={(e) => handleUpdatePersonaExterna(idx, { contacto: e.target.value })}
                          />
                        </div>
                        <div className="sm:col-span-1 flex justify-end items-center pt-2 sm:pt-4">
                          <button
                            type="button"
                            onClick={() => handleRemovePersonaExterna(idx)}
                            className="rounded p-1 text-rose-500 hover:bg-rose-50 hover:text-rose-700"
                            title="Quitar persona"
                          >
                            🗑️
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                ) : (
                  <div className="rounded-xl border border-dashed border-sky-300 bg-sky-50/40 p-3 text-center text-xs text-slate-600">
                    No has registrado personas de {externaNombre.trim() || 'la empresa externa'}.{' '}
                    <button
                      type="button"
                      onClick={() => handleAddPersonaExterna(externaNombre)}
                      className="font-bold text-sky-700 hover:underline"
                    >
                      Haz clic en + Añadir persona que trabajó para dejar constancia.
                    </button>
                  </div>
                )}
              </div>
            </div>
          )}
        </div>

        {/* =====================================================================
            SECCIÓN 5: DOMINIO Y PLAN DE MANTENCIÓN WEB
           ===================================================================== */}
        <div className="grid gap-3 sm:grid-cols-4">
          <Field label="URL / Dominio (si aplica)">
            <input
              className={cx(inputCls, 'font-mono text-xs')}
              value={urlDominio}
              onChange={(e) => setUrlDominio(e.target.value)}
              placeholder="https://www.empresa.cl"
            />
          </Field>
          <Field label="Stack Tecnológico">
            <input
              className={inputCls}
              value={stackTecnologico}
              onChange={(e) => setStackTecnologico(e.target.value)}
              placeholder="React, Next.js, Node, PostgreSQL..."
            />
          </Field>
          <Field label="Hosting y Proveedor">
            <input
              className={inputCls}
              value={hostingProveedor}
              onChange={(e) => setHostingProveedor(e.target.value)}
              placeholder="VPS Cloud PCG / AWS / NIC.cl"
            />
          </Field>
          <Field label="Vencimiento Hosting / Dominio">
            <input
              type="date"
              className={inputCls}
              value={vencimientoDominioHosting}
              onChange={(e) => setVencimientoDominioHosting(e.target.value)}
            />
          </Field>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-slate-50 p-4 space-y-3.5">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200/80 pb-2.5">
            <span className="text-xs font-black uppercase tracking-wider text-slate-800">
              💼 Modalidad de Venta y Mantención
            </span>
            <div className="flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white p-0.5 text-xs">
              <button
                type="button"
                onClick={() => {
                  setIncluyeMantencionWeb(false)
                  setPlanMantencion('SIN_MENSUALIDAD')
                  setValorMantencion(0)
                }}
                className={cx(
                  'rounded-md px-2.5 py-1 font-bold transition',
                  planMantencion === 'SIN_MENSUALIDAD' || !incluyeMantencionWeb
                    ? 'bg-slate-900 text-white shadow-xs'
                    : 'text-slate-600 hover:text-slate-900',
                )}
              >
                📦 Solo Venta (Sin mensualidad)
              </button>
              <button
                type="button"
                onClick={() => {
                  setIncluyeMantencionWeb(true)
                  if (planMantencion === 'SIN_MENSUALIDAD') setPlanMantencion('MENSUAL')
                  if (!valorMantencion) setValorMantencion(35000)
                }}
                className={cx(
                  'rounded-md px-2.5 py-1 font-bold transition',
                  incluyeMantencionWeb && planMantencion !== 'SIN_MENSUALIDAD'
                    ? 'bg-emerald-600 text-white shadow-xs'
                    : 'text-slate-600 hover:text-slate-900',
                )}
              >
                🔧 Con Plan de Mantención Web
              </button>
            </div>
          </div>

          <label className="flex cursor-pointer items-center gap-2 text-xs font-extrabold text-slate-800">
            <input
              type="checkbox"
              checked={incluyeMantencionWeb && planMantencion !== 'SIN_MENSUALIDAD'}
              onChange={(e) => {
                const nextVal = e.target.checked
                setIncluyeMantencionWeb(nextVal)
                if (!nextVal) {
                  setPlanMantencion('SIN_MENSUALIDAD')
                  setValorMantencion(0)
                } else {
                  setPlanMantencion('MENSUAL')
                  if (!valorMantencion) setValorMantencion(35000)
                }
              }}
              className="h-4 w-4 rounded accent-emerald-600"
            />
            <span>🔧 Este cliente tiene contratado Plan de Mantención Web / Soporte con PCG SPA</span>
          </label>

          <div className="grid gap-3 sm:grid-cols-3">
            <Field label="Periodicidad">
              <select
                className={inputCls}
                value={planMantencion}
                onChange={(e) => {
                  const val = e.target.value as 'SIN_MENSUALIDAD' | 'MENSUAL' | 'TRIMESTRAL' | 'SEMESTRAL' | 'ANUAL'
                  setPlanMantencion(val)
                  if (val === 'SIN_MENSUALIDAD') {
                    setIncluyeMantencionWeb(false)
                    setValorMantencion(0)
                  } else {
                    setIncluyeMantencionWeb(true)
                    if (valorMantencion === 0) setValorMantencion(35000)
                  }
                }}
              >
                <option value="SIN_MENSUALIDAD">📦 Solo venta del sistema (Sin mensualidad)</option>
                <option value="MENSUAL">Mensual</option>
                <option value="TRIMESTRAL">Trimestral</option>
                <option value="SEMESTRAL">Semestral</option>
                <option value="ANUAL">Anual</option>
              </select>
            </Field>

            {planMantencion === 'SIN_MENSUALIDAD' || !incluyeMantencionWeb ? (
              <div className="sm:col-span-2 flex items-center gap-2.5 rounded-xl border border-sky-200 bg-sky-50/90 px-3.5 py-2 text-xs text-sky-900">
                <span className="text-xl">📦</span>
                <div>
                  <div className="font-extrabold text-sky-950">Modalidad: Solo Venta del Sistema / Software</div>
                  <div className="text-[11px] text-sky-800">
                    Cobro único por desarrollo, entrega o licencia. No genera facturación recurrente mensual ni alertas de mantención periódica.
                  </div>
                </div>
              </div>
            ) : (
              <>
                <Field label="Monto Mantención ($ CLP)">
                  <input
                    type="number"
                    min={0}
                    className={cx(inputCls, 'font-extrabold text-emerald-900')}
                    value={valorMantencion}
                    onChange={(e) => setValorMantencion(Number(e.target.value))}
                  />
                </Field>

                <Field label="Día de Cobro Mensual (1 al 31)">
                  <div className="space-y-1.5">
                    <input
                      type="number"
                      min={1}
                      max={31}
                      required={incluyeMantencionWeb}
                      className={cx(inputCls, 'font-bold text-indigo-900 border-indigo-200 focus:border-indigo-500')}
                      value={diaCobroMensual}
                      onChange={(e) => setDiaCobroMensual(Math.min(31, Math.max(1, Number(e.target.value) || 1)))}
                      placeholder="Ej: 15"
                    />
                    <div className="flex flex-wrap items-center gap-1">
                      <span className="text-[10px] font-bold text-slate-500">Atajos:</span>
                      {[1, 5, 10, 15, 20, 25, 30].map((d) => (
                        <button
                          key={d}
                          type="button"
                          onClick={() => setDiaCobroMensual(d)}
                          className={cx(
                            'rounded px-1.5 py-0.5 text-[10px] font-black transition cursor-pointer',
                            diaCobroMensual === d
                              ? 'bg-indigo-600 text-white shadow-2xs'
                              : 'bg-indigo-50 text-indigo-700 hover:bg-indigo-100 border border-indigo-200',
                          )}
                        >
                          Día {d}
                        </button>
                      ))}
                    </div>
                  </div>
                </Field>

                <Field label="Próxima Mantención">
                  <input
                    type="date"
                    className={inputCls}
                    value={proximaMantencionWeb}
                    onChange={(e) => setProximaMantencionWeb(e.target.value)}
                  />
                </Field>
              </>
            )}
          </div>

          {/* Selector de Estado de Cobro de la Mensualidad */}
          {incluyeMantencionWeb && planMantencion !== 'SIN_MENSUALIDAD' && (
            <div className="rounded-xl border border-sky-200 bg-white p-3 shadow-2xs space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs font-black uppercase tracking-wider text-slate-800 flex items-center gap-1.5">
                  <span>💵</span> Estado del Cobro de Mensualidad
                </span>
                <span className="text-[11px] font-semibold text-slate-500">
                  Cobro pactado los días <strong className="text-indigo-700 font-extrabold">{diaCobroMensual}</strong> de cada mes
                </span>
              </div>

              <div className="grid gap-2 sm:grid-cols-2">
                <button
                  type="button"
                  onClick={() => setDebeMensualidad(false)}
                  className={cx(
                    'flex items-center gap-2.5 rounded-xl border p-2.5 text-left text-xs font-bold transition cursor-pointer',
                    !debeMensualidad
                      ? 'border-emerald-500 bg-emerald-50 text-emerald-950 ring-2 ring-emerald-400/40 shadow-xs'
                      : 'border-slate-200 bg-slate-50/60 text-slate-600 hover:bg-slate-100',
                  )}
                >
                  <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-emerald-600 text-white font-black text-sm">
                    ✓
                  </span>
                  <div>
                    <div className="font-black text-emerald-900">Al día (Sin deuda de mensualidad)</div>
                    <div className="text-[10px] text-emerald-700 font-medium">
                      El cliente no adeuda la mantención de este periodo.
                    </div>
                  </div>
                </button>

                <button
                  type="button"
                  onClick={() => setDebeMensualidad(true)}
                  className={cx(
                    'flex items-center gap-2.5 rounded-xl border p-2.5 text-left text-xs font-bold transition cursor-pointer',
                    debeMensualidad
                      ? 'border-rose-500 bg-rose-50 text-rose-950 ring-2 ring-rose-400/40 shadow-xs'
                      : 'border-slate-200 bg-slate-50/60 text-slate-600 hover:bg-slate-100',
                  )}
                >
                  <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-rose-600 text-white font-black text-sm">
                    ⚠️
                  </span>
                  <div>
                    <div className="font-black text-rose-900">Debe la mensualidad (Pasar a cosas que me deben)</div>
                    <div className="text-[10px] text-rose-700 font-medium">
                      Genera cobro por {fmtCLP(valorMantencion || 30000)} en &quot;Finanzas &gt; Me deben (Por Cobrar)&quot;.
                    </div>
                  </div>
                </button>
              </div>
            </div>
          )}
        </div>

        {/* 💼 COMISIÓN POR VENTA Y DESARROLLO DEL PROYECTO */}
        <div className="rounded-2xl border border-emerald-200 bg-gradient-to-br from-emerald-50/70 via-white to-sky-50/40 p-4 space-y-3.5 shadow-2xs">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-emerald-200/80 pb-2.5">
            <div className="flex items-center gap-2">
              <span className="text-base">💼</span>
              <span className="text-xs font-black uppercase tracking-wider text-emerald-950">
                Comisión por Venta / Desarrollo de Software y Web
              </span>
            </div>
            <div className="flex items-center gap-1.5 rounded-lg border border-emerald-200 bg-white p-0.5 text-xs">
              <button
                type="button"
                onClick={() => setComisionModo('PORCENTAJE')}
                className={cx(
                  'rounded-md px-2.5 py-1 font-bold transition',
                  comisionModo === 'PORCENTAJE'
                    ? 'bg-emerald-600 text-white shadow-xs'
                    : 'text-slate-600 hover:text-slate-900',
                )}
              >
                % Porcentaje
              </button>
              <button
                type="button"
                onClick={() => setComisionModo('MONTO_FIJO')}
                className={cx(
                  'rounded-md px-2.5 py-1 font-bold transition',
                  comisionModo === 'MONTO_FIJO'
                    ? 'bg-emerald-600 text-white shadow-xs'
                    : 'text-slate-600 hover:text-slate-900',
                )}
              >
                $ Monto Fijo ($ CLP)
              </button>
            </div>
          </div>

          <div className="grid gap-3 sm:grid-cols-3">
            <Field label="Colaborador / Técnico Beneficiario">
              <select
                className={inputCls}
                value={comisionTecnicoId ?? ''}
                onChange={(e) => setComisionTecnicoId(e.target.value ? Number(e.target.value) : undefined)}
              >
                <option value="">-- Sin comisión asignada --</option>
                {staff.map((u) => (
                  <option key={u.id} value={u.id}>
                    👨‍🔧 {u.nombre} ({u.rolEtiqueta || 'Colaborador'})
                  </option>
                ))}
              </select>
            </Field>

            {comisionModo === 'PORCENTAJE' ? (
              <Field label="% Porcentaje de Comisión">
                <div className="flex items-center gap-2">
                  <input
                    type="number"
                    min={0}
                    max={100}
                    className={inputCls}
                    value={comisionPorcentaje}
                    onChange={(e) => setComisionPorcentaje(Number(e.target.value))}
                    placeholder="Ej: 30"
                  />
                  <span className="font-extrabold text-sm text-slate-600">%</span>
                </div>
              </Field>
            ) : (
              <Field label="Monto Fijo Directo ($ CLP)">
                <input
                  type="number"
                  min={0}
                  step={5000}
                  className={inputCls}
                  value={comisionMontoFijo}
                  onChange={(e) => setComisionMontoFijo(Number(e.target.value))}
                  placeholder="Ej: 300000"
                />
              </Field>
            )}

            <div className="flex flex-col justify-end">
              <div className="rounded-xl border border-emerald-300 bg-white p-2.5 text-center shadow-2xs">
                <div className="text-[10px] font-extrabold uppercase text-slate-500 tracking-wider">
                  Monto Estimado Comisión
                </div>
                <div className="font-mono text-base font-black text-emerald-700">
                  {fmtCLP(
                    comisionModo === 'PORCENTAJE'
                      ? Math.round((Number(valorProyecto) || 0) * (Number(comisionPorcentaje) || 0) / 100)
                      : Number(comisionMontoFijo) || 0,
                  )}
                </div>
              </div>
            </div>
          </div>

          <div className="rounded-xl border border-emerald-200/80 bg-white/90 p-3 text-xs flex items-start gap-2.5 text-slate-700">
            <span className="text-base mt-0.5">ℹ️</span>
            <div>
              <div className="font-extrabold text-emerald-950">
                Condición de Pago en Finanzas:
              </div>
              <div className="text-[11px] text-slate-600 mt-0.5">
                {estadoCobro === 'PAGADO' || (Number(montoCobrado) >= Number(valorProyecto) && Number(valorProyecto) > 0) ? (
                  <span className="text-emerald-700 font-bold">
                    ✅ <strong>Habilitada para liquidar:</strong> El cliente ya completó el pago del proyecto ({fmtCLP(Number(valorProyecto))}). Ya está disponible para liquidar y asentar en el Libro de Caja.
                  </span>
                ) : (
                  <span className="text-amber-800 font-medium">
                    ⏳ <strong>En espera del pago del cliente:</strong> Actualmente cobrado {fmtCLP(Number(montoCobrado) || 0)} de {fmtCLP(Number(valorProyecto) || 0)}. La comisión se desbloqueará automáticamente para liquidar al colaborador cuando el cliente complete el pago total.
                  </span>
                )}
              </div>
            </div>
          </div>
        </div>

        <Field label="Notas internas u observaciones del proyecto">
          <input
            className={inputCls}
            value={notas}
            onChange={(e) => setNotas(e.target.value)}
            placeholder="Ej: Cliente solicitó soporte prioritario y reunión de avance cada 15 días"
          />
        </Field>

        <label className="flex cursor-pointer items-center gap-2 rounded-xl border border-slate-200 bg-slate-50 p-3 text-xs font-bold text-slate-800">
          <input
            type="checkbox"
            checked={registrarEnFinanzas}
            onChange={(e) => setRegistrarEnFinanzas(e.target.checked)}
            className="h-4 w-4 rounded accent-emerald-600"
          />
          <span>
            💰 {isEdit ? 'Sincronizar y actualizar automáticamente este cobro en Finanzas / Libro de Caja' : 'Registrar automáticamente este cobro en Finanzas / Libro de Caja'} (+{fmtCLP(estadoCobro === 'PAGADO' ? valorProyecto : (montoCobrado || valorProyecto))})
          </span>
        </label>

        <div className="flex justify-end gap-2 pt-2">
          <Btn type="button" variant="secondary" onClick={onClose}>
            Cancelar
          </Btn>
          <Btn type="submit" variant="primary">
            {isEdit ? 'Guardar Cambios del Proyecto' : 'Registrar Proyecto Vendido'}
          </Btn>
        </div>
      </form>
    </Modal>
  )
}

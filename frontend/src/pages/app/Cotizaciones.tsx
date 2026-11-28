import { useEffect, useMemo, useState } from 'react'
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { useStore } from '@/lib/store'
import { useScope } from '@/lib/scope'
import {
  aceptarCotizacion,
  buildDobleCotizacionEmailBody,
  emitirCotizacion,
  enviarCotizacion,
  resolverORegistrarCliente,
} from '@/lib/actions'
import type { DatosClienteForm } from '@/lib/actions'
import { downloadCotizacionXlsx } from '@/lib/xlsx'
import { exportElementToPdf } from '@/lib/pdf'
import type { Cotizacion, ItemCot, Prioridad, Servicio } from '@/lib/types'
import { addDays, calcCot, fmtCLP, fmtFecha, reglaDescuento, today } from '@/lib/util'
import { cotTone } from '@/lib/tones'
import OTSchedulerCalendar from '@/components/OTSchedulerCalendar'
import type { OTScheduleValue } from '@/components/OTSchedulerCalendar'
import SelectorCarteraCliente from '@/components/SelectorCarteraCliente'
import { Badge, Btn, Empty, Field, Modal, PageHeader, Table, inputCls, td } from '@/components/kit'

const normText = (s: string) =>
  s
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim()

const matchSimilar = (texto: string, busqueda: string) => {
  const q = normText(busqueda)
  if (!q) return true
  const hay = normText(texto)
  if (hay.includes(q)) return true
  const tokens = q.split(/\s+/).filter(Boolean)
  return tokens.length > 0 && tokens.every((t) => hay.includes(t))
}

export function CotizacionesPage() {
  const { db, user, mutate } = useStore()
  const sc = useScope()
  const nav = useNavigate()
  const [params, setParams] = useSearchParams()
  const openNew = params.get('nuevo') === '1'
  const ticketId = params.get('ticketId') ? Number(params.get('ticketId')) : undefined
  const clienteIdParam = params.get('clienteId') ? Number(params.get('clienteId')) : undefined
  const canCreate = user!.rol === 'ADMIN' || user!.rol === 'DOC_PROCESS'

  return (
    <>
      <PageHeader
        title="Cotizaciones"
        subtitle="Plantillas Excel PCG SPA, validación de Cartera de Clientes (auto-registro en BD), descuento a criterio y calendario OT"
        actions={
          <div className="flex flex-wrap items-center gap-2">
            {canCreate && (
              <Link
                to="/app/empresas"
                className="rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-extrabold text-slate-700 shadow-2xs transition hover:border-emerald-300 hover:text-emerald-700"
              >
                📂 Ver Cartera de Clientes ({db.usuarios.filter((u) => u.rol === 'CLIENTE_EMPRESA' || u.rol === 'CLIENTE_PERSONA').length})
              </Link>
            )}
            {canCreate && <Btn onClick={() => setParams({ nuevo: '1' })}>+ Nueva cotización (Plantilla Excel)</Btn>}
          </div>
        }
      />

      {sc.cotizaciones.length === 0 ? (
        <Empty>No hay cotizaciones registradas.</Empty>
      ) : (
        <Table head={['Nro. Cotización', 'Cliente / Cartera & Correo', 'Parque', 'Subtotal Normal', 'Ahorro / Dcto.', 'Total Final', 'Estado', 'Planificación OT', '']}>
          {[...sc.cotizaciones].reverse().map((c) => {
            const emp = db.empresas.find((e) => e.id === c.empresaId)
            const cli = db.usuarios.find((u) => u.id === c.usuarioId)
            const tec = db.usuarios.find((u) => u.id === c.planTecnicoId)
            return (
              <tr key={c.id} className="hover:bg-slate-50">
                <td className={`${td} font-semibold`}>
                  <Link to={`/app/cotizaciones/${c.id}`} className="text-emerald-700 hover:underline">{c.numero}</Link>
                  {c.motivoDescuento && <div className="text-[11px] font-normal text-amber-700">★ {c.motivoDescuento}</div>}
                </td>
                <td className={td}>
                  <div className="font-semibold text-slate-900">{emp?.razonSocial ?? cli?.nombre}</div>
                  <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-slate-500">
                    <span>✉ {c.emailDestino ?? cli?.email ?? '—'}</span>
                    {(emp?.rut ?? cli?.rut) && <span className="text-slate-400">· RUT {emp?.rut ?? cli?.rut}</span>}
                  </div>
                </td>
                <td className={td}>{c.cantEquipos} eq.</td>
                <td className={`${td} text-slate-500 line-through`}>{fmtCLP(c.subtotalNormal)}</td>
                <td className={`${td} font-medium text-emerald-700`}>-{fmtCLP(c.descuentoMonto)}</td>
                <td className={`${td} font-semibold text-slate-900`}>{fmtCLP(c.total)}</td>
                <td className={td}><Badge tone={cotTone[c.estado]}>{c.estado}</Badge></td>
                <td className={`${td} text-xs text-slate-600`}>
                  {c.planInicio ? (
                    <div>
                      <div>{fmtFecha(c.planInicio)} → {fmtFecha(c.planFin)}</div>
                      <div className="text-slate-400">{tec?.nombre ?? 'Sin técnico'}</div>
                    </div>
                  ) : (
                    <span className="text-slate-400">Por agendar</span>
                  )}
                </td>
                <td className={`${td} text-right`}>
                  <Link to={`/app/cotizaciones/${c.id}`} className="text-xs font-medium text-pcg-green hover:underline">Abrir / Planificar →</Link>
                </td>
              </tr>
            )
          })}
        </Table>
      )}

      {openNew && canCreate && (
        <NuevaCotModal
          ticketId={ticketId}
          initialClienteId={clienteIdParam}
          onClose={() => setParams({}, { replace: true })}
          onCreate={(payload) => {
            let cid = 0
            mutate((d) => {
              const res = resolverORegistrarCliente(d, payload.clienteForm)
              const c = emitirCotizacion(d, {
                ...payload,
                usuarioId: res.usuarioId,
                empresaId: res.empresaId,
                emailDestino: res.email,
                emitidaPor: user!.id,
              })
              cid = c.id
            })
            setParams({}, { replace: true })
            nav(`/app/cotizaciones/${cid}`)
          }}
        />
      )}
    </>
  )
}

function NuevaCotModal({
  ticketId,
  initialClienteId,
  onClose,
  onCreate,
}: {
  ticketId?: number
  initialClienteId?: number
  onClose: () => void
  onCreate: (d: {
    ticketId?: number
    clienteForm: DatosClienteForm
    enviarAlCrear?: boolean
    paqueteId?: number
    modo: Cotizacion['modo']
    descuentoCriterioPct?: number
    descuentoCriterioMonto?: number
    motivoDescuento?: string
    planInicio?: string
    planFin?: string
    planTecnicoId?: number
    crearOtInmediata?: boolean
    items: ItemCot[]
    cantEquipos: number
  }) => void
}) {
  const { db, user } = useStore()
  const tck = db.tickets.find((t) => t.id === ticketId)
  const clientes = db.usuarios.filter((u) => u.rol === 'CLIENTE_EMPRESA' || u.rol === 'CLIENTE_PERSONA')
  const defaultUid = initialClienteId ?? tck?.usuarioId ?? clientes[0]?.id ?? 5
  const defaultCli = clientes.find((c) => c.id === defaultUid) ?? clientes[0]
  const defaultEmp = db.empresas.find((e) => e.id === defaultCli?.empresaId)

  const [clienteForm, setClienteForm] = useState<DatosClienteForm>(() => ({
    modo: 'CARTERA',
    usuarioId: defaultCli?.id,
    tipoCliente: defaultCli?.rol === 'CLIENTE_PERSONA' ? 'PERSONA' : 'EMPRESA',
    razonSocial: defaultEmp?.razonSocial ?? defaultCli?.nombre ?? '',
    rut: defaultEmp?.rut ?? defaultCli?.rut ?? '',
    giro: defaultEmp?.giro ?? (defaultEmp ? 'Servicios TI / General' : 'Particular'),
    ciudad: defaultEmp?.ciudad ?? defaultCli?.ciudad ?? 'Santiago',
    direccion: defaultEmp?.direccion ?? defaultCli?.direccion ?? '',
    nombreContacto: defaultCli?.nombre ?? '',
    email: defaultCli?.email ?? '',
    telefono: defaultCli?.telefono ?? '+56 9 3029 0082',
    inscribirAlertas: true,
  }))

  const [enviarAlCrear, setEnviarAlCrear] = useState<boolean>(true)
  const [cant, setCant] = useState(tck?.cantEquipos ?? 1)
  const [paqueteId, setPaqueteId] = useState<number>(0)
  const [modo, setModo] = useState<Cotizacion['modo']>(
    defaultCli?.rol === 'CLIENTE_PERSONA' ? 'CRITERIO' : 'CONVENIO',
  )

  // Buscador rápido del catálogo de servicios
  const [busquedaServicio, setBusquedaServicio] = useState('')
  const [categoriaServicio, setCategoriaServicio] = useState<
    | 'TODOS'
    | 'MANTENCION'
    | 'HARDWARE'
    | 'SOFTWARE'
    | 'REPARACION'
    | 'CONSOLAS'
    | 'IMPRESORAS'
    | 'B2B_REDES'
    | 'DIAG_TRASLADO'
    | 'WEB_DISENO'
  >('TODOS')
  const [catalogoAbierto, setCatalogoAbierto] = useState(true)

  // Descuento a criterio (manual)
  const [dctoPct, setDctoPct] = useState<number>(0)
  const [dctoMonto, setDctoMonto] = useState<number>(0)
  const [motivo, setMotivo] = useState<string>('')

  // Regla de duración de OT: Particular con 1 equipo = 1 solo día obligatorio; Empresa o >= 2 equipos = rango de varios días
  const esEmpresaModal = clienteForm.tipoCliente === 'EMPRESA'
  const esMasDeUnEquipoModal = cant >= 2
  const permiteRangoDias = esEmpresaModal || esMasDeUnEquipoModal


  // Inicializar limpio con 0 ítems para que el usuario los agregue uno a uno
  const [items, setItems] = useState<ItemCot[]>([])

  // Planificación de OT en calendario
  const javierTec = db.usuarios.find((u) => u.nombre.toLowerCase().includes('javier'))
  const defaultTecnico = javierTec?.id ?? db.usuarios.find((u) => (u.rol === 'WORKER' || u.rol === 'ADMIN') && u.activo)?.id ?? 1
  const [mostrarCalendario, setMostrarCalendario] = useState(true)
  const [crearOtInmediata, setCrearOtInmediata] = useState(false)
  const defaultInicio = addDays(today(), 1)
  const [plan, setPlan] = useState<OTScheduleValue>(() => ({
    inicio: defaultInicio,
    fin: permiteRangoDias ? addDays(today(), 4) : defaultInicio,
    tecnicoId: defaultTecnico,
  }))

  // Si los servicios incluyen diseño, branding o audiovisual (logos, tarjetas, fotos, videos), asignar preferentemente a Javier Vergara
  useEffect(() => {
    const tieneDiseno = items.some((it) => /DIS-|AV-|logo|tarjeta|branding|foto|video/i.test((it.servicioCodigo ?? '') + ' ' + (it.descripcion ?? '')))
    if (tieneDiseno && javierTec && plan.tecnicoId !== javierTec.id) {
      setPlan((prev) => ({ ...prev, tecnicoId: javierTec.id }))
    }
  }, [items, javierTec])

  useEffect(() => {
    if (!permiteRangoDias && plan.fin !== plan.inicio) {
      setPlan((prev) => ({ ...prev, fin: prev.inicio }))
    }
  }, [permiteRangoDias, plan.inicio, plan.fin])

  const buildFromPack = (pid: number, n: number): ItemCot[] => {
    const p = db.paquetes.find((x) => x.id === pid)
    if (!p) return []
    const isPersona = clienteForm.tipoCliente === 'PERSONA'
    return p.servicioIds.map((sid) => {
      const s = db.servicios.find((x) => x.id === sid)!
      const baseNormal = isPersona ? (s.tarifaCliente ?? s.normal) : (s.tarifaEmpresa ?? s.normal)
      return {
        servicioId: s.id,
        descripcion: `${s.nombre}\n(${s.descripcion})`,
        cantidad: n,
        normal: baseNormal,
        convenio: isPersona ? baseNormal : s.convenio,
      }
    })
  }


  const applyPack = (pid: number, n: number) => {
    setPaqueteId(pid)
    if (!pid || pid === 0) {
      setItems([])
    } else {
      setItems(buildFromPack(pid, n))
    }
  }

  const updateCant = (n: number) => {
    const val = Math.max(1, n)
    setCant(val)
    setItems((prev) => prev.map((it) => ({ ...it, cantidad: val })))
  }

  const sincronizarPreciosPorTipo = (tipo: 'EMPRESA' | 'PERSONA') => {
    const isPersona = tipo === 'PERSONA'
    if (isPersona) {
      setModo('CRITERIO')
    } else if (modo === 'CRITERIO' && clienteForm.tipoCliente === 'PERSONA') {
      setModo('CONVENIO')
    }
    setItems((prev) =>
      prev.map((it) => {
        if (!it.servicioId) return it
        const s = db.servicios.find((x) => x.id === it.servicioId)
        if (!s) return it
        if (isPersona) {
          const pCli = s.tarifaCliente ?? s.normal
          return { ...it, normal: pCli, convenio: pCli }
        }
        return {
          ...it,
          normal: s.tarifaEmpresa ?? s.normal,
          convenio: s.convenio,
        }
      }),
    )
  }

  const handleClienteChange = (next: DatosClienteForm) => {
    const prevTipo = clienteForm.tipoCliente
    setClienteForm(next)
    if (next.tipoCliente !== prevTipo) {
      sincronizarPreciosPorTipo(next.tipoCliente)
    }
  }

  const serviciosFiltrados = useMemo(() => {
    return db.servicios.filter((s) => {
      if (s.activo === false) return false
      const cat = s.categoria ?? ''
      if (categoriaServicio === 'MANTENCION') {
        if (cat !== 'Mantenimiento y Optimización' && !s.codigo.startsWith('MANT-')) return false
      } else if (categoriaServicio === 'HARDWARE') {
        if (cat !== 'Armado y Hardware' && !s.codigo.startsWith('HW-')) return false
      } else if (categoriaServicio === 'SOFTWARE') {
        if (
          cat !== 'Software y Sistemas' &&
          !s.codigo.startsWith('SO-') &&
          !s.codigo.startsWith('SW-') &&
          !s.codigo.startsWith('AVAST-')
        )
          return false
      } else if (categoriaServicio === 'REPARACION') {
        if (cat !== 'Reparaciones Avanzadas' && !s.codigo.startsWith('REP-')) return false
      } else if (categoriaServicio === 'CONSOLAS') {
        if (cat !== 'Consolas y Periféricos' && !s.codigo.startsWith('CON-')) return false
      } else if (categoriaServicio === 'IMPRESORAS') {
        if (cat !== 'Impresoras' && !s.codigo.startsWith('IMP-')) return false
      } else if (categoriaServicio === 'B2B_REDES') {
        if (
          cat !== 'Servicios Corporativos (B2B) y Redes' &&
          cat !== 'Asesorías y Gestión Legal/Empresarial' &&
          !s.codigo.startsWith('B2B-') &&
          !s.codigo.startsWith('ASES-') &&
          s.codigo !== 'DASH-INV'
        )
          return false
      } else if (categoriaServicio === 'DIAG_TRASLADO') {
        if (cat !== 'Diagnósticos y Traslados' && !s.codigo.startsWith('DIAG-') && !s.codigo.startsWith('TRAS-'))
          return false
      } else if (categoriaServicio === 'WEB_DISENO') {
        if (
          cat !== 'Diseño, Web y Software' &&
          cat !== 'Diseño, Audiovisual y Redes Sociales' &&
          !s.codigo.startsWith('DIS-') &&
          !s.codigo.startsWith('AV-') &&
          !s.codigo.startsWith('WEB-') &&
          !s.codigo.startsWith('SOFT-')
        )
          return false
      }
      if (!busquedaServicio.trim()) return true
      return matchSimilar(`${s.codigo} ${cat} ${s.nombre} ${s.descripcion}`, busquedaServicio)
    })
  }, [db.servicios, categoriaServicio, busquedaServicio])

  const agregarServicioCatalogo = (s: Servicio) => {
    const isSingle =
      s.codigo.startsWith('DIS-') ||
      s.codigo.startsWith('WEB-') ||
      s.codigo.startsWith('SOFT-') ||
      s.codigo === 'B2B-CONTRATO' ||
      s.codigo === 'TRAS-URBANO' ||
      s.codigo === 'TRAS-FUERA'
    const isPersona = clienteForm.tipoCliente === 'PERSONA'
    const baseNormal = isPersona ? (s.tarifaCliente ?? s.normal) : (s.tarifaEmpresa ?? s.normal)
    setItems((prev) => [
      ...prev,
      {
        servicioId: s.id,
        descripcion: `${s.nombre}\n(${s.descripcion})`,
        cantidad: isSingle ? 1 : cant,
        normal: baseNormal,
        convenio: isPersona ? baseNormal : s.convenio,
      },
    ])
  }

  const totals = calcCot(db, items, cant, modo, { pct: dctoPct, monto: dctoMonto })
  const subtotalTrasPct = useMemo(() => {
    const volPct = reglaDescuento(db, cant)
    return items.reduce((acc, it) => {
      const baseItem =
        modo === 'CONVENIO'
          ? it.convenio * it.cantidad
          : modo === 'VOLUMEN'
            ? Math.round(it.normal * (1 - volPct / 100)) * it.cantidad
            : it.normal * it.cantidad
      const trasPct = dctoPct ? Math.round(baseItem * (1 - Math.min(100, Math.max(0, dctoPct)) / 100)) : baseItem
      return acc + trasPct
    }, 0)
  }, [db, items, cant, modo, dctoPct])
  const pct = totals.subtotalNormal > 0 ? ((totals.descuentoMonto / totals.subtotalNormal) * 100).toFixed(1) : '0'
  const costoInterno = items.reduce((s, i) => {
    const srv = db.servicios.find((x) => x.id === i.servicioId)
    return s + (srv?.costo ?? 0) * i.cantidad
  }, 0)

  return (
    <Modal open onClose={onClose} title="Generador de Cotización + Cartera de Clientes + Calendario OT" wide>
      <form
        className="space-y-4"
        onSubmit={(e) => {
          e.preventDefault()
          if (items.length === 0) {
            alert('Por favor agrega al menos un servicio o ítem a la cotización antes de generarla.')
            return
          }
          onCreate({
            ticketId,
            clienteForm,
            enviarAlCrear,
            paqueteId: paqueteId || undefined,
            modo,
            descuentoCriterioPct: dctoPct || undefined,
            descuentoCriterioMonto: dctoMonto || undefined,
            motivoDescuento: motivo.trim() || undefined,
            planInicio: plan.inicio,
            planFin: plan.fin,
            planTecnicoId: plan.tecnicoId,
            crearOtInmediata,
            items,
            cantEquipos: cant,
          })
        }}
      >
        {/* Selector de Cartera de Clientes + Validación y Auto-registro en BD */}
        <SelectorCarteraCliente
          value={clienteForm}
          onChange={handleClienteChange}
          showEmailToggle
          enviarAlCrear={enviarAlCrear}
          onToggleEnviar={setEnviarAlCrear}
        />

        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Plantilla / Hoja de Cotización_Formal_PCG_SPA.xlsx (Opcional)">
            <select className={inputCls} value={paqueteId} onChange={(e) => applyPack(Number(e.target.value), cant)}>
              <option value={0}>-- Sin plantilla (Agregar servicios uno a uno) --</option>
              {db.paquetes.map((p) => (
                <option key={p.id} value={p.id}>{p.nombre} ({p.sufijo})</option>
              ))}
            </select>
          </Field>
          <Field label="Parque objetivo (cantidad de equipos)">
            <input type="number" min={1} className={inputCls} value={cant} onChange={(e) => updateCant(Number(e.target.value))} />
          </Field>
        </div>

        {/* Selector de tarifa Empresa/Particular + modalidad + Descuento a criterio */}
        <div className="rounded-2xl border border-amber-200/90 bg-gradient-to-r from-amber-50/80 via-white to-emerald-50/60 p-4">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2 border-b border-amber-200/60 pb-2.5">
            <span className="text-xs font-bold text-slate-800">
              0. Tipo de tarifa según cliente:
            </span>
            <div className="flex gap-1.5 rounded-xl bg-white/90 p-1 ring-1 ring-amber-200/80">
              <button
                type="button"
                onClick={() => handleClienteChange({ ...clienteForm, tipoCliente: 'EMPRESA' })}
                className={`rounded-lg px-2.5 py-1 text-xs font-bold transition ${
                  clienteForm.tipoCliente === 'EMPRESA'
                    ? 'bg-violet-700 text-white shadow-2xs'
                    : 'text-slate-600 hover:bg-slate-100'
                }`}
              >
                🏢 Tarifa Empresa B2B
              </button>
              <button
                type="button"
                onClick={() => handleClienteChange({ ...clienteForm, tipoCliente: 'PERSONA' })}
                className={`rounded-lg px-2.5 py-1 text-xs font-bold transition ${
                  clienteForm.tipoCliente === 'PERSONA'
                    ? 'bg-sky-700 text-white shadow-2xs'
                    : 'text-slate-600 hover:bg-slate-100'
                }`}
              >
                👤 Tarifa Persona Particular
              </button>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-3 text-xs">
            <span className="font-bold text-slate-800">1. Modalidad base:</span>
            <label className="flex items-center gap-1.5 font-medium">
              <input type="radio" checked={modo === 'CONVENIO'} onChange={() => setModo('CONVENIO')} />
              Tarifa Convenio Corporativo (Excel)
            </label>
            <label className="flex items-center gap-1.5 font-medium">
              <input type="radio" checked={modo === 'VOLUMEN'} onChange={() => setModo('VOLUMEN')} />
              Regla automática por volumen ({reglaDescuento(db, cant)}%)
            </label>
            <label className="flex items-center gap-1.5 font-medium">
              <input type="radio" checked={modo === 'CRITERIO'} onChange={() => setModo('CRITERIO')} />
              Solo descuento manual a criterio (sobre Tarifa Normal)
            </label>
          </div>

          <div className="mt-3 border-t border-amber-200/60 pt-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs font-bold text-amber-950">
                ★ 2. Otorgar descuento a criterio (puedes combinar % y/o monto fijo en $ CLP):
              </span>
              <div className="flex flex-wrap gap-1">
                {[0, 5, 10, 15, 20, 25, 35, 50].map((p) => (
                  <button
                    key={p}
                    type="button"
                    onClick={() => setDctoPct(p)}
                    className={`rounded-lg px-2 py-0.5 text-xs font-semibold transition ${dctoPct === p
                        ? 'bg-amber-500 text-white shadow-2xs'
                        : 'bg-white text-slate-700 ring-1 ring-slate-200 hover:bg-amber-100'
                      }`}
                  >
                    {p === 0 ? 'Sin % extra' : `-${p}%`}
                  </button>
                ))}
              </div>
            </div>

            <div className="mt-2.5 grid gap-3 sm:grid-cols-3">
              <Field label="Descuento a criterio (%)">
                <input
                  type="number"
                  min={0}
                  max={100}
                  step="0.5"
                  className={inputCls}
                  value={dctoPct}
                  onChange={(e) => setDctoPct(Number(e.target.value))}
                />
              </Field>
              <Field label="Rebaja adicional en pesos ($ CLP)">
                <input
                  type="number"
                  min={0}
                  step={5000}
                  className={inputCls}
                  value={dctoMonto}
                  onChange={(e) => setDctoMonto(Number(e.target.value))}
                  placeholder="Ej: 45000"
                />
              </Field>
              <Field label="Motivo / Glosa del descuento (opcional)">
                <input
                  className={inputCls}
                  value={motivo}
                  onChange={(e) => setMotivo(e.target.value)}
                  placeholder="Ej: Atención comercial gerencia"
                />
              </Field>
            </div>
          </div>
        </div>

        {/* Buscador interactivo de servicios del catálogo + Tabla scrolleable de ítems */}
        <div className="space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <span className="text-xs font-bold text-slate-800">
                📋 Detalle de Servicios e Ítems ({items.length}):
              </span>
              {items.length > 0 && (
                <button
                  type="button"
                  onClick={() => {
                    setPaqueteId(0)
                    setItems([])
                  }}
                  className="rounded-lg border border-slate-200 bg-slate-50 px-2 py-0.5 text-[11px] font-semibold text-slate-600 hover:bg-slate-100 hover:text-slate-900 transition"
                  title="Limpiar todos los ítems para empezar de cero"
                >
                  🧹 Limpiar lista
                </button>
              )}
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => setCatalogoAbierto((v) => !v)}
                className="rounded-lg border border-emerald-200 bg-emerald-50 px-2.5 py-1 text-xs font-bold text-emerald-800 hover:bg-emerald-100 transition"
              >
                {catalogoAbierto ? '▲ Ocultar Catálogo PCG' : '+ Buscar en Catálogo PCG'}
              </button>
              <button
                type="button"
                onClick={() => {
                  const isPersona = clienteForm.tipoCliente === 'PERSONA'
                  setItems((prev) => [
                    ...prev,
                    {
                      descripcion: 'Repuesto o Servicio personalizado adicional',
                      cantidad: 1,
                      normal: isPersona ? 24990 : 39990,
                      convenio: 24990,
                    },
                  ])
                }}
                className="rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-xs font-semibold text-slate-700 hover:bg-slate-50 transition"
              >
                + Ítem libre
              </button>
            </div>
          </div>

          {/* Buscador del Catálogo PCG con lista limitada y scroll */}
          <div className="rounded-xl border border-slate-200/90 bg-slate-50/70 p-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-1">
                {(
                  [
                    ['TODOS', 'Todos'],
                    ['MANTENCION', '🛠️ Mantenciones'],
                    ['HARDWARE', '🖥️ Armado y HW'],
                    ['SOFTWARE', '💿 Software y SO'],
                    ['REPARACION', '🔬 Reparaciones'],
                    ['CONSOLAS', '🎮 Consolas / Perif.'],
                    ['IMPRESORAS', '🖨️ Impresoras'],
                    ['B2B_REDES', '🏢 B2B y Legal'],
                    ['DIAG_TRASLADO', '🩺 Diagnóstico / Traslado'],
                    ['WEB_DISENO', '🎨 Diseño, Redes & Video'],
                  ] as const
                ).map(([id, label]) => (
                  <button
                    key={id}
                    type="button"
                    onClick={() => {
                      setCategoriaServicio(id)
                      setCatalogoAbierto(true)
                    }}
                    className={`rounded-lg px-2 py-1 text-[11px] font-bold transition ${
                      categoriaServicio === id
                        ? 'bg-slate-900 text-white shadow-2xs'
                        : 'bg-white text-slate-600 ring-1 ring-slate-200 hover:bg-slate-100'
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>
              <span className="text-[11px] font-semibold text-slate-500">
                Tarifas activas:{' '}
                <strong className={clienteForm.tipoCliente === 'PERSONA' ? 'text-sky-700' : 'text-violet-700'}>
                  {clienteForm.tipoCliente === 'PERSONA' ? '👤 Particular' : '🏢 Empresa B2B'}
                </strong>{' '}
                · {serviciosFiltrados.length} servicio(s)
              </span>
            </div>

            <div className="relative mt-2">
              <span className="pointer-events-none absolute inset-y-0 left-3 flex items-center text-xs text-slate-400">
                🔎
              </span>
              <input
                type="text"
                className={`${inputCls} !py-1.5 !pl-8 !pr-20 !text-xs bg-white`}
                value={busquedaServicio}
                onFocus={() => setCatalogoAbierto(true)}
                onChange={(e) => {
                  setBusquedaServicio(e.target.value)
                  setCatalogoAbierto(true)
                }}
                placeholder="Buscar servicio o ítem por nombre o similares (ej: mantencion, windows, web, logo, software)..."
              />
              {busquedaServicio && (
                <button
                  type="button"
                  onClick={() => setBusquedaServicio('')}
                  className="absolute inset-y-1 right-1.5 rounded-md bg-slate-100 px-2 text-[11px] font-bold text-slate-600 hover:bg-slate-200"
                >
                  ✕ Limpiar
                </button>
              )}
            </div>

            {catalogoAbierto && (
              <div className="mt-2 max-h-40 space-y-1 overflow-y-auto pr-1">
                {serviciosFiltrados.length === 0 ? (
                  <div className="rounded-lg bg-white p-3 text-center text-xs text-slate-500">
                    No encontramos servicios similares a &ldquo;{busquedaServicio}&rdquo;. Usa{' '}
                    <strong>+ Ítem libre</strong> para agregar uno personalizado.
                  </div>
                ) : (
                  serviciosFiltrados.map((s) => {
                    const isPersona = clienteForm.tipoCliente === 'PERSONA'
                    const precioBase = isPersona ? (s.tarifaCliente ?? s.normal) : (s.tarifaEmpresa ?? s.normal)
                    return (
                      <div
                        key={s.id}
                        className="flex items-center justify-between gap-2 rounded-lg border border-slate-200/80 bg-white px-2.5 py-1.5 text-xs hover:border-emerald-300"
                      >
                        <div className="min-w-0 flex-1">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className="font-mono text-[10px] font-bold text-slate-400">{s.codigo}</span>
                            <span className="truncate font-bold text-slate-900">{s.nombre}</span>
                          </div>
                          <div className="truncate text-[11px] text-slate-500">{s.descripcion}</div>
                        </div>
                        <div className="flex shrink-0 items-center gap-2">
                          <div className="text-right">
                            {isPersona ? (
                              <span className="font-bold text-sky-700">👤 Particular: {fmtCLP(precioBase)}</span>
                            ) : (
                              <div className="leading-tight">
                                <div className="font-bold text-violet-800">🏢 Empresa: {fmtCLP(precioBase)}</div>
                                <div className="text-[10px] font-semibold text-emerald-700">
                                  Convenio: {s.convenio === 0 ? 'BONIFICADO' : fmtCLP(s.convenio)}
                                </div>
                              </div>
                            )}
                          </div>
                          <button
                            type="button"
                            onClick={() => agregarServicioCatalogo(s)}
                            className="rounded-lg bg-emerald-600 px-2.5 py-1 text-[11px] font-bold text-white shadow-2xs hover:bg-emerald-500"
                          >
                            + Agregar
                          </button>
                        </div>
                      </div>
                    )
                  })
                )}
              </div>
            )}
          </div>

          {/* Contenedor Scrolleable para los Ítems Agregados */}
          <div className="max-h-60 overflow-y-auto overflow-x-auto rounded-xl border border-slate-200">
            <table className="w-full text-left text-xs">
              <thead className="sticky top-0 z-10 bg-slate-900 text-white">
                <tr>
                  <th className="p-2.5">Servicio / Especificación</th>
                  <th className="p-2.5 w-16">Cant.</th>
                  <th className="p-2.5 w-24">Normal unit.</th>
                  <th className="p-2.5 w-24">Convenio unit.</th>
                  <th className="p-2.5 w-32 text-right">Final c/ Dcto</th>
                  <th className="p-2.5 w-10 text-center">✕</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {items.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="p-6 text-center bg-slate-50/50">
                      <div className="text-xl mb-1">📋</div>
                      <div className="font-bold text-slate-800 text-sm">Sin ítems agregados</div>
                      <div className="text-xs text-slate-500 mt-1 max-w-md mx-auto">
                        Busca arriba en el <strong>Catálogo PCG</strong> y presiona <strong>+ Agregar</strong> o haz clic en <strong>+ Ítem libre</strong>. Al agregar varios ítems podrás escrolear esta tabla.
                      </div>
                    </td>
                  </tr>
                ) : (
                  items.map((it, idx) => {
                    const volPct = reglaDescuento(db, cant)
                    const subNormalItem = it.normal * it.cantidad
                    const baseItem =
                      modo === 'CONVENIO'
                        ? it.convenio * it.cantidad
                        : modo === 'VOLUMEN'
                          ? Math.round(it.normal * (1 - volPct / 100)) * it.cantidad
                          : subNormalItem
                    const subTrasPct = dctoPct
                      ? Math.round(baseItem * (1 - Math.min(100, Math.max(0, dctoPct)) / 100))
                      : baseItem
                    const subFinalItem =
                      dctoMonto > 0 && subtotalTrasPct > 0
                        ? Math.max(0, Math.round(subTrasPct * (Math.max(0, subtotalTrasPct - dctoMonto) / subtotalTrasPct)))
                        : subTrasPct
                    const unitFinalItem = Math.round(subFinalItem / Math.max(1, it.cantidad))
                    const tieneAhorro = subFinalItem < subNormalItem

                    return (
                      <tr key={idx} className="bg-white hover:bg-slate-50/80">
                        <td className="p-2">
                          <textarea
                            className={`${inputCls} !text-xs`}
                            rows={2}
                            value={it.descripcion}
                            onChange={(e) => setItems(items.map((x, i) => (i === idx ? { ...x, descripcion: e.target.value } : x)))}
                          />
                        </td>
                        <td className="p-2">
                          <input
                            type="number"
                            min={1}
                            className={`${inputCls} !text-xs !py-1 !w-16`}
                            value={it.cantidad}
                            onChange={(e) => setItems(items.map((x, i) => (i === idx ? { ...x, cantidad: Math.max(1, Number(e.target.value)) } : x)))}
                          />
                        </td>
                        <td className="p-2">
                          <input
                            type="number"
                            className={`${inputCls} !text-xs`}
                            value={it.normal}
                            onChange={(e) => setItems(items.map((x, i) => (i === idx ? { ...x, normal: Number(e.target.value) } : x)))}
                          />
                        </td>
                        <td className="p-2">
                          <input
                            type="number"
                            className={`${inputCls} !text-xs`}
                            value={it.convenio}
                            onChange={(e) => setItems(items.map((x, i) => (i === idx ? { ...x, convenio: Number(e.target.value) } : x)))}
                          />
                        </td>
                        <td className="p-2 text-right">
                          {tieneAhorro && (
                            <div className="text-[10px] text-slate-400 line-through">{fmtCLP(subNormalItem)}</div>
                          )}
                          <div className={tieneAhorro ? 'font-extrabold text-emerald-700' : 'font-bold text-slate-900'}>
                            {subFinalItem === 0 && it.normal > 0 ? '$0 (BONIF.)' : fmtCLP(subFinalItem)}
                          </div>
                          <div className="text-[10px] text-slate-500">c/u: {fmtCLP(unitFinalItem)}</div>
                        </td>
                        <td className="p-2 text-center">
                          <button
                            type="button"
                            onClick={() => setItems(items.filter((_, i) => i !== idx))}
                            className="rounded p-1 text-rose-500 hover:bg-rose-50 hover:text-rose-700"
                            title="Eliminar este ítem"
                          >
                            ✕
                          </button>
                        </td>
                      </tr>
                    )
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>

        {/* Totales */}
        <div className="grid gap-3 rounded-2xl border border-emerald-200 bg-emerald-50/70 p-4 text-sm sm:grid-cols-3">
          <div>
            <div className="text-xs text-slate-500">Subtotal Tarifa Normal</div>
            <div className="font-medium text-slate-600 line-through">{fmtCLP(totals.subtotalNormal)}</div>
          </div>
          <div>
            <div className="text-xs text-slate-500">Ahorro Consolidado ({pct}%)</div>
            <div className="font-semibold text-emerald-700">-{fmtCLP(totals.descuentoMonto)}</div>
          </div>
          <div>
            <div className="text-xs text-slate-500">Total Final a Cobrar ({cant} eq.)</div>
            <div className="text-xl font-extrabold text-slate-900">{fmtCLP(totals.total)}</div>
          </div>
          {user!.rol === 'ADMIN' && costoInterno > 0 && (
            <div className="col-span-full border-t border-emerald-200/70 pt-2 text-xs text-slate-600">
              🔒 <b>Vista exclusiva CEO (oculta al cliente):</b> Costo interno licencias/insumos: {fmtCLP(costoInterno)} · Utilidad neta proyectada: <b>{fmtCLP(totals.total - costoInterno)}</b>
            </div>
          )}
        </div>

        {/* Calendario de planificación de tiempos y técnico */}
        <div className="space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <button
              type="button"
              onClick={() => setMostrarCalendario(!mostrarCalendario)}
              className="text-xs font-bold text-emerald-700 hover:underline"
            >
              {mostrarCalendario ? '▼ Ocultar calendario de planificación' : '▶ Mostrar calendario para seleccionar fecha de OT y asignar trabajador'}
            </button>
            <label className="flex items-center gap-2 text-xs font-semibold text-slate-700">
              <input
                type="checkbox"
                checked={crearOtInmediata}
                onChange={(e) => setCrearOtInmediata(e.target.checked)}
              />
              Crear y dejar agendada la OT inmediatamente al emitir
            </label>
          </div>

          {mostrarCalendario && (
            <OTSchedulerCalendar
              value={plan}
              onChange={setPlan}
              singleDayOnly={!permiteRangoDias}
            />
          )}
        </div>

        <div className="flex justify-end gap-2">
          <Btn type="button" variant="secondary" onClick={onClose}>Cancelar</Btn>
          <Btn type="submit">{crearOtInmediata ? 'Emitir cotización y agendar OT' : 'Emitir cotización'}</Btn>
        </div>
      </form>
    </Modal>
  )
}

export function CotizacionDetailPage() {
  const { id } = useParams()
  const { db, user, mutate } = useStore()
  const sc = useScope()
  const nav = useNavigate()

  const cot = sc.cotizaciones.find((c) => c.id === Number(id))
  const [dctoOpen, setDctoOpen] = useState(false)
  const [planOpen, setPlanOpen] = useState(false)
  const [emailModalOpen, setEmailModalOpen] = useState(false)
  const [toastMsg, setToastMsg] = useState<string | null>(null)
  const [downloadingPdf, setDownloadingPdf] = useState(false)

  if (!cot) return <Empty>Cotización no encontrada.</Empty>

  const emp = db.empresas.find((e) => e.id === cot.empresaId)
  const cli = db.usuarios.find((u) => u.id === cot.usuarioId)
  const esEmpresa = Boolean(cot.empresaId || emp || cli?.rol === 'CLIENTE_EMPRESA')
  const tecPlan = db.usuarios.find((u) => u.id === cot.planTecnicoId)
  const pct = cot.subtotalNormal > 0 ? ((cot.descuentoMonto / cot.subtotalNormal) * 100).toFixed(1) : '0'
  const canManage = user!.rol === 'ADMIN' || user!.rol === 'DOC_PROCESS'
  const correoDestino = cot.emailDestino || cli?.email || ''

  // Cantidad real de equipos en el parque y desglose financiero con IVA para empresas
  const cantParque = Math.max(
    cot.cantEquipos || 1,
    ...cot.items.map((it) => it.cantidad || 1),
  )
  const subtotalNeto = cot.total
  const ivaMonto = Math.round(subtotalNeto * 0.19)
  const totalConIva = subtotalNeto + ivaMonto

  const handlePrint = () => {
    const oldTitle = document.title
    const clienteStr = emp?.razonSocial || cli?.nombre || 'PCG SPA'
    document.title = `${cot.numero} - ${clienteStr}`
    window.print()
    setTimeout(() => {
      document.title = oldTitle
    }, 1000)
  }

  const handleDownloadPdf = async () => {
    const el = document.getElementById('cotizacion-print-area')
    if (!el) return
    try {
      setDownloadingPdf(true)
      const clienteStr = (emp?.razonSocial || cli?.nombre || 'PCG-SPA').replace(/[/\\?%*:|"<>]/g, '_')
      await exportElementToPdf(el, `${cot.numero} - ${clienteStr}`, {
        title: `Cotización ${cot.numero} - ${emp?.razonSocial || cli?.nombre || 'PCG SPA'}`,
        marginMm: 8,
      })
      setToastMsg(`¡PDF de Cotización ${cot.numero} generado y descargado con éxito!`)
    } catch (err) {
      console.warn('Fallback a guardado nativo PDF:', err)
      handlePrint()
      setToastMsg(`Abriendo guardado oficial en PDF para ${cot.numero}...`)
    } finally {
      setDownloadingPdf(false)
    }
  }

  return (
    <>
      <style>{`
        @page {
          size: letter portrait;
          margin: 8mm 10mm;
        }
        @media print {
          body {
            -webkit-print-color-adjust: exact !important;
            print-color-adjust: exact !important;
          }
          .print-avoid-break,
          #cotizacion-resumen-box,
          #cotizacion-condiciones-box,
          #cotizacion-header-box,
          #cotizacion-cliente-box,
          tr,
          tfoot,
          thead {
            break-inside: avoid !important;
            page-break-inside: avoid !important;
          }
          #cotizacion-resumen-box {
            display: flex !important;
            flex-direction: row !important;
            justify-content: space-between !important;
            break-inside: avoid !important;
            page-break-inside: avoid !important;
            page-break-before: auto !important;
          }
          #cotizacion-condiciones-box {
            break-inside: avoid !important;
            page-break-inside: avoid !important;
          }
        }
      `}</style>

      <PageHeader
        title={`Cotización ${cot.numero}`}
        subtitle={`Emitida el ${fmtFecha(cot.fecha)} · Válida hasta ${fmtFecha(cot.validaHasta)}`}
        actions={
          <>
            <Btn
              variant="secondary"
              onClick={handleDownloadPdf}
              disabled={downloadingPdf}
            >
              {downloadingPdf ? '⏳ Generando PDF...' : '📥 Descargar PDF (.pdf)'}
            </Btn>
            <Btn variant="secondary" onClick={() => downloadCotizacionXlsx(db, cot)}>
              Descargar Excel (.xlsx)
            </Btn>
            <Btn variant="secondary" onClick={handlePrint}>
              🖨️ Imprimir / Guardar PDF
            </Btn>
            {canManage && (
              <Btn variant="secondary" onClick={() => setDctoOpen(true)}>
                ％ Descuento a criterio
              </Btn>
            )}
            {canManage && (
              <Btn variant="secondary" onClick={() => setEmailModalOpen(true)}>
                ✉ {cot.estado === 'BORRADOR' ? 'Enviar por correo PCG SPA' : 'Reenviar / Cambiar correo'}
              </Btn>
            )}
            {!cot.otId ? (
              <button
                type="button"
                onClick={() => setPlanOpen(true)}
                className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-4 py-2 text-xs font-black text-white shadow-md transition hover:bg-emerald-500 cursor-pointer"
              >
                <span>✓ Aceptar y Crear OT de Reparación</span>
                <span>→</span>
              </button>
            ) : (
              canManage && (
                <Btn onClick={() => setPlanOpen(true)}>
                  📅 Reprogramar fecha / técnico de OT
                </Btn>
              )
            )}
            {cot.otId && (
              <Btn variant="secondary" onClick={() => nav(`/app/ot?ot=${cot.otId}`)}>
                Ver OT generada →
              </Btn>
            )}
          </>
        }
      />

      {toastMsg && (
        <div className="mb-4 flex items-center justify-between gap-3 rounded-2xl border border-emerald-300 bg-gradient-to-r from-emerald-600 via-teal-600 to-sky-600 px-5 py-3.5 text-white shadow-lg print:hidden">
          <div className="flex items-center gap-3">
            <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-white/20 text-lg">✓</span>
            <div>
              <div className="text-sm font-extrabold">{toastMsg}</div>
              <div className="text-xs text-emerald-100">
                Despachado desde <b>{db.config.email}</b> · Quedó respaldado en la Bandeja de Correos de PCG SPA.
              </div>
            </div>
          </div>
          <div className="flex items-center gap-2">
            {canManage && (
              <Link
                to="/app/correos"
                className="rounded-xl bg-white/20 px-3 py-1.5 text-xs font-bold text-white transition hover:bg-white/30"
              >
                Ver correo enviado →
              </Link>
            )}
            <button onClick={() => setToastMsg(null)} className="text-xs text-white/80 hover:text-white">
              ✕
            </button>
          </div>
        </div>
      )}

      {/* Barra informativa del correo destino y remitente PCG SPA (Solo Staff / Admin) */}
      {canManage && (
        <div className="mb-4 flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-sky-200 bg-gradient-to-r from-sky-50/90 via-white to-indigo-50/60 px-5 py-3 text-xs print:hidden">
          <div className="flex flex-wrap items-center gap-2 text-slate-700">
            <span className="rounded-lg bg-sky-600 px-2 py-0.5 font-bold text-white">✉ CORREO COTIZACIÓN</span>
            <span>
              Sale desde: <strong className="font-mono text-slate-900">{db.config.email}</strong>
            </span>
            <span>→</span>
            <span>
              Destinatario: <strong className="font-mono text-emerald-700">{correoDestino || 'Sin correo asignado'}</strong>
            </span>
          </div>
          <button
            type="button"
            onClick={() => setEmailModalOpen(true)}
            className="font-bold text-sky-700 hover:underline"
          >
            Cambiar destinatario o reenviar →
          </button>
        </div>
      )}

      {cot.planInicio && (
        <div className="mb-4 flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-emerald-300 bg-gradient-to-r from-emerald-50 to-sky-50 px-5 py-3 text-sm print:hidden">
          <div>
            <span className="font-bold text-emerald-950">📅 Planificación de OT:</span>{' '}
            <span className="text-slate-700">
              {fmtFecha(cot.planInicio)} al {fmtFecha(cot.planFin)} · Técnico asignado:{' '}
              <b>{tecPlan?.nombre ?? 'Por asignar'}</b>
            </span>
          </div>
          <button onClick={() => setPlanOpen(true)} className="text-xs font-bold text-emerald-700 hover:underline">
            Abrir calendario de tiempos →
          </button>
        </div>
      )}

      {/* Hoja formal estilo Cotizacion_Formal_PCG_SPA.xlsx */}
      <div
        id="cotizacion-print-area"
        className="mx-auto max-w-4xl rounded-2xl border border-slate-200 bg-white p-8 shadow-sm print:border-0 print:p-0 print:shadow-none print:max-w-none print:w-full"
      >
        <div
          id="cotizacion-header-box"
          className="flex flex-wrap items-start justify-between gap-4 border-b-2 border-slate-900 pb-5 print:pb-3"
          style={{ breakInside: 'avoid', pageBreakInside: 'avoid' }}
        >
          <div className="flex items-center gap-4">
            <img src="/img/logo-pcg.png" alt="PCG SPA" className="h-14" />
            <div>
              <h2 className="text-xl font-bold text-slate-900">{db.config.razonSocial}</h2>
              <p className="text-xs font-medium uppercase tracking-wide text-emerald-700">{db.config.giro}</p>
              <p className="mt-1 text-xs text-slate-500">
                RUT: {db.config.rut} · {db.config.email} · {db.config.telefono}
              </p>
            </div>
          </div>
          <div className="text-right">
            <Badge tone={cotTone[cot.estado]}>{cot.estado}</Badge>
            <div className="mt-1 text-lg font-bold text-slate-900">{cot.numero}</div>
            <div className="text-xs text-slate-500">Emisión: {fmtFecha(cot.fecha)}</div>
            <div className="text-xs text-slate-500">
              {esEmpresa ? (
                <>Validez Convenio: <strong className="text-slate-800">{fmtFecha(cot.validaHasta)}</strong> (15 días corridos)</>
              ) : (
                <>Válida hasta: <strong className="text-slate-800">{fmtFecha(cot.validaHasta)}</strong></>
              )}
            </div>
          </div>
        </div>

        <div
          id="cotizacion-cliente-box"
          className="mt-5 print:mt-3 grid gap-4 rounded-xl bg-slate-50 p-4 print:p-3 text-sm sm:grid-cols-2"
          style={{ breakInside: 'avoid', pageBreakInside: 'avoid' }}
        >
          <div>
            <div className="text-xs font-semibold uppercase text-slate-400">Datos del Cliente / Receptor</div>
            <div className="mt-1 font-semibold text-slate-900">{emp?.razonSocial ?? cli?.nombre}</div>
            <div className="text-xs text-slate-600">RUT: {emp?.rut ?? cli?.rut ?? '—'}</div>
            <div className="text-xs text-slate-600">Contacto: {cli?.nombre} ({cli?.email})</div>
          </div>
          <div>
            <div className="text-xs font-semibold uppercase text-slate-400">Alcance de la Propuesta</div>
            <div className="mt-1 font-semibold text-slate-900">Parque Objetivo: {cantParque} Equipo(s) Informático(s)</div>
            <div className="text-xs text-slate-600">Dirección / Ciudad: {emp ? `${emp.direccion}, ${emp.ciudad}` : '—'}</div>
            <div className="text-xs text-slate-600">
              {esEmpresa ? (
                <>
                  Modalidad:{' '}
                  {cot.modo === 'CONVENIO'
                    ? 'Convenio Corporativo'
                    : cot.modo === 'VOLUMEN'
                      ? 'Descuento por Volumen'
                      : 'Tarifa Empresa'}
                </>
              ) : (
                <>Modalidad: Tarifa Persona Natural / Particular (B2C)</>
              )}
            </div>
          </div>
        </div>

        <table className="mt-6 print:mt-3 w-full text-left text-sm print:text-xs">
          <thead className="bg-slate-900 text-xs uppercase text-white" style={{ breakInside: 'avoid', pageBreakInside: 'avoid' }}>
            <tr>
              <th className="px-3 py-2.5 print:py-1.5 print:px-2">#</th>
              <th className="px-3 py-2.5 print:py-1.5 print:px-2">Servicio / Especificaciones Técnicas</th>
              <th className="px-3 py-2.5 print:py-1.5 print:px-2 text-center">Parque</th>
              <th className="px-3 py-2.5 print:py-1.5 print:px-2 text-right">Tarifa Normal</th>
              <th className="px-3 py-2.5 print:py-1.5 print:px-2 text-right">Tarifa Aplicada</th>
              <th className="px-3 py-2.5 print:py-1.5 print:px-2 text-right">Total</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-200">
            {cot.items.map((it, i) => {
              const unit = cot.modo === 'CONVENIO' ? it.convenio : Math.round((it.normal * cot.total) / Math.max(1, cot.subtotalNormal))
              const [head, ...rest] = it.descripcion.split('\n')
              return (
                <tr key={i} style={{ breakInside: 'avoid', pageBreakInside: 'avoid' }}>
                  <td className="px-3 py-3 print:py-1.5 print:px-2 font-medium text-slate-500">{i + 1}</td>
                  <td className="px-3 py-3 print:py-1.5 print:px-2">
                    <div className="font-semibold text-slate-900">{head}</div>
                    {rest.length > 0 && <div className="text-xs text-slate-500">{rest.join(' ')}</div>}
                  </td>
                  <td className="px-3 py-3 print:py-1.5 print:px-2 text-center">{it.cantidad} Eq.</td>
                  <td className="px-3 py-3 print:py-1.5 print:px-2 text-right text-slate-500 line-through">{fmtCLP(it.normal)}</td>
                  <td className="px-3 py-3 print:py-1.5 print:px-2 text-right font-medium text-emerald-700">
                    {unit === 0 ? '100% BONIFICADO' : fmtCLP(unit)}
                  </td>
                  <td className="px-3 py-3 print:py-1.5 print:px-2 text-right font-semibold">{fmtCLP(unit * it.cantidad)}</td>
                </tr>
              )
            })}
          </tbody>
          <tfoot className="border-t-2 border-slate-900 bg-slate-50/90 text-xs font-bold text-slate-800" style={{ breakInside: 'avoid', pageBreakInside: 'avoid' }}>
            <tr>
              <td colSpan={2} className="px-3 py-2.5 print:py-1.5 print:px-2 font-extrabold uppercase tracking-wider text-slate-700">
                Total de todos los equipos ({cantParque} Eq.)
              </td>
              <td className="px-3 py-2.5 print:py-1.5 print:px-2 text-center font-extrabold text-slate-900">
                {cantParque} Eq.
              </td>
              <td className="px-3 py-2.5 print:py-1.5 print:px-2 text-right font-medium text-slate-400 line-through">
                {fmtCLP(cot.subtotalNormal)}
              </td>
              <td className="px-3 py-2.5 print:py-1.5 print:px-2 text-right font-bold text-slate-600">
                {esEmpresa ? 'Subtotal Neto:' : 'Subtotal:'}
              </td>
              <td className="px-3 py-2.5 print:py-1.5 print:px-2 text-right font-black font-mono text-sm text-slate-900">
                {fmtCLP(subtotalNeto)}
              </td>
            </tr>
          </tfoot>
        </table>

        <div
          id="cotizacion-resumen-box"
          className="mt-6 print:mt-4 flex flex-wrap items-center justify-between gap-4 rounded-xl border border-emerald-300 bg-emerald-50 p-4 print:p-3 print-avoid-break"
          style={{ breakInside: 'avoid', pageBreakInside: 'avoid' }}
        >
          <div>
            <div className="text-xs font-bold uppercase tracking-wide text-emerald-800">
              Ahorro Total Consolidado (-{pct}%)
            </div>
            <div className="text-sm text-emerald-900">
              Ahorro directo de <b>{fmtCLP(cot.descuentoMonto)}</b> respecto a tarifa normal ({fmtCLP(cot.subtotalNormal)}).
            </div>
            {(cot.descuentoCriterioPct || cot.descuentoCriterioMonto || cot.motivoDescuento) && (
              <div className="mt-1 text-xs font-medium text-amber-900">
                ★ Incluye descuento a criterio
                {cot.descuentoCriterioPct ? ` (${cot.descuentoCriterioPct}%)` : ''}
                {cot.descuentoCriterioMonto ? ` (-${fmtCLP(cot.descuentoCriterioMonto)})` : ''}
                {cot.motivoDescuento ? ` — ${cot.motivoDescuento}` : ''}
              </div>
            )}
          </div>
          <div className="text-right min-w-[260px] space-y-1.5">
            {esEmpresa ? (
              <>
                <div className="flex items-center justify-between gap-4 text-xs">
                  <span className="font-semibold text-slate-600">Subtotal Neto ({cantParque} equipos):</span>
                  <span className="font-mono font-bold text-slate-900 text-sm">{fmtCLP(subtotalNeto)}</span>
                </div>
                <div className="flex items-center justify-between gap-4 text-xs border-b border-emerald-200/90 pb-1">
                  <span className="font-semibold text-slate-600">IVA (19%):</span>
                  <span className="font-mono font-bold text-slate-700">{fmtCLP(ivaMonto)}</span>
                </div>
                <div className="pt-0.5">
                  <div className="text-[11px] font-black uppercase tracking-wider text-emerald-950">
                    TOTAL FINAL (+ IVA)
                  </div>
                  <div className="text-2xl font-black text-slate-900 font-mono tracking-tight">
                    {fmtCLP(totalConIva)}
                  </div>
                </div>
                {cantParque > 1 && (
                  <div className="text-[11px] font-medium text-emerald-800">
                    Equivalente a {fmtCLP(Math.round(totalConIva / cantParque))} c/ IVA por equipo
                  </div>
                )}
              </>
            ) : (
              <>
                <div className="flex items-center justify-between gap-4 text-xs">
                  <span className="font-medium text-slate-500">Subtotal Neto:</span>
                  <span className="font-mono font-bold text-slate-700">{fmtCLP(Math.round(cot.total / 1.19))}</span>
                </div>
                <div className="flex items-center justify-between gap-4 text-xs border-b border-emerald-200/90 pb-1">
                  <span className="font-medium text-slate-500">IVA (19%):</span>
                  <span className="font-mono font-bold text-slate-700">{fmtCLP(cot.total - Math.round(cot.total / 1.19))}</span>
                </div>
                <div className="pt-0.5">
                  <div className="text-[11px] font-black uppercase tracking-wider text-slate-600">
                    TOTAL FINAL (IVA INCL.)
                  </div>
                  <div className="text-2xl font-black text-slate-900 font-mono">
                    {fmtCLP(cot.total)}
                  </div>
                </div>
                {cantParque > 1 && (
                  <div className="text-[11px] font-medium text-emerald-800">
                    Equivalente a {fmtCLP(Math.round(cot.total / cantParque))} por equipo
                  </div>
                )}
              </>
            )}
          </div>
        </div>

        <div
          id="cotizacion-condiciones-box"
          className="mt-6 print:mt-4 grid gap-4 border-t border-slate-200 pt-4 print:pt-3 text-xs text-slate-600 sm:grid-cols-2 print-avoid-break"
          style={{ breakInside: 'avoid', pageBreakInside: 'avoid' }}
        >
          <div>
            <div className="font-semibold text-slate-800">Diferenciadores Técnicos PCG SPA</div>
            <ul className="mt-1 list-disc space-y-0.5 pl-4">
              <li>Atención directa por profesionales e ingenieros titulados.</li>
              <li>Insumos térmicos certificados de alta conductividad.</li>
              <li>Trazabilidad completa en hoja de vida digital por equipo.</li>
            </ul>
          </div>
          <div>
            <div className="font-semibold text-slate-800">Condiciones Comerciales</div>
            <ul className="mt-1 list-disc space-y-0.5 pl-4">
              {esEmpresa ? (
                <>
                  <li>
                    <strong>Validez y congelación de precio:</strong> El precio se respeta durante los próximos 15 días (hasta el {fmtFecha(cot.validaHasta)}), después pasa a ser precio normal.
                  </li>
                  <li>Forma de pago: {db.config.condPago}.</li>
                  <li>Plazo de ejecución: {db.config.condPlazo}.</li>
                </>
              ) : (
                <>
                  <li>
                    <strong>Validez de la Propuesta:</strong> Válida hasta el {fmtFecha(cot.validaHasta)}.
                  </li>
                  <li>Forma de pago: Pago al momento de retirar su equipo o contra entrega del servicio técnico en taller ({db.config.condPago}).</li>
                  <li>Plazo estimado de entrega: 24 a 48 horas hábiles en laboratorio técnico.</li>
                </>
              )}
              <li>Garantía técnica: {db.config.condGarantiaDias} días continuos post-entrega.</li>
            </ul>
          </div>
        </div>
      </div>

      {/* Botón Destacado Verde al pie de la Cotización para Aceptar y Crear OT de Reparación */}
      <div className="mx-auto mt-6 max-w-4xl print:hidden">
        {!cot.otId ? (
          <div className="rounded-2xl border-2 border-emerald-500 bg-gradient-to-r from-emerald-600 via-emerald-700 to-teal-700 p-6 text-white shadow-xl transition-all">
            <div className="flex flex-col items-center justify-between gap-5 md:flex-row">
              <div className="space-y-1.5 text-center md:text-left">
                <div className="inline-flex items-center gap-2 rounded-full bg-emerald-500/40 px-3 py-1 text-xs font-bold uppercase tracking-wider text-emerald-100">
                  <span className="h-2 w-2 rounded-full bg-emerald-200 animate-pulse" />
                  Presupuesto Listo para Ejecución
                </div>
                <h3 className="text-xl font-black text-white">
                  ¿Aceptas esta Cotización para iniciar el servicio?
                </h3>
                <p className="text-sm text-emerald-100 max-w-xl">
                  {canManage
                    ? 'Como Administrador, puedes autorizar esta cotización y programar la Orden de Trabajo (OT) asignando técnico y fecha.'
                    : 'Al aceptar, se generará inmediatamente tu Orden de Trabajo (OT) técnica para la reparación y mantención de tu dispositivo en nuestro laboratorio.'}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setPlanOpen(true)}
                className="group relative inline-flex shrink-0 items-center justify-center gap-3 overflow-hidden rounded-xl bg-white px-7 py-4 text-base font-black text-emerald-800 shadow-xl transition-all duration-200 hover:scale-105 hover:bg-emerald-50 hover:shadow-2xl active:scale-95 cursor-pointer"
              >
                <span className="text-xl font-bold">✓</span>
                <span>Aceptar y Crear OT para Reparación de Dispositivo</span>
                <span className="transition-transform duration-200 group-hover:translate-x-1 font-bold">→</span>
              </button>
            </div>
          </div>
        ) : (
          <div className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-emerald-300 bg-emerald-50/90 p-5 shadow-xs">
            <div className="flex items-center gap-3">
              <div className="flex h-12 w-12 items-center justify-center rounded-xl bg-emerald-600 text-2xl text-white shadow-xs">
                🛠️
              </div>
              <div>
                <div className="text-xs font-bold uppercase tracking-wide text-emerald-800">
                  Cotización Aceptada · Orden de Trabajo Creada
                </div>
                <div className="text-base font-extrabold text-slate-900">
                  Orden de Trabajo: {db.ots.find((o) => o.id === cot.otId)?.codigo ?? 'PCG-OT'}
                </div>
                <div className="text-xs text-slate-600">
                  El dispositivo ya cuenta con OT técnica activa para su reparación y seguimiento en vivo.
                </div>
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <Link
                to={`/app/ot?ot=${cot.otId}`}
                className="inline-flex items-center gap-2 rounded-xl bg-emerald-600 px-5 py-3 text-sm font-black text-white shadow-md transition hover:bg-emerald-500"
              >
                <span>Ver Orden de Trabajo (OT)</span>
                <span>→</span>
              </Link>
              {canManage && (
                <button
                  type="button"
                  onClick={() => setPlanOpen(true)}
                  className="rounded-xl border border-slate-300 bg-white px-4 py-3 text-xs font-bold text-slate-700 hover:bg-slate-100"
                >
                  Reprogramar Fechas / Técnico
                </button>
              )}
            </div>
          </div>
        )}
      </div>

      {planOpen && (
        <PlanificarOTModal
          cot={cot}
          onClose={() => setPlanOpen(false)}
          onConfirm={(plan, prio) => {
            let otId = cot.otId
            mutate((d) => {
              const ot = aceptarCotizacion(d, cot.id, user!.id, { ...plan, prioridad: prio })
              otId = ot?.id
            })
            setPlanOpen(false)
            setToastMsg(`¡Cotización ${cot.numero} aceptada con éxito! Tu Orden de Trabajo técnica fue generada.`)
            if (canManage && otId) {
              nav(`/app/ot?ot=${otId}`)
            }
          }}
        />
      )}

      {dctoOpen && (
        <EditarDescuentoModal
          cot={cot}
          onClose={() => setDctoOpen(false)}
          onSave={(patch) => {
            mutate((d) => {
              const c = d.cotizaciones.find((x) => x.id === cot.id)!
              c.modo = patch.modo
              c.descuentoCriterioPct = patch.pct || undefined
              c.descuentoCriterioMonto = patch.monto || undefined
              c.motivoDescuento = patch.motivo || undefined
              const res = calcCot(d, c.items, c.cantEquipos, c.modo, { pct: patch.pct, monto: patch.monto })
              c.subtotalNormal = res.subtotalNormal
              c.descuentoMonto = res.descuentoMonto
              c.total = res.total
            })
            setDctoOpen(false)
          }}
        />
      )}

      {emailModalOpen && (
        <EnviarCorreoCotModal
          cot={cot}
          defaultEmail={correoDestino}
          onClose={() => setEmailModalOpen(false)}
          onSend={(nextEmail) => {
            mutate((d) => enviarCotizacion(d, cot.id, nextEmail))
            setEmailModalOpen(false)
            setToastMsg(`Cotización ${cot.numero} enviada exitosamente a ${nextEmail}`)
          }}
        />
      )}
    </>
  )
}

function EnviarCorreoCotModal({
  cot,
  defaultEmail,
  onClose,
  onSend,
}: {
  cot: Cotizacion
  defaultEmail: string
  onClose: () => void
  onSend: (email: string) => void
}) {
  const { db } = useStore()
  const [email, setEmail] = useState(defaultEmail)
  const cli = db.usuarios.find((u) => u.id === cot.usuarioId)
  const emp = db.empresas.find((e) => e.id === cot.empresaId)
  const esEmpresa = Boolean(cot.empresaId || emp || cli?.rol === 'CLIENTE_EMPRESA')

  const asunto = esEmpresa
    ? `Cotizaciones Oficiales (Normal + Convenio 50% Abono) ${cot.numero} — ${emp?.razonSocial ?? cli?.nombre ?? 'Cliente'} | ${db.config.razonSocial}`
    : `Presupuesto Oficial ${cot.numero} — ${cli?.nombre ?? 'Cliente'} | ${db.config.razonSocial}`

  const mailtoHref = `mailto:${encodeURIComponent(email)}?subject=${encodeURIComponent(
    asunto,
  )}&body=${encodeURIComponent(buildDobleCotizacionEmailBody(db, cot))}`

  return (
    <Modal open onClose={onClose} title={`✉ Enviar Cotización ${cot.numero} por Correo`}>
      <form
        className="space-y-4"
        onSubmit={(e) => {
          e.preventDefault()
          if (!email.trim()) return
          onSend(email.trim())
        }}
      >
        <div className="rounded-2xl border border-emerald-200 bg-gradient-to-r from-emerald-50 to-teal-50 p-3.5 text-xs">
          <div className="font-bold text-emerald-950">Cuenta remitente oficial de la empresa:</div>
          <div className="mt-1 font-mono text-sm font-extrabold text-emerald-700">
            {db.config.razonSocial} &lt;{db.config.email}&gt;
          </div>
          <div className="mt-1 text-[11px] text-slate-600">
            Al vincular tu SMTP / Gmail en producción, el correo saldrá automáticamente desde esta dirección.
          </div>
        </div>

        <Field label="Correo(s) electrónico(s) del destinatario (a quién se envía)">
          <input
            type="text"
            className={inputCls}
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="ejemplo@empresa.cl"
            required
          />
        </Field>

        <div className="rounded-xl border border-slate-200 bg-slate-50 p-3 text-xs text-slate-600">
          <div className="font-semibold text-slate-800">
            Asunto: {asunto}
          </div>
          <div className="mt-1">
            Monto total: <strong>{fmtCLP(cot.total)}</strong> ({cot.cantEquipos} equipos) · Válida hasta {fmtFecha(cot.validaHasta)}
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 pt-2">
          <a
            href={mailtoHref}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-bold text-slate-700 transition hover:bg-slate-50"
          >
            ↗ Abrir también en mi cliente de correo / Gmail
          </a>
          <div className="flex gap-2">
            <Btn type="button" variant="secondary" onClick={onClose}>
              Cancelar
            </Btn>
            <Btn type="submit">✉ Enviar desde {db.config.email}</Btn>
          </div>
        </div>
      </form>
    </Modal>
  )
}

function PlanificarOTModal({
  cot,
  onClose,
  onConfirm,
}: {
  cot: Cotizacion
  onClose: () => void
  onConfirm: (plan: OTScheduleValue & { horaCita?: string }, prioridad: Prioridad) => void
}) {
  const { db, user } = useStore()
  const emp = db.empresas.find((e) => e.id === cot.empresaId)
  const cli = db.usuarios.find((u) => u.id === cot.usuarioId)
  const esEmpresa = Boolean(cot.empresaId || emp || cli?.rol === 'CLIENTE_EMPRESA')
  const esMasDeUnEquipo = (cot.cantEquipos ?? 1) > 1
  const permiteRangoDias = esEmpresa || esMasDeUnEquipo
  const isClient = user?.rol === 'CLIENTE_PERSONA' || user?.rol === 'CLIENTE_EMPRESA'

  const otExistente = cot.otId ? db.ots.find((o) => o.id === cot.otId) : undefined
  const defaultInicio = cot.planInicio ?? otExistente?.inicio ?? addDays(today(), 1)
  const defaultFin = permiteRangoDias ? (cot.planFin ?? otExistente?.fin ?? addDays(today(), 4)) : defaultInicio

  const javierTec = db.usuarios.find((u) => u.nombre.toLowerCase().includes('javier'))
  const defaultTecnico = javierTec?.id ?? db.usuarios.find((u) => (u.rol === 'WORKER' || u.rol === 'ADMIN') && u.activo)?.id ?? 1
  const tieneDiseno = cot.items.some((it) => /DIS-|AV-|logo|tarjeta|branding|foto|video/i.test((it.servicioCodigo ?? '') + ' ' + (it.descripcion ?? '')))

  const [plan, setPlan] = useState<OTScheduleValue>({
    inicio: defaultInicio,
    fin: defaultFin,
    tecnicoId: cot.planTecnicoId ?? otExistente?.tecnicoId ?? (tieneDiseno && javierTec ? javierTec.id : defaultTecnico),
  })
  const [horaCita, setHoraCita] = useState<string>(otExistente?.horaCita ?? '10:30')
  const [prioridad, setPrioridad] = useState<Prioridad>(otExistente?.prioridad ?? 'ALTA')

  return (
    <Modal open onClose={onClose} title={`Planificar OT en calendario · ${cot.numero}`} wide>
      <div className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl bg-slate-50 px-4 py-2.5 text-xs">
          <span>
            Parque a intervenir: <b>{cot.cantEquipos} equipo(s)</b> ({esEmpresa ? 'Empresa B2B' : 'Persona Natural'} · {permiteRangoDias ? 'Varios días' : '1 día'}) · Total: <b>{fmtCLP(cot.total)}</b>
          </span>
          <div className="flex flex-wrap items-center gap-3">
            <label className="flex items-center gap-1.5 font-semibold text-slate-700">
              🕒 Hora agendada:
              <select
                className={`${inputCls} !w-28 !py-1 !text-xs bg-white font-bold text-slate-800`}
                value={horaCita}
                onChange={(e) => setHoraCita(e.target.value)}
              >
                {['09:00', '10:30', '12:00', '15:00', '16:30', '18:00'].map((h) => (
                  <option key={h} value={h}>{h} hrs</option>
                ))}
              </select>
            </label>
            <label className="flex items-center gap-1.5 font-semibold text-slate-700">
              Prioridad:
              <select
                className={`${inputCls} !w-28 !py-1 !text-xs bg-white font-bold text-slate-800`}
                value={prioridad}
                onChange={(e) => setPrioridad(e.target.value as Prioridad)}
              >
                {['BAJA', 'MEDIA', 'ALTA', 'URGENTE'].map((p) => (
                  <option key={p} value={p}>{p}</option>
                ))}
              </select>
            </label>
          </div>
        </div>

        <OTSchedulerCalendar
          value={plan}
          onChange={setPlan}
          excludeOtId={cot.otId}
          singleDayOnly={!permiteRangoDias}
          vistaCliente={isClient}
        />

        <div className="flex justify-end gap-2">
          <Btn type="button" variant="secondary" onClick={onClose}>Cancelar</Btn>
          <Btn onClick={() => onConfirm({ ...plan, horaCita }, prioridad)}>
            ✓ Confirmar fechas, asignar técnico y {cot.otId ? 'actualizar OT' : 'generar OT'}
          </Btn>
        </div>
      </div>
    </Modal>
  )
}

function EditarDescuentoModal({
  cot,
  onClose,
  onSave,
}: {
  cot: Cotizacion
  onClose: () => void
  onSave: (d: { modo: Cotizacion['modo']; pct: number; monto: number; motivo: string }) => void
}) {
  const { db } = useStore()
  const [modo, setModo] = useState<Cotizacion['modo']>(cot.modo)
  const [pct, setPct] = useState<number>(cot.descuentoCriterioPct ?? 0)
  const [monto, setMonto] = useState<number>(cot.descuentoCriterioMonto ?? 0)
  const [motivo, setMotivo] = useState<string>(cot.motivoDescuento ?? '')

  const preview = calcCot(db, cot.items, cot.cantEquipos, modo, { pct, monto })

  return (
    <Modal open onClose={onClose} title={`Otorgar descuento a criterio · ${cot.numero}`}>
      <form
        className="space-y-4"
        onSubmit={(e) => {
          e.preventDefault()
          onSave({ modo, pct, monto, motivo })
        }}
      >
        <Field label="Base de cálculo">
          <select className={inputCls} value={modo} onChange={(e) => setModo(e.target.value as Cotizacion['modo'])}>
            <option value="CONVENIO">Tarifa Convenio Corporativo + descuento a criterio</option>
            <option value="VOLUMEN">Regla de volumen + descuento a criterio</option>
            <option value="CRITERIO">Solo descuento a criterio sobre Tarifa Normal</option>
          </select>
        </Field>

        <div>
          <span className="mb-1.5 block text-xs font-semibold text-slate-600">Botones rápidos de porcentaje (%)</span>
          <div className="flex flex-wrap gap-1.5">
            {[0, 5, 10, 15, 20, 25, 30, 40, 50].map((p) => (
              <button
                key={p}
                type="button"
                onClick={() => setPct(p)}
                className={`rounded-lg px-2.5 py-1 text-xs font-semibold ${pct === p ? 'bg-pcg-green text-white' : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                  }`}
              >
                {p}%
              </button>
            ))}
          </div>
        </div>

        <div className="grid grid-cols-2 gap-3">
          <Field label="Porcentaje a criterio (%)">
            <input type="number" min={0} max={100} step="0.5" className={inputCls} value={pct} onChange={(e) => setPct(Number(e.target.value))} />
          </Field>
          <Field label="Rebaja directa en pesos ($ CLP)">
            <input type="number" min={0} step={5000} className={inputCls} value={monto} onChange={(e) => setMonto(Number(e.target.value))} />
          </Field>
        </div>

        <Field label="Motivo o glosa en la cotización">
          <input className={inputCls} value={motivo} onChange={(e) => setMotivo(e.target.value)} placeholder="Ej: Atención comercial cierre inmediato" />
        </Field>

        <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-sm">
          <div className="flex justify-between text-xs text-slate-600">
            <span>Subtotal normal:</span>
            <span className="line-through">{fmtCLP(preview.subtotalNormal)}</span>
          </div>
          <div className="flex justify-between text-xs font-semibold text-emerald-700">
            <span>Ahorro total aplicado:</span>
            <span>-{fmtCLP(preview.descuentoMonto)}</span>
          </div>
          <div className="mt-1 flex justify-between border-t border-emerald-200 pt-1 text-base font-extrabold text-slate-900">
            <span>Nuevo Total Final:</span>
            <span>{fmtCLP(preview.total)}</span>
          </div>
        </div>

        <div className="flex justify-end gap-2">
          <Btn type="button" variant="secondary" onClick={onClose}>Cancelar</Btn>
          <Btn type="submit">Aplicar descuento</Btn>
        </div>
      </form>
    </Modal>
  )
}

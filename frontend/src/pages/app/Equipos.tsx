import { useMemo, useState } from 'react'
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { motion } from 'framer-motion'
import { useStore } from '@/lib/store'
import { useScope } from '@/lib/scope'
import { crearInforme, registrarIntervencion } from '@/lib/actions'
import { downloadEquiposXlsx } from '@/lib/xlsx'
import { ES_COMPUTO, TIPO_HW_META, TIPO_CONTRATO_SERVICIO_META } from '@/lib/types'
import type { Equipo, Intervencion, TipoHw, ContratoServicio, TipoContratoServicio } from '@/lib/types'
import { CHECKLIST_MANT, addMonths, addDays, fmtFecha, nextId, semaforo } from '@/lib/util'
import { Avatar, Badge, Btn, Card, Empty, Field, Modal, PageHeader, Table, cx, inputCls, td } from '@/components/kit'
import QrEtiquetaModal from '@/components/QrEtiquetaModal'

const MAIN_TYPES: TipoHw[] = ['DESKTOP', 'LAPTOP', 'SERVIDOR', 'IMPRESORA', 'CAMARA', 'RED', 'UPS']

const MAIN_SERVICES: TipoContratoServicio[] = [
  'REDES_SOCIALES',
  'PACK_MENSUAL_MULTIMEDIA',
  'EDICION_FOTOS_VIDEOS',
  'DISENO_BRANDING',
  'ASESORIA_LEGAL_EMPRESARIAL',
  'MANTENCION_TI_RECURRENTE',
  'DESARROLLO_WEB_RECURRENTE',
]

function semaforoServicio(c: ContratoServicio) {
  const hoyStr = new Date().toISOString().slice(0, 10)
  const target = c.proximaRenovacion || c.fechaFin
  const diffDays = Math.ceil((new Date(target).getTime() - new Date(hoyStr).getTime()) / 86400000)

  if (diffDays < 0) {
    return { color: 'red' as const, label: `Vencido hace ${Math.abs(diffDays)}d`, diffDays }
  }
  if (diffDays <= 7) {
    return { color: 'red' as const, label: `Vence en ${diffDays}d (Alerta)`, diffDays }
  }
  if (diffDays <= 20) {
    return { color: 'amber' as const, label: `Renovación en ${diffDays}d`, diffDays }
  }
  return { color: 'green' as const, label: `Vigente (${diffDays}d)`, diffDays }
}

export function EquiposPage() {
  const { db, user, mutate } = useStore()
  const sc = useScope()
  const nav = useNavigate()
  const [params, setParams] = useSearchParams()

  const [vistaPrincipal, setVistaPrincipal] = useState<'EQUIPOS' | 'SERVICIOS'>(
    (params.get('tab') as 'EQUIPOS' | 'SERVICIOS') || 'EQUIPOS',
  )
  const [fEmp, setFEmp] = useState(params.get('empresa') ?? '')
  const [fTipo, setFTipo] = useState<string>(params.get('tipo') ?? '')
  const [fTipoServicio, setFTipoServicio] = useState<string>(params.get('tipoServicio') ?? '')
  const [q, setQ] = useState('')
  const [sel, setSel] = useState<number[]>([])
  const [nuevo, setNuevo] = useState(false)
  const [nuevoServicio, setNuevoServicio] = useState(false)
  const [contratoSeleccionado, setContratoSeleccionado] = useState<ContratoServicio | null>(null)

  // Equipos filtrados por empresa (para calcular los contadores por tipo)
  const baseEmpresa = sc.equipos.filter(
    (e) => !fEmp || (fEmp === '0' ? !e.empresaId : e.empresaId === Number(fEmp)),
  )

  const list = baseEmpresa.filter(
    (e) =>
      (!fTipo || e.tipo === fTipo) &&
      (!q || `${e.codigo} ${e.marca} ${e.modelo} ${e.area} ${e.cpu} ${e.gpu} ${e.serie}`.toLowerCase().includes(q.toLowerCase())),
  )

  // Contratos de servicios filtrados por empresa y alcance del usuario
  const contratosBase = useMemo(() => {
    const todos = db.contratosServicio ?? []
    if (!sc.isClient) return todos
    if (user?.rol === 'CLIENTE_EMPRESA') {
      return todos.filter((c) => c.empresaId === sc.empresaAsociada?.id)
    }
    return todos.filter((c) => c.usuarioId === user?.id)
  }, [db.contratosServicio, sc.isClient, sc.empresaAsociada?.id, user?.rol, user?.id])

  const baseContratosEmpresa = contratosBase.filter(
    (c) => !fEmp || (fEmp === '0' ? !c.empresaId : c.empresaId === Number(fEmp)),
  )

  const contratosList = baseContratosEmpresa.filter(
    (c) =>
      (!fTipoServicio || c.tipo === fTipoServicio) &&
      (!q ||
        `${c.codigo} ${c.nombreServicio} ${c.descripcion} ${c.frecuenciaEntregables ?? ''} ${c.area ?? ''}`
          .toLowerCase()
          .includes(q.toLowerCase())),
  )

  const montoTotalMensual = baseContratosEmpresa.reduce((acc, c) => acc + (c.montoMensual || 0), 0)

  const toggle = (id: number, on: boolean) => setSel(on ? [...sel, id] : sel.filter((x) => x !== id))

  return (
    <>
      <PageHeader
        title={sc.isClient ? 'Mis Equipos TI y Servicios Contratados' : 'Administración de Equipos y Servicios Contratados'}
        subtitle={
          sc.isClient
            ? 'Control de computadores, hardware físico y planes de servicios recurrentes activos'
            : 'Control integral de computadores, servidores y servicios contratados (Redes Sociales 3 meses, Fotos/Video, Packs y Branding)'
        }
        actions={
          <>
            {vistaPrincipal === 'EQUIPOS' && sel.length > 0 && (
              <>
                <Btn
                  onClick={() => {
                    const selectedEqs = db.equipos.filter((x) => sel.includes(x.id))
                    const firstEmp = db.empresas.find((em) => em.id === selectedEqs[0]?.empresaId)
                    const intervsCount = db.intervenciones.filter((it) => sel.includes(it.equipoId)).length
                    let infId = 0
                    mutate((d) => {
                      const inf = crearInforme(d, {
                        tipo: sel.length === 1 ? 'EQUIPO' : 'PARQUE_EMPRESA',
                        equipoId: sel.length === 1 ? sel[0] : undefined,
                        equipoIds: [...sel],
                        empresaId: firstEmp?.id,
                        titulo:
                          sel.length === 1 && selectedEqs[0]
                            ? `Informe técnico ${selectedEqs[0].codigo} · ${selectedEqs[0].area} (${selectedEqs[0].marca} ${selectedEqs[0].modelo})`
                            : `Informe técnico de ${sel.length} equipos seleccionados${firstEmp ? ` — ${firstEmp.razonSocial}` : ''}`,
                        resumen: `Se detallan las especificaciones técnicas y las ${intervsCount} intervención(es) realizadas a los ${sel.length} equipo(s) seleccionado(s). Garantía técnica vigente por ${d.config.condGarantiaDias} días.`,
                        visibleCliente: true,
                        generadoPor: user?.id ?? 1,
                      })
                      infId = inf.id
                    })
                    nav(`/app/informes/${infId}`)
                  }}
                >
                  📄 Exportar informe ({sel.length} seleccionado{sel.length > 1 ? 's' : ''})
                </Btn>
                <Btn variant="secondary" onClick={() => nav(`/app/tickets?nuevo=1&equipos=${sel.join(',')}`)}>
                  Solicitar ticket ({sel.length})
                </Btn>
              </>
            )}
            {vistaPrincipal === 'EQUIPOS' && (
              <Btn variant="secondary" onClick={() => downloadEquiposXlsx(db, list)}>
                Exportar inventario Excel (.xlsx)
              </Btn>
            )}
            <Btn variant="secondary" onClick={() => setNuevo(true)}>
              + Registrar equipo físico
            </Btn>
            <Btn
              onClick={() => {
                setVistaPrincipal('SERVICIOS')
                setNuevoServicio(true)
              }}
              className="bg-gradient-to-r from-violet-600 via-indigo-600 to-purple-600 text-white shadow-md shadow-violet-500/25"
            >
              + Contratar / Registrar Servicio
            </Btn>
          </>
        }
      />

      {/* Selector de Pestaña Principal: Equipos Físicos vs Servicios & Planes Recurrentes */}
      <div className="mb-5 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200/80 bg-white p-2.5 shadow-xs">
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => {
              setVistaPrincipal('EQUIPOS')
              setParams((p) => {
                p.set('tab', 'equipos')
                return p
              }, { replace: true })
            }}
            className={cx(
              'flex items-center gap-2.5 rounded-xl px-4 py-2.5 text-sm font-bold transition',
              vistaPrincipal === 'EQUIPOS'
                ? 'bg-slate-900 text-white shadow-sm ring-2 ring-slate-800'
                : 'bg-slate-50 text-slate-700 hover:bg-slate-100',
            )}
          >
            <span className="text-base">🖥️</span>
            <span>Parque de Equipos Físicos</span>
            <span
              className={cx(
                'rounded-full px-2 py-0.5 text-xs font-extrabold',
                vistaPrincipal === 'EQUIPOS' ? 'bg-emerald-500 text-slate-950' : 'bg-slate-200 text-slate-700',
              )}
            >
              {baseEmpresa.length}
            </span>
          </button>

          <button
            type="button"
            onClick={() => {
              setVistaPrincipal('SERVICIOS')
              setParams((p) => {
                p.set('tab', 'servicios')
                return p
              }, { replace: true })
            }}
            className={cx(
              'flex items-center gap-2.5 rounded-xl px-4 py-2.5 text-sm font-bold transition',
              vistaPrincipal === 'SERVICIOS'
                ? 'bg-gradient-to-r from-violet-600 to-indigo-600 text-white shadow-md shadow-violet-500/20 ring-2 ring-violet-500'
                : 'bg-slate-50 text-slate-700 hover:bg-violet-50 hover:text-violet-900',
            )}
          >
            <span className="text-base">🎨</span>
            <span>Servicios & Planes Contratados (Redes, Fotos, Packs)</span>
            <span
              className={cx(
                'rounded-full px-2 py-0.5 text-xs font-extrabold',
                vistaPrincipal === 'SERVICIOS' ? 'bg-amber-300 text-slate-950' : 'bg-violet-100 text-violet-800',
              )}
            >
              {baseContratosEmpresa.length}
            </span>
          </button>
        </div>

        <div className="flex items-center gap-2 px-2 text-xs font-medium text-slate-500">
          {vistaPrincipal === 'EQUIPOS' ? (
            <span>
              Total hardware activo: <strong className="text-slate-900">{baseEmpresa.length} equipos</strong>
            </span>
          ) : (
            <span>
              Facturación mensual recurrente:{' '}
              <strong className="font-extrabold text-emerald-700">
                ${montoTotalMensual.toLocaleString('es-CL')} / mes
              </strong>
            </span>
          )}
        </div>
      </div>

      {/* VISTA 1: EQUIPOS FÍSICOS */}
      {vistaPrincipal === 'EQUIPOS' && (
        <>
          {/* Tarjetas interactivas de conteo por categoría de hardware */}
          <div className="mb-5 grid grid-cols-2 gap-2.5 sm:grid-cols-4 xl:grid-cols-8">
            <motion.button
              type="button"
              whileHover={{ y: -2 }}
              onClick={() => setFTipo('')}
              className={cx(
                'flex flex-col justify-between rounded-2xl border p-3 text-left transition',
                fTipo === ''
                  ? 'border-emerald-500 bg-gradient-to-br from-emerald-500 to-teal-600 text-white shadow-md shadow-emerald-500/20'
                  : 'border-slate-200 bg-white hover:border-emerald-300',
              )}
            >
              <div className="flex items-center justify-between text-xs font-semibold opacity-85">
                <span>Total activos</span>
                <span>▣</span>
              </div>
              <div className="mt-1 text-2xl font-extrabold">{baseEmpresa.length}</div>
              <div className="text-[11px] opacity-75">Ver todos</div>
            </motion.button>

            {MAIN_TYPES.map((t) => {
              const meta = TIPO_HW_META[t]
              const count = baseEmpresa.filter((e) => e.tipo === t).length
              const active = fTipo === t
              return (
                <motion.button
                  key={t}
                  type="button"
                  whileHover={{ y: -2 }}
                  onClick={() => setFTipo(active ? '' : t)}
                  className={cx(
                    'flex flex-col justify-between rounded-2xl border p-3 text-left transition',
                    active
                      ? 'border-indigo-500 bg-gradient-to-br from-slate-900 to-indigo-950 text-white shadow-md'
                      : 'border-slate-200 bg-white hover:border-indigo-300',
                  )}
                >
                  <div className="flex items-center justify-between text-xs font-semibold">
                    <span className={active ? 'text-slate-200' : 'text-slate-600'}>{meta.short}</span>
                    <span className="text-base">{meta.icon}</span>
                  </div>
                  <div className={cx('mt-1 text-2xl font-extrabold', active ? 'text-white' : 'text-slate-900')}>
                    {count}
                  </div>
                  <div className={cx('text-[11px]', active ? 'text-emerald-300' : 'text-slate-400')}>
                    {active ? 'Filtro activo ✓' : 'Filtrar'}
                  </div>
                </motion.button>
              )
            })}
          </div>

          {/* Barra de filtros Equipos */}
          <div className="mb-4 flex flex-wrap items-center gap-2">
            <input
              className={`${inputCls} w-full sm:w-64 lg:w-72`}
              placeholder="🔍 Buscar por N° serie (S/N), código, marca..."
              value={q}
              onChange={(e) => setQ(e.target.value)}
            />
            {sc.staff && (
              <select
                className={`${inputCls} w-full sm:w-56`}
                value={fEmp}
                onChange={(e) => {
                  setFEmp(e.target.value)
                  setParams(e.target.value ? { empresa: e.target.value, tab: 'equipos' } : { tab: 'equipos' }, { replace: true })
                }}
              >
                <option value="">Todas las empresas / clientes</option>
                <option value="0">Clientes particulares</option>
                {db.empresas.map((em) => (
                  <option key={em.id} value={em.id}>
                    {em.razonSocial}
                  </option>
                ))}
              </select>
            )}
            <select className={`${inputCls} w-full sm:w-52`} value={fTipo} onChange={(e) => setFTipo(e.target.value)}>
              <option value="">Todas las categorías ({baseEmpresa.length})</option>
              {(Object.keys(TIPO_HW_META) as TipoHw[]).map((t) => (
                <option key={t} value={t}>
                  {TIPO_HW_META[t].icon} {TIPO_HW_META[t].label} ({baseEmpresa.filter((x) => x.tipo === t).length})
                </option>
              ))}
            </select>
            {(fEmp || fTipo || q) && (
              <Btn
                size="sm"
                variant="ghost"
                onClick={() => {
                  setFEmp('')
                  setFTipo('')
                  setQ('')
                  setParams({ tab: 'equipos' }, { replace: true })
                }}
              >
                Limpiar filtros ✕
              </Btn>
            )}
            {list.length > 0 && (() => {
              const filteredIds = list.map((x) => x.id)
              const allFilteredSelected = filteredIds.every((id) => sel.includes(id))
              return (
                <div className="flex items-center gap-1.5">
                  <Btn
                    size="sm"
                    variant={allFilteredSelected ? 'secondary' : 'primary'}
                    onClick={() => {
                      if (allFilteredSelected) {
                        setSel(sel.filter((id) => !filteredIds.includes(id)))
                      } else {
                        setSel(Array.from(new Set([...sel, ...filteredIds])))
                      }
                    }}
                  >
                    {allFilteredSelected
                      ? `✕ Desmarcar filtrados (${filteredIds.length})`
                      : `☑️ Seleccionar todos los filtrados (${filteredIds.length})`}
                  </Btn>
                  {sel.length > 0 && (
                    <Btn size="sm" variant="ghost" onClick={() => setSel([])}>
                      Limpiar ({sel.length})
                    </Btn>
                  )}
                </div>
              )
            })()}
            <span className="ml-auto text-xs font-semibold text-slate-500">
              Mostrando {list.length} de {baseEmpresa.length} activo(s)
            </span>
          </div>

          {list.length === 0 ? (
            <Empty>No se encontraron equipos o activos con esos filtros.</Empty>
          ) : (
            <Table
              head={[
                '',
                'Código / Categoría',
                'Equipo / Activo',
                'Especificaciones Técnicas',
                'Área / Empresa',
                'Últ. mantención',
                'Próxima mantención',
                '',
              ]}
            >
              {list.map((e) => {
                const s = semaforo(e)
                const meta = TIPO_HW_META[e.tipo] ?? TIPO_HW_META.OTRO
                const emp = db.empresas.find((x) => x.id === e.empresaId)
                const countHist = sc.intervenciones.filter((i) => i.equipoId === e.id).length
                return (
                  <tr key={e.id} className="hover:bg-slate-50">
                    <td className={td}>
                      <input
                        type="checkbox"
                        checked={sel.includes(e.id)}
                        onChange={(ev) => toggle(e.id, ev.target.checked)}
                      />
                    </td>
                    <td className={`${td} font-semibold`}>
                      <Link to={`/app/equipos/${e.id}`} className="text-emerald-700 hover:underline">
                        {e.codigo}
                      </Link>
                      <div className="mt-1">
                        <Badge tone={meta.tone}>
                          {meta.icon} {meta.short}
                        </Badge>
                      </div>
                    </td>
                    <td className={td}>
                      <div className="font-semibold text-slate-900">
                        {e.marca} {e.modelo}
                      </div>
                      <div className="mt-1 inline-flex items-center gap-1 rounded bg-slate-100 px-2 py-0.5 font-mono text-[11px] font-bold text-slate-800 ring-1 ring-slate-200">
                        <span className="text-slate-500">S/N:</span> {e.serie || 'Sin N° de serie'}
                      </div>
                    </td>
                    <td className={td}>
                      {ES_COMPUTO(e.tipo) ? (
                        <>
                          <div className="text-xs text-slate-800">
                            {e.cpu} · <b>{e.ramGb} GB RAM</b>
                          </div>
                          <div className="text-xs text-slate-500">
                            Disipación {e.disipacion.toLowerCase()} · {e.gpu}
                          </div>
                        </>
                      ) : (
                        <>
                          <div className="text-xs font-medium text-slate-800">{e.cpu}</div>
                          <div className="text-xs text-slate-500">{e.gpu}</div>
                        </>
                      )}
                    </td>
                    <td className={td}>
                      <div className="text-sm font-medium">{e.area}</div>
                      {sc.staff && (
                        <div className="text-xs text-slate-500">
                          {emp
                            ? `🏢 ${emp.razonSocial}`
                            : `👤 ${db.usuarios.find((u) => u.id === e.usuarioId)?.nombre ?? 'Particular'} (Persona Natural)`}
                        </div>
                      )}
                    </td>
                    <td className={td}>{fmtFecha(e.ultimaMantencion)}</td>
                    <td className={td}>
                      <Badge tone={s.color === 'slate' ? 'slate' : s.color}>{s.label}</Badge>
                      {e.proximaMantencion && (
                        <div className="mt-0.5 text-[11px] text-slate-400">{fmtFecha(e.proximaMantencion)}</div>
                      )}
                    </td>
                    <td className={`${td} text-right`}>
                      <Link to={`/app/equipos/${e.id}`} className="text-xs font-semibold text-pcg-green hover:underline">
                        Hoja de vida ({countHist}) →
                      </Link>
                    </td>
                  </tr>
                )
              })}
            </Table>
          )}
        </>
      )}

      {/* VISTA 2: SERVICIOS & PLANES CONTRATADOS */}
      {vistaPrincipal === 'SERVICIOS' && (
        <>
          {/* Tarjetas interactivas de conteo por tipo de servicio contratado */}
          <div className="mb-5 grid grid-cols-2 gap-2.5 sm:grid-cols-4 xl:grid-cols-8">
            <motion.button
              type="button"
              whileHover={{ y: -2 }}
              onClick={() => setFTipoServicio('')}
              className={cx(
                'flex flex-col justify-between rounded-2xl border p-3 text-left transition',
                fTipoServicio === ''
                  ? 'border-violet-500 bg-gradient-to-br from-violet-600 to-indigo-700 text-white shadow-md shadow-violet-500/20'
                  : 'border-slate-200 bg-white hover:border-violet-300',
              )}
            >
              <div className="flex items-center justify-between text-xs font-semibold opacity-85">
                <span>Total contratos</span>
                <span>🚀</span>
              </div>
              <div className="mt-1 text-2xl font-extrabold">{baseContratosEmpresa.length}</div>
              <div className="text-[11px] opacity-75">Ver todos</div>
            </motion.button>

            {MAIN_SERVICES.map((s) => {
              const meta = TIPO_CONTRATO_SERVICIO_META[s]
              const count = baseContratosEmpresa.filter((c) => c.tipo === s).length
              const active = fTipoServicio === s
              return (
                <motion.button
                  key={s}
                  type="button"
                  whileHover={{ y: -2 }}
                  onClick={() => setFTipoServicio(active ? '' : s)}
                  className={cx(
                    'flex flex-col justify-between rounded-2xl border p-3 text-left transition',
                    active
                      ? 'border-violet-500 bg-gradient-to-br from-slate-900 to-violet-950 text-white shadow-md'
                      : 'border-slate-200 bg-white hover:border-violet-300',
                  )}
                >
                  <div className="flex items-center justify-between text-xs font-semibold">
                    <span className={active ? 'text-slate-200' : 'text-slate-600'}>{meta.short}</span>
                    <span className="text-base">{meta.icon}</span>
                  </div>
                  <div className={cx('mt-1 text-2xl font-extrabold', active ? 'text-white' : 'text-slate-900')}>
                    {count}
                  </div>
                  <div className={cx('text-[11px]', active ? 'text-violet-300' : 'text-slate-400')}>
                    {active ? 'Filtro activo ✓' : 'Filtrar'}
                  </div>
                </motion.button>
              )
            })}
          </div>

          {/* Barra de filtros Servicios */}
          <div className="mb-4 flex flex-wrap items-center gap-2">
            <input
              className={`${inputCls} w-full sm:w-72`}
              placeholder="🔍 Buscar por código, servicio, entregables, área..."
              value={q}
              onChange={(e) => setQ(e.target.value)}
            />
            {sc.staff && (
              <select
                className={`${inputCls} w-full sm:w-56`}
                value={fEmp}
                onChange={(e) => {
                  setFEmp(e.target.value)
                  setParams(e.target.value ? { empresa: e.target.value, tab: 'servicios' } : { tab: 'servicios' }, { replace: true })
                }}
              >
                <option value="">Todas las empresas / clientes</option>
                <option value="0">Clientes particulares</option>
                {db.empresas.map((em) => (
                  <option key={em.id} value={em.id}>
                    {em.razonSocial}
                  </option>
                ))}
              </select>
            )}
            <select
              className={`${inputCls} w-full sm:w-60`}
              value={fTipoServicio}
              onChange={(e) => setFTipoServicio(e.target.value)}
            >
              <option value="">Todas las categorías de servicio ({baseContratosEmpresa.length})</option>
              {MAIN_SERVICES.map((s) => (
                <option key={s} value={s}>
                  {TIPO_CONTRATO_SERVICIO_META[s].icon} {TIPO_CONTRATO_SERVICIO_META[s].label} (
                  {baseContratosEmpresa.filter((x) => x.tipo === s).length})
                </option>
              ))}
            </select>
            {(fEmp || fTipoServicio || q) && (
              <Btn
                size="sm"
                variant="ghost"
                onClick={() => {
                  setFEmp('')
                  setFTipoServicio('')
                  setQ('')
                  setParams({ tab: 'servicios' }, { replace: true })
                }}
              >
                Limpiar filtros ✕
              </Btn>
            )}
            <span className="ml-auto text-xs font-semibold text-slate-500">
              Mostrando {contratosList.length} de {baseContratosEmpresa.length} contrato(s)
            </span>
          </div>

          {contratosList.length === 0 ? (
            <Empty>No se encontraron contratos de servicios con esos filtros.</Empty>
          ) : (
            <Table
              head={[
                'Código / Tipo',
                'Servicio Contratado & Entregables',
                'Empresa / Cliente',
                'Duración & Fechas',
                'Monto Mensual / Total',
                'Responsable PCG',
                'Renovación & Estado',
                '',
              ]}
            >
              {contratosList.map((c) => {
                const s = semaforoServicio(c)
                const meta = TIPO_CONTRATO_SERVICIO_META[c.tipo]
                const emp = db.empresas.find((x) => x.id === c.empresaId)
                const clienteUser = db.usuarios.find((u) => u.id === c.usuarioId)
                const resp = db.usuarios.find((u) => u.id === c.responsableId)

                return (
                  <tr key={c.id} className="hover:bg-slate-50">
                    <td className={`${td} font-semibold`}>
                      <button
                        type="button"
                        onClick={() => setContratoSeleccionado(c)}
                        className="text-violet-700 hover:underline font-mono text-xs"
                      >
                        {c.codigo}
                      </button>
                      <div className="mt-1">
                        <Badge tone={meta.tone}>
                          {meta.icon} {meta.short}
                        </Badge>
                      </div>
                    </td>
                    <td className={td}>
                      <div className="font-semibold text-slate-900">{c.nombreServicio}</div>
                      {c.frecuenciaEntregables && (
                        <div className="mt-1 inline-flex items-center gap-1 rounded bg-violet-50 px-2 py-0.5 text-xs font-semibold text-violet-800 ring-1 ring-violet-200">
                          <span>📦</span> {c.frecuenciaEntregables}
                        </div>
                      )}
                      <div className="mt-0.5 text-xs text-slate-500 line-clamp-1">{c.descripcion}</div>
                    </td>
                    <td className={td}>
                      <div className="text-sm font-semibold text-slate-900">
                        {emp ? `🏢 ${emp.razonSocial}` : `👤 ${clienteUser?.nombre ?? 'Cliente Particular'}`}
                      </div>
                      <div className="text-xs text-slate-500">
                        {emp ? `Contacto: ${clienteUser?.nombre ?? emp.razonSocial}` : 'Persona Natural'}
                        {c.area ? ` · ${c.area}` : ''}
                      </div>
                    </td>
                    <td className={td}>
                      <div className="text-xs font-bold text-slate-800">
                        {c.duracionMeses} mes{c.duracionMeses > 1 ? 'es' : ''} de contrato
                      </div>
                      <div className="text-[11px] text-slate-500">
                        {fmtFecha(c.fechaInicio)} al {fmtFecha(c.fechaFin)}
                      </div>
                    </td>
                    <td className={td}>
                      <div className="text-sm font-extrabold text-slate-900">
                        ${c.montoMensual.toLocaleString('es-CL')}{' '}
                        <span className="text-[11px] font-medium text-slate-500">/ mes</span>
                      </div>
                      <div className="text-xs font-semibold text-emerald-700">
                        Total: ${c.montoTotalContrato.toLocaleString('es-CL')}
                      </div>
                    </td>
                    <td className={td}>
                      <div className="flex items-center gap-2">
                        <Avatar name={resp?.nombre ?? 'Staff'} photo={resp?.photo} color={resp?.color} size={28} />
                        <div>
                          <div className="text-xs font-semibold text-slate-800">{resp?.nombre ?? 'Por asignar'}</div>
                          <div className="text-[10px] text-slate-500">
                            {c.tipo === 'REDES_SOCIALES' || c.tipo === 'PACK_MENSUAL_MULTIMEDIA' || c.tipo === 'DISENO_BRANDING'
                              ? '🎨 Javier Vergara (Diseñador)'
                              : resp?.cargo?.slice(0, 24) ?? 'Responsable'}
                          </div>
                        </div>
                      </div>
                    </td>
                    <td className={td}>
                      <Badge tone={s.color}>{s.label}</Badge>
                      <div className="mt-0.5 text-[11px] text-slate-400">Renov: {fmtFecha(c.proximaRenovacion)}</div>
                    </td>
                    <td className={`${td} text-right`}>
                      <button
                        type="button"
                        onClick={() => setContratoSeleccionado(c)}
                        className="text-xs font-semibold text-violet-700 hover:text-violet-900 hover:underline"
                      >
                        Ver contrato / Renovar →
                      </button>
                    </td>
                  </tr>
                )
              })}
            </Table>
          )}
        </>
      )}

      {/* Modal Registrar Nuevo Equipo */}
      {nuevo && (
        <NuevoEquipoModal
          defaultEmpresaId={fEmp && fEmp !== '0' ? Number(fEmp) : undefined}
          defaultTipo={(fTipo as TipoHw) || 'DESKTOP'}
          onClose={() => setNuevo(false)}
          onCreate={(eq) => {
            mutate((d) => {
              const id = nextId(d.equipos)
              const prog = d.programas.find((p) => p.empresaId === eq.empresaId && p.activo)
              const proxima = eq.ultimaMantencion ? addMonths(eq.ultimaMantencion, prog?.periodicidadMeses ?? 6) : undefined
              d.equipos.push({ ...eq, id, proximaMantencion: proxima, usuarioId: eq.usuarioId ?? user!.id })
            })
            setNuevo(false)
          }}
        />
      )}

      {/* Modal Registrar Nuevo Contrato de Servicio */}
      {nuevoServicio && (
        <NuevoContratoServicioModal
          defaultEmpresaId={fEmp && fEmp !== '0' ? Number(fEmp) : undefined}
          defaultTipo={(fTipoServicio as TipoContratoServicio) || 'REDES_SOCIALES'}
          onClose={() => setNuevoServicio(false)}
          onCreate={(contrato) => {
            mutate((d) => {
              if (!d.contratosServicio) d.contratosServicio = []
              const id = nextId(d.contratosServicio)
              d.contratosServicio.push({ ...contrato, id })
            })
            setNuevoServicio(false)
            setVistaPrincipal('SERVICIOS')
          }}
        />
      )}

      {/* Modal Ver / Renovar Contrato */}
      {contratoSeleccionado && (
        <DetalleContratoModal
          contrato={contratoSeleccionado}
          onClose={() => setContratoSeleccionado(null)}
          onRenovar={(duracionMesesAdicionales) => {
            mutate((d) => {
              const target = (d.contratosServicio ?? []).find((c) => c.id === contratoSeleccionado.id)
              if (target) {
                const nuevaFin = addMonths(target.fechaFin, duracionMesesAdicionales)
                target.duracionMeses += duracionMesesAdicionales
                target.fechaFin = nuevaFin
                target.proximaRenovacion = addDays(nuevaFin, -7)
                target.montoTotalContrato += target.montoMensual * duracionMesesAdicionales
                target.estado = 'ACTIVO'
              }
            })
            setContratoSeleccionado(null)
          }}
          onGenerarOT={() => {
            const c = contratoSeleccionado
            mutate((d) => {
              const otId = nextId(d.ots)
              const yearNow = new Date().getFullYear()
              const codigoOT = `OT-${yearNow}-${String(otId).padStart(3, '0')}-SRV`
              d.ots.push({
                id: otId,
                codigo: codigoOT,
                usuarioId: c.usuarioId,
                empresaId: c.empresaId,
                titulo: `Ejecución Servicio: ${c.nombreServicio}`,
                descripcion: `Trabajo operativo correspondiente a contrato recurrente ${c.codigo}.\nEntregables: ${c.frecuenciaEntregables ?? 'Según contrato'}.\nDuración: ${c.duracionMeses} meses.\nDetalle: ${c.descripcion}`,
                tipo:
                  c.tipo === 'REDES_SOCIALES' || c.tipo === 'PACK_MENSUAL_MULTIMEDIA' || c.tipo === 'DISENO_BRANDING'
                    ? 'DISENO_BRANDING'
                    : 'CONSULTORIA',
                prioridad: 'ALTA',
                estado: 'EN_DESARROLLO',
                origen: 'ADMIN',
                tecnicoId: c.responsableId,
                inicio: c.fechaInicio,
                fin: c.fechaFin,
                equipoIds: [],
                total: c.montoMensual,
                estadoPago: 'PAGADO',
                historial: [
                  {
                    estado: 'EN_DESARROLLO',
                    fecha: new Date().toISOString(),
                    nota: `OT generada desde el contrato de servicios ${c.codigo} por ${c.duracionMeses} mes(es).`,
                  },
                ],
                comentarios: [],
                creado: new Date().toISOString(),
              })
            })
            setContratoSeleccionado(null)
            nav('/app/ot')
          }}
        />
      )}
    </>
  )
}

export function NuevoEquipoModal({
  defaultEmpresaId,
  defaultTipo = 'DESKTOP',
  onClose,
  onCreate,
}: {
  defaultEmpresaId?: number
  defaultTipo?: TipoHw
  onClose: () => void
  onCreate?: (e: Omit<Equipo, 'id' | 'proximaMantencion'>) => void
}) {
  const { db, user, mutate } = useStore()
  const isStaff = user!.rol === 'ADMIN' || user!.rol === 'DOC_PROCESS' || user!.rol === 'WORKER'
  const personasNaturales = db.usuarios.filter((u) => u.rol === 'CLIENTE_PERSONA')
  const [empresaId, setEmpresaId] = useState<string>(
    defaultEmpresaId ? String(defaultEmpresaId) : user!.empresaId ? String(user!.empresaId) : isStaff ? '1' : '',
  )
  const [personaId, setPersonaId] = useState<number>(personasNaturales[0]?.id ?? 6)
  const [tipo, setTipo] = useState<TipoHw>(defaultTipo)
  const [codigo, setCodigo] = useState(`ACT-${String(db.equipos.length + 1).padStart(3, '0')}`)
  const [area, setArea] = useState('Administración')
  const [marca, setMarca] = useState('HP')
  const [modelo, setModelo] = useState('ProDesk 400')
  const [serie, setSerie] = useState(`SN${10500 + db.equipos.length}`)
  const [cpu, setCpu] = useState('Intel Core i5-11400')
  const [ramGb, setRamGb] = useState(16)
  const [disipacion, setDisipacion] = useState<Equipo['disipacion']>('STOCK')
  const [gpu, setGpu] = useState('Integrada')
  const [ultima, setUltima] = useState('')

  const handleTipoChange = (nextTipo: TipoHw) => {
    setTipo(nextTipo)
    if (nextTipo === 'IMPRESORA') {
      setMarca('Brother')
      setModelo('MFC-L8900CDW')
      setCpu('Láser Color Multifuncional')
      setGpu('Red Gigabit / Wi-Fi / Tóner TN-436')
      setRamGb(0)
    } else if (nextTipo === 'CAMARA') {
      setMarca('Hikvision')
      setModelo('Domo IP 4MP PoE / NVR')
      setCpu('Resolución 4MP IR 30m H.265+')
      setGpu('Grabación NVR WD Purple / PoE')
      setRamGb(0)
    } else if (nextTipo === 'SERVIDOR') {
      setMarca('Dell')
      setModelo('PowerEdge T150')
      setCpu('Intel Xeon E-2314')
      setGpu('RAID 1 NVMe 2TB')
      setRamGb(64)
    } else if (nextTipo === 'RED') {
      setMarca('Ubiquiti')
      setModelo('UniFi Switch 24 PoE')
      setCpu('24 Puertos GbE PoE+ / 2 SFP')
      setGpu('VLAN Corporativa')
      setRamGb(0)
    } else if (nextTipo === 'UPS') {
      setMarca('APC')
      setModelo('Smart-UPS 1500VA')
      setCpu('Online 1500VA / 1000W')
      setGpu('Batería sellada AGM')
      setRamGb(0)
    } else {
      setCpu('Intel Core i5-11400')
      setGpu('Integrada')
      setRamGb(16)
    }
  }

  const esPC = ES_COMPUTO(tipo)

  return (
    <Modal open onClose={onClose} title="Registrar nuevo equipo o activo TI" wide>
      <form
        className="space-y-4"
        onSubmit={(e) => {
          e.preventDefault()
          const empNum = empresaId ? Number(empresaId) : undefined
          const empObj = db.empresas.find((em) => em.id === empNum)
          const ownerUid = isStaff
            ? empObj
              ? empObj.contactoId
              : personaId
            : user!.id
          const payload = {
            empresaId: empNum,
            usuarioId: ownerUid,
            codigo,
            area,
            tipo,
            marca,
            modelo,
            serie,
            cpu,
            ramGb: esPC ? Number(ramGb) : 0,
            disipacion: esPC ? disipacion : 'STOCK',
            gpu,
            ultimaMantencion: ultima || undefined,
            ubicacion: 'EN_PODER_CLIENTE' as const,
          }
          if (onCreate) {
            onCreate(payload)
          } else {
            mutate((d) => {
              const id = nextId(d.equipos)
              const prog = d.programas.find((p) => p.empresaId === payload.empresaId && p.activo)
              const proxima = payload.ultimaMantencion ? addMonths(payload.ultimaMantencion, prog?.periodicidadMeses ?? 6) : undefined
              d.equipos.push({ ...payload, id, proximaMantencion: proxima })
            })
            onClose()
          }
        }}
      >
        {/* Selector rápido visual de categoría */}
        <div>
          <span className="mb-1.5 block text-xs font-semibold text-slate-600">Categoría de equipo / activo</span>
          <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-5">
            {(Object.keys(TIPO_HW_META) as TipoHw[]).map((t) => {
              const m = TIPO_HW_META[t]
              return (
                <button
                  key={t}
                  type="button"
                  onClick={() => handleTipoChange(t)}
                  className={cx(
                    'flex items-center gap-2 rounded-xl border px-3 py-2 text-left text-xs font-semibold transition',
                    tipo === t
                      ? 'border-emerald-500 bg-emerald-50 text-emerald-900 ring-2 ring-emerald-500/25'
                      : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50',
                  )}
                >
                  <span className="text-base">{m.icon}</span>
                  <span className="truncate">{m.short}</span>
                </button>
              )
            })}
          </div>
        </div>

        <div className="grid gap-3 sm:grid-cols-2">
          {isStaff && (
            <Field label="Tipo de propietario (Empresa B2B o Persona Natural)">
              <select className={inputCls} value={empresaId} onChange={(e) => setEmpresaId(e.target.value)}>
                <option value="">👤 Persona Natural / Cliente Particular</option>
                {db.empresas.map((em) => (
                  <option key={em.id} value={em.id}>🏢 {em.razonSocial}</option>
                ))}
              </select>
            </Field>
          )}
          {isStaff && !empresaId && (
            <Field label="Seleccionar Persona Natural (Cartera)">
              <select
                className={inputCls}
                value={personaId}
                onChange={(e) => setPersonaId(Number(e.target.value))}
              >
                {personasNaturales.map((p) => (
                  <option key={p.id} value={p.id}>
                    👤 {p.nombre} · {p.email}
                  </option>
                ))}
              </select>
            </Field>
          )}
          <Field label="Código de activo"><input className={inputCls} value={codigo} onChange={(e) => setCodigo(e.target.value)} required /></Field>
          <Field label="Área o ubicación física"><input className={inputCls} value={area} onChange={(e) => setArea(e.target.value)} required placeholder="Ej: Gerencia, Bodega, Recepción…" /></Field>
          <Field label="Marca"><input className={inputCls} value={marca} onChange={(e) => setMarca(e.target.value)} required /></Field>
          <Field label="Modelo"><input className={inputCls} value={modelo} onChange={(e) => setModelo(e.target.value)} required /></Field>
          <Field label="Número de serie (S/N)" hint="Código del fabricante para búsquedas y garantías">
            <input
              className={inputCls}
              value={serie}
              onChange={(e) => setSerie(e.target.value)}
              placeholder="Ej: SN10037, 5CD1234XYZ o Service Tag"
            />
          </Field>

          {esPC ? (
            <>
              <Field label="Procesador (CPU)"><input className={inputCls} value={cpu} onChange={(e) => setCpu(e.target.value)} required /></Field>
              <Field label="Memoria RAM (GB)"><input type="number" className={inputCls} value={ramGb} onChange={(e) => setRamGb(Number(e.target.value))} required /></Field>
              <Field label="Tipo de disipación">
                <select className={inputCls} value={disipacion} onChange={(e) => setDisipacion(e.target.value as Equipo['disipacion'])}>
                  <option value="STOCK">Stock (fábrica)</option>
                  <option value="AIRE">Por aire (torre)</option>
                  <option value="LIQUIDA">Refrigeración líquida</option>
                </select>
              </Field>
              <Field label={tipo === 'SERVIDOR' ? 'Almacenamiento / RAID / GPU' : 'Tarjeta gráfica (GPU)'}>
                <input className={inputCls} value={gpu} onChange={(e) => setGpu(e.target.value)} required />
              </Field>
            </>
          ) : (
            <>
              <Field
                label={
                  tipo === 'IMPRESORA'
                    ? 'Tecnología de impresión (Láser / Tinta / Térmica)'
                    : tipo === 'CAMARA'
                      ? 'Resolución / Tipo de cámara o NVR'
                      : 'Especificación técnica principal'
                }
              >
                <input className={inputCls} value={cpu} onChange={(e) => setCpu(e.target.value)} required />
              </Field>
              <Field
                label={
                  tipo === 'IMPRESORA'
                    ? 'Conexión (Red IP / Wi-Fi) e insumo/tóner'
                    : tipo === 'CAMARA'
                      ? 'Almacenamiento / Canal / PoE'
                      : 'Detalle / Red / Capacidad'
                }
              >
                <input className={inputCls} value={gpu} onChange={(e) => setGpu(e.target.value)} required />
              </Field>
            </>
          )}

          <Field label="Fecha última mantención (opcional)" hint="Si la ingresas, el sistema calcula automáticamente la próxima mantención.">
            <input type="date" className={inputCls} value={ultima} onChange={(e) => setUltima(e.target.value)} />
          </Field>
        </div>

        <div className="flex justify-end gap-2">
          <Btn type="button" variant="secondary" onClick={onClose}>Cancelar</Btn>
          <Btn type="submit">Guardar {TIPO_HW_META[tipo].short}</Btn>
        </div>
      </form>
    </Modal>
  )
}

const PRECIOS_SUGERIDOS: Record<
  TipoContratoServicio,
  {
    empresa: number
    persona: number
    nombreSugerido: string
    frecuenciaSugerida: string
    duracionDefecto: number
    especialidad: 'DISENADOR' | 'HARDWARE_TALLER' | 'ADMIN'
  }
> = {
  REDES_SOCIALES: {
    empresa: 249990,
    persona: 149990,
    nombreSugerido: 'Plan Trimestral Gestión de Redes Sociales (Instagram & TikTok)',
    frecuenciaSugerida: '4 publicaciones + 8 historias por semana (Plan 3 meses)',
    duracionDefecto: 3,
    especialidad: 'DISENADOR',
  },
  PACK_MENSUAL_MULTIMEDIA: {
    empresa: 299990,
    persona: 189990,
    nombreSugerido: 'Pack Mensual Multimedia (3 videos + 3 fotos semanal por 1 mes)',
    frecuenciaSugerida: '3 videos + 3 fotos semanales (12 videos y 12 fotos al mes)',
    duracionDefecto: 1,
    especialidad: 'DISENADOR',
  },
  EDICION_FOTOS_VIDEOS: {
    empresa: 129990,
    persona: 49990,
    nombreSugerido: 'Plan Mensual Edición de Fotos y Videos / Reels',
    frecuenciaSugerida: 'Pack de 12 fotos o 4 videos editados en alta fidelidad / mes',
    duracionDefecto: 1,
    especialidad: 'DISENADOR',
  },
  DISENO_BRANDING: {
    empresa: 199990,
    persona: 99990,
    nombreSugerido: 'Diseño Gráfico, Branding Corporativo, Logos & Tarjetas',
    frecuenciaSugerida: 'Manual de marca + logo vectorial + tarjetas de presentación',
    duracionDefecto: 1,
    especialidad: 'DISENADOR',
  },
  ASESORIA_LEGAL_EMPRESARIAL: {
    empresa: 10990,
    persona: 5990,
    nombreSugerido: 'Asesoría Legal e Información Empresarial',
    frecuenciaSugerida: '1 sesión mensual presencial/online + revisión de contratos y constitución',
    duracionDefecto: 1,
    especialidad: 'ADMIN',
  },
  MANTENCION_TI_RECURRENTE: {
    empresa: 189990,
    persona: 79990,
    nombreSugerido: 'Contrato Mantenimiento Preventivo & Soporte TI Mensual',
    frecuenciaSugerida: 'Mantención física mensual a parque de computadores y respaldo',
    duracionDefecto: 3,
    especialidad: 'HARDWARE_TALLER',
  },
  DESARROLLO_WEB_RECURRENTE: {
    empresa: 149990,
    persona: 69990,
    nombreSugerido: 'Mantenimiento Web, Dominio, Hosting y Actualizaciones',
    frecuenciaSugerida: 'Monitoreo 24/7 + actualización de contenidos y seguridad',
    duracionDefecto: 6,
    especialidad: 'DISENADOR',
  },
}

export function NuevoContratoServicioModal({
  defaultEmpresaId,
  defaultTipo = 'REDES_SOCIALES',
  onClose,
  onCreate,
}: {
  defaultEmpresaId?: number
  defaultTipo?: TipoContratoServicio
  onClose: () => void
  onCreate?: (c: Omit<ContratoServicio, 'id'>) => void
}) {
  const { db, user, mutate } = useStore()
  const isStaff = user!.rol === 'ADMIN' || user!.rol === 'DOC_PROCESS' || user!.rol === 'WORKER'
  const personasNaturales = db.usuarios.filter((u) => u.rol === 'CLIENTE_PERSONA')

  const [tipo, setTipo] = useState<TipoContratoServicio>(defaultTipo)
  const sug = PRECIOS_SUGERIDOS[defaultTipo]

  const [empresaId, setEmpresaId] = useState<string>(
    defaultEmpresaId ? String(defaultEmpresaId) : user!.empresaId ? String(user!.empresaId) : isStaff ? '1' : '',
  )
  const [personaId, setPersonaId] = useState<number>(personasNaturales[0]?.id ?? 7)

  const isEmpresa = Boolean(empresaId && empresaId !== '0')

  const [nombreServicio, setNombreServicio] = useState(sug.nombreSugerido)
  const [duracionMeses, setDuracionMeses] = useState<number>(sug.duracionDefecto)
  const [frecuenciaEntregables, setFrecuenciaEntregables] = useState(sug.frecuenciaSugerida)
  const [montoMensual, setMontoMensual] = useState<number>(isEmpresa ? sug.empresa : sug.persona)
  const [area, setArea] = useState('Marketing & Redes')
  const [descripcion, setDescripcion] = useState(
    'Servicio contratado recurrente con entrega periódica de contenidos y soporte preferencial.',
  )
  const [fechaInicio, setFechaInicio] = useState(new Date().toISOString().slice(0, 10))

  // Auto-seleccionar responsable por especialidad: Javier Vergara para diseño/redes/multimedia
  const defaultRespId = useMemo(() => {
    const javier = db.usuarios.find(
      (u) => u.nombre.toLowerCase().includes('javier') || u.especialidad === 'DISENADOR',
    )
    if (sug.especialidad === 'DISENADOR' && javier) return javier.id
    return 1 // Brilan
  }, [db.usuarios, sug.especialidad])

  const [responsableId, setResponsableId] = useState<number>(defaultRespId)
  const [notas, setNotas] = useState('Contrato registrado en plataforma con cobro periódico.')

  const handleTipoChange = (nextTipo: TipoContratoServicio) => {
    setTipo(nextTipo)
    const nextSug = PRECIOS_SUGERIDOS[nextTipo]
    setNombreServicio(nextSug.nombreSugerido)
    setDuracionMeses(nextSug.duracionDefecto)
    setFrecuenciaEntregables(nextSug.frecuenciaSugerida)
    setMontoMensual(isEmpresa ? nextSug.empresa : nextSug.persona)

    const javier = db.usuarios.find(
      (u) => u.nombre.toLowerCase().includes('javier') || u.especialidad === 'DISENADOR',
    )
    if (nextSug.especialidad === 'DISENADOR' && javier) {
      setResponsableId(javier.id)
      setArea('Marketing & Redes')
    } else {
      setResponsableId(1)
      setArea(nextTipo === 'ASESORIA_LEGAL_EMPRESARIAL' ? 'Legal & Finanzas' : 'Operaciones TI')
    }
  }

  const handleClienteTipoChange = (nextEmpId: string) => {
    setEmpresaId(nextEmpId)
    const nextIsEmp = Boolean(nextEmpId && nextEmpId !== '0')
    const currentSug = PRECIOS_SUGERIDOS[tipo]
    setMontoMensual(nextIsEmp ? currentSug.empresa : currentSug.persona)
  }

  const montoTotal = duracionMeses * montoMensual
  const fechaFinCalculada = addMonths(fechaInicio, duracionMeses)
  const proximaRenovCalculada = addDays(fechaFinCalculada, -7)

  return (
    <Modal open onClose={onClose} title="Contratar / Registrar Servicio o Plan Recurrente" wide>
      <form
        className="space-y-4"
        onSubmit={(e) => {
          e.preventDefault()
          const empNum = empresaId ? Number(empresaId) : undefined
          const empObj = db.empresas.find((em) => em.id === empNum)
          const ownerUid = isStaff ? (empObj ? empObj.contactoId : personaId) : user!.id

          const year = new Date().getFullYear()
          const prefix =
            tipo === 'REDES_SOCIALES'
              ? 'SRV-RED'
              : tipo === 'PACK_MENSUAL_MULTIMEDIA'
                ? 'SRV-PCK'
                : tipo === 'EDICION_FOTOS_VIDEOS'
                  ? 'SRV-FOT'
                  : tipo === 'ASESORIA_LEGAL_EMPRESARIAL'
                    ? 'SRV-LEG'
                    : 'SRV-TI'
          const count = (db.contratosServicio ?? []).length + 1
          const codigo = `${prefix}-${year}-${String(count).padStart(3, '0')}`

          const payload: Omit<ContratoServicio, 'id'> = {
            codigo,
            empresaId: empNum,
            usuarioId: ownerUid,
            tipo,
            nombreServicio,
            descripcion,
            duracionMeses,
            frecuenciaEntregables,
            fechaInicio,
            fechaFin: fechaFinCalculada,
            proximaRenovacion: proximaRenovCalculada,
            montoMensual,
            montoTotalContrato: montoTotal,
            estado: 'ACTIVO',
            responsableId,
            area,
            notas,
          }

          if (onCreate) {
            onCreate(payload)
          } else {
            mutate((d) => {
              if (!d.contratosServicio) d.contratosServicio = []
              const id = nextId(d.contratosServicio)
              d.contratosServicio.push({ ...payload, id })
            })
            onClose()
          }
        }}
      >
        {/* Selector visual de tipo de servicio */}
        <div>
          <span className="mb-1.5 block text-xs font-semibold text-slate-600">
            Tipo de Servicio Recurrente / Plan
          </span>
          <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-4">
            {MAIN_SERVICES.map((s) => {
              const m = TIPO_CONTRATO_SERVICIO_META[s]
              return (
                <button
                  key={s}
                  type="button"
                  onClick={() => handleTipoChange(s)}
                  className={cx(
                    'flex items-center gap-2 rounded-xl border px-3 py-2 text-left text-xs font-semibold transition',
                    tipo === s
                      ? 'border-violet-500 bg-violet-50 text-violet-950 ring-2 ring-violet-500/25'
                      : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50',
                  )}
                >
                  <span className="text-base">{m.icon}</span>
                  <span className="truncate">{m.short}</span>
                </button>
              )
            })}
          </div>
        </div>

        {/* Cliente / Contratante */}
        <div className="grid gap-3 sm:grid-cols-2">
          {isStaff && (
            <Field label="Tipo de cliente (Empresa B2B o Persona Natural)">
              <select
                className={inputCls}
                value={empresaId}
                onChange={(e) => handleClienteTipoChange(e.target.value)}
              >
                <option value="">👤 Persona Natural / Cliente Particular</option>
                {db.empresas.map((em) => (
                  <option key={em.id} value={em.id}>
                    🏢 {em.razonSocial}
                  </option>
                ))}
              </select>
            </Field>
          )}

          {isStaff && !isEmpresa && (
            <Field label="Seleccionar Persona Natural (Cartera)">
              <select
                className={inputCls}
                value={personaId}
                onChange={(e) => setPersonaId(Number(e.target.value))}
              >
                {personasNaturales.map((p) => (
                  <option key={p.id} value={p.id}>
                    👤 {p.nombre} · {p.email}
                  </option>
                ))}
              </select>
            </Field>
          )}

          <div className="sm:col-span-2">
            <Field label="Nombre oficial del servicio contratado">
              <input
                className={inputCls}
                value={nombreServicio}
                onChange={(e) => setNombreServicio(e.target.value)}
                required
              />
            </Field>
          </div>

          {/* Duración del Contrato */}
          <div>
            <span className="mb-1 block text-xs font-semibold text-slate-600">Duración del contrato</span>
            <div className="grid grid-cols-4 gap-1.5">
              {[1, 3, 6, 12].map((m) => (
                <button
                  key={m}
                  type="button"
                  onClick={() => setDuracionMeses(m)}
                  className={cx(
                    'rounded-xl border py-2 text-center text-xs font-bold transition',
                    duracionMeses === m
                      ? 'border-violet-600 bg-violet-600 text-white shadow-xs'
                      : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50',
                  )}
                >
                  {m} mes{m > 1 ? 'es' : ''}
                  {m === 3 && tipo === 'REDES_SOCIALES' && (
                    <span className="block text-[10px] font-normal text-amber-200">Recomendado</span>
                  )}
                </button>
              ))}
            </div>
          </div>

          {/* Tarifa Mensual con terminación en .990 */}
          <div>
            <Field
              label="Tarifa mensual ($ CLP)"
              hint={
                isEmpresa
                  ? 'Tarifa B2B sugerida para empresas con terminación en .990'
                  : 'Tarifa preferencial persona natural con terminación en .990'
              }
            >
              <div className="flex items-center gap-2">
                <input
                  type="number"
                  step="10"
                  className={inputCls}
                  value={montoMensual}
                  onChange={(e) => setMontoMensual(Number(e.target.value))}
                  required
                />
                <div className="flex gap-1">
                  <button
                    type="button"
                    onClick={() => setMontoMensual(isEmpresa ? 249990 : 149990)}
                    className="rounded-lg border border-slate-200 bg-slate-100 px-2 py-1 text-[11px] font-semibold text-slate-700 hover:bg-slate-200"
                  >
                    $249.990
                  </button>
                  <button
                    type="button"
                    onClick={() => setMontoMensual(isEmpresa ? 299990 : 189990)}
                    className="rounded-lg border border-slate-200 bg-slate-100 px-2 py-1 text-[11px] font-semibold text-slate-700 hover:bg-slate-200"
                  >
                    $299.990
                  </button>
                  <button
                    type="button"
                    onClick={() => setMontoMensual(isEmpresa ? 10990 : 5990)}
                    className="rounded-lg border border-slate-200 bg-slate-100 px-2 py-1 text-[11px] font-semibold text-slate-700 hover:bg-slate-200"
                  >
                    $10.990
                  </button>
                </div>
              </div>
            </Field>
          </div>

          <div className="sm:col-span-2">
            <Field
              label="Frecuencia de entregables y compromisos"
              hint="Ej: 3 videos + 3 fotos semanales por un mes, 4 posts + 8 historias por semana, 12 fotos editadas / mes"
            >
              <input
                className={inputCls}
                value={frecuenciaEntregables}
                onChange={(e) => setFrecuenciaEntregables(e.target.value)}
                required
              />
            </Field>
          </div>

          {/* Responsable PCG */}
          <Field label="Responsable asignado en PCG SPA">
            <select
              className={inputCls}
              value={responsableId}
              onChange={(e) => setResponsableId(Number(e.target.value))}
            >
              {db.usuarios
                .filter((u) => u.rol === 'ADMIN' || u.rol === 'DOC_PROCESS' || u.rol === 'WORKER')
                .map((w) => (
                  <option key={w.id} value={w.id}>
                    {w.nombre} · {w.rolEtiqueta ?? w.cargo}
                  </option>
                ))}
            </select>
          </Field>

          <Field label="Área / Departamento">
            <input
              className={inputCls}
              value={area}
              onChange={(e) => setArea(e.target.value)}
              placeholder="Ej: Marketing Digital, Faena, Comercial"
            />
          </Field>

          <Field label="Fecha de inicio del servicio">
            <input
              type="date"
              className={inputCls}
              value={fechaInicio}
              onChange={(e) => setFechaInicio(e.target.value)}
              required
            />
          </Field>

          <Field label="Fecha de término (estimada según duración)">
            <input type="date" className={cx(inputCls, 'bg-slate-50')} value={fechaFinCalculada} disabled />
          </Field>

          <div className="sm:col-span-2">
            <Field label="Descripción operativa y alcance">
              <textarea
                className={`${inputCls} !h-18`}
                value={descripcion}
                onChange={(e) => setDescripcion(e.target.value)}
              />
            </Field>
          </div>

          <div className="sm:col-span-2">
            <Field label="Notas internas / Acuerdos de facturación">
              <input className={inputCls} value={notas} onChange={(e) => setNotas(e.target.value)} />
            </Field>
          </div>
        </div>

        {/* Resumen Financiero del Contrato */}
        <div className="rounded-2xl border border-emerald-200 bg-gradient-to-r from-emerald-50 via-teal-50 to-emerald-50 p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <span className="text-xs font-bold uppercase tracking-wider text-emerald-800">
                Resumen Económico del Contrato
              </span>
              <div className="text-xs text-emerald-700">
                {duracionMeses} mes{duracionMeses > 1 ? 'es' : ''} × ${montoMensual.toLocaleString('es-CL')} mensual
                {isEmpresa ? ' (Tarifa Corporativa B2B)' : ' (Tarifa Particular)'}
              </div>
            </div>
            <div className="text-right">
              <div className="text-xs text-slate-500">Monto Total Contratado:</div>
              <div className="text-2xl font-black text-slate-900">${montoTotal.toLocaleString('es-CL')} CLP</div>
            </div>
          </div>
        </div>

        <div className="flex justify-end gap-2">
          <Btn type="button" variant="secondary" onClick={onClose}>
            Cancelar
          </Btn>
          <Btn
            type="submit"
            className="bg-gradient-to-r from-violet-600 to-indigo-600 text-white shadow-md shadow-violet-500/25"
          >
            Guardar Contrato de Servicio
          </Btn>
        </div>
      </form>
    </Modal>
  )
}

export function DetalleContratoModal({
  contrato,
  onClose,
  onRenovar,
  onGenerarOT,
}: {
  contrato: ContratoServicio
  onClose: () => void
  onRenovar: (mesesExtra: number) => void
  onGenerarOT: () => void
}) {
  const { db } = useStore()
  const meta = TIPO_CONTRATO_SERVICIO_META[contrato.tipo]
  const emp = db.empresas.find((e) => e.id === contrato.empresaId)
  const cli = db.usuarios.find((u) => u.id === contrato.usuarioId)
  const resp = db.usuarios.find((u) => u.id === contrato.responsableId)
  const s = semaforoServicio(contrato)

  const [mesesRenovar, setMesesRenovar] = useState(contrato.duracionMeses || 1)

  return (
    <Modal open onClose={onClose} title={`Contrato ${contrato.codigo} · ${meta.short}`} wide>
      <div className="space-y-4">
        {/* Encabezado con estado y badge */}
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-slate-50 p-3.5">
          <div className="flex items-center gap-3">
            <span className="text-3xl">{meta.icon}</span>
            <div>
              <div className="text-base font-extrabold text-slate-900">{contrato.nombreServicio}</div>
              <div className="text-xs text-slate-500 font-mono">
                Código: {contrato.codigo} · Área: {contrato.area || 'General'}
              </div>
            </div>
          </div>
          <div className="text-right">
            <Badge tone={s.color}>{s.label}</Badge>
            <div className="mt-1 text-xs text-slate-500">Próxima renovación: {fmtFecha(contrato.proximaRenovacion)}</div>
          </div>
        </div>

        {/* Ficha Cliente & Responsable */}
        <div className="grid gap-3 sm:grid-cols-2">
          <div className="rounded-xl border border-slate-200 bg-white p-3">
            <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400">Cliente / Contratante</span>
            <div className="mt-1 text-sm font-bold text-slate-900">
              {emp ? `🏢 ${emp.razonSocial}` : `👤 ${cli?.nombre ?? 'Persona Natural'}`}
            </div>
            <div className="text-xs text-slate-500">
              RUT: {emp ? emp.rut : cli?.rut ?? 'Sin RUT'} · Contacto: {cli?.nombre} ({cli?.email})
            </div>
          </div>

          <div className="rounded-xl border border-slate-200 bg-white p-3">
            <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400">Responsable Asignado PCG</span>
            <div className="mt-1 flex items-center gap-2">
              <Avatar name={resp?.nombre ?? 'Staff'} photo={resp?.photo} color={resp?.color} size={32} />
              <div>
                <div className="text-sm font-bold text-slate-900">{resp?.nombre ?? 'Por asignar'}</div>
                <div className="text-xs text-slate-500">{resp?.cargo ?? resp?.rolEtiqueta}</div>
              </div>
            </div>
          </div>
        </div>

        {/* Entregables y Compromisos */}
        <div className="rounded-xl border border-violet-100 bg-violet-50/60 p-3.5">
          <span className="text-xs font-bold uppercase tracking-wider text-violet-800">Entregables y Frecuencia</span>
          <div className="mt-1 text-sm font-semibold text-violet-950">
            📦 {contrato.frecuenciaEntregables ?? 'Entregas periódicas coordinadas según contrato'}
          </div>
          <div className="mt-1 text-xs text-slate-600">{contrato.descripcion}</div>
        </div>

        {/* Desglose Económico */}
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          <div className="rounded-xl border border-slate-200 bg-white p-3 text-center">
            <div className="text-xs text-slate-400 font-medium">Duración Total</div>
            <div className="mt-1 text-lg font-black text-slate-900">{contrato.duracionMeses} meses</div>
          </div>
          <div className="rounded-xl border border-slate-200 bg-white p-3 text-center">
            <div className="text-xs text-slate-400 font-medium">Tarifa Mensual</div>
            <div className="mt-1 text-lg font-black text-emerald-700">
              ${contrato.montoMensual.toLocaleString('es-CL')}
            </div>
          </div>
          <div className="rounded-xl border border-slate-200 bg-white p-3 text-center">
            <div className="text-xs text-slate-400 font-medium">Valor Total Contrato</div>
            <div className="mt-1 text-lg font-black text-slate-900">
              ${contrato.montoTotalContrato.toLocaleString('es-CL')}
            </div>
          </div>
          <div className="rounded-xl border border-slate-200 bg-white p-3 text-center">
            <div className="text-xs text-slate-400 font-medium">Vigencia</div>
            <div className="mt-1 text-xs font-bold text-slate-800">
              {fmtFecha(contrato.fechaInicio)} al {fmtFecha(contrato.fechaFin)}
            </div>
          </div>
        </div>

        {contrato.notas && (
          <div className="rounded-xl border border-slate-200 bg-slate-50 p-3 text-xs text-slate-600">
            <strong className="text-slate-800">Notas / Acuerdos:</strong> {contrato.notas}
          </div>
        )}

        {/* Acciones de Renovación y Generación de OT */}
        <div className="rounded-2xl border border-slate-200 bg-slate-50 p-4">
          <span className="text-xs font-bold uppercase tracking-wider text-slate-600">Acciones del Contrato</span>
          <div className="mt-2.5 flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <span className="text-xs text-slate-600">Renovar por:</span>
              <select
                className="rounded-lg border border-slate-300 bg-white px-2 py-1 text-xs font-bold text-slate-800"
                value={mesesRenovar}
                onChange={(e) => setMesesRenovar(Number(e.target.value))}
              >
                <option value={1}>+1 mes adicional</option>
                <option value={3}>+3 meses adicionales (Trimestral)</option>
                <option value={6}>+6 meses adicionales</option>
                <option value={12}>+12 meses adicionales (Anual)</option>
              </select>
              <Btn size="sm" onClick={() => onRenovar(mesesRenovar)}>
                🔁 Confirmar Renovación
              </Btn>
            </div>

            <div className="flex items-center gap-2">
              <Btn size="sm" variant="secondary" onClick={onGenerarOT}>
                📋 Generar OT en Planner
              </Btn>
              <Btn size="sm" variant="secondary" onClick={onClose}>
                Cerrar
              </Btn>
            </div>
          </div>
        </div>
      </div>
    </Modal>
  )
}

export function EquipoDetailPage() {
  const { id } = useParams()
  const { db, user, mutate } = useStore()
  const sc = useScope()
  const nav = useNavigate()
  const [addOpen, setAddOpen] = useState(false)
  const [editOpen, setEditOpen] = useState(false)
  const [qrOpen, setQrOpen] = useState(false)

  const eq = sc.equipos.find((e) => e.id === Number(id))
  if (!eq) return <Empty>Equipo no encontrado o sin acceso.</Empty>

  const meta = TIPO_HW_META[eq.tipo] ?? TIPO_HW_META.OTRO
  const emp = db.empresas.find((e) => e.id === eq.empresaId)
  const hist = sc.intervenciones.filter((i) => i.equipoId === eq.id).sort((a, b) => b.fecha.localeCompare(a.fecha))
  const s = semaforo(eq)

  return (
    <>
      <PageHeader
        title={`${meta.icon} ${eq.codigo} · ${eq.marca} ${eq.modelo}`}
        subtitle={`${meta.label} · ${emp ? emp.razonSocial + ' · ' : ''}${eq.area} · Serie ${eq.serie || 'S/N'}`}
        actions={
          <>
            <Btn variant="secondary" onClick={() => setQrOpen(true)}>
              📱 Etiqueta QR
            </Btn>
            <Btn variant="secondary" onClick={() => nav(`/app/tickets?nuevo=1&equipos=${eq.id}`)}>
              Solicitar servicio / cotización
            </Btn>
            {sc.staff && (
              <>
                <Btn variant="secondary" onClick={() => setEditOpen(true)}>✏️ Editar activo / S/N</Btn>
                <Btn variant="secondary" onClick={() => setAddOpen(true)}>+ Registrar intervención</Btn>
                <Btn
                  onClick={() => {
                    let infId = 0
                    mutate((d) => {
                      const inf = crearInforme(d, {
                        tipo: 'EQUIPO',
                        equipoId: eq.id,
                        empresaId: eq.empresaId,
                        titulo: `Informe técnico de ${meta.short} ${eq.codigo} (${eq.marca} ${eq.modelo})`,
                        resumen: `Se detallan las especificaciones y las ${hist.length} intervención(es) realizadas al activo ${eq.codigo}. Garantía técnica vigente por ${d.config.condGarantiaDias} días.`,
                        visibleCliente: true,
                        generadoPor: user!.id,
                      })
                      infId = inf.id
                    })
                    nav(`/app/informes/${infId}`)
                  }}
                >
                  Generar informe del equipo
                </Btn>
              </>
            )}
          </>
        }
      />

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Card title={ES_COMPUTO(eq.tipo) ? 'Procesador y memoria' : 'Especificación principal'}>
          <div className="text-sm font-medium">{eq.cpu}</div>
          <div className="mt-1 text-xs text-slate-500">
            {ES_COMPUTO(eq.tipo) ? `${eq.ramGb} GB RAM · ${meta.label}` : meta.label}
          </div>
        </Card>
        <Card title={ES_COMPUTO(eq.tipo) ? 'Disipación y gráficos / discos' : 'Conectividad y detalle'}>
          <div className="text-sm font-medium">
            {ES_COMPUTO(eq.tipo) ? `Disipación ${eq.disipacion}` : eq.gpu}
          </div>
          <div className="mt-1 text-xs text-slate-500">
            {ES_COMPUTO(eq.tipo) ? `GPU / Disco: ${eq.gpu}` : `Ubicación: ${eq.area}`}
          </div>
        </Card>
        <Card title="Última mantención">
          <div className="text-sm font-medium">{fmtFecha(eq.ultimaMantencion)}</div>
          <div className="mt-1 text-xs text-slate-500">{hist.length} intervención(es) registradas</div>
        </Card>
        <Card title="Próxima mantención">
          <div className="flex items-center gap-2">
            <span className="text-sm font-medium">{fmtFecha(eq.proximaMantencion)}</span>
            <Badge tone={s.color === 'slate' ? 'slate' : s.color}>{s.label}</Badge>
          </div>
          {sc.staff && (
            <input
              type="date"
              className="mt-2 rounded border border-slate-200 px-2 py-0.5 text-xs"
              value={eq.proximaMantencion ?? ''}
              onChange={(e) => mutate((d) => { d.equipos.find((x) => x.id === eq.id)!.proximaMantencion = e.target.value || undefined })}
            />
          )}
        </Card>
      </div>

      <Card className="mt-6" title="Hoja de vida histórica del activo (Bitácora de intervenciones)">
        {hist.length === 0 ? (
          <Empty>Este equipo aún no registra intervenciones técnicas.</Empty>
        ) : (
          <ol className="space-y-4 border-l-2 border-emerald-500/40 pl-5">
            {hist.map((i) => {
              const tec = db.usuarios.find((u) => u.id === i.tecnicoId)
              const delta = i.tempAntes !== undefined && i.tempDespues !== undefined ? i.tempAntes - i.tempDespues : undefined
              return (
                <li key={i.id} className="relative rounded-xl border border-slate-200 bg-slate-50/70 p-4">
                  <span className="absolute -left-[27px] top-5 h-3 w-3 rounded-full bg-pcg-green ring-4 ring-white" />
                  <div className="flex flex-wrap items-center gap-2">
                    <Badge tone="green">{i.tipo}</Badge>
                    <h3 className="font-semibold text-slate-900">{i.titulo}</h3>
                    <span className="ml-auto text-xs text-slate-500">{fmtFecha(i.fecha)} · Ing./Téc. {tec?.nombre ?? 'PCG'}</span>
                  </div>
                  <p className="mt-2 text-sm text-slate-700">{i.detalle}</p>
                  {delta !== undefined && (
                    <div className="mt-3 inline-flex flex-wrap items-center gap-2 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-1.5 text-xs text-emerald-900">
                      <span>Temp. CPU antes: <b>{i.tempAntes} °C</b></span>
                      <span>→</span>
                      <span>Con mantención PCG: <b>{i.tempDespues} °C</b></span>
                      <Badge tone="green">-{delta} °C de reducción térmica</Badge>
                    </div>
                  )}
                  {i.checklist.length > 0 && (
                    <ul className="mt-3 flex flex-wrap gap-1.5">
                      {i.checklist.map((c) => (
                        <li key={c} className="rounded bg-white px-2 py-0.5 text-xs text-slate-600 shadow-xs">✓ {c}</li>
                      ))}
                    </ul>
                  )}
                  <div className="mt-2 flex flex-wrap items-center justify-between text-xs text-slate-500">
                    <span>Insumos: {i.insumos || '—'}</span>
                    <span>Garantía técnica: {i.garantiaDias} días</span>
                  </div>
                </li>
              )
            })}
          </ol>
        )}
      </Card>

      {addOpen && (
        <QuickIntervModal
          equipoId={eq.id}
          onClose={() => setAddOpen(false)}
          onSave={(data) => {
            mutate((d) => registrarIntervencion(d, data))
            setAddOpen(false)
          }}
        />
      )}

      {editOpen && (
        <EditarEquipoModal
          equipo={eq}
          onClose={() => setEditOpen(false)}
          onSave={(patch) => {
            mutate((d) => {
              const target = d.equipos.find((x) => x.id === eq.id)
              if (target) Object.assign(target, patch)
            })
            setEditOpen(false)
          }}
        />
      )}

      <QrEtiquetaModal
        open={qrOpen}
        onClose={() => setQrOpen(false)}
        codigo={eq.codigo}
        titulo={`${eq.marca} ${eq.modelo}`}
        subtitulo={eq.serie ? `S/N: ${eq.serie}` : emp?.razonSocial}
        clienteEmail={db.usuarios.find((u) => u.id === eq.usuarioId)?.email}
        clienteTelefono={db.usuarios.find((u) => u.id === eq.usuarioId)?.telefono}
      />
    </>
  )
}

function QuickIntervModal({
  equipoId,
  onClose,
  onSave,
}: {
  equipoId: number
  onClose: () => void
  onSave: (d: Omit<Intervencion, 'id' | 'fecha'>) => void
}) {
  const { user, db } = useStore()
  const [tipo, setTipo] = useState<Intervencion['tipo']>('PREVENTIVO')
  const [titulo, setTitulo] = useState('Mantención preventiva de hardware')
  const [detalle, setDetalle] = useState('Desarme completo, limpieza ultrasónica/aire, lubricación de ventiladores y cambio de pasta térmica premium.')
  const [antes, setAntes] = useState('84')
  const [despues, setDespues] = useState('47')
  const [insumos, setInsumos] = useState('Pasta térmica premium certificada')
  const [check, setCheck] = useState<string[]>(CHECKLIST_MANT.slice(0, 5))

  return (
    <Modal open onClose={onClose} title="Registrar intervención en hoja de vida" wide>
      <form
        className="grid gap-3 sm:grid-cols-2"
        onSubmit={(e) => {
          e.preventDefault()
          onSave({
            equipoId,
            tecnicoId: user!.id,
            tipo,
            titulo,
            detalle,
            tempAntes: antes ? Number(antes) : undefined,
            tempDespues: despues ? Number(despues) : undefined,
            checklist: check,
            insumos,
            garantiaDias: db.config.condGarantiaDias,
            visibleCliente: true,
          })
        }}
      >
        <Field label="Tipo de intervención">
          <select className={inputCls} value={tipo} onChange={(e) => setTipo(e.target.value as Intervencion['tipo'])}>
            {['PREVENTIVO', 'CORRECTIVO', 'UPGRADE', 'SOFTWARE', 'REPARACION_ELECTRONICA'].map((t) => <option key={t}>{t}</option>)}
          </select>
        </Field>
        <Field label="Título"><input className={inputCls} value={titulo} onChange={(e) => setTitulo(e.target.value)} required /></Field>
        <div className="sm:col-span-2"><Field label="Detalle técnico realizado"><textarea className={inputCls} rows={3} value={detalle} onChange={(e) => setDetalle(e.target.value)} required /></Field></div>
        <Field label="Temperatura CPU antes (°C, opcional)"><input type="number" className={inputCls} value={antes} onChange={(e) => setAntes(e.target.value)} /></Field>
        <Field label="Temperatura CPU después (°C, opcional)"><input type="number" className={inputCls} value={despues} onChange={(e) => setDespues(e.target.value)} /></Field>
        <div className="sm:col-span-2"><Field label="Insumos utilizados"><input className={inputCls} value={insumos} onChange={(e) => setInsumos(e.target.value)} /></Field></div>
        <div className="sm:col-span-2">
          <span className="mb-1 block text-xs font-medium text-slate-600">Checklist ejecutado</span>
          <div className="grid gap-1 sm:grid-cols-2">
            {CHECKLIST_MANT.map((c) => (
              <label key={c} className="flex items-center gap-2 text-sm">
                <input type="checkbox" checked={check.includes(c)} onChange={(e) => setCheck(e.target.checked ? [...check, c] : check.filter((x) => x !== c))} />
                {c}
              </label>
            ))}
          </div>
        </div>
        <div className="flex justify-end gap-2 sm:col-span-2">
          <Btn type="button" variant="secondary" onClick={onClose}>Cancelar</Btn>
          <Btn type="submit">Guardar intervención</Btn>
        </div>
      </form>
    </Modal>
  )
}

function EditarEquipoModal({
  equipo,
  onClose,
  onSave,
}: {
  equipo: Equipo
  onClose: () => void
  onSave: (patch: Partial<Equipo>) => void
}) {
  const [marca, setMarca] = useState(equipo.marca)
  const [modelo, setModelo] = useState(equipo.modelo)
  const [serie, setSerie] = useState(equipo.serie)
  const [area, setArea] = useState(equipo.area)
  const [cpu, setCpu] = useState(equipo.cpu)
  const [ramGb, setRamGb] = useState(equipo.ramGb)
  const [gpu, setGpu] = useState(equipo.gpu)
  const [disipacion, setDisipacion] = useState(equipo.disipacion)
  const esPC = ES_COMPUTO(equipo.tipo)

  return (
    <Modal open title={`Editar Activo TI: ${equipo.codigo}`} onClose={onClose}>
      <form
        className="space-y-4"
        onSubmit={(e) => {
          e.preventDefault()
          onSave({ marca, modelo, serie: serie.trim(), area, cpu, ramGb, gpu, disipacion })
        }}
      >
        <div className="rounded-xl border border-emerald-200 bg-emerald-50/60 p-3 text-xs text-emerald-950">
          <span className="font-bold">Identificación oficial:</span> Actualiza el número de serie de fábrica (S/N) para trazabilidad en soporte, garantías y búsqueda de órdenes de trabajo.
        </div>

        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Número de serie (S/N)" hint="Fabricante / Service Tag / Serial Number">
            <input
              className={inputCls}
              value={serie}
              onChange={(e) => setSerie(e.target.value)}
              placeholder="Ej: SN10037, 5CD1234XYZ o Service Tag"
              required
            />
          </Field>
          <Field label="Área / Ubicación"><input className={inputCls} value={area} onChange={(e) => setArea(e.target.value)} required /></Field>
          <Field label="Marca"><input className={inputCls} value={marca} onChange={(e) => setMarca(e.target.value)} required /></Field>
          <Field label="Modelo"><input className={inputCls} value={modelo} onChange={(e) => setModelo(e.target.value)} required /></Field>

          {esPC ? (
            <>
              <Field label="Procesador (CPU)"><input className={inputCls} value={cpu} onChange={(e) => setCpu(e.target.value)} required /></Field>
              <Field label="Memoria RAM (GB)"><input type="number" className={inputCls} value={ramGb} onChange={(e) => setRamGb(Number(e.target.value))} required /></Field>
              <Field label="Disipación">
                <select className={inputCls} value={disipacion} onChange={(e) => setDisipacion(e.target.value as Equipo['disipacion'])}>
                  <option value="STOCK">Stock (fábrica)</option>
                  <option value="AIRE">Por aire (torre)</option>
                  <option value="LIQUIDA">Refrigeración líquida</option>
                </select>
              </Field>
              <Field label="GPU / Almacenamiento"><input className={inputCls} value={gpu} onChange={(e) => setGpu(e.target.value)} required /></Field>
            </>
          ) : (
            <>
              <Field label="Especificación CPU / Sensor / Motor"><input className={inputCls} value={cpu} onChange={(e) => setCpu(e.target.value)} required /></Field>
              <Field label="Detalle / Conectividad / Discos"><input className={inputCls} value={gpu} onChange={(e) => setGpu(e.target.value)} required /></Field>
            </>
          )}
        </div>

        <div className="flex justify-end gap-2 border-t border-slate-200 pt-3">
          <Btn type="button" variant="secondary" onClick={onClose}>Cancelar</Btn>
          <Btn type="submit">Guardar cambios</Btn>
        </div>
      </form>
    </Modal>
  )
}

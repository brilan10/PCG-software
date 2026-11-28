import { useMemo, useState } from 'react'
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { useStore } from '@/lib/store'
import { useScope } from '@/lib/scope'
import { aceptarCotizacion, crearTicket, emitirCotizacion } from '@/lib/actions'
import type { Cotizacion, EstadoTicket, ItemCot, Servicio, Ticket } from '@/lib/types'
import { addDays, calcCot, fmtCLP, fmtFecha, fmtFechaHora, reglaDescuento, today } from '@/lib/util'
import { cotTone, ticketTone } from '@/lib/tones'
import { downloadCotizacionXlsx } from '@/lib/xlsx'
import AgendarHoraModal from '@/components/AgendarHoraModal'
import ModalCorregirServicioGamer from '@/components/ModalCorregirServicioGamer'
import { Badge, Btn, Card, Empty, Field, Modal, PageHeader, Table, inputCls, td } from '@/components/kit'

export function TicketsPage() {
  const { db, user, mutate } = useStore()
  const sc = useScope()
  const nav = useNavigate()
  const [params, setParams] = useSearchParams()
  const [agendarHora, setAgendarHora] = useState(false)
  const preEq = (params.get('equipos') ?? '').split(',').map(Number).filter(Boolean)
  const openNew = params.get('nuevo') === '1'
  const closeNew = () => setParams({}, { replace: true })

  return (
    <>
      <PageHeader
        title={sc.isClient ? 'Mis tickets y reservas' : 'Tickets de clientes'}
        subtitle="Solicitudes de cotización, reserva de hora para mantención y soporte técnico"
        actions={
          <div className="flex flex-wrap gap-2">
            <Btn variant="secondary" onClick={() => setAgendarHora(true)}>
              📅 Agendar Hora
            </Btn>
            <Btn onClick={() => setParams({ nuevo: '1' })}>+ Nuevo ticket</Btn>
          </div>
        }
      />

      {sc.tickets.length === 0 ? (
        <Empty>No hay tickets registrados todavía.</Empty>
      ) : (
        <Table head={['Código', 'Asunto y Hora Reservada', 'Tipo', 'Cliente / Empresa', 'Equipos', 'Estado', 'Creado', '']}>
          {[...sc.tickets].reverse().map((t) => {
            const emp = db.empresas.find((e) => e.id === t.empresaId)
            const cli = db.usuarios.find((u) => u.id === t.usuarioId)
            return (
              <tr key={t.id} className="hover:bg-slate-50">
                <td className={`${td} font-semibold`}>
                  <Link to={`/app/tickets/${t.id}`} className="text-emerald-700 hover:underline">{t.codigo}</Link>
                </td>
                <td className={td}>
                  <div className="font-medium text-slate-900">{t.asunto}</div>
                  {t.fechaCita && t.horaCita && (
                    <div className="text-[11px] font-bold text-emerald-700">
                      🕒 Hora reservada: {fmtFecha(t.fechaCita)} a las {t.horaCita} hrs
                    </div>
                  )}
                </td>
                <td className={td}><Badge>{t.tipo}</Badge></td>
                <td className={td}>
                  <div>{emp?.razonSocial ?? cli?.nombre}</div>
                  <div className="text-[11px] text-slate-400">{emp ? '🏢 Empresa B2B' : '👤 Cliente Natural'}</div>
                </td>
                <td className={td}>{t.cantEquipos} eq.</td>
                <td className={td}><Badge tone={ticketTone[t.estado]}>{t.estado.replace('_', ' ')}</Badge></td>
                <td className={`${td} text-xs text-slate-500`}>{fmtFechaHora(t.creado)}</td>
                <td className={`${td} text-right`}>
                  <div className="flex justify-end gap-2">
                    {t.otId && (
                      <Link to={`/app/ot?ot=${t.otId}`} className="text-xs font-bold text-indigo-700 hover:underline">
                        Ver OT →
                      </Link>
                    )}
                    <Link to={`/app/tickets/${t.id}`} className="text-xs font-medium text-pcg-green hover:underline">Abrir →</Link>
                  </div>
                </td>
              </tr>
            )
          })}
        </Table>
      )}

      {agendarHora && (
        <AgendarHoraModal
          onClose={() => setAgendarHora(false)}
          onSuccess={(newOtId) => nav(`/app/ot?ot=${newOtId}`)}
        />
      )}

      {openNew && (
        <NuevoTicketModal
          preselected={preEq}
          onClose={closeNew}
          onCreate={(data) => {
            let tid = 0
            mutate((d) => {
              const t = crearTicket(d, user!, data)
              tid = t.id
            })
            closeNew()
            nav(`/app/tickets/${tid}`)
          }}
        />
      )}
    </>
  )
}

function NuevoTicketModal({
  preselected,
  onClose,
  onCreate,
}: {
  preselected: number[]
  onClose: () => void
  onCreate: (d: {
    tipo: Ticket['tipo']
    asunto: string
    descripcion: string
    equipoIds: number[]
    cantEquipos: number
    usuarioId?: number
    empresaId?: number
    clienteTipo?: 'EMPRESA' | 'PERSONA'
  }) => void
}) {
  const { db, user } = useStore()
  const isStaff = user?.rol === 'ADMIN' || user?.rol === 'DOC_PROCESS' || user?.rol === 'WORKER'
  const [clienteTipo, setClienteTipo] = useState<'PERSONA' | 'EMPRESA'>('PERSONA')
  const [selectedUsuarioId, setSelectedUsuarioId] = useState<number>(() => {
    if (!isStaff) return user?.id ?? 1
    const primerCli = db.usuarios.find((u) => u.rol === 'CLIENTE_PERSONA')
    return primerCli?.id ?? user?.id ?? 1
  })
  const [selectedEmpresaId, setSelectedEmpresaId] = useState<number>(() => db.empresas[0]?.id ?? 1)

  const [tipo, setTipo] = useState<Ticket['tipo']>('COTIZACION')
  const [asunto, setAsunto] = useState(preselected.length ? `Cotización mantención (${preselected.length} equipo(s))` : '')
  const [descripcion, setDescripcion] = useState('')
  const [cantManual, setCantManual] = useState(preselected.length || 1)
  const [tiposRef, setTiposRef] = useState<string[]>(['PC Torre / Escritorio', 'Laptop / Notebook'])

  const cant = Math.max(1, cantManual)
  const dcto = reglaDescuento(db, cant)

  const CATEGORIAS_TICKET = [
    '🖥️ PC Torre / Escritorio',
    '💻 Laptop / Notebook',
    '🗄️ Servidor',
    '🖨️ Impresora',
    '📹 Cámara CCTV',
    '📡 Red / Switch',
    '🔋 UPS',
  ]

  const toggleCat = (c: string) =>
    setTiposRef((prev) => (prev.includes(c) ? prev.filter((x) => x !== c) : [...prev, c]))

  return (
    <Modal open onClose={onClose} title="Solicitar nuevo ticket / cotización" wide>
      <form
        className="space-y-3.5"
        onSubmit={(e) => {
          e.preventDefault()
          const detalleCategorias =
            tiposRef.length > 0 ? `\n\nTipos de equipo indicados: ${tiposRef.join(', ')}.` : ''
          onCreate({
            tipo,
            asunto,
            descripcion: `${descripcion.trim()}${detalleCategorias}`,
            equipoIds: [],
            cantEquipos: cant,
            usuarioId: isStaff ? selectedUsuarioId : user?.id,
            empresaId: isStaff ? (clienteTipo === 'EMPRESA' ? selectedEmpresaId : undefined) : user?.empresaId,
            clienteTipo: isStaff ? clienteTipo : (user?.empresaId ? 'EMPRESA' : 'PERSONA'),
          })
        }}
      >
        {/* Selector de Tipo de Cuenta para Staff / Técnico */}
        {isStaff && (
          <div className="rounded-xl border border-slate-200 bg-slate-50/80 p-3 space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs font-bold text-slate-700">Tipo de Cuenta / Cliente para este Ticket:</span>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => setClienteTipo('PERSONA')}
                  className={`rounded-lg px-2.5 py-1 text-xs font-bold transition flex items-center gap-1 ${
                    clienteTipo === 'PERSONA'
                      ? 'bg-sky-600 text-white shadow-xs'
                      : 'bg-white text-slate-700 border border-slate-200 hover:bg-slate-100'
                  }`}
                >
                  👤 Persona Natural / Particular (B2C)
                </button>
                <button
                  type="button"
                  onClick={() => setClienteTipo('EMPRESA')}
                  className={`rounded-lg px-2.5 py-1 text-xs font-bold transition flex items-center gap-1 ${
                    clienteTipo === 'EMPRESA'
                      ? 'bg-indigo-600 text-white shadow-xs'
                      : 'bg-white text-slate-700 border border-slate-200 hover:bg-slate-100'
                  }`}
                >
                  🏢 Empresa B2B (Corporativo)
                </button>
              </div>
            </div>

            {clienteTipo === 'PERSONA' ? (
              <div>
                <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                  Cliente Particular (Persona Natural):
                </label>
                <select
                  className={`${inputCls} bg-white text-xs`}
                  value={selectedUsuarioId}
                  onChange={(e) => setSelectedUsuarioId(Number(e.target.value))}
                >
                  {db.usuarios
                    .filter((u) => u.rol === 'CLIENTE_PERSONA' || u.rol === 'CLIENTE_EMPRESA' || u.id === user?.id)
                    .map((u) => (
                      <option key={u.id} value={u.id}>
                        {u.nombre} ({u.email}) · {u.rut ?? 'Sin RUT'}
                      </option>
                    ))}
                </select>
              </div>
            ) : (
              <div>
                <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                  Empresa Corporativa B2B:
                </label>
                <select
                  className={`${inputCls} bg-white text-xs`}
                  value={selectedEmpresaId}
                  onChange={(e) => {
                    const empId = Number(e.target.value)
                    setSelectedEmpresaId(empId)
                    const empUser = db.usuarios.find((u) => u.empresaId === empId)
                    if (empUser) setSelectedUsuarioId(empUser.id)
                  }}
                >
                  {db.empresas.map((e) => (
                    <option key={e.id} value={e.id}>
                      {e.razonSocial} (RUT: {e.rut}) · {e.ciudad}
                    </option>
                  ))}
                </select>
              </div>
            )}
          </div>
        )}
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Tipo de solicitud">
            <select className={inputCls} value={tipo} onChange={(e) => setTipo(e.target.value as Ticket['tipo'])}>
              <option value="COTIZACION">Solicitar cotización</option>
              <option value="MANTENCION">Agendar mantención</option>
              <option value="SOPORTE">Soporte / falla técnica</option>
              <option value="CONSULTA">Consulta general</option>
            </select>
          </Field>
          <Field label="Cantidad de equipos">
            <input
              type="number"
              min={1}
              className={inputCls}
              value={cant}
              onChange={(e) => setCantManual(Number(e.target.value))}
            />
          </Field>
        </div>

        {dcto > 0 && (
          <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-xs text-emerald-900">
            ✓ Por incluir <b>{cant} equipos</b> calificas automáticamente a un <b>{dcto}% de descuento por volumen</b> o tarifa de Convenio Corporativo.
          </div>
        )}

        <div>
          <span className="mb-1.5 block text-xs font-semibold text-slate-600">
            ¿Qué tipo de equipos necesitas atender o cotizar? (opcional)
          </span>
          <div className="flex flex-wrap gap-1.5">
            {CATEGORIAS_TICKET.map((cat) => {
              const active = tiposRef.includes(cat)
              return (
                <button
                  key={cat}
                  type="button"
                  onClick={() => toggleCat(cat)}
                  className={`rounded-xl border px-3 py-1.5 text-xs font-semibold transition ${
                    active
                      ? 'border-emerald-500 bg-emerald-50 text-emerald-900 shadow-2xs'
                      : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
                  }`}
                >
                  {cat}
                </button>
              )
            })}
          </div>
        </div>

        <Field label="Asunto">
          <input
            className={inputCls}
            value={asunto}
            onChange={(e) => setAsunto(e.target.value)}
            required
            placeholder="Ej: Cotización convenio mantención parque informático"
          />
        </Field>
        <Field label="Descripción o requerimiento">
          <textarea
            className={inputCls}
            rows={4}
            value={descripcion}
            onChange={(e) => setDescripcion(e.target.value)}
            required
            placeholder="Indica qué necesitas realizar, síntomas de los equipos, horario preferido o si requieres paquete con Windows / Office / Avast…"
          />
        </Field>

        <div className="flex justify-end gap-2 pt-2">
          <Btn type="button" variant="secondary" onClick={onClose}>Cancelar</Btn>
          <Btn type="submit">Enviar ticket</Btn>
        </div>
      </form>
    </Modal>
  )
}

export function TicketDetailPage() {
  const { id } = useParams()
  const nav = useNavigate()
  const { db, user, mutate } = useStore()
  const sc = useScope()
  const [texto, setTexto] = useState('')
  const [interno, setInterno] = useState(false)
  const [modalCotizar, setModalCotizar] = useState(false)
  const [modalAsociar, setModalAsociar] = useState(false)
  const [cotParaAgendar, setCotParaAgendar] = useState<Cotizacion | null>(null)
  const [corregirGamerOtId, setCorregirGamerOtId] = useState<number | null>(null)

  const t = sc.tickets.find((x) => x.id === Number(id))
  if (!t) return <Empty>Ticket no encontrado.</Empty>

  const emp = db.empresas.find((e) => e.id === t.empresaId)
  const cli = db.usuarios.find((u) => u.id === t.usuarioId)
  const cots = db.cotizaciones.filter((c) => c.ticketId === t.id && (sc.staff || c.estado !== 'BORRADOR'))
  const canQuote = user!.rol === 'ADMIN' || user!.rol === 'DOC_PROCESS'

  const otVinculadaId = t.otId || cots.find((c) => c.otId)?.otId

  return (
    <>
      <PageHeader
        title={`${t.codigo} · ${t.asunto}`}
        subtitle={`${emp?.razonSocial ?? cli?.nombre} · ${t.cantEquipos} equipo(s)`}
        actions={
          canQuote && (
            <div className="flex flex-wrap items-center gap-2">
              {otVinculadaId && (
                <button
                  type="button"
                  onClick={() => setCorregirGamerOtId(otVinculadaId)}
                  className="rounded-xl border border-amber-300 bg-amber-50 px-3 py-2 text-xs font-extrabold text-amber-950 hover:bg-amber-100 transition shadow-2xs"
                  title="Si el cliente agendó PC normal pero es Gamer o Empresa, corrige el servicio y envía cotización de inmediato"
                >
                  🎮 Corregir Servicio a Gamer / Re-cotizar
                </button>
              )}
              <Btn variant="secondary" onClick={() => setModalAsociar(true)}>
                🔗 Asociar cotización existente
              </Btn>
              <Btn onClick={() => setModalCotizar(true)}>
                + Cotizar Servicios de PCG SPA
              </Btn>
            </div>
          )
        }
      />

      <div className="grid gap-6 lg:grid-cols-3">
        <div className="space-y-4 lg:col-span-2">
          <Card title="Detalle de la solicitud" action={<Badge tone={ticketTone[t.estado]}>{t.estado.replace('_', ' ')}</Badge>}>
            <p className="text-sm text-slate-700">{t.descripcion}</p>
            {t.equipoIds.length > 0 && (
              <div className="mt-4">
                <div className="mb-1 text-xs font-medium text-slate-500">Equipos incluidos en el ticket:</div>
                <div className="flex flex-wrap gap-1.5">
                  {t.equipoIds.map((eid) => {
                    const eq = db.equipos.find((x) => x.id === eid)
                    return eq ? (
                      <Link key={eid} to={`/app/equipos/${eid}`} className="rounded-md border border-slate-200 bg-slate-50 px-2 py-1 text-xs hover:bg-slate-100">
                        <b>{eq.codigo}</b> · {eq.marca} {eq.modelo}
                      </Link>
                    ) : null
                  })}
                </div>
              </div>
            )}
          </Card>

          <Card title="Conversación del ticket">
            <ul className="space-y-3">
              {t.mensajes.filter((m) => sc.staff || !m.interno).map((m, i) => {
                const autor = db.usuarios.find((u) => u.id === m.usuarioId)
                return (
                  <li key={i} className={`rounded-lg p-3 text-sm ${m.interno ? 'border border-amber-200 bg-amber-50' : 'bg-slate-50'}`}>
                    <div className="flex items-center justify-between text-xs text-slate-500">
                      <span><b>{autor?.nombre}</b> {m.interno && <Badge tone="amber">Nota interna (solo staff)</Badge>}</span>
                      <span>{fmtFechaHora(m.fecha)}</span>
                    </div>
                    <p className="mt-1 text-slate-800">{m.texto}</p>
                  </li>
                )
              })}
              {t.mensajes.length === 0 && <li className="text-sm text-slate-400">Aún no hay mensajes en este ticket.</li>}
            </ul>

            <form
              className="mt-4 space-y-2"
              onSubmit={(e) => {
                e.preventDefault()
                if (!texto.trim()) return
                mutate((d) => {
                  d.tickets.find((x) => x.id === t.id)!.mensajes.push({
                    usuarioId: user!.id,
                    texto: texto.trim(),
                    interno: sc.staff ? interno : false,
                    fecha: new Date().toISOString(),
                  })
                })
                setTexto('')
              }}
            >
              <textarea className={inputCls} rows={2} placeholder="Escribir respuesta…" value={texto} onChange={(e) => setTexto(e.target.value)} />
              <div className="flex items-center justify-between">
                {sc.staff ? (
                  <label className="flex items-center gap-2 text-xs text-slate-600">
                    <input type="checkbox" checked={interno} onChange={(e) => setInterno(e.target.checked)} />
                    Nota interna (oculta para el cliente)
                  </label>
                ) : <span />}
                <Btn type="submit" size="sm">Enviar mensaje</Btn>
              </div>
            </form>
          </Card>
        </div>

        <div className="space-y-4">
          {canQuote && (
            <Card title="Estado del ticket">
              <select
                className={inputCls}
                value={t.estado}
                onChange={(e) => mutate((d) => { d.tickets.find((x) => x.id === t.id)!.estado = e.target.value as EstadoTicket })}
              >
                {(['ABIERTO', 'EN_COTIZACION', 'COTIZADO', 'ACEPTADO', 'CERRADO', 'CANCELADO'] as EstadoTicket[]).map((s) => (
                  <option key={s} value={s}>{s.replace('_', ' ')}</option>
                ))}
              </select>
            </Card>
          )}

          <Card
            title="Cotizaciones asociadas"
            action={
              canQuote ? (
                <div className="flex items-center gap-1.5">
                  <Btn size="sm" onClick={() => setModalCotizar(true)}>
                    + Cotizar
                  </Btn>
                  <Btn size="sm" variant="secondary" onClick={() => setModalAsociar(true)}>
                    🔗 Asociar
                  </Btn>
                </div>
              ) : undefined
            }
          >
            {cots.length === 0 ? (
              <div className="rounded-xl border border-dashed border-emerald-300 bg-gradient-to-b from-emerald-50/60 to-white p-4 text-center">
                <div className="mb-1 text-2xl">📑</div>
                <div className="text-xs font-bold text-slate-800">Sin cotizaciones emitidas aún</div>
                <p className="mt-1 text-[11px] text-slate-500">
                  Presupuesta los servicios de PCG SPA (mantención hardware, Windows/Office, Avast, diseño de logos/tarjetas, web o software) directamente vinculados a este ticket.
                </p>
                {canQuote && (
                  <div className="mt-3 flex flex-col gap-2 sm:flex-row sm:justify-center">
                    <Btn size="sm" onClick={() => setModalCotizar(true)}>
                      + Cotizar Servicios de PCG SPA
                    </Btn>
                    <Btn size="sm" variant="secondary" onClick={() => setModalAsociar(true)}>
                      🔗 Vincular Cotización Existente
                    </Btn>
                  </div>
                )}
              </div>
            ) : (
              <div className="space-y-3">
                <ul className="space-y-2.5 text-sm">
                  {cots.map((c) => {
                    const firstItem = c.items[0]?.descripcion?.split('\n')[0] ?? 'Servicios PCG'
                    const extraItemsCount = c.items.length - 1
                    return (
                      <li
                        key={c.id}
                        onClick={() => nav(`/app/cotizaciones/${c.id}`)}
                        className="group cursor-pointer rounded-xl border border-slate-200 bg-white p-3 shadow-2xs transition hover:border-emerald-500 hover:shadow-md hover:bg-emerald-50/20"
                        title={`Hacer clic para abrir la cotización ${c.numero}`}
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div>
                            <div className="font-extrabold text-emerald-700 group-hover:underline flex items-center gap-1">
                              <span>{c.numero}</span>
                              <span className="text-[11px] text-slate-400 group-hover:text-emerald-700">↗</span>
                            </div>
                            <div className="mt-0.5 text-[11px] text-slate-600 line-clamp-1">
                              {firstItem} {extraItemsCount > 0 && `(+${extraItemsCount} ítem${extraItemsCount > 1 ? 's' : ''})`}
                            </div>
                          </div>
                          <div className="text-right">
                            <div className="font-extrabold text-slate-900">{fmtCLP(c.total)}</div>
                            <Badge tone={cotTone[c.estado]}>{c.estado}</Badge>
                          </div>
                        </div>

                        {/* Si ya tiene OT generada */}
                        {c.otId && (() => {
                          const ot = db.ots.find((o) => o.id === c.otId)
                          return ot ? (
                            <div
                              onClick={(e) => e.stopPropagation()}
                              className="mt-2 rounded-lg border border-emerald-300 bg-emerald-50/80 px-2.5 py-1.5 text-xs flex items-center justify-between"
                            >
                              <span className="font-bold text-emerald-950 flex items-center gap-1.5">
                                <span>🛠️ OT Creada:</span>
                                <Link to="/app/ordenes-trabajo" className="underline font-extrabold text-emerald-800 hover:text-emerald-950">
                                  {ot.codigo}
                                </Link>
                                {ot.horaCita && <span className="text-[11px] text-slate-500">({fmtFecha(ot.inicio)} · {ot.horaCita} hrs)</span>}
                              </span>
                              <Badge tone="green">{ot.estado}</Badge>
                            </div>
                          ) : null
                        })()}

                        {/* Botón de aceptación y agendamiento interactivo */}
                        {c.estado !== 'ACEPTADA' && c.estado !== 'RECHAZADA' && !c.otId && (
                          <div className="mt-2.5 pt-2 border-t border-slate-100" onClick={(e) => e.stopPropagation()}>
                            <button
                              type="button"
                              onClick={() => setCotParaAgendar(c)}
                              className="w-full rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-extrabold text-white hover:bg-emerald-700 transition shadow-xs flex items-center justify-center gap-1.5"
                            >
                              <span>✓ {canQuote ? 'Aceptar y Convertir a OT' : 'Aceptar Cotización y Agendar Técnico'}</span>
                              <span>→</span>
                            </button>
                          </div>
                        )}

                        <div className="mt-2.5 flex items-center justify-between border-t border-slate-100 pt-2 text-xs">
                          <span className="text-[11px] text-slate-400">📅 {fmtFecha(c.fecha)}</span>
                          <div className="flex items-center gap-2" onClick={(e) => e.stopPropagation()}>
                            <button
                              type="button"
                              onClick={() => downloadCotizacionXlsx(db, c)}
                              className="text-[11px] font-semibold text-slate-600 hover:text-emerald-700 hover:underline"
                            >
                              📥 Excel
                            </button>
                            <span
                              onClick={() => nav(`/app/cotizaciones/${c.id}`)}
                              className="text-[11px] font-bold text-emerald-700 hover:underline cursor-pointer"
                            >
                              Ver cotización →
                            </span>
                            {canQuote && (
                              <button
                                type="button"
                                onClick={() => {
                                  if (confirm(`¿Desvincular la cotización ${c.numero} de este ticket?`)) {
                                    mutate((d) => {
                                      const found = d.cotizaciones.find((x) => x.id === c.id)
                                      if (found) found.ticketId = undefined
                                    })
                                  }
                                }}
                                className="text-[11px] font-semibold text-rose-500 hover:text-rose-700 hover:underline"
                              >
                                Desvincular
                              </button>
                            )}
                          </div>
                        </div>
                      </li>
                    )
                  })}
                </ul>

                {canQuote && (
                  <div className="flex gap-2 pt-1 border-t border-slate-100">
                    <button
                      type="button"
                      onClick={() => setModalCotizar(true)}
                      className="flex-1 rounded-lg border border-dashed border-emerald-300 bg-emerald-50/50 py-1.5 text-xs font-bold text-emerald-800 hover:bg-emerald-100/70 transition"
                    >
                      + Cotizar otro servicio
                    </button>
                    <button
                      type="button"
                      onClick={() => setModalAsociar(true)}
                      className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-600 hover:bg-slate-50 transition"
                    >
                      🔗 Vincular otra
                    </button>
                  </div>
                )}
              </div>
            )}
          </Card>
        </div>
      </div>

      {modalCotizar && (
        <ModalCotizarServiciosTicket
          ticket={t}
          onClose={() => setModalCotizar(false)}
        />
      )}

      {modalAsociar && (
        <ModalAsociarCotizacion
          ticket={t}
          onClose={() => setModalAsociar(false)}
        />
      )}

      {cotParaAgendar && (
        <ModalAceptarCotizacionYAgendar
          cotizacion={cotParaAgendar}
          ticket={t}
          onClose={() => setCotParaAgendar(null)}
        />
      )}

      {corregirGamerOtId && db.ots.find((o) => o.id === corregirGamerOtId) && (
        <ModalCorregirServicioGamer
          ot={db.ots.find((o) => o.id === corregirGamerOtId)!}
          onClose={() => setCorregirGamerOtId(null)}
        />
      )}
    </>
  )
}

/** Modal para armar y emitir una cotización de servicios PCG SPA directamente vinculada al ticket */
function ModalCotizarServiciosTicket({
  ticket,
  onClose,
}: {
  ticket: Ticket
  onClose: () => void
}) {
  const { db, user, mutate } = useStore()
  const emp = db.empresas.find((e) => e.id === ticket.empresaId)
  const cli = db.usuarios.find((u) => u.id === ticket.usuarioId)

  // Tipo de cuenta y tarifa dinámico (Persona Natural o Empresa B2B)
  const [tipoCuenta, setTipoCuenta] = useState<'PERSONA' | 'EMPRESA'>(() => {
    if (ticket.clienteTipo) return ticket.clienteTipo
    if (ticket.empresaId || cli?.rol === 'CLIENTE_EMPRESA') return 'EMPRESA'
    return 'PERSONA'
  })

  const [modo, setModo] = useState<ItemCotModo>(() => {
    const isEmp = Boolean(ticket.clienteTipo === 'EMPRESA' || ticket.empresaId || cli?.rol === 'CLIENTE_EMPRESA')
    return isEmp ? 'CONVENIO' : 'CRITERIO'
  })
  const [cantEquipos, setCantEquipos] = useState<number>(ticket.cantEquipos || 1)
  const [paqueteId, setPaqueteId] = useState<number>(0)
  const [filtroCat, setFiltroCat] = useState<'TODOS' | 'DIAGNOSTICO' | 'HARDWARE' | 'SEGURIDAD' | 'WEB' | 'DISENO' | 'SOFTWARE'>('TODOS')
  const [busquedaServicio, setBusquedaServicio] = useState<string>('')

  // Descuento a criterio
  const [dctoPct, setDctoPct] = useState<number>(0)
  const [dctoMonto, setDctoMonto] = useState<number>(0)
  const [motivo, setMotivo] = useState<string>('')

  // Planificación técnica
  const javierStaff = db.usuarios.find((u) => u.nombre.toLowerCase().includes('javier'))
  const defaultWorkerId = javierStaff?.id ?? db.usuarios.find((u) => (u.rol === 'WORKER' || u.rol === 'ADMIN') && u.activo)?.id ?? 1
  const [planInicio, setPlanInicio] = useState(today())
  const [planFin, setPlanFin] = useState(addDays(today(), 4))
  const [tecnicoId, setTecnicoId] = useState<number>(defaultWorkerId)
  const [crearOt, setCrearOt] = useState<boolean>(false)

  // Helper de cálculo de precios según tipo de cuenta
  const getPreciosServicio = (s: (typeof db.servicios)[number], cantEq = cantEquipos, tipoTarget = tipoCuenta) => {
    const isPersona = tipoTarget === 'PERSONA'
    const normal = isPersona ? (s.tarifaCliente ?? s.normal) : (s.tarifaEmpresa ?? s.normal)
    const convenio = isPersona
      ? (cantEq >= 3 && modo === 'CONVENIO' ? Math.max(0, normal - 4000) : normal)
      : (s.convenio || Math.max(0, normal - 4000))
    return { normal, convenio }
  }

  // Cambio reactivo de tipo de cuenta: recalcula de inmediato los precios unitarios
  const cambiarTipoCuenta = (nuevoTipo: 'PERSONA' | 'EMPRESA') => {
    setTipoCuenta(nuevoTipo)
    setModo(nuevoTipo === 'EMPRESA' ? 'CONVENIO' : 'CRITERIO')
    setItems((prev) =>
      prev.map((it) => {
        if (!it.servicioId) return it
        const s = db.servicios.find((x) => x.id === it.servicioId)
        if (!s) return it
        if (s.codigo === 'DIAG-REVISION') {
          return { ...it, normal: 7990, convenio: 7990 }
        }
        const { normal, convenio } = getPreciosServicio(s, cantEquipos, nuevoTipo)
        return {
          ...it,
          normal,
          convenio,
        }
      }),
    )
  }

  // Construir ítems a partir de paquete considerando tarifas del cliente
  const buildFromPack = (pid: number, n: number, tipoTarget = tipoCuenta): ItemCot[] => {
    const p = db.paquetes.find((x) => x.id === pid)
    if (!p) return []
    return p.servicioIds.map((sid) => {
      const s = db.servicios.find((x) => x.id === sid)!
      const { normal, convenio } = getPreciosServicio(s, n, tipoTarget)
      return {
        servicioId: s.id,
        descripcion: `${s.nombre}\n(${s.descripcion})`,
        cantidad: n,
        normal,
        convenio,
      }
    })
  }

  const [items, setItems] = useState<ItemCot[]>(() => {
    // Al presupuestar desde un ticket para análisis de equipo:
    // NO precargar paquetes completos de mantención. Iniciar únicamente con
    // "Revisión y diagnóstico de equipo informático" ($7.990) para analizar el equipo.
    const srvDiag = db.servicios.find((s) => s.codigo === 'DIAG-REVISION')
    const cantEq = ticket.cantEquipos || 1
    return [
      {
        servicioId: srvDiag?.id ?? 48,
        descripcion: srvDiag ? `${srvDiag.nombre}\n(${srvDiag.descripcion})` : 'Revisión y diagnóstico de equipo informático (Taller PCG)',
        cantidad: cantEq,
        normal: 7990,
        convenio: 7990,
      },
    ]
  })

  const cargarSoloRevision = () => {
    setPaqueteId(0)
    const srvDiag = db.servicios.find((s) => s.codigo === 'DIAG-REVISION')
    setItems([
      {
        servicioId: srvDiag?.id ?? 48,
        descripcion: srvDiag ? `${srvDiag.nombre}\n(${srvDiag.descripcion})` : 'Revisión y diagnóstico de equipo informático (Taller PCG)',
        cantidad: cantEquipos,
        normal: 7990,
        convenio: 7990,
      },
    ])
  }

  const vaciarLista = () => {
    setPaqueteId(0)
    setItems([])
  }

  const applyPack = (pid: number) => {
    setPaqueteId(pid)
    const n = pid === 5 || pid === 6 ? 1 : cantEquipos
    setItems(buildFromPack(pid, n))
  }

  const addServicio = (s: (typeof db.servicios)[number]) => {
    const isSingle = s.codigo.startsWith('DIS-') || s.codigo.startsWith('WEB-') || s.codigo.startsWith('SOFT-')
    const { normal, convenio } = getPreciosServicio(s)
    setItems((prev) => [
      ...prev,
      {
        servicioId: s.id,
        descripcion: `${s.nombre}\n(${s.descripcion})`,
        cantidad: isSingle ? 1 : cantEquipos,
        normal,
        convenio,
      },
    ])
  }

  const addCustomItem = () => {
    setItems((prev) => [
      ...prev,
      {
        descripcion: 'Repuesto o Servicio personalizado adicional (ej: Disco SSD 1TB Kingston NVMe)',
        cantidad: 1,
        normal: 45000,
        convenio: 38000,
      },
    ])
  }

  const totals = calcCot(db, items, cantEquipos, modo, { pct: dctoPct, monto: dctoMonto })
  const staffTecnicos = db.usuarios.filter((u) => u.rol === 'WORKER' || u.rol === 'ADMIN' || u.rol === 'DOC_PROCESS')

  const handleCrear = (enviarAlCrear: boolean) => {
    if (items.length === 0) {
      alert('Debes agregar al menos un servicio o ítem a la cotización.')
      return
    }

    let cotNumero = ''

    mutate((d) => {
      const c = emitirCotizacion(d, {
        ticketId: ticket.id,
        usuarioId: ticket.usuarioId,
        empresaId: tipoCuenta === 'EMPRESA' ? (ticket.empresaId ?? emp?.id) : undefined,
        emailDestino: cli?.email,
        enviarAlCrear,
        paqueteId,
        modo,
        descuentoCriterioPct: dctoPct || undefined,
        descuentoCriterioMonto: dctoMonto || undefined,
        motivoDescuento: motivo.trim() || undefined,
        planInicio,
        planFin,
        planTecnicoId: tecnicoId,
        crearOtInmediata: crearOt,
        items,
        cantEquipos,
        emitidaPor: user!.id,
      })
      cotNumero = c.numero

      // Registrar mensaje en el ticket
      const tk = d.tickets.find((x) => x.id === ticket.id)
      if (tk) {
        tk.estado = enviarAlCrear ? 'COTIZADO' : 'EN_COTIZACION'
        tk.mensajes.push({
          usuarioId: user!.id,
          texto: `📋 Cotización ${cotNumero} generada y asociada por un total de $${c.total.toLocaleString('es-CL')} (${c.items.length} ítems presupuestados · Tarifa ${tipoCuenta === 'PERSONA' ? 'Persona Natural' : 'Empresa B2B'}).`,
          interno: false,
          fecha: new Date().toISOString(),
        })
      }
    })

    onClose()
  }

  // Filtrar catálogo de servicios por categoría y búsqueda de texto
  const serviciosFiltrados = useMemo(() => {
    return db.servicios.filter((s: Servicio) => {
      if (filtroCat === 'DIAGNOSTICO') {
        if (!s.codigo.startsWith('DIAG-') && !s.codigo.startsWith('TRAS-')) return false
      } else if (filtroCat === 'HARDWARE') {
        if (
          !s.codigo.startsWith('MANT-') &&
          !s.codigo.startsWith('SO-') &&
          !s.codigo.startsWith('DRIVERS') &&
          !s.codigo.startsWith('HW-') &&
          !s.codigo.startsWith('REP-')
        )
          return false
      } else if (filtroCat === 'SEGURIDAD') {
        if (!s.codigo.startsWith('AVAST-') && !s.codigo.startsWith('DASH-')) return false
      } else if (filtroCat === 'WEB') {
        if (!s.codigo.startsWith('WEB-')) return false
      } else if (filtroCat === 'DISENO') {
        if (!s.codigo.startsWith('DIS-')) return false
      } else if (filtroCat === 'SOFTWARE') {
        if (!s.codigo.startsWith('SOFT-') && !s.codigo.startsWith('LIC-')) return false
      }

      if (!busquedaServicio.trim()) return true
      const q = busquedaServicio.trim().toLowerCase()
      const text = `${s.codigo} ${s.nombre} ${s.categoria ?? ''} ${s.descripcion ?? ''}`.toLowerCase()
      return q.split(/\s+/).every((t) => text.includes(t))
    })
  }, [db.servicios, filtroCat, busquedaServicio])

  return (
    <Modal open onClose={onClose} title={`Cotizar Servicios de PCG SPA · Ticket ${ticket.codigo}`} wide>
      <div className="space-y-4 max-h-[80vh] overflow-y-auto pr-1">
        {/* Encabezado contextual del ticket y cliente */}
        <div className="rounded-xl border border-emerald-200 bg-emerald-50/70 p-3.5 text-xs text-slate-800">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <span className="font-extrabold text-emerald-950">Cliente / Cuenta:</span>{' '}
              <span className="font-semibold text-slate-900">{emp?.razonSocial ?? cli?.nombre}</span>
              {emp?.rut && <span className="text-slate-500"> (RUT {emp.rut})</span>}
            </div>
            <Badge tone="blue">Ticket {ticket.codigo} · {ticket.asunto}</Badge>
          </div>

          {/* Selector interactivo de Tipo de Tarifa: Persona Natural vs Empresa B2B */}
          <div className="mt-2.5 rounded-lg border border-slate-200 bg-white p-2.5 flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-1.5">
              <span className="font-extrabold text-slate-800">Tipo de Tarifa:</span>
              <button
                type="button"
                onClick={() => cambiarTipoCuenta('PERSONA')}
                className={`rounded-lg px-2.5 py-1 font-bold text-xs transition flex items-center gap-1 ${
                  tipoCuenta === 'PERSONA'
                    ? 'bg-sky-600 text-white shadow-xs ring-2 ring-sky-300'
                    : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                }`}
              >
                <span>👤 Persona Natural / Particular (B2C)</span>
                {tipoCuenta === 'PERSONA' && <span className="rounded bg-white/20 px-1 text-[10px]">Activo</span>}
              </button>
              <button
                type="button"
                onClick={() => cambiarTipoCuenta('EMPRESA')}
                className={`rounded-lg px-2.5 py-1 font-bold text-xs transition flex items-center gap-1 ${
                  tipoCuenta === 'EMPRESA'
                    ? 'bg-indigo-600 text-white shadow-xs ring-2 ring-indigo-300'
                    : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                }`}
              >
                <span>🏢 Empresa B2B (Corporativo)</span>
                {tipoCuenta === 'EMPRESA' && <span className="rounded bg-white/20 px-1 text-[10px]">Activo</span>}
              </button>
            </div>
            <div className="text-[11px] font-semibold text-slate-500">
              {tipoCuenta === 'PERSONA'
                ? '💡 Tarifas particulares activas: Mantención $24.990 · Windows $29.990'
                : '💡 Tarifas corporativas activas: Mantención $39.990 / Conv. $35.990 · Windows $39.990'}
            </div>
          </div>

          <div className="mt-2 flex flex-wrap items-center justify-between gap-2 border-t border-emerald-200/60 pt-2 text-slate-700">
            <div>✉ Correo cliente: <b>{cli?.email ?? 'Sin correo registrado'}</b></div>
            <div className="flex items-center gap-1.5 font-bold">
              <span>Parque de equipos a cotizar:</span>
              <input
                type="number"
                min={1}
                className={`${inputCls} !text-xs !py-0.5 !px-2 !w-16 bg-white`}
                value={cantEquipos}
                onChange={(e) => {
                  const n = Math.max(1, Number(e.target.value))
                  setCantEquipos(n)
                  setItems((prev) =>
                    prev.map((it) =>
                      it.servicioId && it.servicioId <= 6 ? { ...it, cantidad: n } : it
                    )
                  )
                }}
              />
              <span>eq.</span>
            </div>
          </div>
        </div>

        {/* 1. Selector rápido de Paquetes PCG */}
        <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3">
          <div className="mb-2 text-xs font-bold text-slate-700 flex flex-wrap items-center justify-between gap-2">
            <span>
              {tipoCuenta === 'PERSONA'
                ? '🔬 1. Servicio Base para este Ticket:'
                : '📦 1. Preconfiguración Rápida o Paquetes Corporativos:'}
            </span>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={cargarSoloRevision}
                className="rounded-lg border border-emerald-300 bg-emerald-50 px-2.5 py-1 text-xs font-extrabold text-emerald-800 hover:bg-emerald-100 transition shadow-xs flex items-center gap-1"
              >
                <span>✓ Revisión / Diagnóstico ($7.990)</span>
              </button>
              <button
                type="button"
                onClick={vaciarLista}
                className="rounded-lg border border-slate-300 bg-white px-2.5 py-1 text-xs font-bold text-slate-700 hover:bg-slate-100 transition"
              >
                🧹 Dejar lista vacía (Empezar en blanco)
              </button>
            </div>
          </div>

          {tipoCuenta === 'PERSONA' ? (
            <div className="rounded-lg border border-emerald-200 bg-emerald-50/70 p-2.5 text-xs text-emerald-950 flex items-start gap-2">
              <span className="text-base leading-none">🔬</span>
              <div>
                <span className="font-extrabold text-emerald-900">
                  Revisión e inspección de equipo marcada por defecto ($7.990).
                </span>
                <p className="mt-0.5 text-[11px] text-slate-600">
                  Para clientes particulares la atención se canaliza mediante diagnóstico previo. Los paquetes rápidos aplican únicamente a convenios corporativos con empresas (mínimo 3 equipos).
                </p>
              </div>
            </div>
          ) : (
            <div className="flex flex-wrap gap-1.5">
              {db.paquetes.map((p) => (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => applyPack(p.id)}
                  className={`rounded-lg px-2.5 py-1.5 text-xs font-medium transition ${
                    paqueteId === p.id
                      ? 'bg-emerald-600 text-white shadow-2xs'
                      : 'bg-white text-slate-700 border border-slate-200 hover:bg-slate-100'
                  }`}
                >
                  {p.nombre}
                </button>
              ))}
            </div>
          )}
        </div>

        {/* 2. Catálogo interactivo de servicios PCG SPA */}
        <div className="rounded-xl border border-slate-200 bg-white p-3.5">
          <div className="flex flex-wrap items-center justify-between gap-2 mb-2.5">
            <div className="text-xs font-bold text-slate-800">
              🛠️ 2. Catálogo de Servicios que Realizamos (haz clic para sumar al presupuesto):
            </div>
            <div className="flex flex-wrap gap-1">
              {(['TODOS', 'DIAGNOSTICO', 'HARDWARE', 'SEGURIDAD', 'WEB', 'DISENO', 'SOFTWARE'] as const).map((cat) => (
                <button
                  key={cat}
                  type="button"
                  onClick={() => setFiltroCat(cat)}
                  className={`rounded-md px-2 py-0.5 text-[11px] font-semibold transition ${
                    filtroCat === cat
                      ? 'bg-slate-900 text-white'
                      : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                  }`}
                >
                  {cat === 'TODOS'
                    ? 'Ver Todos'
                    : cat === 'DIAGNOSTICO'
                    ? '🔬 Diagnósticos'
                    : cat === 'HARDWARE'
                    ? '🔧 Hardware/SO'
                    : cat === 'SEGURIDAD'
                    ? '🛡️ Antivirus'
                    : cat === 'WEB'
                    ? '🌐 Web/Hosting'
                    : cat === 'DISENO'
                    ? '🎨 Logos/Tarjetas'
                    : '💻 Software'}
                </button>
              ))}
            </div>
          </div>

          {/* Buscador interactivo de servicios */}
          <div className="relative mb-2">
            <input
              type="text"
              className={`${inputCls} !py-1.5 !pl-8 !pr-8 !text-xs bg-slate-50/80 focus:bg-white border-slate-300 focus:border-emerald-500`}
              placeholder="🔍 Escribe para buscar servicio (ej: windows, mantención, avast, formateo, ssd, gamer)..."
              value={busquedaServicio}
              onChange={(e) => setBusquedaServicio(e.target.value)}
            />
            <span className="absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-400 text-xs">
              🔍
            </span>
            {busquedaServicio && (
              <button
                type="button"
                onClick={() => setBusquedaServicio('')}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded-full p-0.5 text-xs font-bold text-slate-400 hover:text-slate-800"
                title="Limpiar búsqueda"
              >
                ✕
              </button>
            )}
          </div>

          <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3 max-h-56 overflow-y-auto p-1">
            {serviciosFiltrados.map((s) => {
              const yaEsta = items.some((it) => it.servicioId === s.id)
              const esRevision = s.codigo === 'DIAG-REVISION'
              return (
                <div
                  key={s.id}
                  className={`rounded-lg border p-2.5 text-xs flex flex-col justify-between transition ${
                    esRevision && yaEsta
                      ? 'border-emerald-500 bg-emerald-50/80 ring-2 ring-emerald-300 shadow-xs'
                      : yaEsta
                        ? 'border-emerald-300 bg-emerald-50/40'
                        : 'border-slate-200 bg-white hover:border-slate-300'
                  }`}
                >
                  <div>
                    <div className="flex items-center justify-between gap-1">
                      <span className="font-bold text-slate-900 line-clamp-1">{s.nombre}</span>
                      <span className="text-[10px] font-mono text-slate-400">{s.codigo}</span>
                    </div>
                    {esRevision && yaEsta && (
                      <div className="mt-1 inline-flex items-center gap-1 rounded bg-emerald-700 px-1.5 py-0.5 text-[10px] font-extrabold text-white">
                        ✓ SERVICIO BASE MARCADO EN PRESUPUESTO
                      </div>
                    )}
                    <p className="mt-1 text-[11px] text-slate-500 line-clamp-2">{s.descripcion}</p>
                  </div>
                  <div className="mt-2 flex items-center justify-between border-t border-slate-100 pt-1.5">
                    {(() => {
                      const { normal, convenio } = getPreciosServicio(s)
                      const tieneDctoActivo = dctoPct > 0
                      const precioBase = tipoCuenta === 'EMPRESA' && modo === 'CONVENIO' ? convenio : normal
                      const precioConDcto = tieneDctoActivo ? Math.round(precioBase * (1 - dctoPct / 100)) : precioBase

                      return (
                        <div>
                          {tieneDctoActivo ? (
                            <div className="flex items-baseline gap-1.5">
                              <span className="text-[11px] text-slate-400 line-through">
                                {fmtCLP(precioBase)}
                              </span>
                              <span className="text-sm font-extrabold text-emerald-700">
                                {fmtCLP(precioConDcto)}
                              </span>
                              <span className="rounded bg-emerald-100 px-1 py-0.5 text-[9px] font-bold text-emerald-800">
                                -{dctoPct}%
                              </span>
                            </div>
                          ) : (
                            <div className="text-sm font-extrabold text-emerald-700">
                              {fmtCLP(precioBase)}
                            </div>
                          )}
                          <div className="text-[10px] font-medium text-slate-500">
                            {tipoCuenta === 'PERSONA' ? 'Tarifa Particular' : 'Tarifa Empresa'}
                          </div>
                        </div>
                      )
                    })()}
                    <button
                      type="button"
                      onClick={() => addServicio(s)}
                      className={`rounded px-2.5 py-1 text-xs font-bold transition ${
                        esRevision && yaEsta
                          ? 'bg-emerald-700 text-white shadow-xs'
                          : yaEsta
                            ? 'bg-emerald-100 text-emerald-800 hover:bg-emerald-200'
                            : 'bg-emerald-600 text-white hover:bg-emerald-700 shadow-xs'
                      }`}
                    >
                      {esRevision && yaEsta ? '✓ Ya Incluida' : yaEsta ? '+ Sumar otro' : '+ Agregar'}
                    </button>
                  </div>
                </div>
              )
            })}
          </div>

          <div className="mt-2.5 flex justify-end">
            <button
              type="button"
              onClick={addCustomItem}
              className="text-xs font-semibold text-emerald-700 hover:underline"
            >
              + Agregar repuesto o ítem libre (SSD, RAM, etc.)
            </button>
          </div>
        </div>

        {/* 3. Tabla de ítems cotizados */}
        <div className="rounded-xl border border-slate-200 overflow-hidden">
          <div className="bg-slate-900 px-3 py-2 text-xs font-bold text-white flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <span>📋 3. Servicios e Ítems en esta Cotización ({items.length})</span>
              {items.length === 0 && (
                <span className="rounded bg-amber-400/20 px-1.5 py-0.5 text-[10px] font-bold text-amber-300">
                  (Lista limpia vacía — Agrega servicios arriba)
                </span>
              )}
            </div>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={vaciarLista}
                className="rounded bg-white/10 px-2 py-0.5 text-[11px] font-semibold text-slate-200 hover:bg-white/20 transition"
                title="Vaciar todos los ítems para ponerlos tú manualmente"
              >
                🧹 Vaciar lista
              </button>
              <button
                type="button"
                onClick={cargarSoloRevision}
                className="rounded bg-emerald-500/30 border border-emerald-400/40 px-2 py-0.5 text-[11px] font-bold text-emerald-200 hover:bg-emerald-500/50 transition"
                title="Restablecer a Revisión y Diagnóstico de $7.990"
              >
                🔬 Revisión ($7.990)
              </button>
            </div>
          </div>
          <div className="overflow-x-auto max-h-56">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-100 text-slate-700 border-b border-slate-200">
                <tr>
                  <th className="p-2">Servicio / Descripción</th>
                  <th className="p-2 w-16">Cant.</th>
                  <th className="p-2 w-28">
                    {tipoCuenta === 'PERSONA' ? 'Tarifa Particular ($)' : 'Precio Normal ($)'}
                  </th>
                  {tipoCuenta === 'EMPRESA' && <th className="p-2 w-28">Tarifa Convenio ($)</th>}
                  <th className="p-2 w-28">Subtotal</th>
                  <th className="p-2 w-10 text-center">✕</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {items.length === 0 ? (
                  <tr>
                    <td colSpan={tipoCuenta === 'EMPRESA' ? 6 : 5} className="p-6 text-center text-slate-400">
                      <div className="text-xl mb-1">📝</div>
                      <div className="font-bold text-slate-600">No hay servicios en la cotización aún (Lista limpia)</div>
                      <div className="text-[11px] text-slate-500 mt-1">
                        Agrega trabajos desde el catálogo de arriba o pulsa{' '}
                        <button
                          type="button"
                          onClick={cargarSoloRevision}
                          className="font-bold text-emerald-700 underline hover:text-emerald-800"
                        >
                          Cargar Revisión / Diagnóstico ($7.990)
                        </button>
                      </div>
                    </td>
                  </tr>
                ) : (
                  items.map((it, idx) => (
                  <tr key={idx} className="hover:bg-slate-50/70">
                    <td className="p-2">
                      <textarea
                        className={`${inputCls} !text-xs !py-1`}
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
                        step={1000}
                        className={`${inputCls} !text-xs !py-1 !w-28 font-bold ${
                          tipoCuenta === 'PERSONA' ? 'text-emerald-800' : 'text-slate-800'
                        }`}
                        value={it.normal}
                        onChange={(e) => {
                          const val = Number(e.target.value)
                          setItems(
                            items.map((x, i) =>
                              i === idx
                                ? { ...x, normal: val, convenio: tipoCuenta === 'PERSONA' ? val : x.convenio }
                                : x,
                            ),
                          )
                        }}
                      />
                    </td>
                    {tipoCuenta === 'EMPRESA' && (
                      <td className="p-2">
                        <input
                          type="number"
                          step={1000}
                          className={`${inputCls} !text-xs !py-1 !w-28 text-emerald-800 font-bold`}
                          value={it.convenio}
                          onChange={(e) =>
                            setItems(
                              items.map((x, i) => (i === idx ? { ...x, convenio: Number(e.target.value) } : x)),
                            )
                          }
                        />
                      </td>
                    )}
                    <td className="p-2 font-black text-emerald-700 text-sm">
                      {fmtCLP((modo === 'CONVENIO' && tipoCuenta === 'EMPRESA' ? it.convenio : it.normal) * it.cantidad)}
                    </td>
                    <td className="p-2 text-center">
                      <button
                        type="button"
                        onClick={() => setItems(items.filter((_, i) => i !== idx))}
                        className="rounded p-1 text-rose-500 hover:bg-rose-50 hover:text-rose-700"
                        title="Eliminar ítem"
                      >
                        ✕
                      </button>
                    </td>
                  </tr>
                )))}
              </tbody>
            </table>
          </div>
        </div>

        {/* 4. Modalidad y Descuento a criterio */}
        <div className="rounded-xl border border-amber-200 bg-amber-50/50 p-3.5 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
            <span className="font-bold text-amber-950">4. Modalidad de Precios:</span>
            <div className="flex flex-wrap gap-3">
              <label className="flex items-center gap-1.5 font-medium text-slate-800">
                <input type="radio" checked={modo === 'CONVENIO'} onChange={() => setModo('CONVENIO')} />
                Tarifa Convenio Corporativo (Excel oficial)
              </label>
              <label className="flex items-center gap-1.5 font-medium text-slate-800">
                <input type="radio" checked={modo === 'CRITERIO'} onChange={() => setModo('CRITERIO')} />
                Tarifa Normal con descuento a criterio
              </label>
            </div>
          </div>

          <div className="border-t border-amber-200/60 pt-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
              <span className="text-xs font-bold text-amber-900">★ Descuento adicional a criterio:</span>
              <div className="flex flex-wrap gap-1">
                {[0, 5, 10, 15, 20, 25, 30].map((p) => (
                  <button
                    key={p}
                    type="button"
                    onClick={() => setDctoPct(p)}
                    className={`rounded px-2 py-0.5 text-xs font-semibold transition ${
                      dctoPct === p
                        ? 'bg-amber-600 text-white'
                        : 'bg-white text-slate-700 border border-slate-200 hover:bg-amber-100'
                    }`}
                  >
                    {p === 0 ? 'Sin %' : `-${p}%`}
                  </button>
                ))}
              </div>
            </div>

            <div className="grid gap-2 sm:grid-cols-3">
              <div>
                <label className="text-[11px] font-medium text-slate-600">Descuento porcentual (%)</label>
                <input
                  type="number"
                  min={0}
                  max={100}
                  step={1}
                  className={inputCls}
                  value={dctoPct}
                  onChange={(e) => setDctoPct(Number(e.target.value))}
                />
              </div>
              <div>
                <label className="text-[11px] font-medium text-slate-600">Rebaja adicional fija ($ CLP)</label>
                <input
                  type="number"
                  min={0}
                  step={5000}
                  className={inputCls}
                  value={dctoMonto}
                  onChange={(e) => setDctoMonto(Number(e.target.value))}
                  placeholder="0"
                />
              </div>
              <div>
                <label className="text-[11px] font-medium text-slate-600">Glosa / Motivo descuento</label>
                <input
                  type="text"
                  className={inputCls}
                  value={motivo}
                  onChange={(e) => setMotivo(e.target.value)}
                  placeholder="Ej: Descuento comercial por ticket"
                />
              </div>
            </div>
          </div>
        </div>

        {/* 5. Asignación técnica y calendario OT */}
        <div className="rounded-xl border border-slate-200 bg-white p-3.5">
          <div className="text-xs font-bold text-slate-800 mb-2">
            📅 5. Planificación y Asignación de Especialista PCG:
          </div>
          <div className="grid gap-3 sm:grid-cols-3 text-xs">
            <div>
              <label className="text-[11px] font-medium text-slate-600">Especialista asignado</label>
              <select
                className={inputCls}
                value={tecnicoId}
                onChange={(e) => setTecnicoId(Number(e.target.value))}
              >
                {staffTecnicos.map((u) => (
                  <option key={u.id} value={u.id}>
                    {u.nombre} ({u.cargo ?? u.rol})
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="text-[11px] font-medium text-slate-600">Fecha sugerida de inicio</label>
              <input
                type="date"
                className={inputCls}
                value={planInicio}
                onChange={(e) => setPlanInicio(e.target.value)}
              />
            </div>
            <div>
              <label className="text-[11px] font-medium text-slate-600">Fecha sugerida de término</label>
              <input
                type="date"
                className={inputCls}
                value={planFin}
                onChange={(e) => setPlanFin(e.target.value)}
              />
            </div>
          </div>
          <label className="mt-2.5 flex items-center gap-2 text-xs text-slate-700">
            <input
              type="checkbox"
              checked={crearOt}
              onChange={(e) => setCrearOt(e.target.checked)}
            />
            Crear Orden de Trabajo (OT) y Tareas de mantención/diseño en el Planner automáticamente
          </label>
        </div>

        {/* Resumen financiero dinámico */}
        <div className="rounded-xl border border-emerald-300 bg-gradient-to-r from-emerald-50 via-white to-emerald-50 p-4">
          <div className="grid gap-3 text-sm sm:grid-cols-3">
            <div>
              <div className="text-xs text-slate-500">
                {tipoCuenta === 'PERSONA' ? 'Subtotal Particular' : 'Subtotal Tarifa Normal'}
              </div>
              <div className="font-semibold text-slate-900">{fmtCLP(totals.subtotalNormal)}</div>
            </div>
            <div>
              <div className="text-xs text-slate-500">
                {tipoCuenta === 'PERSONA' ? 'Descuento adicional' : 'Ahorro / Descuento aplicado'}
              </div>
              <div className={`font-bold ${totals.descuentoMonto > 0 ? 'text-emerald-700' : 'text-slate-400'}`}>
                {totals.descuentoMonto > 0 ? `-${fmtCLP(totals.descuentoMonto)}` : '$0'}
              </div>
            </div>
            <div>
              <div className="text-xs font-bold text-slate-800">Total Final a Cobrar</div>
              <div className="text-xl font-black text-emerald-700">{fmtCLP(totals.total)}</div>
            </div>
          </div>
        </div>

        {/* Botones de acción */}
        <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-100">
          <Btn variant="secondary" onClick={onClose}>
            Cancelar
          </Btn>
          <div className="flex flex-wrap gap-2">
            <Btn variant="secondary" onClick={() => handleCrear(false)}>
              💾 Guardar como Borrador
            </Btn>
            <Btn onClick={() => handleCrear(true)}>
              🚀 Emitir y Notificar al Cliente
            </Btn>
          </div>
        </div>
      </div>
    </Modal>
  )
}

type ItemCotModo = 'CONVENIO' | 'VOLUMEN' | 'CRITERIO'

/** Modal para vincular una cotización ya existente a este ticket */
function ModalAsociarCotizacion({
  ticket,
  onClose,
}: {
  ticket: Ticket
  onClose: () => void
}) {
  const { db, user, mutate } = useStore()
  const [filtro, setFiltro] = useState('')

  // Cotizaciones existentes
  const cotsDeEsteCliente = db.cotizaciones.filter(
    (c) => (c.empresaId === ticket.empresaId || c.usuarioId === ticket.usuarioId)
  )
  const otrasCots = db.cotizaciones.filter(
    (c) => !(c.empresaId === ticket.empresaId || c.usuarioId === ticket.usuarioId)
  )

  const vincular = (cotId: number) => {
    mutate((d) => {
      const c = d.cotizaciones.find((x) => x.id === cotId)
      if (c) c.ticketId = ticket.id
      const tk = d.tickets.find((x) => x.id === ticket.id)
      if (tk) {
        if (tk.estado === 'ABIERTO') tk.estado = 'COTIZADO'
        tk.mensajes.push({
          usuarioId: user!.id,
          texto: `🔗 Se vinculó la cotización existente ${c?.numero} por $${c?.total.toLocaleString('es-CL')} a este ticket.`,
          interno: true,
          fecha: new Date().toISOString(),
        })
      }
    })
    onClose()
  }

  const renderFila = (c: (typeof db.cotizaciones)[number]) => {
    const emp = db.empresas.find((e) => e.id === c.empresaId)
    const cli = db.usuarios.find((u) => u.id === c.usuarioId)
    const estaVinculadaAAca = c.ticketId === ticket.id
    const estaVinculadaAOtro = c.ticketId && c.ticketId !== ticket.id
    const tkOtro = estaVinculadaAOtro ? db.tickets.find((t) => t.id === c.ticketId) : null

    return (
      <li
        key={c.id}
        className={`flex flex-wrap items-center justify-between gap-2 rounded-xl border p-3 text-xs transition ${
          estaVinculadaAAca
            ? 'border-emerald-300 bg-emerald-50/60'
            : 'border-slate-200 bg-white hover:border-slate-300'
        }`}
      >
        <div className="space-y-0.5">
          <div className="flex items-center gap-2">
            <Link
              to={`/app/cotizaciones/${c.id}`}
              target="_blank"
              rel="noreferrer"
              className="font-extrabold text-slate-900 hover:text-emerald-700 hover:underline flex items-center gap-1"
              title="Abrir cotización en pestaña nueva"
            >
              <span>{c.numero}</span>
              <span className="text-[10px] text-slate-400">↗</span>
            </Link>
            <Badge tone={cotTone[c.estado]}>{c.estado}</Badge>
            {estaVinculadaAAca && <Badge tone="green">Ya vinculada a este ticket</Badge>}
            {estaVinculadaAOtro && <Badge tone="amber">Vinculada a {tkOtro?.codigo ?? `Ticket #${c.ticketId}`}</Badge>}
          </div>
          <div className="text-slate-600">
            {emp?.razonSocial ?? cli?.nombre} · {c.items.length} ítems · 📅 {fmtFecha(c.fecha)}
          </div>
          <div className="text-[11px] text-slate-400">
            {c.items.map((i) => i.descripcion.split('\n')[0]).slice(0, 2).join(' + ')}
          </div>
        </div>

        <div className="flex items-center gap-3">
          <div className="text-right">
            <div className="font-extrabold text-slate-900">{fmtCLP(c.total)}</div>
            <div className="text-[10px] text-slate-400">{c.cantEquipos} eq.</div>
          </div>
          {estaVinculadaAAca ? (
            <button
              type="button"
              onClick={() => {
                mutate((d) => {
                  const found = d.cotizaciones.find((x) => x.id === c.id)
                  if (found) found.ticketId = undefined
                })
              }}
              className="rounded-lg border border-rose-200 bg-rose-50 px-2.5 py-1 text-xs font-semibold text-rose-700 hover:bg-rose-100"
            >
              Desvincular
            </button>
          ) : (
            <Btn size="sm" onClick={() => vincular(c.id)}>
              🔗 Vincular a este ticket
            </Btn>
          )}
        </div>
      </li>
    )
  }

  const query = filtro.trim().toLowerCase()
  const filterList = (arr: typeof db.cotizaciones) => {
    if (!query) return arr
    return arr.filter((c) => {
      const emp = db.empresas.find((e) => e.id === c.empresaId)
      const cli = db.usuarios.find((u) => u.id === c.usuarioId)
      return (
        c.numero.toLowerCase().includes(query) ||
        (emp?.razonSocial ?? '').toLowerCase().includes(query) ||
        (cli?.nombre ?? '').toLowerCase().includes(query) ||
        c.items.some((i) => i.descripcion.toLowerCase().includes(query))
      )
    })
  }

  const clienteCotsFiltradas = filterList(cotsDeEsteCliente)
  const otrasCotsFiltradas = filterList(otrasCots)

  return (
    <Modal open onClose={onClose} title={`Asociar Cotización Existente · Ticket ${ticket.codigo}`}>
      <div className="space-y-4 max-h-[75vh] overflow-y-auto pr-1">
        <input
          type="text"
          className={inputCls}
          placeholder="Buscar por número (ej: COT-2026), cliente o servicio..."
          value={filtro}
          onChange={(e) => setFiltro(e.target.value)}
        />

        {clienteCotsFiltradas.length > 0 && (
          <div>
            <div className="mb-2 text-xs font-bold text-emerald-900">
              Cotizaciones de este cliente / empresa:
            </div>
            <ul className="space-y-2">
              {clienteCotsFiltradas.map(renderFila)}
            </ul>
          </div>
        )}

        {otrasCotsFiltradas.length > 0 && (
          <div className="pt-2 border-t border-slate-100">
            <div className="mb-2 text-xs font-bold text-slate-600">
              Otras cotizaciones registradas en el sistema:
            </div>
            <ul className="space-y-2">
              {otrasCotsFiltradas.map(renderFila)}
            </ul>
          </div>
        )}

        {clienteCotsFiltradas.length === 0 && otrasCotsFiltradas.length === 0 && (
          <p className="py-6 text-center text-xs text-slate-400">
            No se encontraron cotizaciones con ese criterio de búsqueda.
          </p>
        )}

        <div className="flex justify-end pt-2 border-t border-slate-100">
          <Btn variant="secondary" onClick={onClose}>
            Cerrar
          </Btn>
        </div>
      </div>
    </Modal>
  )
}

/** Modal interactivo para aceptar cotización y agendar técnico según calendario y disponibilidad real */
function ModalAceptarCotizacionYAgendar({
  cotizacion,
  ticket,
  onClose,
}: {
  cotizacion: Cotizacion
  ticket: Ticket
  onClose: () => void
}) {
  const { db, user, mutate } = useStore()
  const cli = db.usuarios.find((u) => u.id === cotizacion.usuarioId)
  const emp = db.empresas.find((e) => e.id === cotizacion.empresaId)

  // Staff técnico activo
  const staffTecnicos = db.usuarios.filter(
    (u) => (u.rol === 'WORKER' || u.rol === 'ADMIN') && u.activo,
  )

  // Técnico por defecto (Javier Vergara o asignado en cotización)
  const javierTec = staffTecnicos.find((u) => u.nombre.toLowerCase().includes('javier'))
  const defaultTecId = cotizacion.planTecnicoId ?? javierTec?.id ?? staffTecnicos[0]?.id ?? 1
  const [tecnicoId, setTecnicoId] = useState<number>(defaultTecId)

  // Próximos 10 días para agendamiento
  const proximosDias = Array.from({ length: 10 }, (_, i) => addDays(today(), i + 1))
  const [fecha, setFecha] = useState<string>(cotizacion.planInicio || proximosDias[0])

  // Bloques horarios estándar
  const BLOQUES = [
    { hora: '09:00', label: '09:00 hrs', turno: 'Mañana' },
    { hora: '10:30', label: '10:30 hrs', turno: 'Mañana' },
    { hora: '12:00', label: '12:00 hrs', turno: 'Mañana' },
    { hora: '15:00', label: '15:00 hrs', turno: 'Tarde' },
    { hora: '16:30', label: '16:30 hrs', turno: 'Tarde' },
    { hora: '18:00', label: '18:00 hrs', turno: 'Tarde' },
  ]
  const [horaCita, setHoraCita] = useState<string>('10:30')
  const [modalidad, setModalidad] = useState<'LABORATORIO' | 'DOMICILIO'>('LABORATORIO')
  const [direccionRetiro, setDireccionRetiro] = useState<string>(emp?.direccion || '')

  // OTs del técnico seleccionado en la fecha elegida para verificar disponibilidad real
  const otsDelTecnicoEnFecha = db.ots.filter(
    (o) =>
      o.tecnicoId === tecnicoId &&
      o.inicio === fecha &&
      o.estado !== 'CANCELADA' &&
      o.estado !== 'ENTREGADO' &&
      Boolean(o.horaCita),
  )

  const tecSeleccionado = db.usuarios.find((u) => u.id === tecnicoId)

  const handleConfirmar = () => {
    mutate((d) => {
      aceptarCotizacion(d, cotizacion.id, user!.id, {
        inicio: fecha,
        fin: addDays(fecha, 3),
        tecnicoId,
        horaCita,
        modalidadAtencion: modalidad,
        direccionRetiro: modalidad === 'DOMICILIO' ? direccionRetiro.trim() : undefined,
      })
    })
    onClose()
  }

  return (
    <Modal
      open
      onClose={onClose}
      title={`📅 Aceptar Cotización ${cotizacion.numero} · Agendar Técnico y Pasar a OT`}
      wide
    >
      <div className="space-y-4 max-h-[80vh] overflow-y-auto pr-1">
        {/* Resumen de la cotización */}
        <div className="rounded-xl border border-emerald-300 bg-emerald-50/80 p-3 text-xs text-slate-800">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <span className="font-extrabold text-emerald-950">Cotización:</span>{' '}
              <span className="font-bold">{cotizacion.numero}</span> (Ticket {ticket.codigo}) · Cliente:{' '}
              <b>{emp?.razonSocial ?? cli?.nombre}</b>
            </div>
            <div className="text-right">
              <span className="text-[11px] text-slate-500 mr-2">Total Presupuestado:</span>
              <span className="text-sm font-extrabold text-emerald-800">
                {fmtCLP(cotizacion.total)}
              </span>
            </div>
          </div>
          <div className="mt-2 border-t border-emerald-200/60 pt-2 flex flex-wrap gap-1 text-[11px] text-slate-600">
            <span className="font-semibold text-slate-700">Ítems a ejecutar:</span>
            {cotizacion.items.map((it, idx) => {
              const pu = cotizacion.modo === 'CONVENIO' ? it.convenio : it.normal
              return (
                <span key={idx} className="rounded bg-white/80 px-1.5 py-0.5 border border-emerald-200">
                  {it.descripcion.split('\n')[0]} ({fmtCLP(pu * it.cantidad)})
                </span>
              )
            })}
          </div>
        </div>

        {/* 1. Selección de Técnico */}
        <div className="rounded-xl border border-slate-200 bg-white p-3.5">
          <div className="mb-2 flex items-center justify-between">
            <span className="text-xs font-extrabold text-slate-800">
              👨‍🔧 1. Selecciona al Técnico Responsable:
            </span>
            <span className="text-[11px] text-slate-500">
              Disponibilidad de agenda en tiempo real según calendario
            </span>
          </div>

          <div className="grid gap-2 sm:grid-cols-3">
            {staffTecnicos.map((t) => {
              const active = tecnicoId === t.id
              const otsActivas = db.ots.filter(
                (o) => o.tecnicoId === t.id && o.estado !== 'ENTREGADO' && o.estado !== 'CANCELADA',
              ).length

              return (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setTecnicoId(t.id)}
                  className={`flex flex-col text-left rounded-xl border p-3 transition ${
                    active
                      ? 'border-emerald-600 bg-emerald-50/70 ring-2 ring-emerald-300 shadow-xs'
                      : 'border-slate-200 bg-slate-50/40 hover:bg-slate-100/70'
                  }`}
                >
                  <div className="flex items-center justify-between">
                    <span className="font-bold text-slate-900 text-xs">{t.nombre}</span>
                    <span
                      className={`h-4 w-4 rounded-full border flex items-center justify-center text-[10px] ${
                        active
                          ? 'border-emerald-600 bg-emerald-600 text-white font-bold'
                          : 'border-slate-300 bg-white'
                      }`}
                    >
                      {active ? '✓' : ''}
                    </span>
                  </div>
                  <span className="mt-1 text-[11px] text-slate-600">
                    {t.id === 1
                      ? '🛡️ Especialista Hardware & Taller · CEO'
                      : t.id === 4
                        ? '🎨 Diseñador Gráfico, Branding & Redes'
                        : t.cargo ?? '💼 Especialista / Técnico PCG'}
                  </span>
                  <div className="mt-2.5 flex items-center justify-between border-t border-slate-200/60 pt-1.5 text-[10px]">
                    <span className="text-slate-500">Carga de trabajo:</span>
                    <span className="font-extrabold text-slate-700">{otsActivas} OTs activas</span>
                  </div>
                </button>
              )
            })}
          </div>
        </div>

        {/* 2. Selección de Fecha y Bloque Horario con Disponibilidad del Calendario */}
        <div className="rounded-xl border border-slate-200 bg-white p-3.5">
          <div className="mb-2 flex items-center justify-between">
            <span className="text-xs font-extrabold text-slate-800">
              📅 2. Selecciona Fecha y Hora según disponibilidad de {tecSeleccionado?.nombre}:
            </span>
          </div>

          <div className="mb-3">
            <span className="mb-1.5 block text-xs font-medium text-slate-600">Día de atención:</span>
            <div className="flex flex-wrap gap-1.5">
              {proximosDias.map((d) => {
                const active = fecha === d
                return (
                  <button
                    key={d}
                    type="button"
                    onClick={() => setFecha(d)}
                    className={`rounded-lg px-2.5 py-1 text-xs font-semibold transition ${
                      active
                        ? 'bg-slate-900 text-white shadow-xs'
                        : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                    }`}
                  >
                    {fmtFecha(d)}
                  </button>
                )
              })}
              <input
                type="date"
                min={today()}
                value={fecha}
                onChange={(e) => setFecha(e.target.value)}
                className="rounded-lg border border-slate-200 bg-white px-2 py-0.5 text-xs font-semibold text-slate-700"
              />
            </div>
          </div>

          <div>
            <span className="mb-1.5 block text-xs font-medium text-slate-600">
              Bloques horarios del técnico para el <b>{fmtFecha(fecha)}</b>:
            </span>
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-6">
              {BLOQUES.map((b) => {
                const otOcupada = otsDelTecnicoEnFecha.find((o) => o.horaCita === b.hora)
                const ocupado = Boolean(otOcupada)
                const active = horaCita === b.hora

                return (
                  <button
                    key={b.hora}
                    type="button"
                    disabled={ocupado}
                    onClick={() => setHoraCita(b.hora)}
                    className={`flex flex-col items-center rounded-xl border px-2 py-2 text-center transition ${
                      ocupado
                        ? 'border-rose-200 bg-rose-50/60 text-rose-800 cursor-not-allowed opacity-80'
                        : active
                          ? 'border-emerald-600 bg-emerald-600 text-white shadow-xs'
                          : 'border-slate-200 bg-white text-slate-800 hover:border-emerald-400'
                    }`}
                  >
                    <span className="text-sm font-extrabold">🕒 {b.hora}</span>
                    <span
                      className={`text-[10px] font-bold mt-0.5 ${
                        ocupado
                          ? 'text-rose-700'
                          : active
                            ? 'text-emerald-100'
                            : 'text-emerald-600'
                      }`}
                    >
                      {ocupado ? `🔴 Ocupado (${otOcupada?.codigo?.slice(-4) ?? 'OT'})` : '🟢 Disponible'}
                    </span>
                  </button>
                )
              })}
            </div>
          </div>
        </div>

        {/* 3. Modalidad de Atención */}
        <div className="rounded-xl border border-slate-200 bg-white p-3.5">
          <span className="mb-2 block text-xs font-extrabold text-slate-800">
            📍 3. Modalidad de Atención:
          </span>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => setModalidad('LABORATORIO')}
              className={`flex-1 rounded-xl border p-2.5 text-xs font-bold text-left transition ${
                modalidad === 'LABORATORIO'
                  ? 'border-emerald-600 bg-emerald-50 text-emerald-950 ring-2 ring-emerald-300'
                  : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
              }`}
            >
              🏢 Recepción en Laboratorio PCG SPA
              <p className="font-normal text-[11px] text-slate-500 mt-0.5">
                Entrega del equipo directamente en nuestro laboratorio técnico.
              </p>
            </button>
            <button
              type="button"
              onClick={() => setModalidad('DOMICILIO')}
              className={`flex-1 rounded-xl border p-2.5 text-xs font-bold text-left transition ${
                modalidad === 'DOMICILIO'
                  ? 'border-emerald-600 bg-emerald-50 text-emerald-950 ring-2 ring-emerald-300'
                  : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
              }`}
            >
              🚗 Retiro a Domicilio / Oficina
              <p className="font-normal text-[11px] text-slate-500 mt-0.5">
                Nuestro técnico se desplazará a retirar el equipo al punto indicado.
              </p>
            </button>
          </div>

          {modalidad === 'DOMICILIO' && (
            <div className="mt-2.5">
              <label className="block text-xs font-bold text-slate-700 mb-1">
                Dirección exacta de retiro:
              </label>
              <input
                type="text"
                className={inputCls}
                placeholder="Ej: Av. Providencia 1234, Oficina 502, Providencia"
                value={direccionRetiro}
                onChange={(e) => setDireccionRetiro(e.target.value)}
              />
            </div>
          )}
        </div>

        {/* Resumen Final y Botón de Confirmación */}
        <div className="rounded-xl border border-slate-300 bg-slate-900 p-3.5 text-white flex flex-wrap items-center justify-between gap-3">
          <div className="text-xs">
            <div>
              Atención con: <span className="font-bold text-emerald-400">{tecSeleccionado?.nombre}</span>
            </div>
            <div className="text-slate-300 text-[11px] mt-0.5">
              📅 {fmtFecha(fecha)} a las {horaCita} hrs ({modalidad === 'DOMICILIO' ? 'Retiro a domicilio' : 'En laboratorio'})
            </div>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg border border-slate-700 bg-slate-800 px-3 py-1.5 text-xs font-bold text-slate-200 hover:bg-slate-700 transition"
            >
              Cancelar
            </button>
            <button
              type="button"
              onClick={handleConfirmar}
              className="rounded-lg bg-emerald-500 px-4 py-1.5 text-xs font-extrabold text-slate-950 hover:bg-emerald-400 transition shadow-md"
            >
              ✓ Confirmar Aceptación y Generar OT
            </button>
          </div>
        </div>
      </div>
    </Modal>
  )
}


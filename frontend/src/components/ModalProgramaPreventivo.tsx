import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { useStore } from '@/lib/store'
import { TIPO_HW_META } from '@/lib/types'
import type { Equipo, TipoHw } from '@/lib/types'
import { addMonths, fmtCLP, nextId, today } from '@/lib/util'
import { Badge, Btn, Field, Modal, inputCls } from '@/components/kit'

export default function ModalProgramaPreventivo({
  initialEmpresaId,
  initialTab = 'programa',
  onClose,
  onSaved,
}: {
  initialEmpresaId?: number
  initialTab?: 'programa' | 'equipos'
  onClose: () => void
  onSaved?: (msg: string) => void
}) {
  const { db, mutate } = useStore()
  const [empresaId, setEmpresaId] = useState<number>(initialEmpresaId ?? db.empresas[0]?.id ?? 1)
  const [tab, setTab] = useState<'programa' | 'equipos'>(initialTab)

  const empresa = db.empresas.find((e) => e.id === empresaId)
  const contacto = empresa ? db.usuarios.find((u) => u.id === empresa.contactoId) : undefined
  const progExistente = db.programas.find((p) => p.empresaId === empresaId)
  const equiposEmpresa = db.equipos.filter((e) => e.empresaId === empresaId)

  // Campos del programa preventivo
  const [activo, setActivo] = useState<boolean>(progExistente?.activo ?? true)
  const [periodicidadMeses, setPeriodicidadMeses] = useState<number>(progExistente?.periodicidadMeses ?? 6)
  const [diasAviso, setDiasAviso] = useState<number>(progExistente?.diasAviso ?? 7)
  const [diaCobro, setDiaCobro] = useState<number>(progExistente?.diaCobro ?? 15)
  const [montoCobroMensual, setMontoCobroMensual] = useState<number>(progExistente?.montoCobroMensual ?? 0)
  const [emails, setEmails] = useState<string>(progExistente?.emails ?? contacto?.email ?? '')
  const [ccInterno, setCcInterno] = useState<boolean>(progExistente?.ccInterno ?? true)
  const [recalcularFechas, setRecalcularFechas] = useState<boolean>(true)

  // Formulario rápido para agregar un equipo nuevo dentro del programa preventivo
  const [showAddEq, setShowAddEq] = useState(false)
  const [eqTipo, setEqTipo] = useState<TipoHw>('LAPTOP')
  const [eqMarca, setEqMarca] = useState('ASUS')
  const [eqModelo, setEqModelo] = useState('')
  const [eqArea, setEqArea] = useState('')
  const [eqCpu, setEqCpu] = useState('Intel Core i5 / Ryzen 5')
  const [eqRam, setEqRam] = useState(16)
  const [eqProxima, setEqProxima] = useState(addMonths(today(), 6))
  const [feedback, setFeedback] = useState<string | null>(null)

  useEffect(() => {
    const emp = db.empresas.find((e) => e.id === empresaId)
    const cont = emp ? db.usuarios.find((u) => u.id === emp.contactoId) : undefined
    const p = db.programas.find((x) => x.empresaId === empresaId)
    setActivo(p?.activo ?? true)
    setPeriodicidadMeses(p?.periodicidadMeses ?? 6)
    setDiasAviso(p?.diasAviso ?? 7)
    setDiaCobro(p?.diaCobro ?? 15)
    setMontoCobroMensual(p?.montoCobroMensual ?? 0)
    setEmails(p?.emails ?? cont?.email ?? '')
    setCcInterno(p?.ccInterno ?? true)
    setEqProxima(addMonths(today(), p?.periodicidadMeses ?? 6))
  }, [empresaId, db.empresas, db.programas, db.usuarios])

  const guardarPrograma = (e: React.FormEvent) => {
    e.preventDefault()
    mutate((d) => {
      const idx = d.programas.findIndex((p) => p.empresaId === empresaId)
      const nuevoProg = {
        empresaId,
        activo,
        periodicidadMeses: Math.max(1, Number(periodicidadMeses) || 6),
        diasAviso: Math.max(1, Number(diasAviso) || 7),
        diaCobro: Math.min(31, Math.max(1, Number(diaCobro) || 15)),
        montoCobroMensual: Math.max(0, Number(montoCobroMensual) || 0),
        emails: emails.trim(),
        ccInterno,
      }
      if (idx >= 0) {
        d.programas[idx] = { ...d.programas[idx], ...nuevoProg }
      } else {
        d.programas.push(nuevoProg)
      }

      if (recalcularFechas) {
        for (const eq of d.equipos.filter((x) => x.empresaId === empresaId)) {
          if (!eq.proximaMantencion) {
            eq.proximaMantencion = addMonths(eq.ultimaMantencion || today(), nuevoProg.periodicidadMeses)
          }
        }
      }
    })
    const msg = `✓ Programa preventivo guardado para ${empresa?.razonSocial ?? 'la empresa'} (${activo ? 'Automático ACTIVO' : 'Pausado'}).`
    setFeedback(msg)
    onSaved?.(msg)
  }

  const agregarEquipoAPrograma = (e: React.FormEvent) => {
    e.preventDefault()
    if (!empresa) return
    const prefijo = empresa.razonSocial
      .replace(/[^A-Za-z]/g, '')
      .slice(0, 3)
      .toUpperCase() || 'EQP'
    const num = equiposEmpresa.length + 1
    const codigo = `${prefijo}-${String(num).padStart(3, '0')}`

    mutate((d) => {
      const nuevoEq: Equipo = {
        id: nextId(d.equipos),
        empresaId,
        usuarioId: empresa.contactoId ?? 1,
        codigo,
        area: eqArea.trim() || `Puesto ${num}`,
        tipo: eqTipo,
        marca: eqMarca.trim() || 'Genérico',
        modelo: eqModelo.trim() || 'Equipo Corporativo',
        serie: `${codigo}-${Date.now().toString().slice(-4)}`,
        cpu: eqCpu.trim() || 'Estándar',
        ramGb: Number(eqRam) || 8,
        disipacion: 'STOCK',
        gpu: 'Integrada',
        ultimaMantencion: today(),
        proximaMantencion: eqProxima || addMonths(today(), periodicidadMeses),
        ubicacion: 'EN_PODER_CLIENTE',
        notas: `Registrado en Programa de Mantenimiento Preventivo (${empresa.razonSocial}).`,
      }
      d.equipos.push(nuevoEq)

      // Si la empresa aún no tiene registro de programa preventivo, crearlo activo automáticamente
      const progIdx = d.programas.findIndex((p) => p.empresaId === empresaId)
      if (progIdx < 0) {
        d.programas.push({
          empresaId,
          activo: true,
          periodicidadMeses: Math.max(1, Number(periodicidadMeses) || 6),
          diasAviso: Math.max(1, Number(diasAviso) || 7),
          diaCobro: Math.min(31, Math.max(1, Number(diaCobro) || 15)),
          montoCobroMensual: Math.max(0, Number(montoCobroMensual) || 0),
          emails: emails.trim() || contacto?.email || '',
          ccInterno,
        })
      }
    })

    setEqModelo('')
    setEqArea('')
    setShowAddEq(false)
    const msg = `✓ Equipo ${codigo} agregado al programa preventivo de ${empresa.razonSocial}.`
    setFeedback(msg)
    onSaved?.(msg)
  }

  return (
    <Modal
      open
      onClose={onClose}
      title="🔔 Programa de Mantenimiento Preventivo & Equipos"
      wide
    >
      <div className="space-y-4">
        {/* Selector de Empresa de la Cartera */}
        <div className="rounded-2xl border border-emerald-200 bg-emerald-50/60 p-3.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <label className="min-w-0 flex-1">
              <span className="mb-1 block text-xs font-extrabold uppercase tracking-wider text-emerald-900">
                🏢 Empresa de la Cartera
              </span>
              <select
                className={inputCls}
                value={empresaId}
                onChange={(e) => {
                  setEmpresaId(Number(e.target.value))
                  setFeedback(null)
                }}
              >
                {db.empresas.map((em) => {
                  const p = db.programas.find((x) => x.empresaId === em.id)
                  const cnt = db.equipos.filter((x) => x.empresaId === em.id).length
                  return (
                    <option key={em.id} value={em.id}>
                      {em.razonSocial} ({em.rut}) · {cnt} equipo(s) · {p?.activo ? '🟢 Activo' : '⚪ Sin programa'}
                    </option>
                  )
                })}
              </select>
            </label>
            <div className="flex items-end gap-1.5 pt-4 sm:pt-5">
              <Badge tone={progExistente?.activo ? 'green' : 'slate'}>
                {progExistente?.activo ? '🤖 Automático ON' : '⏸️ Pausado / Nuevo'}
              </Badge>
            </div>
          </div>
        </div>

        {/* Pestañas internas: Configuración del Programa vs Equipos del Programa */}
        <div className="flex flex-wrap gap-2 border-b border-slate-200 pb-2">
          <button
            type="button"
            onClick={() => setTab('programa')}
            className={`rounded-xl px-3.5 py-2 text-xs font-extrabold transition ${
              tab === 'programa'
                ? 'bg-slate-900 text-white shadow-xs'
                : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
            }`}
          >
            ⚙️ 1. Reglas del Programa Preventivo
          </button>
          <button
            type="button"
            onClick={() => setTab('equipos')}
            className={`rounded-xl px-3.5 py-2 text-xs font-extrabold transition ${
              tab === 'equipos'
                ? 'bg-emerald-600 text-white shadow-xs'
                : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
            }`}
          >
            💻 2. Equipos en este Programa ({equiposEmpresa.length})
          </button>
        </div>

        {feedback && (
          <div className="rounded-xl border border-emerald-300 bg-emerald-50 px-3.5 py-2.5 text-xs font-bold text-emerald-900">
            {feedback}
          </div>
        )}

        {tab === 'programa' && (
          <form onSubmit={guardarPrograma} className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-slate-50 p-3.5">
              <div>
                <div className="text-sm font-bold text-slate-900">Estado de Alertas Automáticas</div>
                <div className="text-xs text-slate-500">
                  Cuando está activo, los equipos con fecha próxima aparecen automáticamente en Alertas Preventivas.
                </div>
              </div>
              <button
                type="button"
                onClick={() => setActivo((v) => !v)}
                className={`inline-flex min-h-[40px] items-center gap-2 rounded-xl px-4 py-2 text-xs font-extrabold transition ${
                  activo
                    ? 'bg-emerald-600 text-white shadow-sm hover:bg-emerald-700'
                    : 'bg-slate-300 text-slate-700 hover:bg-slate-400'
                }`}
              >
                <span>{activo ? '🤖 Automático ACTIVADO' : '⏸️ Programa PAUSADO'}</span>
              </button>
            </div>

            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
              <Field label="Ciclo preventivo (meses)">
                <input
                  type="number"
                  min={1}
                  max={24}
                  className={inputCls}
                  value={periodicidadMeses}
                  onChange={(e) => setPeriodicidadMeses(Number(e.target.value))}
                  required
                />
              </Field>
              <Field label="Avisar antes (días)">
                <input
                  type="number"
                  min={1}
                  max={60}
                  className={inputCls}
                  value={diasAviso}
                  onChange={(e) => setDiasAviso(Number(e.target.value))}
                  required
                />
              </Field>
              <Field label="📅 Día de cobro (1-31)">
                <input
                  type="number"
                  min={1}
                  max={31}
                  className={inputCls}
                  value={diaCobro}
                  onChange={(e) => setDiaCobro(Number(e.target.value))}
                />
              </Field>
              <Field label="💰 Mensualidad ($ CLP)">
                <input
                  type="number"
                  min={0}
                  step={1000}
                  className={inputCls}
                  value={montoCobroMensual}
                  onChange={(e) => setMontoCobroMensual(Number(e.target.value))}
                />
              </Field>
            </div>

            <Field
              label="Correo(s) destino de alertas preventivas"
              hint="Puedes separar varios correos por coma (ej: contacto@empresa.cl, ti@empresa.cl)"
            >
              <input
                type="text"
                className={inputCls}
                value={emails}
                onChange={(e) => setEmails(e.target.value)}
                placeholder="contacto@empresa.cl"
                required
              />
            </Field>

            <div className="flex flex-col gap-2 text-xs text-slate-700">
              <label className="flex items-center gap-2">
                <input type="checkbox" checked={ccInterno} onChange={(e) => setCcInterno(e.target.checked)} />
                Enviar copia interna a <strong>{db.config.email}</strong>
              </label>
              <label className="flex items-center gap-2">
                <input
                  type="checkbox"
                  checked={recalcularFechas}
                  onChange={(e) => setRecalcularFechas(e.target.checked)}
                />
                Asignar fecha de próxima mantención automáticamente a los equipos de esta empresa que aún no tengan fecha
              </label>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-3">
              <button
                type="button"
                onClick={() => setTab('equipos')}
                className="text-xs font-bold text-emerald-700 hover:underline"
              >
                💻 Configurar equipos de {empresa?.razonSocial} ({equiposEmpresa.length}) →
              </button>
              <div className="flex flex-wrap gap-2">
                <Btn type="button" variant="secondary" onClick={onClose}>
                  Cerrar
                </Btn>
                <Btn type="submit">💾 Guardar Programa Preventivo</Btn>
              </div>
            </div>
          </form>
        )}

        {tab === 'equipos' && (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-xs text-slate-600">
                Configura el área/usuario y las fechas de mantención de cada equipo de <strong>{empresa?.razonSocial}</strong>, o agrega uno nuevo directamente al programa.
              </p>
              <Btn size="sm" onClick={() => setShowAddEq((v) => !v)}>
                {showAddEq ? '✕ Cancelar nuevo equipo' : '+ Agregar equipo al programa'}
              </Btn>
            </div>

            {showAddEq && (
              <form
                onSubmit={agregarEquipoAPrograma}
                className="grid gap-3 rounded-2xl border border-emerald-200 bg-emerald-50/50 p-3.5 sm:grid-cols-2 lg:grid-cols-3"
              >
                <Field label="Categoría">
                  <select className={inputCls} value={eqTipo} onChange={(e) => setEqTipo(e.target.value as TipoHw)}>
                    {(Object.keys(TIPO_HW_META) as TipoHw[]).map((t) => (
                      <option key={t} value={t}>
                        {TIPO_HW_META[t].icon} {TIPO_HW_META[t].label}
                      </option>
                    ))}
                  </select>
                </Field>
                <Field label="Marca">
                  <input className={inputCls} value={eqMarca} onChange={(e) => setEqMarca(e.target.value)} required />
                </Field>
                <Field label="Modelo">
                  <input
                    className={inputCls}
                    placeholder="Ej: Laptop Ryzen 7 · 512GB"
                    value={eqModelo}
                    onChange={(e) => setEqModelo(e.target.value)}
                    required
                  />
                </Field>
                <Field label="Área o Usuario asignado">
                  <input
                    className={inputCls}
                    placeholder="Ej: Gerencia / Equipo 01"
                    value={eqArea}
                    onChange={(e) => setEqArea(e.target.value)}
                    required
                  />
                </Field>
                <Field label="CPU / RAM (GB)">
                  <div className="flex gap-1.5">
                    <input className={inputCls} value={eqCpu} onChange={(e) => setEqCpu(e.target.value)} />
                    <input
                      type="number"
                      className={`${inputCls} w-20`}
                      value={eqRam}
                      onChange={(e) => setEqRam(Number(e.target.value))}
                    />
                  </div>
                </Field>
                <Field label="Próxima mantención">
                  <input
                    type="date"
                    className={inputCls}
                    value={eqProxima}
                    onChange={(e) => setEqProxima(e.target.value)}
                    required
                  />
                </Field>
                <div className="flex justify-end sm:col-span-2 lg:col-span-3">
                  <Btn type="submit" size="sm">
                    ✓ Guardar equipo en el programa
                  </Btn>
                </div>
              </form>
            )}

            {equiposEmpresa.length === 0 ? (
              <div className="rounded-2xl border border-dashed border-slate-300 bg-slate-50 p-6 text-center text-xs text-slate-500">
                Esta empresa aún no tiene equipos registrados en su programa preventivo. Pulsa{' '}
                <strong>"+ Agregar equipo al programa"</strong> arriba para crear el primero.
              </div>
            ) : (
              <div className="max-h-72 space-y-2.5 overflow-y-auto pr-1">
                {equiposEmpresa.map((eq) => {
                  const meta = TIPO_HW_META[eq.tipo]
                  return (
                    <div
                      key={eq.id}
                      className="grid gap-2.5 rounded-2xl border border-slate-200 bg-white p-3 text-xs sm:grid-cols-12 sm:items-center"
                    >
                      <div className="sm:col-span-4">
                        <div className="flex items-center justify-between gap-1.5">
                          <div className="flex min-w-0 items-center gap-1.5 font-extrabold text-slate-900">
                            <span>{meta.icon}</span>
                            <Link to={`/app/equipos/${eq.id}`} onClick={onClose} className="font-mono text-emerald-700 hover:underline">
                              {eq.codigo}
                            </Link>
                            <span className="truncate font-semibold text-slate-700">
                              · {eq.marca} {eq.modelo}
                            </span>
                          </div>
                        </div>
                        <div className="mt-0.5 text-[11px] text-slate-400">
                          {meta.short} · {eq.cpu} · {eq.ramGb}GB
                        </div>
                      </div>

                      <div className="sm:col-span-3">
                        <label className="block">
                          <span className="text-[10px] font-bold uppercase text-slate-400">Área / Usuario</span>
                          <input
                            className={`${inputCls} mt-0.5 !py-1 !text-xs`}
                            value={eq.area}
                            onChange={(e) =>
                              mutate((d) => {
                                const target = d.equipos.find((x) => x.id === eq.id)
                                if (target) target.area = e.target.value
                              })
                            }
                          />
                        </label>
                      </div>

                      <div className="sm:col-span-5">
                        <div className="flex items-end gap-1.5">
                          <label className="min-w-0 flex-1">
                            <span className="text-[10px] font-bold uppercase text-emerald-700">Próxima mantención</span>
                            <input
                              type="date"
                              className={`${inputCls} mt-0.5 !py-1 !text-xs`}
                              value={eq.proximaMantencion ?? ''}
                              onChange={(e) =>
                                mutate((d) => {
                                  const target = d.equipos.find((x) => x.id === eq.id)
                                  if (target) target.proximaMantencion = e.target.value || undefined
                                })
                              }
                            />
                          </label>
                          <button
                            type="button"
                            onClick={() =>
                              mutate((d) => {
                                const target = d.equipos.find((x) => x.id === eq.id)
                                if (target) {
                                  target.ultimaMantencion = today()
                                  target.proximaMantencion = addMonths(today(), Math.max(1, Number(periodicidadMeses) || 6))
                                }
                              })
                            }
                            className="shrink-0 rounded-lg border border-emerald-200 bg-emerald-50 px-2 py-1.5 text-[11px] font-bold text-emerald-800 hover:bg-emerald-100"
                            title={`Reprogramar a +${periodicidadMeses} meses desde hoy`}
                          >
                            +{periodicidadMeses}m
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              if (!confirm(`¿Quitar el equipo ${eq.codigo} (${eq.marca} ${eq.modelo}) de ${empresa?.razonSocial}?`)) return
                              mutate((d) => {
                                d.equipos = d.equipos.filter((x) => x.id !== eq.id)
                              })
                              setFeedback(`Equipo ${eq.codigo} eliminado del programa.`)
                            }}
                            className="shrink-0 rounded-lg border border-rose-200 bg-rose-50 px-2 py-1.5 text-[11px] font-bold text-rose-700 hover:bg-rose-100"
                            title="Eliminar equipo"
                          >
                            🗑️
                          </button>
                        </div>
                      </div>
                    </div>
                  )
                })}
              </div>
            )}

            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-3">
              <Link
                to="/app/alertas"
                onClick={onClose}
                className="text-xs font-bold text-emerald-700 hover:underline"
              >
                🔔 Ir al Panel de Alertas Preventivas →
              </Link>
              <div className="flex items-center gap-2">
                {montoCobroMensual > 0 && (
                  <span className="text-xs font-semibold text-slate-500">
                    Plan: {fmtCLP(montoCobroMensual)}/mes
                  </span>
                )}
                <Btn type="button" onClick={onClose}>
                  Listo
                </Btn>
              </div>
            </div>
          </div>
        )}
      </div>
    </Modal>
  )
}

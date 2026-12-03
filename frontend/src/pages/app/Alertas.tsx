import { useMemo, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { AnimatePresence, motion } from 'framer-motion'
import { useStore } from '@/lib/store'
import { useScope } from '@/lib/scope'
import { agendarMantencion, enviarCorreo, procesarCron } from '@/lib/actions'
import type { Empresa, ProyectoWebSoftware } from '@/lib/types'
import { TIPO_HW_META } from '@/lib/types'
import { addDays, addMonths, calcAlertas, diffDays, fmtCLP, fmtFecha, today } from '@/lib/util'
import { Badge, Btn, Card, Empty, Field, Kpi, Modal, PageHeader, Table, cx, inputCls, td } from '@/components/kit'
import ModalCobrarMensualidad from '@/components/ModalCobrarMensualidad'
import ModalProgramaPreventivo from '@/components/ModalProgramaPreventivo'

export default function AlertasPage() {
  const { user } = useStore()
  return user!.rol === 'CLIENTE_EMPRESA' ? <ClientAlertas /> : <StaffAlertas />
}

function StaffAlertas() {
  const { db, mutate } = useStore()
  const [toast, setToast] = useState<{ title: string; sub: string; tone: 'emerald' | 'amber' } | null>(null)
  const [previewEmpresaId, setPreviewEmpresaId] = useState<number | null>(null)
  const [manualModal, setManualModal] = useState<{ empresaId: number; equipoIds: number[] } | null>(null)
  const [modalEditarEmpresa, setModalEditarEmpresa] = useState<Empresa | null>(null)
  const [modalEliminarEmpresa, setModalEliminarEmpresa] = useState<Empresa | null>(null)
  const [modalCobrarMensualidad, setModalCobrarMensualidad] = useState<ProyectoWebSoftware | null>(null)
  const [modalPrograma, setModalPrograma] = useState<{ empresaId?: number; tab?: 'programa' | 'equipos' } | null>(null)

  // Filtros del semáforo de alertas
  const [fEmpresa, setFEmpresa] = useState<string>('')
  const [fEstado, setFEstado] = useState<'TODAS' | 'AUTOMATICAS' | 'LISTAS' | 'VENCIDAS' | 'PROGRAMADAS' | 'ENVIADAS'>('TODAS')
  const [soloAutomaticas, setSoloAutomaticas] = useState<boolean>(false)

  const alertas = calcAlertas(db)
  const listasParaEnviar = alertas.filter((a) => a.estado === 'PENDIENTE' && a.debeAvisar)
  const vencidas = alertas.filter((a) => a.vencida)
  const enviadasCount = alertas.filter((a) => a.estado === 'ENVIADA' || a.estado === 'AGENDADA').length
  const empresasActivas = db.programas.filter((p) => p.activo).length
  const todasAutomaticasActivas = db.empresas.length > 0 && empresasActivas === db.empresas.length

  // Lista unificada (incluye equipos en automático y también equipos de empresas pausadas si soloAutomaticas=false)
  const todasLasFilas = useMemo(() => {
    const hoy = today()
    const autoKeys = new Set(alertas.map((a) => a.key))
    const filasAuto = alertas.map((a) => ({ ...a, esAutomatica: true }))
    const filasPausadas = db.equipos
      .filter((e) => e.empresaId && e.proximaMantencion)
      .filter((e) => !autoKeys.has(`${e.id}|${e.proximaMantencion}`))
      .map((e) => {
        const prog = db.programas.find((p) => p.empresaId === e.empresaId)
        const programada = e.proximaMantencion!
        const diasAviso = prog?.diasAviso ?? 7
        const aviso = addDays(programada, -diasAviso)
        const key = `${e.id}|${programada}`
        return {
          key,
          empresaId: e.empresaId!,
          equipoId: e.id,
          programada,
          aviso,
          diasRestantes: diffDays(programada, hoy),
          estado: db.alertasEnviadas[key] ?? ('PENDIENTE' as const),
          vencida: diffDays(programada, hoy) < 0,
          debeAvisar: diffDays(hoy, aviso) >= 0,
          esAutomatica: false,
        }
      })
    return [...filasAuto, ...filasPausadas].sort((a, b) => a.programada.localeCompare(b.programada))
  }, [alertas, db.equipos, db.programas, db.alertasEnviadas])

  const alertasFiltradas = useMemo(() => {
    return todasLasFilas
      .filter((a) => (!soloAutomaticas ? true : a.esAutomatica))
      .filter((a) => (!fEmpresa ? true : a.empresaId === Number(fEmpresa)))
      .filter((a) => {
        if (fEstado === 'AUTOMATICAS') return a.esAutomatica
        if (fEstado === 'LISTAS') return a.estado === 'PENDIENTE' && a.debeAvisar
        if (fEstado === 'VENCIDAS') return a.vencida
        if (fEstado === 'PROGRAMADAS') return a.estado === 'PENDIENTE' && !a.debeAvisar
        if (fEstado === 'ENVIADAS') return a.estado === 'ENVIADA' || a.estado === 'AGENDADA'
        return true
      })
  }, [todasLasFilas, soloAutomaticas, fEmpresa, fEstado])

  const toggleTodasAutomaticas = (activar: boolean) => {
    mutate((d) => {
      for (const emp of d.empresas) {
        const contacto = d.usuarios.find((u) => u.id === emp.contactoId)
        let prog = d.programas.find((p) => p.empresaId === emp.id)
        if (!prog) {
          prog = {
            empresaId: emp.id,
            activo: activar,
            periodicidadMeses: 6,
            diasAviso: 7,
            emails: contacto?.email ?? '',
            ccInterno: true,
          }
          d.programas.push(prog)
        } else {
          prog.activo = activar
        }
        if (activar) {
          for (const eq of d.equipos.filter((x) => x.empresaId === emp.id && !x.proximaMantencion && x.ultimaMantencion)) {
            eq.proximaMantencion = addMonths(eq.ultimaMantencion!, prog.periodicidadMeses)
          }
        }
      }
    })
    setToast({
      title: activar
        ? `🤖 ¡Alertas automáticas ACTIVADAS para las ${db.empresas.length} empresas!`
        : '⏸️ Alertas automáticas pausadas en todas las empresas',
      sub: activar
        ? `Todos los equipos monitoreados enviarán avisos preventivos automáticos 7 días antes desde ${db.config.email}.`
        : 'Puedes volver a activarlas globalmente o empresa por empresa cuando lo necesites.',
      tone: activar ? 'emerald' : 'amber',
    })
  }

  const sinFecha = db.equipos.filter(
    (e) => e.empresaId && db.programas.some((p) => p.empresaId === e.empresaId && p.activo) && !e.proximaMantencion,
  )

  const toggleEmpresa = (empresaId: number, on: boolean) => {
    const emp = db.empresas.find((e) => e.id === empresaId)!
    mutate((d) => {
      const contacto = d.usuarios.find((u) => u.id === emp.contactoId)
      let prog = d.programas.find((p) => p.empresaId === empresaId)
      if (!prog) {
        prog = {
          empresaId,
          activo: on,
          periodicidadMeses: 6,
          diasAviso: 7,
          emails: contacto?.email ?? '',
          ccInterno: true,
        }
        d.programas.push(prog)
      } else {
        prog.activo = on
      }
      if (on) {
        for (const eq of d.equipos.filter((x) => x.empresaId === empresaId && !x.proximaMantencion && x.ultimaMantencion)) {
          eq.proximaMantencion = addMonths(eq.ultimaMantencion!, prog.periodicidadMeses)
        }
      }
    })
    setToast({
      title: on
        ? `✓ Programa preventivo activado para ${emp.razonSocial}`
        : `Programa preventivo pausado para ${emp.razonSocial}`,
      sub: on
        ? `Se notificará automáticamente desde ${db.config.email} una semana antes de cada vencimiento.`
        : 'No se despacharán avisos automáticos mientras permanezca inactivo.',
      tone: on ? 'emerald' : 'amber',
    })
  }

  // Envío directo en 1 clic de una fila ("Lista para enviar" o individual)
  const enviarAlertaIndividualRapida = (a: (typeof alertas)[number]) => {
    const emp = db.empresas.find((e) => e.id === a.empresaId)
    const eq = db.equipos.find((e) => e.id === a.equipoId)
    const prog = db.programas.find((p) => p.empresaId === a.empresaId)
    if (!emp || !eq) return
    const destino = prog?.emails || db.usuarios.find((u) => u.id === emp.contactoId)?.email || ''
    const meta = TIPO_HW_META[eq.tipo]

    mutate((d) => {
      enviarCorreo(d, {
        tipo: 'ALERTA_PREVENTIVA',
        de: `${d.config.razonSocial} <${d.config.email}>`,
        para: destino,
        cc: prog?.ccInterno ? d.config.email : undefined,
        asunto: `🔔 Aviso Preventivo de Mantención: ${eq.codigo} (${eq.marca} ${eq.modelo}) — ${emp.razonSocial} | ${d.config.razonSocial}`,
        cuerpo: `Estimados ${emp.razonSocial},\n\nDesde el programa de continuidad operativa de ${d.config.razonSocial} (${d.config.email}), les informamos que el siguiente activo TI requiere su mantención preventiva programada:\n\n• [${meta.short}] ${eq.codigo} — ${eq.marca} ${eq.modelo} (Área: ${eq.area})\n• Fecha sugerida de mantención: ${fmtFecha(a.programada)}\n\nPueden agendar la intervención directamente en su Portal Corporativo PCG o respondiendo este correo.\n\nAtentamente,\n${d.config.razonSocial}\n${d.config.email} · ${d.config.telefono}`,
      })
      d.alertasEnviadas[a.key] = 'ENVIADA'
    })

    setToast({
      title: `✉ Alerta enviada para ${eq.codigo} (${emp.razonSocial})`,
      sub: `Despachada desde ${db.config.email} hacia ${destino}.`,
      tone: 'emerald',
    })
  }

  const enviarAlertaEmpresa = (empresaId: number) => {
    const emp = db.empresas.find((e) => e.id === empresaId)
    const prog = db.programas.find((p) => p.empresaId === empresaId)
    const lista = alertas.filter((a) => a.empresaId === empresaId)
    if (!emp || lista.length === 0) return
    const destino = prog?.emails || db.usuarios.find((u) => u.id === emp.contactoId)?.email || ''

    mutate((d) => {
      const lineas = lista.map((a) => {
        const e = d.equipos.find((x) => x.id === a.equipoId)!
        const m = TIPO_HW_META[e.tipo]
        return `• [${m.short}] ${e.codigo} — ${e.marca} ${e.modelo} (${e.area}) · Mantención sugerida: ${fmtFecha(a.programada)}`
      })
      enviarCorreo(d, {
        tipo: 'ALERTA_PREVENTIVA',
        de: `${d.config.razonSocial} <${d.config.email}>`,
        para: destino,
        cc: prog?.ccInterno ? d.config.email : undefined,
        asunto: `🔔 Aviso Preventivo (-${prog?.diasAviso ?? 7} días): ${lista.length} equipo(s) de ${emp.razonSocial} | ${d.config.razonSocial}`,
        cuerpo: `Estimados ${emp.razonSocial},\n\nDesde el programa de continuidad operativa de ${d.config.razonSocial} (${d.config.email}), les informamos que los siguientes activos TI se encuentran próximos a su mantención preventiva programada:\n\n${lineas.join('\n')}\n\nPueden agendar su jornada de mantención en 1 clic ingresando a su Portal Corporativo PCG.\n\nAtentamente,\n${d.config.razonSocial}\n${d.config.email} · ${d.config.telefono}`,
      })
      for (const a of lista) {
        if (a.debeAvisar) d.alertasEnviadas[a.key] = 'ENVIADA'
      }
    })

    setToast({
      title: `✉ Alerta preventiva enviada a ${emp.razonSocial}`,
      sub: `Despachada desde ${db.config.email} hacia ${destino} (${lista.length} equipos incluidos).`,
      tone: 'emerald',
    })
  }

  return (
    <>
      {/* Hero Banner colorido de Alertas Preventivas */}
      <motion.div
        initial={{ opacity: 0, y: -10 }}
        animate={{ opacity: 1, y: 0 }}
        className="relative mb-6 overflow-hidden rounded-3xl bg-gradient-to-r from-slate-950 via-rose-950 to-indigo-950 p-6 text-white shadow-xl"
      >
        <div className="pointer-events-none absolute -right-10 -top-16 h-56 w-56 rounded-full bg-rose-500/25 blur-3xl" />
        <div className="pointer-events-none absolute bottom-0 left-1/3 h-40 w-40 rounded-full bg-amber-500/20 blur-3xl" />
        <div className="relative z-10 flex flex-wrap items-center justify-between gap-4">
          <div>
            <span className="inline-flex items-center gap-2 rounded-full bg-white/10 px-3 py-1 text-xs font-bold text-amber-300 ring-1 ring-white/15">
              <span className="h-2 w-2 animate-ping rounded-full bg-amber-400" />
              Motor Automático y Manual de Alertas Preventivas · 7 días antes
            </span>
            <h1 className="mt-2 text-2xl font-extrabold tracking-tight sm:text-3xl">
              Alertas Preventivas y Avisos por Correo
            </h1>
            <p className="mt-1 text-sm text-slate-300">
              Envía alertas automáticas (-7d) o manuales desde{' '}
              <span className="rounded bg-white/10 px-2 py-0.5 font-mono text-xs font-semibold text-emerald-300">
                {db.config.email}
              </span>{' '}
              a cualquiera de las empresas registradas.
            </p>
          </div>
          <div className="flex w-full flex-wrap items-center gap-2 sm:w-auto">
            {/* Switch Maestro: Activar / Pausar Alertas Automáticas */}
            <motion.button
              type="button"
              whileHover={{ scale: 1.02 }}
              whileTap={{ scale: 0.96 }}
              onClick={() => toggleTodasAutomaticas(!todasAutomaticasActivas)}
              className={`inline-flex min-h-[40px] items-center gap-2.5 rounded-xl px-3.5 py-2 text-xs font-extrabold shadow-lg transition sm:text-sm ${
                todasAutomaticasActivas
                  ? 'bg-emerald-500/25 text-emerald-200 ring-1 ring-emerald-400/60 hover:bg-emerald-500/35'
                  : 'bg-white/15 text-white ring-1 ring-white/25 hover:bg-white/25'
              }`}
            >
              <span className="relative flex h-2.5 w-2.5">
                {todasAutomaticasActivas && (
                  <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-emerald-400 opacity-75" />
                )}
                <span
                  className={`relative inline-flex h-2.5 w-2.5 rounded-full ${
                    todasAutomaticasActivas ? 'bg-emerald-400' : 'bg-amber-400'
                  }`}
                />
              </span>
              <span>
                {todasAutomaticasActivas
                  ? `🤖 Automático ON (${empresasActivas}/${db.empresas.length})`
                  : `🤖 Activar Automático (${empresasActivas}/${db.empresas.length})`}
              </span>
            </motion.button>

            {/* Switch Rápido: Mostrar solo los que están en automático */}
            <motion.button
              type="button"
              whileHover={{ scale: 1.02 }}
              whileTap={{ scale: 0.96 }}
              onClick={() => setSoloAutomaticas((v) => !v)}
              className={`inline-flex min-h-[40px] items-center gap-2 rounded-xl px-3.5 py-2 text-xs font-bold transition sm:text-sm ${
                soloAutomaticas
                  ? 'bg-sky-500 text-white shadow-md shadow-sky-500/30 ring-1 ring-sky-300'
                  : 'bg-white/10 text-slate-200 ring-1 ring-white/20 hover:bg-white/20'
              }`}
            >
              <span>{soloAutomaticas ? '👁️ Mostrando solo Automáticas' : '👁️ Ver solo Automáticas'}</span>
            </motion.button>

            <Btn
              variant="secondary"
              onClick={() => setModalPrograma({ tab: 'programa' })}
            >
              ⚙️ + Programa / Equipos
            </Btn>
            <Btn
              variant="secondary"
              onClick={() =>
                setManualModal({
                  empresaId: db.empresas[0]?.id ?? 1,
                  equipoIds: db.equipos.filter((e) => e.empresaId === (db.empresas[0]?.id ?? 1)).slice(0, 3).map((e) => e.id),
                })
              }
            >
              ✉ + Alerta Manual
            </Btn>
            <Btn
              onClick={() => {
                let enviados = 0
                mutate((d) => {
                  enviados = procesarCron(d)
                })
                setToast({
                  title:
                    enviados > 0
                      ? `✓ ¡Se enviaron las ${enviados} alerta(s) que estaban "Listas para enviar"!`
                      : '✓ Todas las alertas en ventana (-7d) ya fueron enviadas',
                  sub:
                    enviados > 0
                      ? `Los correos preventivos salieron desde ${db.config.email} hacia las empresas inscritas.`
                      : 'Puedes usar el botón "✉ Envío manual" en cualquier fila de la tabla para enviar un aviso personalizado.',
                  tone: enviados > 0 ? 'emerald' : 'amber',
                })
              }}
            >
              ⚡ Enviar "Listas" ({listasParaEnviar.length})
            </Btn>
          </div>
        </div>
      </motion.div>

      {/* Alerta / Notificación flotante centrada arriba (igual en celular, iPad y PC) */}
      <AnimatePresence>
        {toast && (
          <motion.div
            initial={{ opacity: 0, y: -28, scale: 0.94 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -24, scale: 0.94 }}
            transition={{ type: 'spring', stiffness: 380, damping: 26 }}
            className={`fixed top-4 left-1/2 z-[60] flex w-[94vw] max-w-2xl -translate-x-1/2 flex-wrap items-center justify-between gap-3 rounded-2xl border p-3.5 text-white shadow-2xl backdrop-blur-md sm:p-4 ${
              toast.tone === 'emerald'
                ? 'border-emerald-300/80 bg-gradient-to-r from-emerald-600/95 via-teal-600/95 to-sky-600/95'
                : 'border-amber-300/80 bg-gradient-to-r from-amber-500/95 via-orange-500/95 to-rose-500/95'
            }`}
          >
            <div className="flex min-w-0 flex-1 items-center gap-3">
              <motion.span
                animate={{ rotate: [0, -14, 14, -10, 10, 0] }}
                transition={{ duration: 0.8, ease: 'easeInOut' }}
                className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-white/20 text-xl shadow-inner sm:h-11 sm:w-11"
              >
                🔔
              </motion.span>
              <div className="min-w-0">
                <div className="text-xs font-extrabold sm:text-sm">{toast.title}</div>
                <div className="text-[11px] text-white/90 sm:text-xs">{toast.sub}</div>
              </div>
            </div>
            <div className="flex items-center gap-2">
              <Link
                to="/app/correos"
                className="rounded-xl bg-white/20 px-3 py-1.5 text-xs font-bold text-white transition hover:bg-white/30"
              >
                Ver correo →
              </Link>
              <button
                type="button"
                onClick={() => setToast(null)}
                className="flex h-8 w-8 items-center justify-center rounded-lg bg-black/15 text-xs font-bold text-white/90 hover:bg-black/25"
                aria-label="Cerrar alerta"
              >
                ✕
              </button>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* KPIs de Alertas */}
      <div className="mb-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Kpi
          label="🏢 Empresas Inscritas"
          value={`${empresasActivas} / ${db.empresas.length}`}
          hint="Con monitoreo preventivo activo"
          tone="green"
        />
        <Kpi
          label="🔔 Listas para enviar (-7d)"
          value={listasParaEnviar.length}
          hint="En ventana de aviso o vencidas"
          tone="amber"
        />
        <Kpi
          label="🚨 Mantenciones Vencidas"
          value={vencidas.length}
          hint={vencidas.length > 0 ? 'Requieren contacto prioritario' : 'Ninguna vencida'}
          tone={vencidas.length > 0 ? 'red' : 'blue'}
        />
        <Kpi
          label="✉ Alertas Enviadas"
          value={enviadasCount}
          hint={`Salen desde ${db.config.email}`}
          tone="violet"
        />
      </div>

      {/* Tabla visual de alertas por equipo (puesta primero para acción rápida) */}
      <Card
        className="mb-6"
        title="1. Semáforo de equipos monitoreados — Envío en 1 clic o alerta manual"
        accent="amber"
        action={
          <button
            type="button"
            onClick={() =>
              setManualModal({
                empresaId: db.empresas[0]?.id ?? 1,
                equipoIds: [],
              })
            }
            className="text-xs font-bold text-emerald-700 hover:underline"
          >
            + Redactar alerta manual personalizada →
          </button>
        }
      >
        {/* Barra de filtros por estado y por empresa con pestañas animadas */}
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap gap-1.5">
            {(
              [
                ['TODAS', `Todas (${todasLasFilas.length})`],
                ['AUTOMATICAS', `🤖 En Automático (${alertas.length})`],
                ['LISTAS', `🔔 Listas (${listasParaEnviar.length})`],
                ['VENCIDAS', `🚨 Vencidas (${vencidas.length})`],
                ['PROGRAMADAS', '⏳ Programadas (>7d)'],
                ['ENVIADAS', `✉ Enviadas (${enviadasCount})`],
              ] as const
            ).map(([k, label]) => {
              const active = fEstado === k
              return (
                <button
                  key={k}
                  type="button"
                  onClick={() => setFEstado(k)}
                  className={`relative min-h-[36px] rounded-xl px-3 py-1.5 text-xs font-bold transition ${
                    active ? 'text-white' : 'border border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
                  }`}
                >
                  {active && (
                    <motion.span
                      layoutId="alertas-filter-pill"
                      transition={{ type: 'spring', stiffness: 400, damping: 30 }}
                      className="absolute inset-0 rounded-xl bg-slate-900 shadow-sm"
                    />
                  )}
                  <span className="relative z-10">{label}</span>
                </button>
              )
            })}
          </div>

          <select
            className={`${inputCls} w-full sm:w-64`}
            value={fEmpresa}
            onChange={(e) => setFEmpresa(e.target.value)}
          >
            <option value="">Todas las empresas ({db.empresas.length})</option>
            {db.empresas.map((em) => (
              <option key={em.id} value={em.id}>
                {em.razonSocial}
              </option>
            ))}
          </select>
        </div>

        {/* Vista de Tarjetas Animadas para Celular (< 768px) */}
        <div className="space-y-3 md:hidden">
          {alertasFiltradas.length === 0 ? (
            <Empty>No hay alertas que coincidan con este filtro.</Empty>
          ) : (
            alertasFiltradas.map((a, idx) => {
              const emp = db.empresas.find((e) => e.id === a.empresaId)
              const eq = db.equipos.find((e) => e.id === a.equipoId)!
              const meta = TIPO_HW_META[eq.tipo]
              const listaParaEnviar = a.estado === 'PENDIENTE' && a.debeAvisar
              return (
                <motion.div
                  key={a.key}
                  initial={{ opacity: 0, y: 12 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ delay: Math.min(idx * 0.03, 0.25), type: 'spring', stiffness: 320, damping: 26 }}
                  whileTap={{ scale: 0.99 }}
                  className={`rounded-2xl border p-3.5 shadow-xs ${
                    !a.esAutomatica
                      ? 'border-slate-200 bg-slate-50/80'
                      : a.vencida
                        ? 'border-rose-200 bg-rose-50/60'
                        : listaParaEnviar
                          ? 'border-amber-200 bg-amber-50/60'
                          : 'border-emerald-200/70 bg-white'
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5 text-sm font-extrabold text-slate-900">
                        <span>{meta.icon}</span>
                        <Link to={`/app/equipos/${eq.id}`} className="text-emerald-700 hover:underline">
                          {eq.codigo}
                        </Link>
                        <span className="truncate font-semibold text-slate-700">· {eq.area}</span>
                      </div>
                      <div className="mt-0.5 text-xs text-slate-500">
                        {emp?.razonSocial} · {eq.marca} {eq.modelo}
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => toggleEmpresa(a.empresaId, !a.esAutomatica)}
                      className={`shrink-0 rounded-full px-2.5 py-1 text-[11px] font-bold transition ${
                        a.esAutomatica
                          ? 'bg-emerald-100 text-emerald-800 ring-1 ring-emerald-300'
                          : 'bg-slate-200 text-slate-600'
                      }`}
                    >
                      {a.esAutomatica ? '🤖 Auto ON' : '⏸️ Pausado'}
                    </button>
                  </div>

                  <div className="mt-2.5 flex flex-wrap items-center gap-1.5 text-xs">
                    <Badge tone={a.vencida ? 'red' : a.diasRestantes <= 7 ? 'amber' : 'green'}>
                      {a.vencida ? `🚨 Vencida (${Math.abs(a.diasRestantes)}d)` : `En ${a.diasRestantes} días`}
                    </Badge>
                    <span className="rounded-lg bg-slate-100 px-2 py-0.5 text-[11px] text-slate-600">
                      Aviso: {fmtFecha(a.aviso)}
                    </span>
                    <span className="rounded-lg bg-slate-100 px-2 py-0.5 text-[11px] font-semibold text-slate-700">
                      Mant.: {fmtFecha(a.programada)}
                    </span>
                  </div>

                  <div className="mt-3 flex flex-wrap gap-2">
                    {listaParaEnviar ? (
                      <Btn size="sm" className="flex-1" onClick={() => enviarAlertaIndividualRapida(a)}>
                        ✉ Enviar ahora
                      </Btn>
                    ) : (
                      <Btn
                        size="sm"
                        variant="secondary"
                        className="flex-1"
                        onClick={() => setManualModal({ empresaId: a.empresaId, equipoIds: [a.equipoId] })}
                      >
                        {a.estado === 'ENVIADA' ? '↺ Reenviar manual' : '✉ Envío manual'}
                      </Btn>
                    )}
                  </div>
                </motion.div>
              )
            })
          )}
        </div>

        {/* Vista de Tabla Completa para iPad y PC (>= 768px) */}
        <div className="hidden md:block">
        <Table
          head={[
            'Empresa',
            'Equipo / Categoría',
            'Área',
            'Modo Auto',
            'Fecha aviso (-7d)',
            'Mantención sugerida',
            'Plazo',
            'Estado alerta',
            'Acción / Enviar alerta',
          ]}
        >
          {alertasFiltradas.map((a) => {
            const emp = db.empresas.find((e) => e.id === a.empresaId)
            const eq = db.equipos.find((e) => e.id === a.equipoId)!
            const meta = TIPO_HW_META[eq.tipo]
            const listaParaEnviar = a.estado === 'PENDIENTE' && a.debeAvisar
            return (
              <tr
                key={a.key}
                className={
                  !a.esAutomatica
                    ? 'bg-slate-50/70 opacity-80'
                    : a.vencida
                      ? 'bg-rose-50/45'
                      : listaParaEnviar
                        ? 'bg-amber-50/45'
                        : undefined
                }
              >
                <td className={td}>
                  <div className="font-bold text-slate-900">{emp?.razonSocial}</div>
                  <div className="text-[11px] text-slate-400">{emp?.ciudad}</div>
                </td>
                <td className={td}>
                  <div className="flex items-center gap-2">
                    <span className="text-base">{meta.icon}</span>
                    <div>
                      <Link to={`/app/equipos/${eq.id}`} className="font-bold text-emerald-700 hover:underline">
                        {eq.codigo}
                      </Link>{' '}
                      <span className="font-medium text-slate-800">
                        · {eq.marca} {eq.modelo}
                      </span>
                      <div className="text-[11px] text-slate-400">{meta.label}</div>
                    </div>
                  </div>
                </td>
                <td className={td}>{eq.area}</td>
                <td className={td}>
                  <button
                    type="button"
                    onClick={() => toggleEmpresa(a.empresaId, !a.esAutomatica)}
                    className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[11px] font-bold transition ${
                      a.esAutomatica
                        ? 'bg-emerald-100 text-emerald-800 ring-1 ring-emerald-300 hover:bg-emerald-200'
                        : 'bg-slate-200 text-slate-600 hover:bg-slate-300'
                    }`}
                    title="Clic para activar o pausar el envío automático de esta empresa"
                  >
                    <span className={`h-1.5 w-1.5 rounded-full ${a.esAutomatica ? 'bg-emerald-500 animate-pulse' : 'bg-slate-400'}`} />
                    {a.esAutomatica ? 'Automático' : 'Pausado'}
                  </button>
                </td>
                <td className={td}>
                  <span className="font-mono text-xs text-slate-600">{fmtFecha(a.aviso)}</span>
                </td>
                <td className={td}>
                  <span className="font-semibold text-slate-800">{fmtFecha(a.programada)}</span>
                </td>
                <td className={td}>
                  <Badge tone={a.vencida ? 'red' : a.diasRestantes <= 7 ? 'amber' : 'green'}>
                    {a.vencida
                      ? `🚨 Vencida (${Math.abs(a.diasRestantes)}d)`
                      : `En ${a.diasRestantes} días`}
                  </Badge>
                </td>
                <td className={td}>
                  <Badge
                    tone={
                      a.estado === 'AGENDADA'
                        ? 'green'
                        : a.estado === 'ENVIADA'
                          ? 'blue'
                          : listaParaEnviar
                            ? 'amber'
                            : 'slate'
                    }
                  >
                    {listaParaEnviar
                      ? '🔔 Lista para enviar'
                      : a.estado === 'ENVIADA'
                        ? '✓ Correo enviado'
                        : a.estado === 'AGENDADA'
                          ? '📅 Agendada'
                          : 'PENDIENTE'}
                  </Badge>
                </td>
                <td className={`${td} text-right`}>
                  <div className="flex flex-wrap justify-end gap-1.5">
                    {listaParaEnviar ? (
                      <>
                        <Btn size="sm" onClick={() => enviarAlertaIndividualRapida(a)}>
                          ✉ Enviar ahora
                        </Btn>
                        <Btn
                          size="sm"
                          variant="secondary"
                          onClick={() => setManualModal({ empresaId: a.empresaId, equipoIds: [a.equipoId] })}
                        >
                          Editar correo
                        </Btn>
                      </>
                    ) : (
                      <Btn
                        size="sm"
                        variant="secondary"
                        onClick={() => setManualModal({ empresaId: a.empresaId, equipoIds: [a.equipoId] })}
                      >
                        {a.estado === 'ENVIADA' ? '↺ Reenviar manual' : '✉ Envío manual'}
                      </Btn>
                    )}
                  </div>
                </td>
              </tr>
            )
          })}
        </Table>
        </div>
      </Card>

      {/* Tarjetas de configuración por empresa */}
      <Card
        title="2. Empresas B2B inscritas y configuración del programa preventivo"
        accent="emerald"
        action={
          <div className="flex flex-wrap items-center gap-2">
            <Link
              to="/app/empresas"
              className="rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-bold text-slate-700 hover:bg-slate-50"
            >
              🏢 Cartera de Empresas ({db.empresas.length})
            </Link>
            <Btn size="sm" onClick={() => setModalPrograma({ tab: 'programa' })}>
              ⚙️ + Configurar Programa / Equipos
            </Btn>
          </div>
        }
      >
        <div className="grid gap-4 lg:grid-cols-2">
          {db.empresas.map((em) => {
            const prog = db.programas.find((p) => p.empresaId === em.id)
            const activo = prog?.activo ?? false
            const eqs = db.equipos.filter((e) => e.empresaId === em.id)
            const alertasEmp = alertas.filter((a) => a.empresaId === em.id)
            const porAvisarEmp = alertasEmp.filter((a) => a.debeAvisar && a.estado === 'PENDIENTE').length

            return (
              <motion.div
                key={em.id}
                layout
                className={`rounded-2xl border p-5 transition-all ${
                  activo
                    ? 'border-emerald-200/90 bg-gradient-to-br from-emerald-50/50 via-white to-sky-50/40 shadow-sm'
                    : 'border-slate-200 bg-slate-50/60'
                }`}
              >
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-base font-extrabold text-slate-900">{em.razonSocial}</span>
                      <Badge tone={activo ? 'green' : 'slate'}>
                        {activo ? `● Alerta activa (-${prog?.diasAviso ?? 7}d)` : '○ Inactiva'}
                      </Badge>
                      {porAvisarEmp > 0 && (
                        <Badge tone="amber">🔔 {porAvisarEmp} lista(s) para enviar</Badge>
                      )}
                      {prog?.diaCobro && (
                        <Badge tone="blue">
                          📅 Cobro: día {prog.diaCobro} de cada mes
                        </Badge>
                      )}
                    </div>
                    <div className="mt-1 text-xs text-slate-500">
                      RUT {em.rut} · {em.ciudad} · <b>{eqs.length} activos TI</b> registrados
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => toggleEmpresa(em.id, !activo)}
                      className={`inline-flex items-center gap-2 rounded-xl px-3 py-1.5 text-xs font-extrabold transition shadow-2xs ${
                        activo
                          ? 'bg-emerald-600 text-white hover:bg-emerald-700'
                          : 'border border-slate-300 bg-white text-slate-700 hover:bg-slate-100'
                      }`}
                    >
                      <span className={`h-2 w-2 rounded-full ${activo ? 'bg-white' : 'bg-slate-400'}`} />
                      {activo ? 'Alertas Activas' : 'Activar Alertas'}
                    </button>
                    <button
                      type="button"
                      onClick={() => setModalPrograma({ empresaId: em.id, tab: 'equipos' })}
                      className="inline-flex items-center gap-1 rounded-xl border border-emerald-300 bg-emerald-50 px-2.5 py-1.5 text-xs font-bold text-emerald-800 hover:bg-emerald-100 hover:border-emerald-400 transition shadow-2xs"
                      title="Ver, editar o agregar equipos al programa preventivo de esta empresa"
                    >
                      💻 Equipos ({eqs.length})
                    </button>
                    <button
                      type="button"
                      onClick={() => setModalEditarEmpresa(em)}
                      className="inline-flex items-center gap-1 rounded-xl border border-sky-300 bg-sky-50 px-2.5 py-1.5 text-xs font-bold text-sky-800 hover:bg-sky-100 hover:border-sky-400 transition shadow-2xs"
                      title="Modificar datos de la empresa y configuración de alertas"
                    >
                      ✏️ Modificar
                    </button>
                    <button
                      type="button"
                      onClick={() => setModalEliminarEmpresa(em)}
                      className="inline-flex items-center gap-1 rounded-xl border border-rose-300 bg-rose-50 px-2.5 py-1.5 text-xs font-bold text-rose-800 hover:bg-rose-100 hover:border-rose-400 transition shadow-2xs"
                      title="Eliminar de alertas o eliminar empresa de la base de datos"
                    >
                      🗑️ Eliminar
                    </button>
                  </div>
                </div>

                {/* Equipos registrados en este programa preventivo */}
                <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200/80 bg-white/80 px-3 py-2 text-xs">
                  {eqs.length === 0 ? (
                    <span className="text-slate-500">
                      Sin equipos configurados aún en este programa preventivo.
                    </span>
                  ) : (
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="font-bold text-slate-600">💻 Equipos:</span>
                      {eqs.slice(0, 4).map((eq) => (
                        <button
                          key={eq.id}
                          type="button"
                          onClick={() => setModalPrograma({ empresaId: em.id, tab: 'equipos' })}
                          className="inline-flex items-center gap-1 rounded-lg bg-slate-100 px-2 py-0.5 text-[11px] font-semibold text-slate-700 hover:bg-emerald-100 hover:text-emerald-900 transition"
                          title={`${eq.marca} ${eq.modelo} · ${eq.area} · Próx: ${eq.proximaMantencion ? fmtFecha(eq.proximaMantencion) : 'Sin fecha'}`}
                        >
                          <span className="font-mono font-bold text-emerald-700">{eq.codigo}</span>
                          <span className="max-w-[110px] truncate">{eq.area}</span>
                        </button>
                      ))}
                      {eqs.length > 4 && (
                        <button
                          type="button"
                          onClick={() => setModalPrograma({ empresaId: em.id, tab: 'equipos' })}
                          className="rounded-lg bg-emerald-50 px-2 py-0.5 text-[11px] font-bold text-emerald-800 hover:bg-emerald-100"
                        >
                          +{eqs.length - 4} más
                        </button>
                      )}
                    </div>
                  )}
                  <button
                    type="button"
                    onClick={() => setModalPrograma({ empresaId: em.id, tab: 'equipos' })}
                    className="shrink-0 rounded-lg border border-emerald-300 bg-emerald-50 px-2.5 py-1 text-[11px] font-extrabold text-emerald-800 hover:bg-emerald-100 transition"
                  >
                    {eqs.length === 0 ? '+ Agregar equipo' : '⚙️ Configurar equipos'}
                  </button>
                </div>

                {!activo && (
                  <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-dashed border-slate-300 bg-white/70 px-3 py-2 text-xs text-slate-600">
                    <span>Programa preventivo pausado o pendiente de configuración.</span>
                    <button
                      type="button"
                      onClick={() => setModalPrograma({ empresaId: em.id, tab: 'programa' })}
                      className="rounded-lg bg-slate-900 px-3 py-1 text-[11px] font-bold text-white hover:bg-slate-800"
                    >
                      ⚙️ Configurar programa
                    </button>
                  </div>
                )}

                {activo && prog && (() => {
                  const proyEmpresa = db.proyectosWeb?.find((p) => p.empresaId === em.id && p.incluyeMantencionWeb)
                  const diaCobro = prog.diaCobro ?? (proyEmpresa?.proximaMantencionWeb ? Number(proyEmpresa.proximaMantencionWeb.slice(8, 10)) : 15)
                  const montoMensual = prog.montoCobroMensual ?? proyEmpresa?.valorMantencion ?? (em.id === 2 ? 35000 : 30000)

                  return (
                    <>
                      <div className="mt-4 grid gap-3 border-t border-emerald-200/60 pt-3.5 text-xs sm:grid-cols-2 lg:grid-cols-5">
                        <label className="block">
                          <span className="font-semibold text-slate-600">Ciclo preventivo (meses)</span>
                          <input
                            type="number"
                            min={1}
                            className={`${inputCls} mt-1 !py-1.5 !text-xs`}
                            value={prog.periodicidadMeses}
                            onChange={(e) =>
                              mutate((d) => {
                                d.programas.find((p) => p.empresaId === em.id)!.periodicidadMeses = Number(
                                  e.target.value,
                                )
                              })
                            }
                          />
                        </label>
                        <label className="block">
                          <span className="font-semibold text-slate-600">Avisar anticipación (días)</span>
                          <input
                            type="number"
                            min={1}
                            className={`${inputCls} mt-1 !py-1.5 !text-xs`}
                            value={prog.diasAviso}
                            onChange={(e) =>
                              mutate((d) => {
                                d.programas.find((p) => p.empresaId === em.id)!.diasAviso = Number(
                                  e.target.value,
                                )
                              })
                            }
                          />
                        </label>
                        <label className="block">
                          <span className="font-bold text-indigo-950 flex items-center gap-1">
                            <span>📅</span> Día cobro (1 al 31)
                          </span>
                          <input
                            type="number"
                            min={1}
                            max={31}
                            className={`${inputCls} mt-1 !py-1.5 !text-xs font-black text-indigo-900 border-indigo-300 bg-indigo-50/50`}
                            value={diaCobro}
                            placeholder="15"
                            title="Día pactado de cada mes para cobrar la mensualidad (ej: todos los 15)"
                            onChange={(e) => {
                              const val = Math.min(31, Math.max(1, Number(e.target.value) || 1))
                              mutate((d) => {
                                const p = d.programas.find((x) => x.empresaId === em.id)
                                if (p) p.diaCobro = val
                                const pw = d.proyectosWeb?.find((x) => x.empresaId === em.id)
                                if (pw && pw.incluyeMantencionWeb) pw.diaCobroMensual = val
                              })
                            }}
                          />
                        </label>
                        <label className="block">
                          <span className="font-bold text-emerald-950 flex items-center gap-1">
                            <span>💰</span> Mensualidad ($ CLP)
                          </span>
                          <input
                            type="number"
                            min={0}
                            step={1000}
                            className={`${inputCls} mt-1 !py-1.5 !text-xs font-black text-emerald-900 border-emerald-300 bg-emerald-50/50`}
                            value={montoMensual}
                            placeholder="30000"
                            title="Monto mensual pactado"
                            onChange={(e) => {
                              const val = Math.max(0, Number(e.target.value) || 0)
                              mutate((d) => {
                                const p = d.programas.find((x) => x.empresaId === em.id)
                                if (p) p.montoCobroMensual = val
                                const pw = d.proyectosWeb?.find((x) => x.empresaId === em.id)
                                if (pw && pw.incluyeMantencionWeb) pw.valorMantencion = val
                              })
                            }}
                          />
                        </label>
                        <label className="block sm:col-span-2 lg:col-span-1">
                          <span className="font-semibold text-slate-600">Correo(s) destino</span>
                          <input
                            className={`${inputCls} mt-1 !py-1.5 !text-xs`}
                            value={prog.emails}
                            placeholder="contacto@empresa.cl"
                            onChange={(e) =>
                              mutate((d) => {
                                d.programas.find((p) => p.empresaId === em.id)!.emails = e.target.value
                              })
                            }
                          />
                        </label>
                      </div>

                      <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-xl bg-white/90 px-3 py-2 text-xs ring-1 ring-slate-200/70">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="text-slate-500">
                            Sale desde: <strong className="font-mono text-slate-800">{db.config.email}</strong>
                          </span>
                          <span className="inline-flex items-center gap-1 rounded-md bg-indigo-50 px-2 py-0.5 text-[11px] font-bold text-indigo-800 border border-indigo-200">
                            📅 Cobro programado: <strong>todos los días {diaCobro}</strong> ({fmtCLP(montoMensual)}/mes)
                          </span>
                        </div>

                        <div className="flex flex-wrap gap-1.5">
                          <button
                            type="button"
                            onClick={() => {
                              const proyObj: ProyectoWebSoftware = proyEmpresa ?? {
                                id: 1000 + em.id,
                                codigo: `CNV-${em.id}`,
                                empresaId: em.id,
                                clienteNombre: em.razonSocial,
                                tipo: 'PAGINA_WEB_CORPORATIVA',
                                nombreProyecto: `Convenio Mantención & Servicios TI · ${em.razonSocial}`,
                                valorProyecto: 0,
                                incluyeMantencionWeb: true,
                                planMantencion: 'MENSUAL',
                                valorMantencion: montoMensual,
                                fechaInicio: today(),
                                estado: 'MANTENCION_ACTIVA',
                                responsableId: 1,
                              }
                              setModalCobrarMensualidad(proyObj)
                            }}
                            className="inline-flex items-center gap-1 rounded-lg bg-gradient-to-r from-emerald-600 via-teal-600 to-emerald-700 px-3 py-1 font-black text-white shadow-xs hover:from-emerald-500 hover:to-teal-500 active:scale-95 transition"
                            title="Cobrar mensualidad pactada y registrar ingreso directo en Caja PCG"
                          >
                            <span>💰 Cobrar Mensualidad {montoMensual > 0 ? `(${fmtCLP(montoMensual)})` : ''}</span>
                          </button>

                          <button
                            type="button"
                            onClick={() => setPreviewEmpresaId(em.id)}
                            className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1 font-bold text-slate-700 hover:bg-slate-100"
                          >
                            👁 Vista previa
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              setManualModal({
                                empresaId: em.id,
                                equipoIds: eqs.map((x) => x.id),
                              })
                            }
                            className="rounded-lg border border-emerald-200 bg-emerald-50 px-2.5 py-1 font-bold text-emerald-700 hover:bg-emerald-100"
                          >
                            ✎ Alerta manual
                          </button>
                          <button
                            type="button"
                            onClick={() => enviarAlertaEmpresa(em.id)}
                            className="rounded-lg bg-emerald-600 px-2.5 py-1 font-bold text-white hover:bg-emerald-700"
                          >
                            ✉ Enviar consolidado ahora
                          </button>
                          <button
                            type="button"
                            onClick={() => setModalEditarEmpresa(em)}
                            className="rounded-lg border border-sky-300 bg-sky-50 px-2.5 py-1 font-bold text-sky-800 hover:bg-sky-100"
                            title="Modificar datos de la empresa y configuración de alertas"
                          >
                            ✏️ Modificar
                          </button>
                          <button
                            type="button"
                            onClick={() => setModalEliminarEmpresa(em)}
                            className="rounded-lg border border-rose-300 bg-rose-50 px-2.5 py-1 font-bold text-rose-800 hover:bg-rose-100"
                            title="Eliminar de alertas o eliminar empresa"
                          >
                            🗑️ Eliminar
                          </button>
                        </div>
                      </div>
                    </>
                  )
                })()}
              </motion.div>
            )
          })}
        </div>
      </Card>

      {sinFecha.length > 0 && (
        <Card className="mt-6 border-amber-200 bg-amber-50/60" title="⚠ Equipos de empresas inscritas sin fecha de próxima mantención">
          <ul className="space-y-1 text-xs text-amber-900">
            {sinFecha.map((e) => (
              <li key={e.id}>
                • <Link to={`/app/equipos/${e.id}`} className="font-semibold underline">{e.codigo}</Link> ({e.marca} {e.modelo}) — entra a su ficha para asignarle fecha base.
              </li>
            ))}
          </ul>
        </Card>
      )}

      {/* Modal de vista previa bonita del correo de alerta */}
      {previewEmpresaId !== null && (
        <PreviewCorreoAlertaModal
          empresaId={previewEmpresaId}
          onClose={() => setPreviewEmpresaId(null)}
          onSend={() => {
            const id = previewEmpresaId
            setPreviewEmpresaId(null)
            enviarAlertaEmpresa(id)
          }}
        />
      )}

      {/* Modal para enviar una alerta de forma manual (cualquier empresa / equipo / correo) */}
      {manualModal !== null && (
        <ModalEnvioManualAlerta
          initialEmpresaId={manualModal.empresaId}
          initialEquipoIds={manualModal.equipoIds}
          onClose={() => setManualModal(null)}
          onSent={(empNombre, emailDestino, cantEq) => {
            setManualModal(null)
            setToast({
              title: `✉ Alerta manual enviada a ${empNombre} (${cantEq} equipo${cantEq > 1 ? 's' : ''})`,
              sub: `Salió desde ${db.config.email} hacia ${emailDestino}.`,
              tone: 'emerald',
            })
          }}
        />
      )}

      {/* Modal para Modificar Empresa y Alertas */}
      {modalEditarEmpresa !== null && (
        <ModalModificarEmpresaAlerta
          empresa={modalEditarEmpresa}
          onClose={() => setModalEditarEmpresa(null)}
          onSuccess={(title, sub) => setToast({ title, sub, tone: 'emerald' })}
        />
      )}

      {/* Modal para Eliminar Empresa o Alertas */}
      {modalEliminarEmpresa !== null && (
        <ModalEliminarEmpresaAlerta
          empresa={modalEliminarEmpresa}
          onClose={() => setModalEliminarEmpresa(null)}
          onSuccess={(title, sub) => setToast({ title, sub, tone: 'amber' })}
        />
      )}

      {/* Modal para Cobrar Mensualidad Directo a Caja PCG */}
      {modalCobrarMensualidad && (
        <ModalCobrarMensualidad
          proyecto={modalCobrarMensualidad}
          onClose={() => setModalCobrarMensualidad(null)}
          onSuccess={(msg) =>
            setToast({
              title: '💰 Cobro de Mensualidad Registrado',
              sub: msg,
              tone: 'emerald',
            })
          }
        />
      )}

      {/* Modal para Crear / Configurar Programa Preventivo y Equipos */}
      {modalPrograma && (
        <ModalProgramaPreventivo
          initialEmpresaId={modalPrograma.empresaId}
          initialTab={modalPrograma.tab}
          onClose={() => setModalPrograma(null)}
          onSaved={(msg) =>
            setToast({
              title: msg,
              sub: 'Cambios sincronizados automáticamente con Alertas Preventivas, Cartera e Inventario.',
              tone: 'emerald',
            })
          }
        />
      )}
    </>
  )
}

function ModalModificarEmpresaAlerta({
  empresa,
  onClose,
  onSuccess,
}: {
  empresa: Empresa
  onClose: () => void
  onSuccess?: (titulo: string, sub: string) => void
}) {
  const { db, mutate } = useStore()
  const contacto = db.usuarios.find((u) => u.id === empresa.contactoId) ?? db.usuarios.find((u) => u.empresaId === empresa.id)
  const prog = db.programas.find((p) => p.empresaId === empresa.id)

  const [razonSocial, setRazonSocial] = useState(empresa.razonSocial)
  const [rut, setRut] = useState(empresa.rut)
  const [giro, setGiro] = useState(empresa.giro || 'Servicios Generales / TI')
  const [ciudad, setCiudad] = useState(empresa.ciudad || 'Copiapó')
  const [direccion, setDireccion] = useState(empresa.direccion || '')

  const [contactoNombre, setContactoNombre] = useState(contacto?.nombre || '')
  const [contactoEmail, setContactoEmail] = useState(contacto?.email || '')
  const [contactoTelefono, setContactoTelefono] = useState(contacto?.telefono || '+56 9 ')

  const [alertaActiva, setAlertaActiva] = useState(prog?.activo ?? true)
  const [periodicidadMeses, setPeriodicidadMeses] = useState(prog?.periodicidadMeses ?? 6)
  const [diasAviso, setDiasAviso] = useState(prog?.diasAviso ?? 7)
  const [diaCobro, setDiaCobro] = useState(prog?.diaCobro ?? 15)
  const [montoCobroMensual, setMontoCobroMensual] = useState(prog?.montoCobroMensual ?? (empresa.id === 2 ? 35000 : 30000))
  const [emails, setEmails] = useState(prog?.emails || contacto?.email || '')

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault()
    if (!razonSocial.trim() || !rut.trim()) return

    mutate((d) => {
      const em = d.empresas.find((x) => x.id === empresa.id)
      if (em) {
        em.razonSocial = razonSocial.trim()
        em.rut = rut.trim()
        em.giro = giro.trim()
        em.ciudad = ciudad.trim()
        em.direccion = direccion.trim()
      }
      let c = d.usuarios.find((u) => u.id === em?.contactoId)
      if (!c && em) {
        c = d.usuarios.find((u) => u.empresaId === em.id)
      }
      if (c) {
        if (contactoNombre.trim()) c.nombre = contactoNombre.trim()
        if (contactoEmail.trim()) c.email = contactoEmail.trim()
        if (contactoTelefono.trim()) c.telefono = contactoTelefono.trim()
      }
      let p = d.programas.find((x) => x.empresaId === empresa.id)
      if (!p) {
        p = {
          empresaId: empresa.id,
          activo: alertaActiva,
          periodicidadMeses: Math.max(1, Number(periodicidadMeses) || 6),
          diasAviso: Math.max(1, Number(diasAviso) || 7),
          emails: emails.trim() || contactoEmail.trim(),
          ccInterno: true,
          diaCobro: Math.min(31, Math.max(1, Number(diaCobro) || 1)),
          montoCobroMensual: Math.max(0, Number(montoCobroMensual) || 0),
        }
        d.programas.push(p)
      } else {
        p.activo = alertaActiva
        p.periodicidadMeses = Math.max(1, Number(periodicidadMeses) || 6)
        p.diasAviso = Math.max(1, Number(diasAviso) || 7)
        p.emails = emails.trim() || contactoEmail.trim()
        p.diaCobro = Math.min(31, Math.max(1, Number(diaCobro) || 1))
        p.montoCobroMensual = Math.max(0, Number(montoCobroMensual) || 0)
      }
      const pw = d.proyectosWeb?.find((x) => x.empresaId === empresa.id)
      if (pw && pw.incluyeMantencionWeb) {
        pw.valorMantencion = Math.max(0, Number(montoCobroMensual) || 0)
        pw.diaCobroMensual = Math.min(31, Math.max(1, Number(diaCobro) || 1))
      }
    })

    onSuccess?.(
      `✓ Empresa y Alertas actualizadas: ${razonSocial}`,
      `Se guardaron los cambios para ${razonSocial} (Ciclo: cada ${periodicidadMeses} meses · Aviso: ${diasAviso} días antes).`,
    )
    onClose()
  }

  return (
    <Modal
      open
      onClose={onClose}
      title={`✏️ Modificar Empresa & Alertas Preventivas — ${empresa.razonSocial}`}
      wide
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        {/* Sección 1: Datos de Empresa */}
        <div className="rounded-2xl border border-slate-200 bg-slate-50/70 p-3.5 space-y-3">
          <div className="text-xs font-black uppercase tracking-wider text-slate-800">
            🏢 Datos Generales de la Empresa
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Razón Social / Nombre Comercial">
              <input
                className={inputCls}
                value={razonSocial}
                onChange={(e) => setRazonSocial(e.target.value)}
                required
              />
            </Field>
            <Field label="RUT Empresa">
              <input
                className={inputCls}
                value={rut}
                onChange={(e) => setRut(e.target.value)}
                required
              />
            </Field>
          </div>
          <div className="grid gap-3 sm:grid-cols-3">
            <Field label="Giro o Rubro">
              <input
                className={inputCls}
                value={giro}
                onChange={(e) => setGiro(e.target.value)}
                required
              />
            </Field>
            <Field label="Ciudad">
              <input
                className={inputCls}
                value={ciudad}
                onChange={(e) => setCiudad(e.target.value)}
                required
              />
            </Field>
            <Field label="Dirección Comercial">
              <input
                className={inputCls}
                value={direccion}
                onChange={(e) => setDireccion(e.target.value)}
                required
              />
            </Field>
          </div>
        </div>

        {/* Sección 2: Contacto Directo */}
        <div className="rounded-2xl border border-slate-200 bg-slate-50/70 p-3.5 space-y-3">
          <div className="text-xs font-black uppercase tracking-wider text-slate-800">
            👤 Contacto y Notificaciones
          </div>
          <div className="grid gap-3 sm:grid-cols-3">
            <Field label="Nombre del Contacto">
              <input
                className={inputCls}
                value={contactoNombre}
                onChange={(e) => setContactoNombre(e.target.value)}
                placeholder="Ej: Carolina Reyes"
              />
            </Field>
            <Field label="Correo Electrónico Directo">
              <input
                type="email"
                className={inputCls}
                value={contactoEmail}
                onChange={(e) => setContactoEmail(e.target.value)}
                placeholder="contacto@empresa.cl"
              />
            </Field>
            <Field label="Teléfono / WhatsApp">
              <input
                className={inputCls}
                value={contactoTelefono}
                onChange={(e) => setContactoTelefono(e.target.value)}
                placeholder="+56 9 1234 5678"
              />
            </Field>
          </div>
        </div>

        {/* Sección 3: Configuración de Alertas Preventivas */}
        <div className="rounded-2xl border-2 border-emerald-300 bg-emerald-50/50 p-3.5 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="text-xs font-black uppercase tracking-wider text-emerald-950">
              🔔 Configuración de Alertas Preventivas de Taller
            </div>
            <label className="inline-flex items-center gap-2 cursor-pointer text-xs font-bold text-slate-800">
              <input
                type="checkbox"
                checked={alertaActiva}
                onChange={(e) => setAlertaActiva(e.target.checked)}
                className="h-4 w-4 rounded text-emerald-600 focus:ring-emerald-500"
              />
              Programa de Alertas Activo
            </label>
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <Field label="Ciclo Preventivo (Meses entre cada mantención)">
                <input
                  type="number"
                  min={1}
                  className={cx(inputCls, 'font-bold border-emerald-300')}
                  value={periodicidadMeses}
                  onChange={(e) => setPeriodicidadMeses(Math.max(1, Number(e.target.value) || 1))}
                  required
                />
              </Field>
              <div className="mt-1 flex flex-wrap items-center gap-1 text-[11px]">
                <span className="text-slate-400 font-bold">Atajos:</span>
                {[1, 3, 6, 12].map((m) => (
                  <button
                    key={m}
                    type="button"
                    onClick={() => setPeriodicidadMeses(m)}
                    className={cx(
                      'rounded-md px-2 py-0.5 font-bold transition',
                      periodicidadMeses === m
                        ? 'bg-emerald-600 text-white'
                        : 'bg-white border border-slate-200 text-slate-700 hover:bg-emerald-50',
                    )}
                  >
                    {m} mes{m > 1 ? 'es' : ''}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <Field label="Avisar con Anticipación (Días antes del vencimiento)">
                <input
                  type="number"
                  min={1}
                  className={cx(inputCls, 'font-bold border-emerald-300')}
                  value={diasAviso}
                  onChange={(e) => setDiasAviso(Math.max(1, Number(e.target.value) || 1))}
                  required
                />
              </Field>
              <div className="mt-1 flex flex-wrap items-center gap-1 text-[11px]">
                <span className="text-slate-400 font-bold">Atajos:</span>
                {[5, 7, 15, 30].map((d) => (
                  <button
                    key={d}
                    type="button"
                    onClick={() => setDiasAviso(d)}
                    className={cx(
                      'rounded-md px-2 py-0.5 font-bold transition',
                      diasAviso === d
                        ? 'bg-emerald-600 text-white'
                        : 'bg-white border border-slate-200 text-slate-700 hover:bg-emerald-50',
                    )}
                  >
                    {d} días
                  </button>
                ))}
              </div>
            </div>
          </div>

          <div className="grid gap-3 sm:grid-cols-2 pt-2 border-t border-emerald-200/60">
            <div>
              <Field label="📅 Día de Cobro del Mes (1 al 31)">
                <input
                  type="number"
                  min={1}
                  max={31}
                  className={cx(inputCls, 'font-black text-indigo-900 border-indigo-300')}
                  value={diaCobro}
                  onChange={(e) => setDiaCobro(Math.min(31, Math.max(1, Number(e.target.value) || 1)))}
                  placeholder="15"
                />
              </Field>
              <div className="mt-1 flex flex-wrap items-center gap-1 text-[11px]">
                <span className="text-slate-400 font-bold">Atajos:</span>
                {[1, 5, 10, 15, 20, 25, 30].map((d) => (
                  <button
                    key={d}
                    type="button"
                    onClick={() => setDiaCobro(d)}
                    className={cx(
                      'rounded-md px-2 py-0.5 font-bold transition',
                      diaCobro === d
                        ? 'bg-indigo-600 text-white'
                        : 'bg-white border border-slate-200 text-slate-700 hover:bg-indigo-50',
                    )}
                  >
                    Día {d}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <Field label="💰 Valor Mensualidad Pactada ($ CLP)">
                <input
                  type="number"
                  min={0}
                  step={1000}
                  className={cx(inputCls, 'font-black text-emerald-900 border-emerald-300')}
                  value={montoCobroMensual}
                  onChange={(e) => setMontoCobroMensual(Math.max(0, Number(e.target.value) || 0))}
                  placeholder="30000"
                />
              </Field>
              <div className="mt-1 flex flex-wrap items-center gap-1 text-[11px]">
                <span className="text-slate-400 font-bold">Atajos:</span>
                {[20000, 30000, 35000, 50000].map((amt) => (
                  <button
                    key={amt}
                    type="button"
                    onClick={() => setMontoCobroMensual(amt)}
                    className={cx(
                      'rounded-md px-2 py-0.5 font-bold transition',
                      montoCobroMensual === amt
                        ? 'bg-emerald-600 text-white'
                        : 'bg-white border border-slate-200 text-slate-700 hover:bg-emerald-50',
                    )}
                  >
                    {fmtCLP(amt)}
                  </button>
                ))}
              </div>
            </div>
          </div>

          <Field label="Correo(s) Destino de Notificación (Separa con coma si son varios)">
            <input
              className={cx(inputCls, 'border-emerald-300')}
              value={emails}
              onChange={(e) => setEmails(e.target.value)}
              placeholder="contacto@empresa.cl, gerencia@empresa.cl"
              required={alertaActiva}
            />
          </Field>
        </div>

        <div className="flex justify-end gap-2 pt-2 border-t border-slate-100">
          <Btn type="button" variant="secondary" onClick={onClose}>
            Cancelar
          </Btn>
          <Btn type="submit" variant="primary">
            💾 Guardar Cambios
          </Btn>
        </div>
      </form>
    </Modal>
  )
}

function ModalEliminarEmpresaAlerta({
  empresa,
  onClose,
  onSuccess,
}: {
  empresa: Empresa
  onClose: () => void
  onSuccess?: (titulo: string, sub: string) => void
}) {
  const { db, mutate } = useStore()
  const eqs = db.equipos.filter((e) => e.empresaId === empresa.id)
  const ots = db.ots.filter((o) => o.empresaId === empresa.id)
  const facs = db.facturas.filter((f) => f.empresaId === empresa.id)

  const handleQuitarSoloAlertas = () => {
    mutate((d) => {
      d.programas = d.programas.filter((p) => p.empresaId !== empresa.id)
    })
    onSuccess?.(
      `🔔 Alertas Desactivadas: ${empresa.razonSocial}`,
      'La empresa se mantendrá registrada en Cartera pero ya no generará alertas automáticas de mantención.',
    )
    onClose()
  }

  const handleEliminarDefinitivamente = () => {
    mutate((d) => {
      d.empresas = d.empresas.filter((e) => e.id !== empresa.id)
      d.programas = d.programas.filter((p) => p.empresaId !== empresa.id)
      d.equipos.forEach((eq) => {
        if (eq.empresaId === empresa.id) {
          delete eq.empresaId
        }
      })
      d.ots.forEach((o) => {
        if (o.empresaId === empresa.id) {
          delete o.empresaId
        }
      })
      if (d.proyectosWeb) {
        d.proyectosWeb = d.proyectosWeb.filter((pw) => pw.empresaId !== empresa.id)
      }
    })
    onSuccess?.(
      `🗑️ Empresa Eliminada: ${empresa.razonSocial}`,
      `Se eliminó permanentemente la empresa ${empresa.razonSocial} y se desvincularon sus registros.`,
    )
    onClose()
  }

  return (
    <Modal
      open
      onClose={onClose}
      title={`🗑️ Opciones de Eliminación — ${empresa.razonSocial}`}
    >
      <div className="space-y-4 text-xs">
        <div className="rounded-2xl border-2 border-rose-300 bg-rose-50 p-4 text-rose-950 space-y-2">
          <div className="font-black text-sm text-rose-900 flex items-center gap-1.5">
            <span>⚠️</span> ¿Qué acción deseas realizar con {empresa.razonSocial}?
          </div>
          <p className="text-rose-800 leading-relaxed">
            RUT: <strong>{empresa.rut}</strong> · Ciudad: <strong>{empresa.ciudad}</strong>
          </p>
          <div className="mt-2 text-[11px] text-rose-700 space-y-0.5 border-t border-rose-200 pt-2">
            <div>• Activos TI registrados: <strong>{eqs.length}</strong></div>
            <div>• Órdenes de trabajo: <strong>{ots.length}</strong></div>
            <div>• Facturas registradas: <strong>{facs.length}</strong></div>
          </div>
        </div>

        <div className="space-y-2 pt-1">
          {/* Opción 1: Quitar solo de Alertas */}
          <div className="rounded-xl border border-amber-300 bg-amber-50/70 p-3.5 flex items-center justify-between gap-3">
            <div>
              <div className="font-extrabold text-amber-950 text-xs">
                Opción 1: Quitar solo del Sistema de Alertas
              </div>
              <div className="text-[11px] text-amber-800">
                Mantiene la empresa en Cartera, sus equipos y facturas intactas, pero ya no aparecerá en el semáforo ni enviará correos de mantención.
              </div>
            </div>
            <button
              type="button"
              onClick={handleQuitarSoloAlertas}
              className="shrink-0 rounded-xl border border-amber-400 bg-amber-600 px-3 py-2 text-xs font-bold text-white hover:bg-amber-700 transition shadow-2xs"
            >
              Quitar de Alertas
            </button>
          </div>

          {/* Opción 2: Eliminar definitivamente */}
          <div className="rounded-xl border border-rose-300 bg-rose-50/70 p-3.5 flex items-center justify-between gap-3">
            <div>
              <div className="font-extrabold text-rose-950 text-xs">
                Opción 2: Eliminar Empresa Definitivamente
              </div>
              <div className="text-[11px] text-rose-800">
                Borra permanentemente la empresa de la Cartera, Base de Datos y Alertas. Sus equipos quedarán desvinculados.
              </div>
            </div>
            <button
              type="button"
              onClick={handleEliminarDefinitivamente}
              className="shrink-0 rounded-xl border border-rose-400 bg-rose-600 px-3 py-2 text-xs font-bold text-white hover:bg-rose-700 transition shadow-2xs"
            >
              Eliminar Empresa
            </button>
          </div>
        </div>

        <div className="flex justify-end pt-2 border-t border-slate-100">
          <Btn variant="secondary" onClick={onClose}>
            Cancelar
          </Btn>
        </div>
      </div>
    </Modal>
  )
}

function ModalEnvioManualAlerta({
  initialEmpresaId,
  initialEquipoIds,
  onClose,
  onSent,
}: {
  initialEmpresaId: number
  initialEquipoIds: number[]
  onClose: () => void
  onSent: (empresaNombre: string, emailDestino: string, cantEquipos: number) => void
}) {
  const { db, mutate } = useStore()
  const [empresaId, setEmpresaId] = useState<number>(initialEmpresaId)
  const emp = db.empresas.find((e) => e.id === empresaId)!
  const prog = db.programas.find((p) => p.empresaId === empresaId)
  const contacto = db.usuarios.find((u) => u.id === emp?.contactoId)
  const equiposEmpresa = db.equipos.filter((e) => e.empresaId === empresaId)

  const [equipoIds, setEquipoIds] = useState<number[]>(
    initialEquipoIds.length > 0 ? initialEquipoIds : equiposEmpresa.map((e) => e.id),
  )
  const [para, setPara] = useState<string>(prog?.emails || contacto?.email || '')
  const [asunto, setAsunto] = useState<string>(
    `🔔 Aviso de Mantención Preventiva — ${emp?.razonSocial ?? ''} | ${db.config.razonSocial}`,
  )
  const [notaExtra, setNotaExtra] = useState<string>(
    'Les recordamos que contamos con disponibilidad prioritaria esta semana para realizar la mantención en sus dependencias o en nuestro laboratorio técnico.',
  )

  const handleChangeEmpresa = (nextEmpId: number) => {
    setEmpresaId(nextEmpId)
    const nextEmp = db.empresas.find((e) => e.id === nextEmpId)
    const nextProg = db.programas.find((p) => p.empresaId === nextEmpId)
    const nextCont = db.usuarios.find((u) => u.id === nextEmp?.contactoId)
    const nextEqs = db.equipos.filter((e) => e.empresaId === nextEmpId)
    setEquipoIds(nextEqs.map((e) => e.id))
    setPara(nextProg?.emails || nextCont?.email || '')
    setAsunto(`🔔 Aviso de Mantención Preventiva — ${nextEmp?.razonSocial ?? ''} | ${db.config.razonSocial}`)
  }

  const toggleEq = (id: number) => {
    setEquipoIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]))
  }

  const seleccionadosParaMail = db.equipos.filter((x) => equipoIds.includes(x.id))
  const lineasParaMail = seleccionadosParaMail.map((eq) => {
    const m = TIPO_HW_META[eq.tipo]
    return `• [${m.short}] ${eq.codigo} — ${eq.marca} ${eq.modelo} (${eq.area}) · Próxima mantención: ${fmtFecha(eq.proximaMantencion)}`
  })
  const cuerpoTextoMail = `Estimados ${emp?.razonSocial ?? ''},\n\nDesde ${db.config.razonSocial} (${db.config.email}), les enviamos este aviso preventivo respecto a los siguientes equipos de su parque tecnológico:\n\n${lineasParaMail.join('\n')}\n\n${notaExtra.trim()}\n\nAtentamente,\n${db.config.razonSocial}\n${db.config.email} · ${db.config.telefono}`
  const mailtoHref = `mailto:${encodeURIComponent(para)}?cc=${encodeURIComponent(db.config.email)}&subject=${encodeURIComponent(asunto)}&body=${encodeURIComponent(cuerpoTextoMail)}`

  return (
    <Modal open onClose={onClose} title="✉ Enviar Alerta Preventiva de Forma Manual" wide>
      <form
        className="space-y-4"
        onSubmit={(e) => {
          e.preventDefault()
          if (!para.trim() || equipoIds.length === 0) return
          mutate((d) => {
            const seleccionados = d.equipos.filter((x) => equipoIds.includes(x.id))
            const lineas = seleccionados.map((eq) => {
              const m = TIPO_HW_META[eq.tipo]
              return `• [${m.short}] ${eq.codigo} — ${eq.marca} ${eq.modelo} (${eq.area}) · Próxima mantención: ${fmtFecha(eq.proximaMantencion)}`
            })
            enviarCorreo(d, {
              tipo: 'ALERTA_PREVENTIVA',
              de: `${d.config.razonSocial} <${d.config.email}>`,
              para: para.trim(),
              cc: d.config.email,
              asunto: asunto.trim(),
              cuerpo: `Estimados ${emp.razonSocial},\n\nDesde ${d.config.razonSocial} (${d.config.email}), les enviamos este aviso preventivo respecto a los siguientes equipos de su parque tecnológico:\n\n${lineas.join('\n')}\n\n${notaExtra.trim()}\n\nAtentamente,\n${d.config.razonSocial}\n${d.config.email} · ${d.config.telefono}`,
            })
            for (const eq of seleccionados) {
              if (eq.proximaMantencion) {
                d.alertasEnviadas[`${eq.id}|${eq.proximaMantencion}`] = 'ENVIADA'
              }
            }
          })
          onSent(emp.razonSocial, para.trim(), equipoIds.length)
        }}
      >
        <div className="rounded-2xl border border-emerald-200 bg-gradient-to-r from-emerald-50 to-sky-50 p-3.5 text-xs">
          <div className="font-bold text-emerald-950">
            Remitente oficial de PCG SPA:{' '}
            <span className="font-mono text-emerald-700">
              {db.config.razonSocial} &lt;{db.config.email}&gt;
            </span>
          </div>
          <div className="mt-0.5 text-slate-600">
            Puedes enviar una alerta preventiva de forma manual en cualquier momento, incluso si el equipo aún no entra en los 7 días previos.
          </div>
        </div>

        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Seleccionar Empresa B2B">
            <select
              className={inputCls}
              value={empresaId}
              onChange={(e) => handleChangeEmpresa(Number(e.target.value))}
            >
              {db.empresas.map((em) => (
                <option key={em.id} value={em.id}>
                  {em.razonSocial} ({em.ciudad})
                </option>
              ))}
            </select>
          </Field>
          <Field label="Correo(s) destino a donde se enviará la alerta">
            <input
              type="text"
              className={inputCls}
              value={para}
              onChange={(e) => setPara(e.target.value)}
              placeholder="contacto@empresa.cl"
              required
            />
          </Field>
        </div>

        <Field label="Asunto del correo">
          <input className={inputCls} value={asunto} onChange={(e) => setAsunto(e.target.value)} required />
        </Field>

        <div>
          <div className="mb-1.5 flex items-center justify-between text-xs font-semibold text-slate-700">
            <span>Equipos a incluir en la alerta ({equipoIds.length} seleccionados)</span>
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => setEquipoIds(equiposEmpresa.map((e) => e.id))}
                className="text-emerald-700 hover:underline"
              >
                Seleccionar todos
              </button>
              <button
                type="button"
                onClick={() => setEquipoIds([])}
                className="text-slate-500 hover:underline"
              >
                Limpiar
              </button>
            </div>
          </div>
          <div className="grid max-h-44 grid-cols-1 gap-1.5 overflow-y-auto rounded-xl border border-slate-200 bg-slate-50 p-2.5 sm:grid-cols-2">
            {equiposEmpresa.map((eq) => {
              const m = TIPO_HW_META[eq.tipo]
              const checked = equipoIds.includes(eq.id)
              return (
                <label
                  key={eq.id}
                  className={`flex cursor-pointer items-center gap-2 rounded-lg border px-2.5 py-1.5 text-xs transition ${
                    checked
                      ? 'border-emerald-400 bg-emerald-50 font-semibold text-emerald-950'
                      : 'border-slate-200 bg-white text-slate-600'
                  }`}
                >
                  <input type="checkbox" checked={checked} onChange={() => toggleEq(eq.id)} />
                  <span>{m.icon}</span>
                  <span className="truncate">
                    <b>{eq.codigo}</b> · {eq.marca} {eq.modelo} ({fmtFecha(eq.proximaMantencion)})
                  </span>
                </label>
              )
            })}
          </div>
        </div>

        <Field label="Mensaje / Observación personalizada">
          <textarea
            rows={2}
            className={inputCls}
            value={notaExtra}
            onChange={(e) => setNotaExtra(e.target.value)}
          />
        </Field>

        <div className="flex flex-wrap items-center justify-between gap-2 pt-2">
          <a
            href={mailtoHref}
            className="inline-flex items-center gap-1.5 rounded-xl border border-emerald-300 bg-white px-3.5 py-2 text-xs font-bold text-emerald-800 transition hover:bg-emerald-50 shadow-xs"
          >
            ↗ Abrir y Enviar desde mi Gmail / Webmail Corporativo
          </a>
          <div className="flex gap-2">
            <Btn type="button" variant="secondary" onClick={onClose}>
              Cancelar
            </Btn>
            <Btn type="submit" disabled={equipoIds.length === 0}>
              ✉ Enviar Alerta por Sistema
            </Btn>
          </div>
        </div>
      </form>
    </Modal>
  )
}

function PreviewCorreoAlertaModal({
  empresaId,
  onClose,
  onSend,
}: {
  empresaId: number
  onClose: () => void
  onSend: () => void
}) {
  const { db } = useStore()
  const emp = db.empresas.find((e) => e.id === empresaId)
  const prog = db.programas.find((p) => p.empresaId === empresaId)
  const alertas = calcAlertas(db).filter((a) => a.empresaId === empresaId)
  if (!emp) return null
  const destino = prog?.emails || db.usuarios.find((u) => u.id === emp.contactoId)?.email || ''

  const asuntoMail = `🔔 Aviso Preventivo (-${prog?.diasAviso ?? 7} días): ${alertas.length} equipo(s) de ${emp.razonSocial} | ${db.config.razonSocial}`
  const lineasMail = alertas.map((a) => {
    const eq = db.equipos.find((x) => x.id === a.equipoId)!
    const m = TIPO_HW_META[eq.tipo]
    return `• [${m.short}] ${eq.codigo} — ${eq.marca} ${eq.modelo} (${eq.area}) · Mantención sugerida: ${fmtFecha(a.programada)}`
  })
  const cuerpoMail = `Estimados ${emp.razonSocial},\n\nDesde ${db.config.razonSocial} (${db.config.email}), les informamos que los siguientes activos TI se encuentran próximos a su mantención preventiva programada:\n\n${lineasMail.join('\n')}\n\nPueden agendar su jornada de mantención directamente en su Portal Corporativo PCG.\n\nAtentamente,\n${db.config.razonSocial}\n${db.config.email} · ${db.config.telefono}`
  const mailtoHref = `mailto:${encodeURIComponent(destino)}?cc=${encodeURIComponent(db.config.email)}&subject=${encodeURIComponent(asuntoMail)}&body=${encodeURIComponent(cuerpoMail)}`

  return (
    <Modal open onClose={onClose} title={`Vista Previa de Alerta Preventiva · ${emp.razonSocial}`} wide>
      <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
        <div className="flex items-center justify-between bg-slate-900 px-5 py-4 text-white">
          <div className="flex items-center gap-3">
            <img src="/img/logo-pcg.png" alt="PCG SPA" className="h-9 rounded-lg bg-white px-2 py-0.5" />
            <div>
              <div className="text-sm font-extrabold">{db.config.razonSocial}</div>
              <div className="text-[11px] text-emerald-400">PROGRAMA DE CONTINUIDAD OPERATIVA & ALERTAS PREVENTIVAS</div>
            </div>
          </div>
          <Badge tone="amber">Aviso Preventivo (-{prog?.diasAviso ?? 7} días)</Badge>
        </div>

        <div className="border-b border-slate-100 bg-slate-50 px-5 py-3 text-xs text-slate-600">
          <div>
            <b>De:</b> {db.config.razonSocial} &lt;<span className="font-mono text-emerald-700">{db.config.email}</span>&gt;
          </div>
          <div>
            <b>Para:</b> <span className="font-mono text-slate-900">{destino}</span>
          </div>
          <div>
            <b>Asunto:</b> 🔔 Aviso Preventivo (-{prog?.diasAviso ?? 7} días): {alertas.length} equipo(s) de {emp.razonSocial} próximos a mantención
          </div>
        </div>

        <div className="space-y-3 p-5 text-sm text-slate-700">
          <p>
            Estimados <b>{emp.razonSocial}</b>,
          </p>
          <p className="text-xs leading-relaxed text-slate-600">
            Junto con saludar, nuestro sistema de monitoreo preventivo detectó que los siguientes equipos de su parque tecnológico se acercan a su fecha sugerida de mantención preventiva:
          </p>

          <div className="max-h-56 overflow-y-auto rounded-xl border border-slate-200">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-100 text-slate-600">
                <tr>
                  <th className="px-3 py-2">Código</th>
                  <th className="px-3 py-2">Tipo / Equipo</th>
                  <th className="px-3 py-2">Área</th>
                  <th className="px-3 py-2">Mantención sugerida</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {alertas.map((a) => {
                  const eq = db.equipos.find((x) => x.id === a.equipoId)!
                  const m = TIPO_HW_META[eq.tipo]
                  return (
                    <tr key={a.key}>
                      <td className="px-3 py-2 font-bold text-emerald-700">{eq.codigo}</td>
                      <td className="px-3 py-2">
                        {m.icon} {eq.marca} {eq.modelo}
                      </td>
                      <td className="px-3 py-2 text-slate-500">{eq.area}</td>
                      <td className="px-3 py-2 font-semibold">{fmtFecha(a.programada)}</td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>

          <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-xs text-emerald-900">
            ✓ Realizar la mantención preventiva a tiempo evita sobrecalentamiento, caídas de rendimiento y fallas de almacenamiento en horarios críticos.
          </div>
        </div>
      </div>

      <div className="mt-4 flex flex-wrap items-center justify-between gap-2">
        <a
          href={mailtoHref}
          className="inline-flex items-center gap-1.5 rounded-xl border border-emerald-300 bg-white px-3.5 py-2 text-xs font-bold text-emerald-800 transition hover:bg-emerald-50 shadow-xs"
        >
          ↗ Abrir y Enviar desde mi Gmail / Webmail Corporativo
        </a>
        <div className="flex gap-2">
          <Btn variant="secondary" onClick={onClose}>
            Cerrar vista previa
          </Btn>
          <Btn onClick={onSend}>✉ Despachar correo ahora desde {db.config.email}</Btn>
        </div>
      </div>
    </Modal>
  )
}

function ClientAlertas() {
  const { db, user, mutate } = useStore()
  const sc = useScope()
  const nav = useNavigate()
  const prog = db.programas.find((p) => p.empresaId === user!.empresaId && p.activo)
  const alertas = calcAlertas(db).filter((a) => a.empresaId === user!.empresaId)
  const proximosIds = alertas.filter((a) => a.diasRestantes <= 30 && a.estado !== 'AGENDADA').map((a) => a.equipoId)

  return (
    <>
      <PageHeader
        title="Próximas mantenciones preventivas"
        subtitle={
          prog
            ? `Tu empresa está inscrita en el programa preventivo (aviso automático desde ${db.config.email} ${prog.diasAviso} días antes).`
            : 'Revisa el calendario sugerido de mantención para tus equipos.'
        }
        actions={
          proximosIds.length > 0 && (
            <Btn
              onClick={() => {
                let tid = 0
                mutate((d) => {
                  const t = agendarMantencion(d, user!, proximosIds)
                  tid = t.id
                })
                nav(`/app/tickets/${tid}`)
              }}
            >
              📅 Agendar mantención ({proximosIds.length} equipo{proximosIds.length > 1 ? 's' : ''})
            </Btn>
          )
        }
      />

      {sc.equipos.length === 0 ? (
        <Empty>No tienes equipos registrados.</Empty>
      ) : (
        <Table head={['Equipo', 'Categoría', 'Área', 'Última mantención', 'Próxima mantención sugerida', 'Estado', '']}>
          {sc.equipos.map((e) => {
            const a = alertas.find((x) => x.equipoId === e.id)
            const m = TIPO_HW_META[e.tipo]
            return (
              <tr key={e.id}>
                <td className={`${td} font-semibold`}>
                  <Link to={`/app/equipos/${e.id}`} className="text-emerald-700 hover:underline">{e.codigo}</Link> · {e.marca} {e.modelo}
                </td>
                <td className={td}>
                  <Badge tone={m.tone}>
                    {m.icon} {m.short}
                  </Badge>
                </td>
                <td className={td}>{e.area}</td>
                <td className={td}>{fmtFecha(e.ultimaMantencion)}</td>
                <td className={td}>{fmtFecha(e.proximaMantencion)}</td>
                <td className={td}>
                  {a ? (
                    <Badge tone={a.estado === 'AGENDADA' ? 'green' : a.diasRestantes <= 7 ? 'amber' : 'slate'}>
                      {a.estado === 'AGENDADA' ? '✓ Mantención agendada' : `En ${a.diasRestantes} días`}
                    </Badge>
                  ) : '—'}
                </td>
                <td className={`${td} text-right`}>
                  <Btn
                    size="sm"
                    variant="secondary"
                    onClick={() => {
                      let tid = 0
                      mutate((d) => {
                        const t = agendarMantencion(d, user!, [e.id])
                        tid = t.id
                      })
                      nav(`/app/tickets/${tid}`)
                    }}
                  >
                    Agendar este equipo
                  </Btn>
                </td>
              </tr>
            )
          })}
        </Table>
      )}
    </>
  )
}

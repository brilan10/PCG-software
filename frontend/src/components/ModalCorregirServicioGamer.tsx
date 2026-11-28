import { useState } from 'react'
import { useStore } from '@/lib/store'
import type { OT } from '@/lib/types'
import { fmtCLP, getItemPrice, getItemSubtotal, nextId, addDays } from '@/lib/util'
import { obtenerTareasParaMantencion, enviarCorreo } from '@/lib/actions'
import { Modal, Btn, Field, inputCls } from './kit'

interface Props {
  ot: OT
  onClose: () => void
}

export default function ModalCorregirServicioGamer({ ot, onClose }: Props) {
  const { db, user, mutate } = useStore()

  const cliente = db.usuarios.find((u) => u.id === ot.usuarioId)

  // Servicios de mantención gamer y especiales del catálogo
  const serviciosGamer = db.servicios.filter(
    (s) =>
      /gamer|disipador|laptop gamer|pc gamer/i.test(s.nombre) ||
      /gamer|disipador/i.test(s.descripcion || '') ||
      s.codigo === 'MANT-LAP-GAMER' ||
      s.codigo === 'MANT-PC-GAMER' ||
      s.codigo === 'MANT-PC' ||
      s.codigo === 'MANT-LAPTOP',
  )

  const defaultTarget =
    serviciosGamer.find((s) => s.codigo === 'MANT-PC-GAMER') ??
    serviciosGamer.find((s) => /gamer/i.test(s.nombre)) ??
    serviciosGamer[0]

  const [servicioSeleccionadoId, setServicioSeleccionadoId] = useState<number>(defaultTarget?.id ?? 0)
  const [motivo, setMotivo] = useState(
    'Durante la inspección en laboratorio se detectó que el equipo corresponde a gama Gamer / Alto Rendimiento (con tarjeta gráfica dedicada y sistema de doble disipador). Requiere desensamble especializado, lubricación de doble cooler y cambio de pasta térmica de alto rendimiento en CPU y GPU.',
  )
  const [actualizarTareas, setActualizarTareas] = useState(true)
  const [enviarAltiro, setEnviarAltiro] = useState(true)

  const srvNuevo = db.servicios.find((s) => s.id === servicioSeleccionadoId) ?? defaultTarget
  const isEmp = Boolean(ot.empresaId)
  const precioNuevo = isEmp ? (srvNuevo?.tarifaEmpresa ?? srvNuevo?.normal ?? 0) : (srvNuevo?.tarifaCliente ?? srvNuevo?.normal ?? 0)

  // Calcular precio actual de mantención en la OT
  const itemMantActual = (ot.serviciosRealizados ?? []).find((s) =>
    /mantención|revision|revisión|inspección/i.test(s.descripcion),
  ) ?? ot.serviciosRealizados?.[0]

  const precioActual = itemMantActual ? getItemPrice(itemMantActual) : (ot.total || 0)
  const diferencia = Math.max(0, precioNuevo - precioActual)

  const handleConfirmar = () => {
    mutate((d) => {
      const targetOt = d.ots.find((x) => x.id === ot.id)
      if (!targetOt) return

      const targetCot = targetOt.cotizacionId ? d.cotizaciones.find((c) => c.id === targetOt.cotizacionId) : undefined
      const targetTk = targetOt.ticketId ? d.tickets.find((t) => t.id === targetOt.ticketId) : undefined

      // 1. Actualizar servicios realizados en la OT
      const list = [...(targetOt.serviciosRealizados ?? [])]
      const idxMant = list.findIndex((s) =>
        /mantención|pc estándar|notebook personal|estándar/i.test(s.descripcion),
      )

      const nuevoItemOT = {
        id: `SRV-GAMER-${Date.now()}`,
        codigo: srvNuevo?.codigo,
        servicioCodigo: srvNuevo?.codigo,
        descripcion: `${srvNuevo?.nombre ?? 'Mantención Gamer Especializada'} (Doble Cooler + Pasta Térmica CPU & GPU Dedicada)`,
        cantidad: 1,
        precioUnitario: precioNuevo,
        tipoItem: 'SERVICIO' as const,
        subtotal: precioNuevo,
        total: precioNuevo,
      }

      if (idxMant >= 0) {
        list[idxMant] = nuevoItemOT
      } else {
        list.push(nuevoItemOT)
      }

      targetOt.serviciosRealizados = list
      const nuevoTotal = list.reduce((a, b) => a + getItemSubtotal(b), 0)
      targetOt.total = nuevoTotal
      targetOt.costoTotal = nuevoTotal

      // 2. Actualizar Historial de la OT
      targetOt.historial.push({
        estado: targetOt.estado,
        fecha: new Date().toISOString(),
        nota: `🎮 Corrección técnica aplicada: Servicio actualizado a ${srvNuevo?.nombre} ($${fmtCLP(precioNuevo)}). Motivo: ${motivo.trim()}`,
      })

      // 3. Regenerar tareas automáticas para incluir GPU y thermal pads si está marcado
      if (actualizarTareas) {
        const equipo = targetOt.equipoIds[0] ? d.equipos.find((e) => e.id === targetOt.equipoIds[0]) : undefined
        if (equipo) {
          equipo.tipo = /laptop|notebook/i.test(srvNuevo?.nombre || '') ? 'LAPTOP' : 'DESKTOP'
          if (!equipo.gpu || /integrada|estándar/i.test(equipo.gpu)) {
            equipo.gpu = 'NVIDIA GeForce / AMD Radeon Dedicada (Gamer)'
          }
        }

        // Limpiar tareas pendientes anteriores de mantención y crear las nuevas
        d.tareas = d.tareas.filter((t) => t.otId !== targetOt.id || t.estado === 'HECHA')
        const nuevasTareas = obtenerTareasParaMantencion(equipo, targetOt.serviciosRealizados, isEmp)

        let prevId: number | undefined
        nuevasTareas.forEach((t, i) => {
          const tid = nextId(d.tareas)
          d.tareas.push({
            id: tid,
            otId: targetOt.id,
            titulo: t.titulo,
            asignadoId: targetOt.tecnicoId,
            estado: 'PENDIENTE',
            prioridad: 'ALTA',
            hEst: t.horas,
            inicio: addDays(targetOt.inicio, Math.floor(i / 2)),
            limite: addDays(targetOt.inicio, Math.floor(i / 2) + 2),
            equipoId: targetOt.equipoIds[0],
            dependeDe: prevId,
          })
          prevId = tid
        })
      }

      // 4. Actualizar o Emitir Cotización Oficial
      if (targetCot) {
        targetCot.items = list.map((it) => ({
          servicioId: srvNuevo?.id,
          descripcion: it.descripcion,
          cantidad: it.cantidad,
          normal: it.precioUnitario,
          convenio: it.precioUnitario,
        }))
        targetCot.subtotalNormal = nuevoTotal
        targetCot.total = nuevoTotal
        targetCot.estado = 'ENVIADA'
        targetCot.motivoDescuento = `Ajuste técnico a equipo Gamer: ${motivo.trim()}`
      }

      // 5. Notificar en el ticket
      if (targetTk) {
        targetTk.estado = 'COTIZADO'
        targetTk.mensajes.push({
          usuarioId: user!.id,
          texto: `🎮 Actualización Técnica en Laboratorio: Se ha detectado que el equipo requiere mantención especializada para hardware Gamer / Alto Rendimiento. Servicio ajustado a: "${srvNuevo?.nombre}" (${fmtCLP(precioNuevo)}). Motivo: ${motivo.trim()}. Cotización actualizada enviada al cliente.`,
          interno: false,
          fecha: new Date().toISOString(),
        })
      }

      // 6. Despacho de Correo al Cliente altiro
      if (enviarAltiro && cliente?.email) {
        enviarCorreo(d, {
          tipo: 'COTIZACION',
          de: `${d.config.razonSocial} <${d.config.email}>`,
          para: cliente.email,
          cc: d.config.email,
          asunto: `Actualización de Cotización OT ${targetOt.codigo} · Ajuste Servicio Gamer | ${d.config.razonSocial}`,
          cuerpo: `Hola ${cliente.nombre},\n\nDurante la inspección física de diagnóstico en nuestro laboratorio, el equipo técnico determinó que tu computador cuenta con componentes de gama Gamer / Alto Rendimiento (con tarjeta gráfica dedicada y disipación de alta carga).\n\nPara garantizar las temperaturas óptimas y la durabilidad de tus componentes, el servicio fue actualizado formalmente:\n\n• Servicio ajustado: ${srvNuevo?.nombre}\n• Total oficial boleta/presupuesto: $${nuevoTotal.toLocaleString('es-CL')} (IVA incl.)\n• Observación técnica: ${motivo.trim()}\n\nPuedes consultar el estado de tu orden en tiempo real y dar seguimiento desde tu portal.\n\nAtentamente,\nEquipo Técnico PCG SPA`,
        })
      }
    })

    alert(`¡Servicio corregido exitosamente a ${srvNuevo?.nombre}! La cotización y notificación fueron enviadas al cliente de inmediato.`)
    onClose()
  }

  return (
    <Modal
      open
      onClose={onClose}
      title={`🎮 Corregir Servicio de la OT a Gamer / Alto Rendimiento (${ot.codigo})`}
      wide
    >
      <div className="space-y-4 max-h-[80vh] overflow-y-auto pr-1">
        {/* Banner Explicativo */}
        <div className="rounded-xl border border-amber-300 bg-amber-50/80 p-3.5 text-xs text-amber-950">
          <div className="font-extrabold flex items-center gap-1.5 text-amber-900 mb-1">
            <span>⚡ Corrección Rápida de Servicio para el Administrador</span>
          </div>
          <p>
            Si el cliente agendó una mantención estándar o revisión básica pero el equipo físico corresponde a un{' '}
            <b>PC Gamer, Laptop Gamer o equipo con tarjeta gráfica dedicada</b>, selecciona aquí el servicio correcto.
            El sistema actualizará la OT, reformulará las tareas de desarme y limpieza de GPU, y despachará la cotización
            actualizada por ticket y correo de una vez.
          </p>
        </div>

        {/* Resumen Actual vs Nuevo */}
        <div className="grid gap-3 sm:grid-cols-2 text-xs">
          <div className="rounded-xl border border-slate-200 bg-slate-50 p-3">
            <span className="text-slate-400 font-bold uppercase tracking-wider block text-[10px]">
              Servicio Actual en OT:
            </span>
            <div className="mt-1 font-extrabold text-slate-800 text-sm">
              {itemMantActual?.descripcion || ot.titulo}
            </div>
            <div className="mt-2 text-slate-600 font-mono">
              Precio actual: <span className="font-bold">{fmtCLP(precioActual)}</span>
            </div>
          </div>

          <div className="rounded-xl border border-emerald-300 bg-emerald-50/80 p-3">
            <span className="text-emerald-700 font-bold uppercase tracking-wider block text-[10px]">
              Nuevo Servicio Corregido:
            </span>
            <div className="mt-1 font-extrabold text-emerald-950 text-sm">
              {srvNuevo?.nombre}
            </div>
            <div className="mt-2 text-emerald-800 font-mono">
              Nuevo valor: <span className="font-bold text-base">{fmtCLP(precioNuevo)}</span>{' '}
              {diferencia > 0 && <span className="text-xs text-amber-700 font-sans font-bold">(+{fmtCLP(diferencia)})</span>}
            </div>
          </div>
        </div>

        {/* Selección del Servicio Gamer / Especializado */}
        <div>
          <Field label="Selecciona el Servicio Técnico Correcto:">
            <div className="grid gap-2 sm:grid-cols-2 mt-1">
              {serviciosGamer.map((s) => {
                const precio = isEmp ? (s.tarifaEmpresa ?? s.normal) : (s.tarifaCliente ?? s.normal)
                const isSel = s.id === servicioSeleccionadoId
                return (
                  <button
                    key={s.id}
                    type="button"
                    onClick={() => setServicioSeleccionadoId(s.id)}
                    className={`rounded-xl border p-2.5 text-left transition flex items-start justify-between gap-2 ${isSel ? 'border-emerald-600 bg-emerald-50/90 ring-2 ring-emerald-500/20' : 'border-slate-200 bg-white hover:bg-slate-50'}`}
                  >
                    <div>
                      <div className="font-extrabold text-slate-900 text-xs flex items-center gap-1.5">
                        <span>{/laptop/i.test(s.nombre) ? '💻' : '🎮'}</span> {s.nombre}
                      </div>
                      <div className="text-[11px] text-slate-500 mt-0.5 line-clamp-2">
                        {s.descripcion}
                      </div>
                    </div>
                    <span className="font-mono font-black text-emerald-700 text-xs shrink-0">
                      {fmtCLP(precio)}
                    </span>
                  </button>
                )
              })}
            </div>
          </Field>
        </div>

        {/* Motivo Técnico / Explicación para el Cliente */}
        <div>
          <Field label="Motivo técnico del cambio (se enviará en la conversación del ticket y correo al cliente):">
            <textarea
              className={`${inputCls} min-h-[75px] text-xs`}
              value={motivo}
              onChange={(e) => setMotivo(e.target.value)}
              placeholder="Explica por qué se ajustó el servicio a Gamer (ej: equipo cuenta con GPU dedicada y doble disipador)..."
            />
          </Field>
        </div>

        {/* Checkboxes de automatización */}
        <div className="rounded-xl border border-slate-200 bg-slate-50 p-3 space-y-2 text-xs text-slate-700">
          <label className="flex items-center gap-2 cursor-pointer font-semibold">
            <input
              type="checkbox"
              checked={actualizarTareas}
              onChange={(e) => setActualizarTareas(e.target.checked)}
              className="h-4 w-4 rounded text-emerald-600"
            />
            <span>🛠️ Actualizar automáticamente las tareas técnicas de la OT (incluir pasta térmica en CPU + GPU dedicada)</span>
          </label>
          <label className="flex items-center gap-2 cursor-pointer font-semibold">
            <input
              type="checkbox"
              checked={enviarAltiro}
              onChange={(e) => setEnviarAltiro(e.target.checked)}
              className="h-4 w-4 rounded text-emerald-600"
            />
            <span>📧 Notificar en ticket y despachar cotización actualizada por correo al cliente de una vez</span>
          </label>
        </div>

        {/* Botones de acción */}
        <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100">
          <Btn variant="secondary" onClick={onClose}>
            Cancelar
          </Btn>
          <Btn onClick={handleConfirmar} className="!bg-emerald-600 hover:!bg-emerald-700 text-white font-extrabold">
            ✓ Aplicar Corrección y Enviar Cotización Altiro
          </Btn>
        </div>
      </div>
    </Modal>
  )
}

import { useEffect, useMemo, useState } from 'react'
import { createPortal } from 'react-dom'
import { Link } from 'react-router-dom'
import { useStore } from '@/lib/store'
import { calcularTotalServiciosOT, cambiarEstadoOT, crearTareasPlantilla, emitirBoletaYEnviarCorreoOT, registrarIntervencion } from '@/lib/actions'
import { ESTADOS_OT, ESTADO_OT_LABEL, ESTADOS_TAREA, ESTADO_TAREA_LABEL } from '@/lib/types'
import type { Intervencion, ItemOT, Prioridad, Tarea } from '@/lib/types'
import {
  CHECKLIST_MANT, fmtCLP, fmtFecha, fmtFechaHora, getItemPrice, getItemSubtotal, nextId, today, addDays,
  TAREAS_MANTENCION, TAREAS_PROYECTO_WEB, TAREAS_SOFTWARE_MEDIDA, TAREAS_DISENO_BRANDING,
} from '@/lib/util'
import { otTone, pagoTone, tareaTone } from '@/lib/tones'
import OTSchedulerCalendar from './OTSchedulerCalendar'
import ModalCorregirServicioGamer from './ModalCorregirServicioGamer'
import { Avatar, Badge, Btn, Field, Modal, inputCls, prioTone } from './kit'

const SERVICIOS_RAPIDOS_TECNICO = [
  { codigo: 'DIAG-REVISION', icono: '🔍', label: 'Revisión y diagnóstico de equipo', precio: 7990 },
  { codigo: 'SW-BACKUP', icono: '💾', label: 'Respaldo de información / Backup', precio: 11990 },
  { codigo: 'SO-OFFICE', icono: '🪟', label: 'Instalación S.O. Windows + Office + Optimización', precio: 29990 },
  { codigo: 'MANT-ESTANDAR', icono: '🧹', label: 'Mantención PC / Laptop Estándar (Limpieza + Pasta)', precio: 24990 },
  { codigo: 'MANT-LAP-GAMER', icono: '🎮', label: 'Mantención Laptop Gamer (Doble disipador)', precio: 29990 },
  { codigo: 'MANT-PC-GAMER', icono: '🖥️', label: 'Mantención PC Gamer (Incluye GPU y cables)', precio: 34990 },
  { codigo: 'SW-DRIVERS-BIOS', icono: '🔧', label: 'Actualización Drivers + Windows + BIOS', precio: 14990 },
  { codigo: 'SW-PROGRAMAS', icono: '💿', label: 'Instalación de programas esenciales', precio: 9990 },
] as const

export default function OTDrawer({
  otId,
  initialTab,
  onClose,
}: {
  otId: number | null
  initialTab?: 'tareas' | 'servicios' | 'calendario' | 'pago' | 'historial' | 'comentarios'
  onClose: () => void
}) {
  const { db, user, mutate } = useStore()
  const [tab, setTab] = useState<'tareas' | 'servicios' | 'calendario' | 'pago' | 'historial' | 'comentarios'>('servicios')
  const [nuevaTarea, setNuevaTarea] = useState('')
  const [nuevaTareaAsignado, setNuevaTareaAsignado] = useState<number | undefined>(undefined)
  const [nuevaTareaHoras, setNuevaTareaHoras] = useState<number>(2)
  const [nuevaTareaPrio, setNuevaTareaPrio] = useState<Prioridad>('MEDIA')
  const [nuevaTareaDepende, setNuevaTareaDepende] = useState<number | undefined>(undefined)
  const [comentario, setComentario] = useState('')
  const [intervOpen, setIntervOpen] = useState(false)
  const [servicioSel, setServicioSel] = useState<string>('')
  const [filtroServicio, setFiltroServicio] = useState<string>('')
  const [customDesc, setCustomDesc] = useState<string>('')
  const [customPrecio, setCustomPrecio] = useState<number>(0)
  const [customCant, setCustomCant] = useState<number>(1)
  const [customTipo, setCustomTipo] = useState<'SERVICIO' | 'REPUESTO'>('SERVICIO')
  const [customCosto, setCustomCosto] = useState<number>(0)
  const [feedbackFinanzas, setFeedbackFinanzas] = useState<string>('')
  const [emailBoleta, setEmailBoleta] = useState<string>('')
  const [alertaCobro, setAlertaCobro] = useState<{
    tipo: 'cobro_completo' | 'solo_boleta'
    titulo: string
    subtitulo: string
    folio: string
    total: number
    cliente: string
    rut: string
    correo: string
    enviadoFinanzas: boolean
    hora: string
  } | null>(null)
  const [botonAnimado, setBotonAnimado] = useState<'cobro' | 'boleta' | null>(null)
  const [corregirGamerOpen, setCorregirGamerOpen] = useState(false)

  const ot = db.ots.find((o) => o.id === otId)
  const cliente = ot ? db.usuarios.find((u) => u.id === ot.usuarioId) : undefined
  const empresa = ot ? db.empresas.find((e) => e.id === ot.empresaId) : undefined
  const contactoEmpresa = empresa ? db.usuarios.find((u) => u.id === empresa.contactoId) : undefined

  useEffect(() => {
    if (!ot) return
    if (initialTab) {
      setTab(initialTab)
    } else if (!ot.empresaId || ot.tipo === 'MANTENIMIENTO' || ot.tipo === 'UPGRADE') {
      setTab('servicios')
    } else {
      setTab('tareas')
    }
    const defaultEmail = contactoEmpresa?.email || cliente?.email || 'contacto@mainsa.cl'
    setEmailBoleta(defaultEmail)
    setFeedbackFinanzas('')
    setAlertaCobro(null)
  }, [ot?.id, initialTab])

  // Autocarga inteligente de tareas si la OT no tiene tareas aún
  useEffect(() => {
    if (!ot) return
    const tareasExistentes = db.tareas.filter((t) => t.otId === ot.id)
    if (tareasExistentes.length === 0) {
      mutate((d) => {
        crearTareasPlantilla(d, ot.id, ot.tecnicoId, ot.inicio, ot.tipo, ot.equipoIds[0])
      })
    }
  }, [ot?.id])

  // Autocarga y normalización de ítems si la OT no tiene serviciosRealizados pero tiene monto o título de servicio
  useEffect(() => {
    if (!ot) return
    const list = ot.serviciosRealizados ?? []

    // CASO A: Si la lista de items está vacía pero la OT tiene monto total > 0 o viene de cotización
    if (list.length === 0 && (ot.total > 0 || (ot.costoTotal && ot.costoTotal > 0) || ot.tipo === 'MANTENIMIENTO' || ot.cotizacionId)) {
      mutate((d) => {
        const targetOt = d.ots.find((x) => x.id === ot.id)
        if (!targetOt) return
        if (targetOt.serviciosRealizados && targetOt.serviciosRealizados.length > 0) return

        // 1. Revisar si viene de cotización con ítems
        const targetCot = targetOt.cotizacionId ? d.cotizaciones.find((c) => c.id === targetOt.cotizacionId) : undefined
        if (targetCot?.items && targetCot.items.length > 0) {
          targetOt.serviciosRealizados = targetCot.items.map((it: any, idx) => {
            const pu = getItemPrice(it)
            const cant = Math.max(1, Number(it.cantidad) || 1)
            return {
              id: String(it.id || idx + 1),
              codigo: it.codigo,
              servicioCodigo: it.servicioCodigo,
              descripcion: it.descripcion,
              cantidad: cant,
              precioUnitario: pu,
              tipoItem: (it.tipoItem as any) || 'SERVICIO',
              subtotal: pu * cant,
              total: pu * cant,
            }
          })
        } else {
          // 2. Extraer nombre limpio del servicio del título de la OT
          const limpioTitulo = targetOt.titulo.split('(')[0].split('—')[0].split('-')[0].trim() || 'Servicio de Mantención'
          const precio = targetOt.total || targetOt.costoTotal || 24990
          const srvCat = d.servicios?.find((s) =>
            s.nombre.toLowerCase() === limpioTitulo.toLowerCase() ||
            limpioTitulo.toLowerCase().includes(s.nombre.toLowerCase()) ||
            s.nombre.toLowerCase().includes(limpioTitulo.toLowerCase()),
          )

          targetOt.serviciosRealizados = [
            {
              id: `SRV-AUTO-${targetOt.id}-1`,
              codigo: srvCat?.codigo,
              servicioCodigo: srvCat?.codigo,
              descripcion: srvCat?.nombre || limpioTitulo,
              cantidad: 1,
              precioUnitario: precio,
              tipoItem: 'SERVICIO',
              subtotal: precio,
              total: precio,
            },
          ]
        }
        const tot = targetOt.serviciosRealizados.reduce((a, b) => a + (b.subtotal ?? b.precioUnitario * b.cantidad), 0)
        targetOt.total = tot
        targetOt.costoTotal = tot
      })
      return
    }

    // CASO B: Normalizar ítems si vienen sin precioUnitario o con NaN
    const needsFix = list.some((it: any) => it.precioUnitario === undefined || isNaN(Number(it.precioUnitario)))
    if (needsFix) {
      mutate((d) => {
        const targetOt = d.ots.find((x) => x.id === ot.id)
        if (!targetOt?.serviciosRealizados) return
        targetOt.serviciosRealizados = targetOt.serviciosRealizados.map((it: any, idx) => {
          const pu = getItemPrice(it)
          const cant = Math.max(1, Number(it.cantidad) || 1)
          return {
            id: String(it.id || idx + 1),
            codigo: it.codigo,
            servicioCodigo: it.servicioCodigo,
            descripcion: it.descripcion,
            cantidad: cant,
            precioUnitario: pu,
            tipoItem: it.tipoItem || 'SERVICIO',
            subtotal: pu * cant,
            total: pu * cant,
          }
        })
        const tot = targetOt.serviciosRealizados.reduce((a, b) => a + (b.subtotal ?? b.precioUnitario * b.cantidad), 0)
        targetOt.total = tot
        targetOt.costoTotal = tot
      })
    }
  }, [ot?.id, ot?.serviciosRealizados, ot?.total])

  // Lista garantizada de ítems a mostrar (nunca queda vacía si la OT tiene monto o servicio)
  const itemsAMostrar: ItemOT[] = useMemo(() => {
    if (!ot) return []
    const list = ot.serviciosRealizados ?? []
    if (list.length > 0) return list
    const totalOT = ot.total || ot.costoTotal || 0
    if (totalOT > 0 || ot.tipo === 'MANTENIMIENTO') {
      const limpioTitulo = ot.titulo.split('(')[0].split('—')[0].split('-')[0].trim() || 'Servicio de Mantención'
      const precio = totalOT > 0 ? totalOT : 24990
      const srvCat = db.servicios?.find(
        (s) =>
          s.nombre.toLowerCase() === limpioTitulo.toLowerCase() ||
          limpioTitulo.toLowerCase().includes(s.nombre.toLowerCase()) ||
          s.nombre.toLowerCase().includes(limpioTitulo.toLowerCase()),
      )
      return [
        {
          id: `SRV-BASE-${ot.id}`,
          codigo: srvCat?.codigo,
          servicioCodigo: srvCat?.codigo,
          descripcion: srvCat?.nombre || limpioTitulo,
          cantidad: 1,
          precioUnitario: precio,
          subtotal: precio,
          total: precio,
          tipoItem: 'SERVICIO',
        },
      ]
    }
    return []
  }, [ot, db.servicios])

  const numTecnicos = ot?.tecnicoId && ot?.colaboradorId && ot.tecnicoId !== ot.colaboradorId ? 2 : 1

  const desgloseComision = useMemo(() => {
    if (!ot) {
      return {
        totalServicios: 0,
        totalVentas: 0,
        totalCostoVentas: 0,
        totalUtilidadVentas: 0,
        comisionServicios: 0,
        comisionVentas: 0,
        totalComision: 0,
        comisionLider: 0,
        comisionColab: 0,
        retencionPCG: 0,
        numTecnicos: 1,
      }
    }
    const list = itemsAMostrar
    let totalServicios = 0
    let totalVentas = 0
    let totalCostoVentas = 0
    let totalUtilidadVentas = 0
    let comisionServicios = 0
    let comisionVentas = 0

    list.forEach((it) => {
      const sub = it.subtotal ?? ((it.cantidad || 1) * (it.precioUnitario || 0))
      const descLower = (it.descripcion || '').toLowerCase()
      const isRepuesto =
        it.tipoItem === 'REPUESTO' ||
        (it.costoUnitario !== undefined && it.costoUnitario > 0) ||
        /disco|ssd|ram|memoria|fuente|pantalla|teclado|cargador|repuesto|gpu|placa/i.test(descLower)

      if (isRepuesto) {
        const costo = (it.costoUnitario ?? Math.round((it.precioUnitario || 0) * 0.6)) * (it.cantidad || 1)
        const utilidad = Math.max(0, sub - costo)
        totalVentas += sub
        totalCostoVentas += costo
        totalUtilidadVentas += utilidad
        comisionVentas += Math.round(utilidad * 0.3)
      } else {
        totalServicios += sub
        comisionServicios += Math.round(sub * 0.7)
      }
    })

    const totalComision = comisionServicios + comisionVentas
    const porTecnico = Math.round(totalComision / numTecnicos)
    const comisionLider = porTecnico
    const comisionColab = numTecnicos === 2 ? totalComision - comisionLider : 0
    const retencionPCG =
      totalServicios - comisionServicios + (totalVentas - totalCostoVentas - comisionVentas) + totalCostoVentas

    return {
      totalServicios,
      totalVentas,
      totalCostoVentas,
      totalUtilidadVentas,
      comisionServicios,
      comisionVentas,
      totalComision,
      comisionLider,
      comisionColab,
      retencionPCG,
      numTecnicos,
    }
  }, [itemsAMostrar, ot?.tecnicoId, ot?.colaboradorId, numTecnicos])

  const serviciosFiltrados = useMemo(() => {
    const list = db.servicios ?? []
    const q = filtroServicio.trim().toLowerCase()
    if (!q) return list
    const terms = q.split(/\s+/).filter(Boolean)
    return list.filter((s) => {
      const matchText = `${s.codigo} ${s.nombre} ${s.categoria ?? ''} ${s.descripcion ?? ''}`.toLowerCase()
      return terms.every((t) => matchText.includes(t))
    })
  }, [db.servicios, filtroServicio])

  if (!ot || !user) return null
  const canManage = user.rol === 'ADMIN' || user.rol === 'DOC_PROCESS'
  const canWork = canManage || user.rol === 'WORKER'
  const proy = ot.proyectoId ? db.proyectosWeb?.find((p) => p.id === ot.proyectoId) : undefined
  const tareas = db.tareas.filter((t) => t.otId === ot.id)
  const hechas = tareas.filter((t) => t.estado === 'HECHA').length
  const pct = tareas.length > 0 ? Math.round((hechas / tareas.length) * 100) : (ot.estado === 'ENTREGADO' ? 100 : 0)
  const workers = db.usuarios.filter((u) => u.rol === 'WORKER' && u.activo)
  const staffWorkers = db.usuarios.filter((u) => ['ADMIN', 'DOC_PROCESS', 'WORKER'].includes(u.rol) && u.activo)
  const totalActualOT = calcularTotalServiciosOT(ot)
  const folioPreview = ot.numeroFactura?.trim() || (empresa ? `FAC-${1050 + ot.id}` : `BOL-${1000 + ot.id}`)
  const destinoCorreo = emailBoleta.trim() || contactoEmpresa?.email || cliente?.email || 'contacto@pcg.cl'

  const tecLider = db.usuarios.find((u) => u.id === ot.tecnicoId)
  const tecColab = ot.colaboradorId ? db.usuarios.find((u) => u.id === ot.colaboradorId) : undefined

  const seleccionarServicio = (cod: string) => {
    setServicioSel(cod)
    if (!cod) {
      setCustomDesc('')
      setCustomPrecio(0)
      return
    }
    const serv = db.servicios?.find((s) => s.codigo === cod)
    if (serv) {
      setCustomDesc(serv.nombre)
      const p = ot.empresaId
        ? serv.tarifaEmpresa || (serv as any).tarifa_empresa || serv.normal
        : serv.tarifaCliente || (serv as any).tarifa_cliente || serv.normal
      setCustomPrecio(Number(p) || 0)

      const descLower = `${serv.nombre} ${serv.categoria ?? ''} ${serv.codigo}`.toLowerCase()
      const isRepuesto = /disco|ssd|ram|memoria|fuente|pantalla|teclado|cargador|repuesto|gpu|placa|nvme|cofre|procesador/i.test(descLower)
      setCustomTipo(isRepuesto ? 'REPUESTO' : 'SERVICIO')
      if (isRepuesto && !customCosto) {
        setCustomCosto(Math.round(Number(p) * 0.6))
      }
    }
  }

  const setTarea = (id: number, patch: Partial<Tarea>) =>
    mutate((d) => {
      const t = d.tareas.find((x) => x.id === id)
      if (!t) return
      Object.assign(t, patch)
    })

  const agregarItemTrabajo = (item: {
    codigo?: string
    descripcion: string
    cantidad: number
    precioUnitario: number
    costoUnitario?: number
    tipoItem?: 'SERVICIO' | 'REPUESTO'
  }) => {
    const sub = Math.max(1, item.cantidad) * Math.max(0, item.precioUnitario)
    const newItem: ItemOT = {
      id: `ITEM-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
      codigo: item.codigo,
      servicioCodigo: item.codigo,
      descripcion: item.descripcion.trim(),
      cantidad: Math.max(1, item.cantidad),
      precioUnitario: Math.max(0, item.precioUnitario),
      costoUnitario: item.costoUnitario,
      tipoItem: item.tipoItem ?? 'SERVICIO',
      subtotal: sub,
      total: sub,
    }
    mutate((d) => {
      const targetOt = d.ots.find((x) => x.id === ot.id)
      if (!targetOt) return
      const list = [...(targetOt.serviciosRealizados ?? []), newItem]
      targetOt.serviciosRealizados = list
      const tot = list.reduce((a, b) => a + (b.subtotal ?? b.precioUnitario * b.cantidad), 0)
      targetOt.total = tot
      targetOt.costoTotal = tot
    })
  }

  const handleTerminarYEnviarBoleta = (registrarEnCaja: boolean) => {
    if (totalActualOT <= 0) {
      alert('Agrega al menos un trabajo/servicio con valor mayor a $0 antes de emitir la boleta.')
      return
    }
    let folioFinal = folioPreview
    let correoFinal = destinoCorreo
    mutate((d) => {
      const targetOt = d.ots.find((x) => x.id === ot.id)
      if (!targetOt) return
      targetOt.total = totalActualOT
      targetOt.costoTotal = totalActualOT

      if (registrarEnCaja && !targetOt.registradoEnFinanzas) {
        targetOt.estadoPago = 'PAGADO'
        targetOt.registradoEnFinanzas = true
        const movId = nextId(d.movimientos)
        targetOt.movimientoFinanzasId = movId
        const resumen =
          (targetOt.serviciosRealizados ?? []).map((x) => `${x.cantidad}x ${x.descripcion}`).join(', ') ||
          targetOt.titulo
        d.movimientos.push({
          id: movId,
          fecha: today(),
          tipo: 'INGRESO',
          rubro: 'INGRESO_OT',
          categoria: 'Cobro OT / Servicio Taller',
          concepto: `Cobro OT ${targetOt.codigo}: ${targetOt.titulo} (${resumen})`,
          contraparte: empresa?.razonSocial ?? cliente?.nombre ?? 'Cliente Particular',
          monto: totalActualOT,
          metodo: 'TRANSFERENCIA',
          nroDocumento: folioPreview,
          otId: targetOt.id,
          tecnicoId: targetOt.tecnicoId ?? user.id,
          colaboradorId: targetOt.colaboradorId,
        })
      }

      if (targetOt.estado !== 'ENTREGADO') {
        cambiarEstadoOT(
          d,
          targetOt.id,
          'ENTREGADO',
          `OT terminada por ${user.nombre} con detalle de trabajos (${fmtCLP(totalActualOT)})`,
          false,
        )
      }
      const resBoleta = emitirBoletaYEnviarCorreoOT(d, targetOt.id, destinoCorreo, user.nombre)
      if (resBoleta) {
        folioFinal = resBoleta.folio
        correoFinal = resBoleta.para
      }
    })

    setBotonAnimado('cobro')
    setTimeout(() => setBotonAnimado(null), 3500)

    const horaConfirmacion = new Date().toLocaleTimeString('es-CL', {
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
    })

    setFeedbackFinanzas(
      `✅ ¡Cobro Aceptado! OT ${ot.codigo} finalizada · Boleta ${folioFinal} (${fmtCLP(totalActualOT)}) emitida y enviada por correo a ${correoFinal || 'sin correo registrado'}${registrarEnCaja ? ' · Ingreso registrado en Finanzas.' : '.'}`,
    )

    setAlertaCobro({
      tipo: 'cobro_completo',
      titulo: '¡Cobro Aceptado y Boleta Emitida con Éxito!',
      subtitulo: `El cobro por ${fmtCLP(totalActualOT)} ha sido aceptado y registrado en el Libro de Caja de Finanzas. La OT quedó en estado TERMINADA y se despachó el comprobante oficial por correo electrónico.`,
      folio: folioFinal,
      total: totalActualOT,
      cliente: empresa?.razonSocial ?? cliente?.nombre ?? 'Cliente Particular',
      rut: empresa?.rut ?? cliente?.rut ?? '—',
      correo: correoFinal || destinoCorreo,
      enviadoFinanzas: true,
      hora: horaConfirmacion,
    })
  }

  const handleEnviarBoletaDirecto = () => {
    if (totalActualOT <= 0) {
      alert('Agrega al menos un servicio con monto mayor a $0 para enviar la boleta.')
      return
    }
    let folioSent = folioPreview
    let correoSent = destinoCorreo
    mutate((d) => {
      const r = emitirBoletaYEnviarCorreoOT(d, ot.id, destinoCorreo, user.nombre)
      if (r) {
        folioSent = r.folio
        correoSent = r.para
      }
    })

    setBotonAnimado('boleta')
    setTimeout(() => setBotonAnimado(null), 3500)

    const horaConfirmacion = new Date().toLocaleTimeString('es-CL', {
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
    })

    setFeedbackFinanzas(
      `📧 Boleta ${folioSent} (${fmtCLP(totalActualOT)}) emitida y enviada por correo electrónico a ${correoSent || 'destinatario'}.`,
    )

    setAlertaCobro({
      tipo: 'solo_boleta',
      titulo: '¡Boleta Electrónica Emitida y Enviada con Éxito!',
      subtitulo: `Se emitió el documento tributario oficial (${folioSent}) por ${fmtCLP(totalActualOT)} y se despachó por correo electrónico al cliente.`,
      folio: folioSent,
      total: totalActualOT,
      cliente: empresa?.razonSocial ?? cliente?.nombre ?? 'Cliente Particular',
      rut: empresa?.rut ?? cliente?.rut ?? '—',
      correo: correoSent || destinoCorreo,
      enviadoFinanzas: Boolean(ot.registradoEnFinanzas),
      hora: horaConfirmacion,
    })
  }

  const cargarPresetTareas = (tipo: 'WEB' | 'SOFTWARE' | 'BRANDING' | 'MANTENCION') => {
    let list = TAREAS_MANTENCION
    if (tipo === 'WEB') list = TAREAS_PROYECTO_WEB
    if (tipo === 'SOFTWARE') list = TAREAS_SOFTWARE_MEDIDA
    if (tipo === 'BRANDING') list = TAREAS_DISENO_BRANDING

    mutate((d) => {
      let prevId: number | undefined
      list.forEach((t, i) => {
        const id = nextId(d.tareas)
        d.tareas.push({
          id,
          otId: ot.id,
          titulo: t.titulo,
          asignadoId: ot.tecnicoId,
          estado: 'PENDIENTE',
          prioridad: 'MEDIA',
          hEst: t.horas,
          inicio: addDays(ot.inicio, Math.floor(i / 2)),
          limite: addDays(ot.inicio, Math.floor(i / 2) + 2),
          dependeDe: prevId,
        })
        prevId = id
      })
    })
  }

  return (
    <Modal open onClose={onClose} title={`${ot.codigo} · ${ot.titulo}`} wide>
      {/* Alerta Destacada Flotante de Cobro Aceptado / Boleta Enviada */}
      {alertaCobro && (
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2 rounded-2xl border-2 border-emerald-400 bg-gradient-to-r from-emerald-600 via-teal-600 to-emerald-700 px-4 py-2.5 text-xs font-bold text-white shadow-lg animate-in slide-in-from-top-2">
          <div className="flex items-center gap-2.5">
            <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-white/20 text-sm">
              ✅
            </span>
            <div>
              <div className="flex items-center gap-2">
                <span className="font-black uppercase tracking-wider text-emerald-100">
                  {alertaCobro.titulo}
                </span>
                <span className="rounded bg-black/20 px-1.5 py-0.5 text-[10px] font-bold text-white">
                  {alertaCobro.hora}
                </span>
              </div>
              <div className="text-[11px] font-normal text-emerald-50">
                Folio <b>{alertaCobro.folio}</b> ({fmtCLP(alertaCobro.total)}) · Correo enviado a: <b>{alertaCobro.correo}</b> · {alertaCobro.enviadoFinanzas ? 'Registrado en Libro de Caja' : 'Emitido'}
              </div>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <Link
              to="/app/finanzas"
              className="rounded-lg bg-white px-2.5 py-1 text-[11px] font-black text-emerald-900 shadow hover:bg-emerald-50 transition"
            >
              📊 Ver Finanzas →
            </Link>
            <button
              type="button"
              onClick={() => setAlertaCobro(null)}
              className="rounded-lg bg-white/10 px-2 py-1 text-xs text-white hover:bg-white/20 transition"
              title="Cerrar notificación"
            >
              ✕
            </button>
          </div>
        </div>
      )}

      {/* Panel de control rápido para Técnico y Administración */}
      {canWork && (
        <div className="mb-4 flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-slate-200 bg-gradient-to-r from-slate-900 via-slate-800 to-slate-900 px-4 py-3 text-white shadow-sm">
          <div className="flex flex-wrap items-center gap-2.5">
            <span className="rounded-lg bg-white/10 px-2 py-1 text-xs font-extrabold tracking-wide uppercase text-emerald-300">
              {canManage ? 'Control Admin & Taller OT' : 'Panel Técnico de Taller'}
            </span>
            <Badge tone={otTone[ot.estado]}>{ESTADO_OT_LABEL[ot.estado]}</Badge>
            <span className="rounded-lg bg-emerald-500/20 px-2 py-0.5 font-mono text-xs font-black text-emerald-200">
              Total actual: {fmtCLP(totalActualOT)}
            </span>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => handleTerminarYEnviarBoleta(true)}
              className="inline-flex items-center gap-1.5 rounded-xl bg-gradient-to-r from-emerald-500 to-teal-600 px-3 py-1.5 text-xs font-extrabold text-white shadow-sm transition hover:from-emerald-400 hover:to-teal-500"
            >
              {ot.estado === 'ENTREGADO'
                ? `📧 Reenviar Boleta (${folioPreview})`
                : `✅ Terminar OT y Enviar Boleta al Cliente (${fmtCLP(totalActualOT)})`}
            </button>
            {canManage && ot.estado !== 'CANCELADA' && (
              <Btn
                size="sm"
                variant="danger"
                onClick={() =>
                  mutate((d) =>
                    cambiarEstadoOT(
                      d,
                      ot.id,
                      'CANCELADA',
                      `OT cancelada por ${user.nombre}`,
                    ),
                  )
                }
              >
                ✕ Cancelar OT
              </Btn>
            )}
            {canManage && (ot.estado === 'ENTREGADO' || ot.estado === 'CANCELADA') && (
              <Btn
                size="sm"
                variant="secondary"
                onClick={() =>
                  mutate((d) =>
                    cambiarEstadoOT(
                      d,
                      ot.id,
                      'EN_REVISION',
                      `OT reabierta por ${user.nombre}`,
                    ),
                  )
                }
              >
                ↺ Reabrir OT
              </Btn>
            )}
          </div>
        </div>
      )}

      {/* Banner de Proyecto Web / Software Vinculado */}
      {proy && (
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-indigo-200 bg-gradient-to-r from-indigo-50/90 via-sky-50/70 to-indigo-50/90 p-3.5 shadow-2xs">
          <div className="flex items-center gap-3">
            <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-indigo-600 text-lg text-white shadow-2xs">🚀</span>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <span className="font-mono text-xs font-black text-indigo-700">{proy.codigo}</span>
                <span className="text-sm font-extrabold text-slate-900">{proy.nombreProyecto}</span>
                <span className="rounded-md bg-indigo-100 px-2 py-0.5 text-[11px] font-bold text-indigo-800">
                  {proy.tipo.replace(/_/g, ' ')}
                </span>
              </div>
              <div className="mt-0.5 text-xs text-slate-600">
                Cliente: <span className="font-bold text-slate-800">{proy.clienteNombre}</span>
                {proy.urlDominio && (
                  <> · Dominio: <a href={proy.urlDominio.startsWith('http') ? proy.urlDominio : `https://${proy.urlDominio}`} target="_blank" rel="noreferrer" className="font-mono font-bold text-sky-700 hover:underline">{proy.urlDominio} ↗</a></>
                )}
                {proy.stackTecnologico && <> · Stack: <span className="font-semibold text-slate-700">{proy.stackTecnologico}</span></>}
              </div>
            </div>
          </div>
          <Link
            to="/app/proyectos"
            className="rounded-xl border border-indigo-200 bg-white px-3 py-1.5 text-xs font-bold text-indigo-700 shadow-2xs hover:bg-indigo-50"
          >
            Ver en Módulo Proyectos ↗
          </Link>
        </div>
      )}

      <div className="grid gap-4 sm:grid-cols-3">
        <div>
          <div className="text-xs text-slate-500">Cliente ({empresa ? '🏢 Empresa B2B' : '👤 Cliente Natural'})</div>
          <div className="text-sm font-medium">{empresa?.razonSocial ?? cliente?.nombre}</div>
          <div className="text-xs text-slate-500">{cliente?.nombre} · {cliente?.email}</div>
        </div>
        <div>
          <div className="text-xs text-slate-500">Planificación y Hora Reservada</div>
          <div className="text-sm font-medium">
            {fmtFecha(ot.inicio)} → {fmtFecha(ot.fin)}
            {ot.horaCita && <span className="ml-1.5 rounded bg-emerald-100 px-1.5 py-0.5 text-xs font-bold text-emerald-800">🕒 {ot.horaCita} hrs</span>}
          </div>
          <div className="mt-0.5 flex flex-wrap gap-1">
            <Badge tone={otTone[ot.estado]}>{ESTADO_OT_LABEL[ot.estado]}</Badge>
            <Badge tone={prioTone[ot.prioridad]}>{ot.prioridad}</Badge>
            <Badge tone={pagoTone[ot.estadoPago]}>Pago {ot.estadoPago.toLowerCase()}</Badge>
          </div>
        </div>
        <div>
          <div className="text-xs text-slate-500">Monto y Modalidad</div>
          <div className="text-sm font-medium">{ot.total ? fmtCLP(ot.total) : '—'}</div>
          <div className="text-xs text-slate-500">
            {ot.tipo} · {ot.modalidadAtencion === 'DOMICILIO' ? '🚗 Domicilio' : '🏢 Laboratorio'}
          </div>
        </div>
      </div>

      {canWork && (
        <div className="mt-4 grid gap-3 sm:grid-cols-6">
          <Field label="Estado de la OT">
            <select
              className={inputCls}
              value={ot.estado}
              disabled={!canWork}
              onChange={(e) => mutate((d) => cambiarEstadoOT(d, ot.id, e.target.value as typeof ot.estado))}
            >
              {ESTADOS_OT.map((s) => <option key={s} value={s}>{ESTADO_OT_LABEL[s]}</option>)}
            </select>
          </Field>
          <Field label="🚀 Proyecto Web Vinculado">
            <select
              className={inputCls}
              value={ot.proyectoId ?? ''}
              disabled={!canManage}
              onChange={(e) => {
                const pid = e.target.value ? Number(e.target.value) : undefined
                mutate((d) => {
                  d.ots.find((x) => x.id === ot.id)!.proyectoId = pid
                })
              }}
            >
              <option value="">Sin proyecto vinculado</option>
              {db.proyectosWeb?.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.codigo} · {p.nombreProyecto}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Técnico / Responsable Líder">
            <select
              className={inputCls}
              value={ot.tecnicoId ?? ''}
              disabled={!canManage}
              onChange={(e) =>
                mutate((d) => {
                  const nextTec = e.target.value ? Number(e.target.value) : undefined
                  d.ots.find((o) => o.id === ot.id)!.tecnicoId = nextTec
                  d.tareas
                    .filter((t) => t.otId === ot.id && t.estado !== 'HECHA')
                    .forEach((t) => {
                      t.asignadoId = nextTec
                    })
                })
              }
            >
              <option value="">Sin asignar</option>
              {workers.map((w) => <option key={w.id} value={w.id}>{w.nombre}</option>)}
            </select>
          </Field>
          <Field label="🤝 2do Técnico / Colaborador (Divide 50/50 comisión 70%)">
            <select
              className={inputCls}
              value={ot.colaboradorId ?? ''}
              disabled={!canManage}
              onChange={(e) =>
                mutate((d) => {
                  const nextColab = e.target.value ? Number(e.target.value) : undefined
                  d.ots.find((o) => o.id === ot.id)!.colaboradorId = nextColab
                })
              }
            >
              <option value="">Ninguno (Solo técnico líder)</option>
              {workers
                .filter((w) => w.id !== ot.tecnicoId)
                .map((w) => (
                  <option key={w.id} value={w.id}>
                    {w.nombre}
                  </option>
                ))}
            </select>
          </Field>
          <Field label="🕒 Hora agendada">
            <select
              className={inputCls}
              value={ot.horaCita ?? ''}
              disabled={!canWork}
              onChange={(e) =>
                mutate((d) => {
                  d.ots.find((o) => o.id === ot.id)!.horaCita = e.target.value || undefined
                })
              }
            >
              <option value="">Sin hora fija</option>
              {['09:00', '10:30', '12:00', '15:00', '16:30', '18:00'].map((h) => (
                <option key={h} value={h}>{h} hrs</option>
              ))}
            </select>
          </Field>
          <Field label="Prioridad">
            <select
              className={inputCls}
              value={ot.prioridad}
              disabled={!canManage}
              onChange={(e) => mutate((d) => { d.ots.find((o) => o.id === ot.id)!.prioridad = e.target.value as Prioridad })}
            >
              {(['BAJA', 'MEDIA', 'ALTA', 'URGENTE'] as Prioridad[]).map((p) => (
                <option key={p} value={p}>{p}</option>
              ))}
            </select>
          </Field>
          <Field label="Monto OT ($ CLP)">
            <input
              type="number"
              min={0}
              className={inputCls}
              value={ot.total}
              disabled={!canManage}
              onChange={(e) => mutate((d) => { d.ots.find((o) => o.id === ot.id)!.total = Number(e.target.value) || 0 })}
            />
          </Field>
          <Field label="🌐 Proyecto Web / Software">
            <select
              className={inputCls}
              value={ot.proyectoId ?? ''}
              disabled={!canManage}
              onChange={(e) =>
                mutate((d) => {
                  const target = d.ots.find((o) => o.id === ot.id)
                  if (target) {
                    target.proyectoId = e.target.value ? Number(e.target.value) : undefined
                  }
                })
              }
            >
              <option value="">Sin Proyecto Asociado (General)</option>
              {db.proyectosWeb?.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.codigo} · {p.clienteNombre} - {p.nombreProyecto}
                </option>
              ))}
            </select>
          </Field>
        </div>
      )}

      <div className="mt-3 flex flex-wrap gap-1.5 text-xs">
        {ot.proyectoId && proy && (
          <Link
            to="/app/proyectos"
            className="flex items-center gap-1 rounded-lg border border-indigo-200 bg-indigo-50 px-2 py-0.5 font-bold text-indigo-800 hover:bg-indigo-100"
          >
            <span>🌐 Proyecto:</span>
            <span>{proy.codigo} · {proy.nombreProyecto}</span>
          </Link>
        )}
        {ot.equipoIds.map((id) => {
          const e = db.equipos.find((x) => x.id === id)
          return e ? (
            <Badge key={id} tone="slate">
              {e.codigo} · {e.marca} {e.modelo} {e.serie ? `(S/N: ${e.serie})` : ''}
            </Badge>
          ) : null
        })}
      </div>

      <div className="mt-5 flex items-center justify-between border-b border-slate-200">
        <div className="flex flex-wrap gap-1">
          {((canWork
            ? (['tareas', 'servicios', 'calendario', 'pago', 'historial', 'comentarios'] as const)
            : (['tareas', 'servicios', 'comentarios'] as const)
          )).map((t) => (
            <button
              key={t}
              onClick={() => setTab(t)}
              className={`-mb-px border-b-2 px-3 py-2 text-sm font-medium capitalize ${tab === t ? 'border-pcg-green text-emerald-700' : 'border-transparent text-slate-500 hover:text-slate-700'}`}
            >
              {t === 'servicios'
                ? canWork
                  ? `💼 Servicios & Cobros (${itemsAMostrar.length})`
                  : `💼 Servicios y Presupuesto (${itemsAMostrar.length})`
                : t === 'pago'
                  ? 'Pago y Factura'
                  : t === 'calendario'
                    ? '📅 Calendario y Tiempos'
                    : t}
              {t === 'tareas' && ` (${hechas}/${tareas.length})`}
            </button>
          ))}
        </div>
        {canWork && ot.equipoIds.length > 0 && <Btn size="sm" variant="secondary" onClick={() => setIntervOpen(true)}>+ Registrar intervención</Btn>}
      </div>

      {tab === 'tareas' && (
        <div className="mt-3">
          <div className="mb-4 rounded-2xl border border-slate-200/90 bg-gradient-to-r from-slate-50 via-white to-emerald-50/40 p-3.5 shadow-2xs">
            <div className="flex items-center justify-between text-xs font-bold text-slate-800">
              <span>Avance de ejecución de fases ({hechas} de {tareas.length} completadas)</span>
              <span className="text-sm font-black text-emerald-700">{pct}%</span>
            </div>
            <div className="mt-2 h-2.5 overflow-hidden rounded-full bg-slate-200">
              <div
                className="h-full bg-gradient-to-r from-emerald-500 to-teal-600 transition-all duration-300"
                style={{ width: `${tareas.length > 0 ? (hechas / tareas.length) * 100 : 0}%` }}
              />
            </div>
          </div>

          {tareas.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-5 text-center space-y-3">
              <div className="text-2xl">📋</div>
              <div className="text-sm font-bold text-slate-800">Esta OT aún no tiene fases ni tareas planificadas</div>
              <p className="text-xs text-slate-500 max-w-md mx-auto">
                Carga una plantilla recomendada para comenzar a dar seguimiento al avance en vivo:
              </p>
              <div className="flex flex-wrap justify-center gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => cargarPresetTareas('WEB')}
                  className="rounded-xl border border-emerald-300 bg-emerald-50 px-3 py-1.5 text-xs font-bold text-emerald-800 hover:bg-emerald-100"
                >
                  🌐 Fases Web / E-Commerce (9)
                </button>
                <button
                  type="button"
                  onClick={() => cargarPresetTareas('SOFTWARE')}
                  className="rounded-xl border border-indigo-300 bg-indigo-50 px-3 py-1.5 text-xs font-bold text-indigo-800 hover:bg-indigo-100"
                >
                  💻 Fases Software a Medida (7)
                </button>
                <button
                  type="button"
                  onClick={() => cargarPresetTareas('BRANDING')}
                  className="rounded-xl border border-violet-300 bg-violet-50 px-3 py-1.5 text-xs font-bold text-violet-800 hover:bg-violet-100"
                >
                  🎨 Fases Diseño & Branding (6)
                </button>
                <button
                  type="button"
                  onClick={() => cargarPresetTareas('MANTENCION')}
                  className="rounded-xl border border-amber-300 bg-amber-50 px-3 py-1.5 text-xs font-bold text-amber-800 hover:bg-amber-100"
                >
                  🛠️ Fases Mantención PC/Notebook (8)
                </button>
              </div>
            </div>
          ) : (
            <ul className="space-y-2">
              {tareas.map((t) => {
                const w = db.usuarios.find((u) => u.id === t.asignadoId)
                const dep = tareas.find((x) => x.id === t.dependeDe)
                const editable =
                  canManage ||
                  (user.rol === 'WORKER' &&
                    (t.asignadoId === user.id || !t.asignadoId || ot.tecnicoId === user.id || ot.colaboradorId === user.id))
                const isHecha = t.estado === 'HECHA'

                return (
                  <li
                    key={t.id}
                    className={`rounded-xl border p-3 transition ${
                      isHecha ? 'border-emerald-200 bg-emerald-50/30' : 'border-slate-200 bg-white hover:border-slate-300'
                    }`}
                  >
                    <div className="flex flex-wrap items-center gap-2.5">
                      <label className={`flex flex-1 items-center gap-2.5 ${editable ? 'cursor-pointer' : 'cursor-not-allowed'}`}>
                        <input
                          type="checkbox"
                          checked={isHecha}
                          disabled={!editable}
                          onChange={(e) =>
                            setTarea(t.id, {
                              estado: e.target.checked ? 'HECHA' : 'PENDIENTE',
                              hReal: e.target.checked ? (t.hReal ?? t.hEst) : undefined,
                            })
                          }
                          className="h-4 w-4 rounded border-slate-300 text-emerald-600 focus:ring-emerald-500 cursor-pointer"
                          title={isHecha ? 'Marcar como pendiente' : 'Marcar como completada'}
                        />
                        <span className={`text-sm font-semibold flex-1 ${isHecha ? 'text-slate-400 line-through' : 'text-slate-900'}`}>
                          {t.titulo}
                        </span>
                      </label>
                      {editable && (
                        <button
                          type="button"
                          onClick={() =>
                            setTarea(t.id, {
                              estado: isHecha ? 'PENDIENTE' : 'HECHA',
                              hReal: !isHecha ? (t.hReal ?? t.hEst) : undefined,
                            })
                          }
                          className={`rounded-lg px-2.5 py-1 text-[11px] font-bold transition ${
                            isHecha
                              ? 'border border-slate-200 bg-white text-slate-600 hover:bg-slate-100'
                              : 'bg-emerald-600 text-white hover:bg-emerald-700'
                          }`}
                        >
                          {isHecha ? '↺ Reabrir' : '✓ Marcar lista'}
                        </button>
                      )}
                      <Badge tone={prioTone[t.prioridad]}>{t.prioridad}</Badge>
                      <span className="text-xs text-slate-500 font-medium">
                        {fmtFecha(t.inicio)} → {fmtFecha(t.limite)} · {t.hEst} h
                      </span>
                    </div>
                    {dep && <div className="mt-1 text-xs text-slate-400 pl-6">↳ depende de: {dep.titulo}</div>}
                    <div className="mt-2.5 flex flex-wrap items-center gap-2 pl-6">
                      <select
                        className={`${inputCls} !w-auto !py-1 text-xs font-semibold`}
                        value={t.estado}
                        disabled={!editable}
                        onChange={(e) =>
                          setTarea(t.id, {
                            estado: e.target.value as Tarea['estado'],
                            hReal: e.target.value === 'HECHA' ? t.hReal ?? t.hEst : t.hReal,
                          })
                        }
                      >
                        {ESTADOS_TAREA.map((s) => <option key={s} value={s}>{ESTADO_TAREA_LABEL[s]}</option>)}
                      </select>
                      <Badge tone={tareaTone[t.estado]}>{ESTADO_TAREA_LABEL[t.estado]}</Badge>
                      <select
                        className={`${inputCls} !w-auto !py-1 text-xs`}
                        value={t.asignadoId ?? ''}
                        disabled={!canWork}
                        onChange={(e) => setTarea(t.id, { asignadoId: e.target.value ? Number(e.target.value) : undefined })}
                      >
                        <option value="">Sin asignar</option>
                        {staffWorkers.map((x) => (
                          <option key={x.id} value={x.id}>
                            {x.nombre} ({x.rol === 'ADMIN' ? 'Tech Lead' : x.especialidad === 'DESARROLLADOR' ? '💻 Dev' : x.especialidad === 'DISENADOR' ? '🎨 Diseñadora' : '🔧 Téc'})
                          </option>
                        ))}
                      </select>
                      {w && <Avatar name={w.nombre} color={w.color} size={22} />}
                      {canWork && (
                        <button
                          type="button"
                          onClick={() => {
                            if (!confirm(`¿Eliminar la tarea "${t.titulo}"?`)) return
                            mutate((d) => {
                              d.tareas = d.tareas.filter((x) => x.id !== t.id)
                            })
                          }}
                          className="ml-auto text-xs text-rose-500 hover:text-rose-700"
                          title="Eliminar tarea"
                        >
                          ✕
                        </button>
                      )}
                    </div>
                  </li>
                )
              })}
            </ul>
          )}

          {canWork && (
            <div className="mt-3 rounded-2xl border border-slate-200 bg-slate-50/80 p-3.5 space-y-2.5">
              <div className="flex items-center justify-between">
                <span className="text-xs font-extrabold uppercase tracking-wider text-slate-800">
                  ➕ Añadir Fase / Tarea a esta OT
                </span>
                <span className="text-[11px] text-slate-500">
                  Se actualizará en tiempo real en el portal del cliente
                </span>
              </div>
              <form
                className="space-y-2"
                onSubmit={(e) => {
                  e.preventDefault()
                  if (!nuevaTarea.trim()) return
                  mutate((d) => {
                    const newId = nextId(d.tareas)
                    const lastTarea = d.tareas.filter((x) => x.otId === ot.id).slice(-1)[0]
                    d.tareas.push({
                      id: newId,
                      otId: ot.id,
                      titulo: nuevaTarea.trim(),
                      estado: 'PENDIENTE',
                      prioridad: nuevaTareaPrio,
                      hEst: Number(nuevaTareaHoras) || 2,
                      inicio: today(),
                      limite: addDays(today(), 2),
                      asignadoId: nuevaTareaAsignado ?? ot.tecnicoId,
                      dependeDe: nuevaTareaDepende ?? (lastTarea ? lastTarea.id : undefined),
                    })
                  })
                  setNuevaTarea('')
                }}
              >
                <div className="flex gap-2">
                  <input
                    className={`${inputCls} flex-1 text-xs font-medium`}
                    placeholder="Ej: Fase 4: Pruebas de integración, pasarela de pago y deploy…"
                    value={nuevaTarea}
                    onChange={(e) => setNuevaTarea(e.target.value)}
                    required
                  />
                  <Btn type="submit" variant="primary">
                    + Agregar al Planner
                  </Btn>
                </div>
                <div className="flex flex-wrap items-center gap-2.5 text-xs">
                  <div className="flex items-center gap-1.5">
                    <span className="text-slate-500 font-semibold">Responsable:</span>
                    <select
                      className={`${inputCls} !w-auto !py-0.5 text-xs`}
                      value={nuevaTareaAsignado ?? ot.tecnicoId ?? ''}
                      onChange={(e) => setNuevaTareaAsignado(e.target.value ? Number(e.target.value) : undefined)}
                    >
                      <option value="">Sin asignar</option>
                      {staffWorkers.map((w) => (
                        <option key={w.id} value={w.id}>
                          {w.nombre} ({w.rol === 'ADMIN' ? 'Tech Lead' : w.especialidad === 'DESARROLLADOR' ? '💻 Dev' : w.especialidad === 'DISENADOR' ? '🎨 Diseñadora' : '🔧 Téc'})
                        </option>
                      ))}
                    </select>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <span className="text-slate-500 font-semibold">Horas estimadas:</span>
                    <input
                      type="number"
                      step="0.5"
                      min="0.5"
                      className={`${inputCls} !w-16 !py-0.5 text-center text-xs`}
                      value={nuevaTareaHoras}
                      onChange={(e) => setNuevaTareaHoras(Number(e.target.value) || 1)}
                    />
                    <span className="text-slate-400">hrs</span>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <span className="text-slate-500 font-semibold">Prioridad:</span>
                    <select
                      className={`${inputCls} !w-auto !py-0.5 text-xs`}
                      value={nuevaTareaPrio}
                      onChange={(e) => setNuevaTareaPrio(e.target.value as Prioridad)}
                    >
                      {['BAJA', 'MEDIA', 'ALTA', 'URGENTE'].map((p) => (
                        <option key={p} value={p}>{p}</option>
                      ))}
                    </select>
                  </div>
                  {tareas.length > 0 && (
                    <div className="flex items-center gap-1.5">
                      <span className="text-slate-500 font-semibold">Dependencia:</span>
                      <select
                        className={`${inputCls} !w-auto !py-0.5 text-xs`}
                        value={nuevaTareaDepende ?? ''}
                        onChange={(e) => setNuevaTareaDepende(e.target.value ? Number(e.target.value) : undefined)}
                      >
                        <option value="">(Automática / Última fase)</option>
                        {tareas.map((t) => (
                          <option key={t.id} value={t.id}>
                            {t.titulo.slice(0, 30)}...
                          </option>
                        ))}
                      </select>
                    </div>
                  )}
                </div>
              </form>
            </div>
          )}
        </div>
      )}

      {tab === 'servicios' && (
        <div className="mt-4 space-y-4">
          {/* Resumen Superior */}
          <div className="rounded-2xl border border-slate-200/90 bg-gradient-to-r from-slate-50 via-white to-emerald-50/40 p-4 shadow-2xs">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <span className="text-[11px] font-black uppercase tracking-wider text-slate-500">
                  Trabajos Realizados, Servicios Agregados & Boleta al Cliente
                </span>
                <div className="mt-1 flex items-baseline gap-2">
                  <span className="text-2xl font-black text-slate-900 font-mono">
                    {fmtCLP(totalActualOT)}
                  </span>
                  <span className="text-xs font-bold text-emerald-700">
                    ({itemsAMostrar.length} trabajo(s) agregado(s) en esta OT)
                  </span>
                </div>
                <p className="mt-1 text-xs text-slate-500 max-w-xl">
                  {canWork
                    ? 'Ve agregando en 1 clic lo que se realiza en el equipo (ej. Revisión $7.990, Respaldo $11.990, Instalar Windows + Office $29.990, Mantención). Al terminar la OT se enviará la boleta por correo al cliente.'
                    : 'Detalle oficial de servicios y trabajos presupuestados para la mantención y reparación de tu equipo.'}
                </p>
              </div>

              {/* Estado Finanzas y Botón */}
              {canWork && (
                <div className="flex flex-wrap items-center gap-2">
                  {canManage && (
                    <button
                      type="button"
                      onClick={() => setCorregirGamerOpen(true)}
                      className="inline-flex items-center gap-1.5 rounded-xl border border-amber-300 bg-amber-50 px-3 py-2 text-xs font-extrabold text-amber-900 shadow-2xs hover:bg-amber-100 transition"
                      title="Si el cliente agendó PC normal pero es Gamer o Empresa, ajusta el servicio y envía cotización de una vez"
                    >
                      <span>🎮</span> Corregir a Gamer / Re-cotizar
                    </button>
                  )}
                  {ot.registradoEnFinanzas ? (
                    <div className="flex items-center gap-2 rounded-xl border border-emerald-300 bg-emerald-50 px-3.5 py-2 text-xs font-bold text-emerald-800 shadow-2xs">
                      <span>✓ Cobro registrado en Finanzas</span>
                      {canManage && (
                        <Link to="/app/finanzas" className="underline hover:text-emerald-950 font-black">
                          Ver Libro de Caja →
                        </Link>
                      )}
                    </div>
                  ) : (
                    <button
                      type="button"
                      onClick={() => handleTerminarYEnviarBoleta(true)}
                      className="inline-flex items-center gap-1.5 rounded-xl bg-gradient-to-r from-emerald-600 to-teal-600 px-3.5 py-2 text-xs font-extrabold text-white shadow-sm transition hover:from-emerald-500 hover:to-teal-500"
                    >
                      ✅ Terminar OT + Boleta Correo + Finanzas (+{fmtCLP(totalActualOT)})
                    </button>
                  )}
                </div>
              )}
            </div>

            {alertaCobro ? (
              <div className="mt-3 rounded-2xl border-2 border-emerald-500 bg-emerald-50 p-3.5 text-emerald-950 shadow-sm animate-in fade-in duration-200">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <span className="text-xl">✅</span>
                    <div>
                      <span className="font-black text-xs uppercase tracking-wide text-emerald-900">
                        {alertaCobro.titulo} ({alertaCobro.hora})
                      </span>
                      <p className="text-xs font-semibold text-emerald-800">
                        {alertaCobro.subtitulo} · Folio: <b>{alertaCobro.folio}</b> ({fmtCLP(alertaCobro.total)}) · Enviado a: <b>{alertaCobro.correo}</b>
                      </p>
                    </div>
                  </div>
                  <Link
                    to="/app/finanzas"
                    className="shrink-0 rounded-lg bg-emerald-700 px-3 py-1.5 text-xs font-black text-white hover:bg-emerald-800 transition"
                  >
                    Ver Libro de Caja →
                  </Link>
                </div>
              </div>
            ) : feedbackFinanzas ? (
              <div className="mt-3 rounded-xl border-2 border-emerald-400 bg-emerald-100 p-3 text-xs font-extrabold text-emerald-950 shadow-2xs">
                {feedbackFinanzas}
              </div>
            ) : null}
          </div>

          {/* Botones Rápidos 1-Clic para el Técnico */}
          {canWork && (
            <div className="rounded-2xl border border-sky-200 bg-gradient-to-r from-sky-50/70 via-white to-indigo-50/60 p-4 space-y-2.5 shadow-2xs">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs font-extrabold text-sky-950">
                  ⚡ Agregar rápido lo que se va realizando en la OT (1 clic — el técnico puede sumar o ajustar valores):
                </span>
                <span className="rounded-lg bg-sky-100 px-2 py-0.5 text-[10px] font-bold text-sky-800">
                  Se refleja de inmediato en la Boleta
                </span>
              </div>
              <div className="flex flex-wrap gap-1.5">
                {SERVICIOS_RAPIDOS_TECNICO.map((srv) => (
                  <button
                    key={srv.codigo}
                    type="button"
                    onClick={() =>
                      agregarItemTrabajo({
                        codigo: srv.codigo,
                        descripcion: srv.label,
                        cantidad: 1,
                        precioUnitario: srv.precio,
                      })
                    }
                    className="inline-flex items-center gap-1.5 rounded-xl border border-sky-200 bg-white px-3 py-1.5 text-xs font-bold text-slate-800 shadow-2xs transition hover:-translate-y-0.5 hover:border-sky-400 hover:bg-sky-50"
                  >
                    <span>{srv.icono}</span>
                    <span>+ {srv.label}</span>
                    <span className="rounded bg-emerald-100 px-1.5 py-0.5 font-mono text-[11px] font-black text-emerald-800">
                      {fmtCLP(srv.precio)}
                    </span>
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* Formulario para agregar servicio desde el Catálogo */}
          {canWork && (
            <div className="rounded-2xl border border-slate-200 bg-slate-50/80 p-4 space-y-3.5 shadow-2xs">
              <div className="flex items-center justify-between">
                <span className="text-xs font-extrabold text-slate-800">
                  🛠️ Agregar otro Servicio del Catálogo o Trabajo Personalizado
                </span>
                <Link to="/app/catalogo" className="text-xs font-bold text-emerald-700 hover:underline">
                  Administrar precios en Catálogo →
                </Link>
              </div>

              {/* Buscador interactivo en tiempo real ARRIBA para filtrar de una vez */}
              <div className="rounded-xl border border-emerald-300/80 bg-white p-2.5 shadow-xs">
                <div className="flex flex-wrap items-center justify-between gap-1 mb-1.5">
                  <label className="text-[11px] font-black uppercase tracking-wider text-emerald-800 flex items-center gap-1.5">
                    <span>🔍</span> Escribir para buscar y filtrar catálogo:
                  </label>
                  {filtroServicio && (
                    <button
                      type="button"
                      onClick={() => setFiltroServicio('')}
                      className="text-[11px] font-bold text-slate-500 hover:text-rose-600 transition flex items-center gap-1"
                    >
                      ✕ Borrar búsqueda ({serviciosFiltrados.length} servicio{serviciosFiltrados.length === 1 ? '' : 's'})
                    </button>
                  )}
                </div>
                <div className="relative">
                  <input
                    type="text"
                    className={`${inputCls} !py-2 !pl-8 !pr-8 !text-xs bg-slate-50/70 focus:bg-white border-slate-300 focus:border-emerald-500 font-medium`}
                    placeholder="Escribe aquí para buscar (ej: mantención, windows, ssd, formato, revisión, gamer, laptop, ram)..."
                    value={filtroServicio}
                    onChange={(e) => setFiltroServicio(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' && serviciosFiltrados.length > 0) {
                        e.preventDefault()
                        seleccionarServicio(serviciosFiltrados[0].codigo)
                      }
                    }}
                  />
                  <span className="absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-400 text-xs">
                    🔍
                  </span>
                  {filtroServicio && (
                    <button
                      type="button"
                      onClick={() => setFiltroServicio('')}
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded-full p-1 text-xs font-bold text-slate-400 hover:bg-slate-200 hover:text-slate-800"
                      title="Limpiar búsqueda"
                    >
                      ✕
                    </button>
                  )}
                </div>

                {/* Si escribió en el buscador, mostrar píldoras de 1 clic para selección ultrarrápida */}
                {filtroServicio.trim() && (
                  <div className="mt-2 pt-2 border-t border-slate-100">
                    {serviciosFiltrados.length > 0 ? (
                      <div className="flex flex-wrap items-center gap-1.5 max-h-32 overflow-y-auto">
                        <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400 mr-1">
                          Coincidencias ({serviciosFiltrados.length}):
                        </span>
                        {serviciosFiltrados.slice(0, 10).map((s) => {
                          const p = ot.empresaId
                            ? s.tarifaEmpresa || (s as any).tarifa_empresa || s.normal
                            : s.tarifaCliente || (s as any).tarifa_cliente || s.normal
                          const estaSel = servicioSel === s.codigo
                          return (
                            <button
                              key={s.codigo}
                              type="button"
                              onClick={() => seleccionarServicio(s.codigo)}
                              className={`rounded-lg px-2.5 py-1 text-xs font-bold transition flex items-center gap-1.5 border shadow-2xs ${
                                estaSel
                                  ? 'bg-emerald-600 text-white border-emerald-600 ring-2 ring-emerald-300'
                                  : 'bg-emerald-50 text-emerald-950 border-emerald-200 hover:bg-emerald-100 hover:border-emerald-300'
                              }`}
                            >
                              <span>{s.nombre}</span>
                              <span
                                className={`font-mono text-[11px] px-1 rounded ${
                                  estaSel ? 'bg-white/20' : 'bg-emerald-200/60'
                                }`}
                              >
                                {fmtCLP(p)}
                              </span>
                            </button>
                          )
                        })}
                      </div>
                    ) : (
                      <div className="text-[11px] text-amber-800 bg-amber-50 rounded-lg p-2 border border-amber-200 flex flex-wrap items-center justify-between gap-1">
                        <span>
                          ⚠️ No se encontraron servicios con "<strong>{filtroServicio}</strong>".
                        </span>
                        <span className="text-[10px] text-amber-700">
                          Puedes escribir la descripción y precio abajo directamente como ítem libre.
                        </span>
                      </div>
                    )}
                  </div>
                )}
              </div>

              <div className="grid gap-2 sm:grid-cols-12 items-end">
                <div className="sm:col-span-5">
                  <label className="text-[11px] font-bold text-slate-600 block mb-1">
                    Seleccionar del Catálogo de Servicios {filtroServicio ? `(${serviciosFiltrados.length} encontrados)` : ''}
                  </label>
                  <select
                    className={inputCls}
                    value={servicioSel}
                    onChange={(e) => seleccionarServicio(e.target.value)}
                  >
                    <option value="">
                      {serviciosFiltrados.length === 0
                        ? '-- Sin servicios que coincidan con la búsqueda --'
                        : filtroServicio.trim()
                        ? `-- Elige entre los ${serviciosFiltrados.length} servicios filtrados --`
                        : `-- Elige un servicio del catálogo (${db.servicios?.length || 0} disponibles) --`}
                    </option>
                    {serviciosFiltrados.map((s) => {
                      const p = ot.empresaId
                        ? s.tarifaEmpresa || (s as any).tarifa_empresa || s.normal
                        : s.tarifaCliente || (s as any).tarifa_cliente || s.normal
                      return (
                        <option key={s.id || s.codigo} value={s.codigo}>
                          {s.nombre} · {fmtCLP(p)} ({ot.empresaId ? 'Tarifa Empresa' : 'Tarifa Particular'})
                        </option>
                      )
                    })}
                  </select>
                </div>

                <div className="sm:col-span-3">
                  <label className="text-[11px] font-bold text-slate-600 block mb-1">
                    Tipo de Trabajo
                  </label>
                  <select
                    className={inputCls}
                    value={customTipo}
                    onChange={(e) => setCustomTipo(e.target.value as 'SERVICIO' | 'REPUESTO')}
                  >
                    <option value="SERVICIO">🛠️ Servicio (70% Téc / 30% PCG)</option>
                    <option value="REPUESTO">📦 Repuesto (30% Util / 70% PCG)</option>
                  </select>
                </div>

                <div className="sm:col-span-2">
                  <label className="text-[11px] font-bold text-slate-600 block mb-1">Cantidad</label>
                  <input
                    type="number"
                    min={1}
                    className={inputCls}
                    value={customCant}
                    onChange={(e) => setCustomCant(Math.max(1, Number(e.target.value) || 1))}
                  />
                </div>

                <div className="sm:col-span-2">
                  <label className="text-[11px] font-bold text-slate-600 block mb-1">Precio Unit. ($)</label>
                  <input
                    type="number"
                    min={0}
                    className={inputCls}
                    value={customPrecio}
                    onChange={(e) => setCustomPrecio(Number(e.target.value) || 0)}
                  />
                </div>
              </div>

              <div className="grid gap-2 sm:grid-cols-12 items-end">
                <div className={customTipo === 'REPUESTO' ? 'sm:col-span-7' : 'sm:col-span-10'}>
                  <label className="text-[11px] font-bold text-slate-600 block mb-1">
                    Descripción del trabajo o repuesto realizado (editable):
                  </label>
                  <input
                    type="text"
                    className={inputCls}
                    placeholder="Ej: Mantención Estándar, Formateo Windows 11, Disco SSD Kingston 480GB, etc."
                    value={customDesc}
                    onChange={(e) => setCustomDesc(e.target.value)}
                  />
                </div>

                {customTipo === 'REPUESTO' && (
                  <div className="sm:col-span-3">
                    <label className="text-[11px] font-bold text-slate-600 block mb-1">
                      Costo Compra Unit. ($)
                    </label>
                    <input
                      type="number"
                      min={0}
                      className={inputCls}
                      placeholder="Ej: 18000"
                      value={customCosto || ''}
                      onChange={(e) => setCustomCosto(Number(e.target.value) || 0)}
                    />
                  </div>
                )}

                <div className="sm:col-span-2">
                  <Btn
                    className="w-full"
                    variant="primary"
                    disabled={!customDesc.trim()}
                    onClick={() => {
                      agregarItemTrabajo({
                        codigo: servicioSel || undefined,
                        descripcion: customDesc.trim(),
                        cantidad: customCant,
                        precioUnitario: customPrecio,
                        costoUnitario: customTipo === 'REPUESTO' ? customCosto : undefined,
                        tipoItem: customTipo,
                      })
                      setServicioSel('')
                      setCustomDesc('')
                      setCustomPrecio(0)
                      setCustomCant(1)
                      setCustomCosto(0)
                    }}
                  >
                    + Agregar
                  </Btn>
                </div>
              </div>
            </div>
          )}

          {/* Tabla Editable de Trabajos Realizados */}
          <div className="rounded-2xl border border-slate-200 bg-white overflow-hidden shadow-2xs">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 bg-slate-900 px-4 py-2.5 text-xs font-extrabold text-white">
              <span>📋 {canWork ? 'Detalle de Trabajos y Repuestos en esta OT (Editable por Técnico)' : 'Detalle de Trabajos y Servicios Presupuestados'}</span>
              <div className="flex items-center gap-2">
                {canManage && (
                  <button
                    type="button"
                    onClick={() => setCorregirGamerOpen(true)}
                    className="inline-flex items-center gap-1 rounded-lg bg-amber-500/25 px-2.5 py-1 text-[11px] font-bold text-amber-200 ring-1 ring-amber-400/40 hover:bg-amber-500/35 transition"
                    title="Ajustar servicio técnico si el equipo es Gamer o Corporativo y enviar cotización altiro"
                  >
                    <span>🎮</span> Corregir a Gamer / Re-cotizar
                  </button>
                )}
                <span className="rounded bg-white/15 px-2 py-0.5 font-mono text-[11px]">
                  {itemsAMostrar.length} ítem(s) · Total {fmtCLP(totalActualOT)}
                </span>
              </div>
            </div>

            {itemsAMostrar.length === 0 ? (
              <div className="p-6 text-center text-xs text-slate-500">
                No hay servicios ni trabajos agregados a esta OT aún.
                <br />
                Usa los botones rápidos de arriba (Revisión $7.990, Respaldo $11.990, Windows + Office $29.990, Mantención) o el catálogo para ir armando la boleta.
              </div>
            ) : (
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-50 text-[11px] font-extrabold uppercase text-slate-500 border-b border-slate-100">
                  <tr>
                    <th className="p-3">Trabajo / Servicio Realizado</th>
                    <th className="p-3 text-center w-20">Cant.</th>
                    <th className="p-3 text-right w-32">Precio Unit. ($)</th>
                    <th className="p-3 text-right w-28">Subtotal</th>
                    {canWork && <th className="p-3 text-center w-12">✕</th>}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 font-medium text-slate-700">
                  {itemsAMostrar.map((it, idx) => {
                    const actualizarItem = (patch: Partial<ItemOT>) => {
                      mutate((d) => {
                        const targetOt = d.ots.find((x) => x.id === ot.id)
                        if (!targetOt) return
                        if (!targetOt.serviciosRealizados || targetOt.serviciosRealizados.length === 0) {
                          targetOt.serviciosRealizados = [...itemsAMostrar]
                        }
                        if (!targetOt.serviciosRealizados[idx]) return
                        const cur = targetOt.serviciosRealizados[idx]
                        Object.assign(cur, patch)
                        cur.subtotal = (cur.cantidad || 1) * (cur.precioUnitario || 0)
                        cur.total = cur.subtotal
                        const tot = targetOt.serviciosRealizados.reduce(
                          (a, b) => a + (b.subtotal ?? b.precioUnitario * b.cantidad),
                          0,
                        )
                        targetOt.total = tot
                        targetOt.costoTotal = tot
                      })
                    }
                    return (
                      <tr key={it.id || idx} className="hover:bg-slate-50/60 transition">
                        <td className="p-2.5">
                          {canWork ? (
                            <div className="space-y-1">
                              <input
                                className={`${inputCls} !py-1 text-xs font-bold text-slate-900`}
                                value={it.descripcion}
                                onChange={(e) => actualizarItem({ descripcion: e.target.value })}
                              />
                              <div className="flex flex-wrap items-center gap-1.5 text-[10px]">
                                <button
                                  type="button"
                                  onClick={() =>
                                    actualizarItem({
                                      tipoItem: it.tipoItem === 'REPUESTO' ? 'SERVICIO' : 'REPUESTO',
                                    })
                                  }
                                  className={`rounded px-1.5 py-0.5 font-bold transition ${
                                    it.tipoItem === 'REPUESTO'
                                      ? 'bg-amber-100 text-amber-900 border border-amber-300'
                                      : 'bg-emerald-100 text-emerald-900 border border-emerald-300'
                                  }`}
                                  title="Haz clic para alternar entre Mano de Obra o Repuesto"
                                >
                                  {it.tipoItem === 'REPUESTO' ? '📦 Repuesto (30% util.)' : '🛠️ Servicio (70% mano obra)'}
                                </button>
                                {it.tipoItem === 'REPUESTO' && (
                                  <span className="flex items-center gap-1 text-slate-600">
                                    <span>Costo unit: $</span>
                                    <input
                                      type="number"
                                      className={`${inputCls} !w-20 !py-0.2 !px-1 text-[11px]`}
                                      placeholder="0"
                                      value={it.costoUnitario || ''}
                                      onChange={(e) =>
                                        actualizarItem({ costoUnitario: Number(e.target.value) || 0 })
                                      }
                                    />
                                  </span>
                                )}
                              </div>
                            </div>
                          ) : (
                            <div>
                              <div className="font-bold text-slate-900">{it.descripcion}</div>
                              <span
                                className={`inline-block mt-0.5 rounded px-1.5 py-0.2 text-[10px] font-bold ${
                                  it.tipoItem === 'REPUESTO'
                                    ? 'bg-amber-100 text-amber-900'
                                    : 'bg-emerald-100 text-emerald-900'
                                }`}
                              >
                                {it.tipoItem === 'REPUESTO' ? '📦 Repuesto' : '🛠️ Mano de Obra'}
                              </span>
                            </div>
                          )}
                          {it.servicioCodigo && (
                            <span className="mt-0.5 inline-block font-mono text-[10px] text-slate-400">
                              Código: {it.servicioCodigo}
                            </span>
                          )}
                        </td>
                        <td className="p-2.5 text-center">
                          {canWork ? (
                            <input
                              type="number"
                              min={1}
                              className={`${inputCls} !py-1 text-center text-xs font-bold`}
                              value={it.cantidad}
                              onChange={(e) =>
                                actualizarItem({ cantidad: Math.max(1, Number(e.target.value) || 1) })
                              }
                            />
                          ) : (
                            <span className="font-bold">{it.cantidad}</span>
                          )}
                        </td>
                        <td className="p-2.5 text-right">
                          {canWork ? (
                            <input
                              type="number"
                              min={0}
                              className={`${inputCls} !py-1 text-right font-mono text-xs font-bold`}
                              value={getItemPrice(it)}
                              onChange={(e) =>
                                actualizarItem({ precioUnitario: Math.max(0, Number(e.target.value) || 0) })
                              }
                            />
                          ) : (
                            <span className="font-mono">{fmtCLP(getItemPrice(it))}</span>
                          )}
                        </td>
                        <td className="p-2.5 text-right font-mono font-extrabold text-slate-900">
                          {fmtCLP(getItemSubtotal(it))}
                        </td>
                        {canWork && (
                          <td className="p-2.5 text-center">
                            <button
                              type="button"
                              onClick={() => {
                                mutate((d) => {
                                  const targetOt = d.ots.find((x) => x.id === ot.id)
                                  if (!targetOt) return
                                  const base = (targetOt.serviciosRealizados && targetOt.serviciosRealizados.length > 0)
                                    ? targetOt.serviciosRealizados
                                    : itemsAMostrar
                                  const list = base.filter((_, i) => i !== idx)
                                  targetOt.serviciosRealizados = list
                                  const tot = list.reduce(
                                    (a, b) => a + (b.subtotal ?? b.precioUnitario * b.cantidad),
                                    0,
                                  )
                                  targetOt.total = tot
                                  targetOt.costoTotal = tot
                                })
                              }}
                              className="rounded p-1 text-slate-400 hover:bg-rose-50 hover:text-rose-600 transition"
                              title="Eliminar trabajo"
                            >
                              ✕
                            </button>
                          </td>
                        )}
                      </tr>
                    )
                  })}
                </tbody>
                <tfoot className="border-t-2 border-slate-200 bg-slate-50 font-black text-slate-900">
                  <tr>
                    <td colSpan={3} className="p-3 text-right text-xs uppercase tracking-wider">
                      Total Boleta / OT (IVA incl.):
                    </td>
                    <td className="p-3 text-right text-sm text-emerald-700 font-mono">
                      {fmtCLP(totalActualOT)}
                    </td>
                    {canWork && <td />}
                  </tr>
                </tfoot>
              </table>
            )}

            {/* Resumen de Liquidación y Comisiones de la OT (70/30 Servicios · 30/70 Utilidad Repuestos) - SOLO ADMINISTRACIÓN / FINANZAS */}
            {canManage && itemsAMostrar.length > 0 && (
              <div className="border-t border-slate-200 bg-slate-900 p-4 text-white">
                <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
                  <div className="flex items-center gap-2">
                    <span className="text-lg">💼</span>
                    <div>
                      <div className="text-xs font-black uppercase tracking-wider text-emerald-400">
                        Liquidación Estimada de esta OT (70/30 Servicios · 30/70 Utilidad Repuestos)
                      </div>
                      <div className="text-[11px] text-slate-300">
                        {desgloseComision.numTecnicos === 2
                          ? '🤝 OT con 2 técnicos asignados: El 70% de servicios y 30% de utilidad se divide 50/50 entre ambos'
                          : '👨‍🔧 1 técnico asignado: Se queda con el 70% de servicios y 30% de utilidad de repuestos'}
                      </div>
                    </div>
                  </div>
                  <div className="text-right">
                    <div className="text-[10px] uppercase font-bold text-slate-400">Total a Repartir Técnicos</div>
                    <div className="text-sm font-black text-emerald-400 font-mono">
                      {fmtCLP(desgloseComision.totalComision)}
                    </div>
                  </div>
                </div>

                <div className="grid gap-2.5 sm:grid-cols-3 text-xs">
                  {/* Técnico Líder */}
                  <div className="rounded-xl bg-slate-800/90 border border-slate-700 p-3">
                    <div className="text-[10px] uppercase font-bold text-slate-400">
                      👨‍🔧 Técnico Líder {desgloseComision.numTecnicos === 2 ? '(50%)' : '(100%)'}
                    </div>
                    <div className="font-extrabold text-white text-sm mt-0.5 truncate">
                      {tecLider?.nombre ?? 'Sin asignar'}
                    </div>
                    <div className="mt-1 font-mono text-emerald-400 font-black text-base">
                      {fmtCLP(desgloseComision.comisionLider)}
                    </div>
                    <div className="text-[10px] text-slate-400 mt-0.5">
                      {desgloseComision.numTecnicos === 2
                        ? `(35% servicios + 15% util. repuestos)`
                        : `(70% servicios + 30% util. repuestos)`}
                    </div>
                  </div>

                  {/* Técnico Colaborador si existe */}
                  {desgloseComision.numTecnicos === 2 ? (
                    <div className="rounded-xl bg-slate-800/90 border border-slate-700 p-3">
                      <div className="text-[10px] uppercase font-bold text-slate-400">
                        🤝 2do Técnico Apoyo (50%)
                      </div>
                      <div className="font-extrabold text-white text-sm mt-0.5 truncate">
                        {tecColab?.nombre ?? 'Colaborador'}
                      </div>
                      <div className="mt-1 font-mono text-emerald-400 font-black text-base">
                        {fmtCLP(desgloseComision.comisionColab)}
                      </div>
                      <div className="text-[10px] text-slate-400 mt-0.5">
                        (35% servicios + 15% util. repuestos)
                      </div>
                    </div>
                  ) : (
                    <div className="rounded-xl bg-slate-800/40 border border-dashed border-slate-700 p-3 flex flex-col justify-center text-slate-400">
                      <div className="text-[11px] font-semibold">🤝 Sin 2do técnico de apoyo</div>
                      <div className="text-[10px] text-slate-500 mt-0.5">
                        Puedes asignar un colaborador arriba para dividir la comisión en partes iguales.
                      </div>
                    </div>
                  )}

                  {/* Retención Empresa PCG */}
                  <div className="rounded-xl bg-indigo-950/70 border border-indigo-700/60 p-3">
                    <div className="text-[10px] uppercase font-bold text-indigo-300">
                      🏢 Retención Empresa PCG SPA
                    </div>
                    <div className="font-extrabold text-indigo-100 text-sm mt-0.5">
                      Margen PCG Total
                    </div>
                    <div className="mt-1 font-mono text-indigo-200 font-black text-base">
                      {fmtCLP(desgloseComision.retencionPCG)}
                    </div>
                    <div className="text-[10px] text-indigo-300/80 mt-0.5">
                      (30% servicios + 70% utilidad + costos)
                    </div>
                  </div>
                </div>
              </div>
            )}
          </div>

          {/* Vista previa de Boleta Electrónica + Envío de Correo al Cliente */}
          {canWork && (
            <div className="rounded-2xl border-2 border-indigo-200 bg-gradient-to-br from-indigo-50/70 via-white to-sky-50/60 p-4 space-y-3.5 shadow-2xs">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <div className="text-xs font-black uppercase tracking-wider text-indigo-900">
                    🧾 Boleta Electrónica y Despacho por Correo al Cliente ({folioPreview})
                  </div>
                  <div className="text-[11px] text-slate-600">
                    Cliente: <strong>{empresa?.razonSocial ?? cliente?.nombre ?? 'Particular'}</strong> · RUT:{' '}
                    <span className="font-mono">{empresa?.rut ?? cliente?.rut ?? '—'}</span> · Al terminar la OT se enviará automáticamente este detalle.
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  {ot.registradoEnFinanzas && (
                    <span className="rounded-lg bg-emerald-100 px-2 py-0.5 text-[11px] font-black text-emerald-800 border border-emerald-300">
                      ✓ Cobro Aceptado en Finanzas
                    </span>
                  )}
                  <Badge tone={ot.estado === 'ENTREGADO' ? 'green' : 'amber'}>
                    {ot.estado === 'ENTREGADO' ? '✓ OT Terminada' : 'En proceso · Lista para cerrar cuando finalices'}
                  </Badge>
                </div>
              </div>

              {/* ALERTA DESTACADA DE COBRO ACEPTADO / BOLETA ENVIADA */}
              {alertaCobro && (
                <div className="relative overflow-hidden rounded-2xl border-2 border-emerald-400 bg-gradient-to-br from-emerald-600 via-teal-700 to-emerald-800 p-4 text-white shadow-xl animate-in zoom-in-95 duration-200">
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex items-center gap-3">
                      <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-white/20 text-2xl shadow-inner">
                        🎉
                      </span>
                      <div>
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="text-sm font-black uppercase tracking-wide text-white">
                            {alertaCobro.titulo}
                          </span>
                          <span className="rounded-full bg-emerald-400/30 px-2 py-0.5 text-[10px] font-black uppercase tracking-wider text-emerald-100 border border-emerald-300/40">
                            ✓ CONFIRMADO {alertaCobro.hora}
                          </span>
                        </div>
                        <p className="mt-1 text-xs text-emerald-100 leading-relaxed max-w-xl">
                          {alertaCobro.subtitulo}
                        </p>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => setAlertaCobro(null)}
                      className="rounded-lg bg-white/10 p-1.5 text-xs text-white/80 hover:bg-white/20 hover:text-white transition"
                      title="Cerrar aviso"
                    >
                      ✕
                    </button>
                  </div>

                  <div className="mt-3.5 grid gap-2.5 sm:grid-cols-3">
                    <div className="rounded-xl bg-black/25 backdrop-blur-xs p-3 border border-white/15">
                      <div className="text-[10px] font-bold uppercase tracking-wider text-emerald-200">
                        💰 Cobro Aceptado
                      </div>
                      <div className="mt-0.5 text-lg font-black text-white font-mono">
                        {fmtCLP(alertaCobro.total)}
                      </div>
                      <div className="text-[10px] text-emerald-100 mt-0.5">
                        {alertaCobro.enviadoFinanzas ? '✓ Registrado en Finanzas (Caja)' : 'Por cobrar'}
                      </div>
                    </div>

                    <div className="rounded-xl bg-black/25 backdrop-blur-xs p-3 border border-white/15">
                      <div className="text-[10px] font-bold uppercase tracking-wider text-emerald-200">
                        🧾 Documento Tributario
                      </div>
                      <div className="mt-0.5 text-lg font-black text-white font-mono">
                        {alertaCobro.folio}
                      </div>
                      <div className="text-[10px] text-emerald-100 truncate mt-0.5">
                        {alertaCobro.cliente}
                      </div>
                    </div>

                    <div className="rounded-xl bg-black/25 backdrop-blur-xs p-3 border border-white/15">
                      <div className="text-[10px] font-bold uppercase tracking-wider text-emerald-200">
                        📧 Correo Despachado
                      </div>
                      <div className="mt-0.5 text-xs font-black text-white truncate font-mono">
                        {alertaCobro.correo}
                      </div>
                      <div className="text-[10px] text-emerald-100 mt-0.5">
                        Auditoría en /app/correos
                      </div>
                    </div>
                  </div>

                  <div className="mt-3.5 flex flex-wrap items-center justify-between gap-2 pt-2.5 border-t border-white/15 text-xs">
                    <div className="flex items-center gap-2">
                      <span className="inline-block h-2 w-2 rounded-full bg-emerald-300 animate-ping" />
                      <span className="text-[11px] font-semibold text-emerald-100">
                        Cobro aceptado y sincronizado en tiempo real en la base de datos
                      </span>
                    </div>
                    <div className="flex gap-2">
                      <Link
                        to="/app/finanzas"
                        className="inline-flex items-center gap-1 rounded-lg bg-white px-3 py-1.5 text-xs font-black text-emerald-950 shadow hover:bg-emerald-50 transition"
                      >
                        <span>📊 Ver en Finanzas →</span>
                      </Link>
                      <Link
                        to="/app/correos"
                        className="inline-flex items-center gap-1 rounded-lg bg-white/20 px-3 py-1.5 text-xs font-bold text-white hover:bg-white/30 transition"
                      >
                        <span>📫 Ver en Correos →</span>
                      </Link>
                    </div>
                  </div>
                </div>
              )}

              <div className="grid gap-3 sm:grid-cols-12 items-end">
                <div className="sm:col-span-5">
                  <label className="mb-1 block text-[11px] font-bold text-slate-700">
                    📧 Correo del Cliente (destinatario de la boleta):
                  </label>
                  <input
                    type="email"
                    className={inputCls}
                    placeholder="cliente@correo.cl"
                    value={emailBoleta}
                    onChange={(e) => setEmailBoleta(e.target.value)}
                  />
                </div>
                <div className="sm:col-span-7 flex flex-wrap justify-end gap-2">
                  <button
                    type="button"
                    onClick={handleEnviarBoletaDirecto}
                    className={`inline-flex items-center gap-1.5 rounded-xl px-4 py-2.5 text-xs font-extrabold text-white shadow-sm transition transform active:scale-95 ${
                      botonAnimado === 'boleta'
                        ? 'bg-emerald-600 ring-4 ring-emerald-300 scale-105'
                        : 'bg-gradient-to-r from-sky-600 to-indigo-600 hover:from-sky-500 hover:to-indigo-500'
                    }`}
                  >
                    {botonAnimado === 'boleta' ? '✓ ¡Boleta Despachada!' : '📧 Enviar / Reenviar Boleta por Correo'}
                  </button>
                  <button
                    type="button"
                    onClick={() => handleTerminarYEnviarBoleta(true)}
                    className={`inline-flex items-center gap-1.5 rounded-xl px-4 py-2.5 text-xs font-black text-white shadow-md transition transform active:scale-95 ${
                      botonAnimado === 'cobro'
                        ? 'bg-emerald-500 ring-4 ring-emerald-300 scale-105 animate-pulse'
                        : ot.registradoEnFinanzas
                        ? 'bg-gradient-to-r from-emerald-600 to-teal-700 hover:from-emerald-500 hover:to-teal-600'
                        : 'bg-gradient-to-r from-emerald-600 via-teal-600 to-emerald-700 hover:from-emerald-500 hover:to-teal-500'
                    }`}
                  >
                    {botonAnimado === 'cobro'
                      ? '✓ ¡Cobro Aceptado y Registrado!'
                      : ot.registradoEnFinanzas
                      ? `✅ Cobro Aceptado (${fmtCLP(totalActualOT)}) · Reenviar`
                      : '✅ Terminar OT + Enviar Boleta + Cobrar'}
                  </button>
                </div>
              </div>
            </div>
          )}
        </div>
      )}

      {tab === 'calendario' && (() => {
        const clienteOt = db.usuarios.find((u) => u.id === ot.usuarioId)
        const esEmpresaOt = Boolean(ot.empresaId || clienteOt?.empresaId || clienteOt?.rol === 'CLIENTE_EMPRESA')
        const esMasDeUnEquipoOt = (ot.equipoIds?.length ?? 1) >= 2
        const permiteRangoDiasOt = esEmpresaOt || esMasDeUnEquipoOt

        return (
          <div className="mt-4">
            <OTSchedulerCalendar
              value={{ inicio: ot.inicio, fin: ot.fin, tecnicoId: ot.tecnicoId }}
              excludeOtId={ot.id}
              singleDayOnly={!permiteRangoDiasOt}
              onChange={(next) => {
                if (!canManage) return
                mutate((d) => {
                  const target = d.ots.find((x) => x.id === ot.id)!
                  target.inicio = next.inicio
                  target.fin = next.fin
                  target.tecnicoId = next.tecnicoId
                })
              }}
            />
          </div>
        )
      })()}

      {tab === 'pago' && (
        <div className="mt-4 space-y-4">
          <div className="rounded-xl border border-slate-200 bg-slate-50 p-4 text-sm">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <div className="text-xs text-slate-500">Estado de pago actual</div>
                <div className="mt-0.5 flex items-center gap-2">
                  <Badge tone={pagoTone[ot.estadoPago]}>{ot.estadoPago}</Badge>
                  <span className="font-semibold">{ot.total ? fmtCLP(ot.total) : 'Monto por definir'}</span>
                </div>
                {ot.comprobanteNombre && (
                  <div className="mt-1 text-xs text-emerald-700">📎 Comprobante adjunto: <b>{ot.comprobanteNombre}</b></div>
                )}
              </div>
              {canManage && (
                <div className="flex gap-2">
                  <Btn
                    size="sm"
                    onClick={() => mutate((d) => { d.ots.find((o) => o.id === ot.id)!.estadoPago = 'PAGADO' })}
                  >
                    ✓ Aprobar pago
                  </Btn>
                  <Btn
                    size="sm"
                    variant="secondary"
                    onClick={() => mutate((d) => { d.ots.find((o) => o.id === ot.id)!.estadoPago = 'PENDIENTE' })}
                  >
                    Marcar pendiente
                  </Btn>
                </div>
              )}
            </div>
          </div>

          <div className="grid gap-3 rounded-xl border border-slate-200 p-4 sm:grid-cols-2">
            <div className="sm:col-span-2 flex items-center justify-between">
              <span className="text-sm font-semibold">Facturación y respaldo digital</span>
              <Badge tone={ot.numeroFactura ? 'green' : 'slate'}>
                {ot.numeroFactura ? `Factura N° ${ot.numeroFactura}` : 'Sin factura emitida'}
              </Badge>
            </div>
            <Field label="N° de Factura emitida">
              <input
                className={inputCls}
                disabled={!canManage}
                value={ot.numeroFactura ?? ''}
                placeholder="Ej: FAC-000412"
                onChange={(e) => mutate((d) => { d.ots.find((o) => o.id === ot.id)!.numeroFactura = e.target.value })}
              />
            </Field>
            <Field label="Archivo de factura digitalizada">
              <input
                type="file"
                disabled={!canManage}
                className="block w-full text-xs text-slate-600 file:mr-2 file:rounded-lg file:border-0 file:bg-emerald-50 file:px-3 file:py-1.5 file:text-xs file:font-semibold file:text-emerald-700"
                onChange={(e) => {
                  const f = e.target.files?.[0]
                  if (f) mutate((d) => { d.ots.find((o) => o.id === ot.id)!.facturaNombre = f.name })
                }}
              />
              {ot.facturaNombre && <span className="mt-1 block text-xs text-emerald-700">📄 {ot.facturaNombre}</span>}
            </Field>
          </div>
        </div>
      )}

      {tab === 'historial' && (
        <ol className="mt-4 space-y-3 border-l border-slate-200 pl-5">
          {(ot.historial ?? []).map((h, i) => (
            <li key={i} className="relative">
              <span className="absolute -left-[26px] top-1.5 h-2.5 w-2.5 rounded-full bg-pcg-green" />
              <Badge tone={otTone[h.estado]}>{ESTADO_OT_LABEL[h.estado]}</Badge>
              <span className="ml-2 text-xs text-slate-500">{fmtFechaHora(h.fecha)}</span>
              <div className="text-sm text-slate-600">{h.nota}</div>
            </li>
          ))}
        </ol>
      )}

      {tab === 'comentarios' && (
        <div className="mt-3">
          <ul className="space-y-2">
            {(!ot.comentarios || ot.comentarios.length === 0) && <li className="text-sm text-slate-400">Sin comentarios todavía.</li>}
            {(ot.comentarios ?? []).map((c, i) => (
              <li key={i} className="rounded-lg bg-slate-50 p-3 text-sm">
                <div className="text-xs text-slate-500"><b>{db.usuarios.find((u) => u.id === c.usuarioId)?.nombre}</b> · {fmtFechaHora(c.fecha)}</div>
                {c.texto}
              </li>
            ))}
          </ul>
          <form
            className="mt-3 flex gap-2"
            onSubmit={(e) => {
              e.preventDefault()
              if (!comentario.trim()) return
              mutate((d) => {
                const targetOt = d.ots.find((o) => o.id === ot.id)
                if (!targetOt) return
                if (!targetOt.comentarios) targetOt.comentarios = []
                targetOt.comentarios.push({ usuarioId: user.id, texto: comentario.trim(), fecha: new Date().toISOString() })
              })
              setComentario('')
            }}
          >
            <input className={inputCls} placeholder="Escribe un comentario…" value={comentario} onChange={(e) => setComentario(e.target.value)} />
            <Btn type="submit">Enviar</Btn>
          </form>
        </div>
      )}

      {intervOpen && <IntervencionModal otId={ot.id} onClose={() => setIntervOpen(false)} />}
      {alertaCobro && <ModalAlertaCobroAceptado alerta={alertaCobro} onClose={() => setAlertaCobro(null)} />}
      {corregirGamerOpen && <ModalCorregirServicioGamer ot={ot} onClose={() => setCorregirGamerOpen(false)} />}
    </Modal>
  )
}

function ModalAlertaCobroAceptado({
  alerta,
  onClose,
}: {
  alerta: {
    tipo: 'cobro_completo' | 'solo_boleta'
    titulo: string
    subtitulo: string
    folio: string
    total: number
    cliente: string
    rut: string
    correo: string
    enviadoFinanzas: boolean
    hora: string
  }
  onClose: () => void
}) {
  useEffect(() => {
    const h = (e: KeyboardEvent) => e.key === 'Escape' && onClose()
    window.addEventListener('keydown', h)
    return () => window.removeEventListener('keydown', h)
  }, [onClose])

  return createPortal(
    <div
      className="fixed inset-0 z-[99999] flex items-start justify-center overflow-y-auto bg-slate-950/80 px-2.5 pt-4 pb-8 backdrop-blur-md animate-in fade-in duration-200 sm:px-4 sm:pt-8"
      style={{ position: 'fixed', top: 0, left: 0, right: 0, bottom: 0, zIndex: 99999 }}
      onClick={onClose}
    >
      <div
        className="relative w-full max-w-lg overflow-hidden rounded-3xl bg-white shadow-2xl border-4 border-emerald-400 animate-in zoom-in-95 duration-200"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Cabecera visual con gradiente esmeralda */}
        <div className="bg-gradient-to-r from-emerald-600 via-teal-600 to-emerald-700 p-6 text-white text-center relative">
          <button
            onClick={onClose}
            className="absolute top-4 right-4 rounded-full bg-white/20 p-1.5 text-white hover:bg-white/30 transition text-sm"
            title="Cerrar"
          >
            ✕
          </button>

          <div className="mx-auto mb-3 flex h-16 w-16 items-center justify-center rounded-2xl bg-white/25 shadow-inner ring-4 ring-white/30">
            <span className="text-3xl">✅</span>
          </div>

          <span className="inline-block rounded-full bg-white/25 px-3 py-1 text-xs font-black uppercase tracking-wider text-emerald-100 mb-2">
            OPERACIÓN CONFIRMADA · {alerta.hora}
          </span>

          <h3 className="text-xl font-black text-white leading-tight">
            {alerta.titulo}
          </h3>
          <p className="mt-1 text-xs text-emerald-100 max-w-md mx-auto">
            {alerta.subtitulo}
          </p>
        </div>

        {/* Cuerpo de la alerta con los datos del cobro */}
        <div className="p-6 space-y-4">
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="rounded-2xl border border-emerald-200 bg-emerald-50/70 p-3.5">
              <span className="text-[11px] font-black uppercase tracking-wider text-emerald-800">
                💰 Cobro Aceptado & Finanzas
              </span>
              <div className="mt-1 text-2xl font-black text-emerald-950 font-mono">
                {fmtCLP(alerta.total)}
              </div>
              <span className="text-xs text-emerald-700 font-bold">
                {alerta.enviadoFinanzas ? '✓ En Libro de Caja' : 'Cobro registrado'}
              </span>
            </div>

            <div className="rounded-2xl border border-sky-200 bg-sky-50/70 p-3.5">
              <span className="text-[11px] font-black uppercase tracking-wider text-sky-800">
                🧾 Folio Oficial Emitido
              </span>
              <div className="mt-1 text-2xl font-black text-sky-950 font-mono">
                {alerta.folio}
              </div>
              <span className="text-xs text-sky-700 font-bold truncate block">
                {alerta.cliente}
              </span>
            </div>
          </div>

          <div className="rounded-2xl border border-slate-200 bg-slate-50 p-3.5 text-xs text-slate-700 space-y-1.5">
            <div className="flex items-center justify-between">
              <span className="font-bold text-slate-500">Destinatario Boleta:</span>
              <span className="font-mono font-black text-slate-900">{alerta.correo}</span>
            </div>
            <div className="flex items-center justify-between">
              <span className="font-bold text-slate-500">RUT / Identificación:</span>
              <span className="font-mono font-bold text-slate-800">{alerta.rut}</span>
            </div>
            <div className="flex items-center justify-between">
              <span className="font-bold text-slate-500">Estado Orden de Trabajo:</span>
              <span className="font-black text-emerald-700">✓ TERMINADA / PAGADA</span>
            </div>
          </div>

          {/* Botones de acción del popup */}
          <div className="flex flex-col sm:flex-row gap-2 pt-2">
            <button
              onClick={onClose}
              className="flex-1 rounded-xl bg-gradient-to-r from-emerald-600 to-teal-600 py-3 text-center text-xs font-black text-white shadow hover:from-emerald-500 hover:to-teal-500 transition"
            >
              ✓ Entendido / Aceptar
            </button>
            <Link
              to="/app/finanzas"
              onClick={onClose}
              className="rounded-xl border border-slate-300 bg-white py-3 px-4 text-center text-xs font-bold text-slate-800 hover:bg-slate-50 transition"
            >
              📊 Ver en Finanzas
            </Link>
            <Link
              to="/app/correos"
              onClick={onClose}
              className="rounded-xl border border-slate-300 bg-white py-3 px-4 text-center text-xs font-bold text-slate-800 hover:bg-slate-50 transition"
            >
              📫 Ver en Correos
            </Link>
          </div>
        </div>
      </div>
    </div>,
    document.body,
  )
}

function IntervencionModal({ otId, onClose }: { otId: number; onClose: () => void }) {
  const { db, user, mutate } = useStore()
  const ot = db.ots.find((o) => o.id === otId)
  const [equipoId, setEquipoId] = useState<number>(ot?.equipoIds?.[0] ?? 0)
  const [tipo, setTipo] = useState<Intervencion['tipo']>('PREVENTIVO')
  const [titulo, setTitulo] = useState('Mantención preventiva de hardware')
  const [detalle, setDetalle] = useState('')
  const [antes, setAntes] = useState('')
  const [despues, setDespues] = useState('')
  const [insumos, setInsumos] = useState('Pasta térmica premium certificada')
  const [visible, setVisible] = useState(true)
  const [check, setCheck] = useState<string[]>(CHECKLIST_MANT.slice(0, 4))

  if (!ot) return null

  return (
    <Modal open onClose={onClose} title="Registrar intervención (hoja de vida)" wide>
      <form
        className="grid gap-3 sm:grid-cols-2"
        onSubmit={(e) => {
          e.preventDefault()
          mutate((d) =>
            registrarIntervencion(d, {
              equipoId, otId, tecnicoId: user!.id, tipo, titulo, detalle, checklist: check, insumos,
              tempAntes: antes ? Number(antes) : undefined, tempDespues: despues ? Number(despues) : undefined,
              garantiaDias: d.config.condGarantiaDias, visibleCliente: visible,
            }),
          )
          onClose()
        }}
      >
        <Field label="Equipo">
          <select className={inputCls} value={equipoId} onChange={(e) => setEquipoId(Number(e.target.value))}>
            {(ot.equipoIds ?? []).map((id) => {
              const e = db.equipos.find((x) => x.id === id)
              if (!e) return null
              return (
                <option key={id} value={id}>
                  {e.codigo} · {e.marca} {e.modelo}
                </option>
              )
            })}
          </select>
        </Field>
        <Field label="Tipo">
          <select className={inputCls} value={tipo} onChange={(e) => setTipo(e.target.value as Intervencion['tipo'])}>
            {['PREVENTIVO', 'CORRECTIVO', 'UPGRADE', 'SOFTWARE', 'REPARACION_ELECTRONICA'].map((t) => <option key={t}>{t}</option>)}
          </select>
        </Field>
        <div className="sm:col-span-2"><Field label="Título del trabajo"><input className={inputCls} value={titulo} onChange={(e) => setTitulo(e.target.value)} required /></Field></div>
        <div className="sm:col-span-2"><Field label="Detalle técnico"><textarea className={inputCls} rows={3} value={detalle} onChange={(e) => setDetalle(e.target.value)} required /></Field></div>
        <Field label="Temp. CPU antes (°C)"><input className={inputCls} type="number" value={antes} onChange={(e) => setAntes(e.target.value)} /></Field>
        <Field label="Temp. CPU después (°C)"><input className={inputCls} type="number" value={despues} onChange={(e) => setDespues(e.target.value)} /></Field>
        <div className="sm:col-span-2"><Field label="Insumos usados"><input className={inputCls} value={insumos} onChange={(e) => setInsumos(e.target.value)} /></Field></div>
        <div className="sm:col-span-2">
          <span className="mb-1 block text-xs font-medium text-slate-600">Checklist</span>
          <div className="grid gap-1 sm:grid-cols-2">
            {CHECKLIST_MANT.map((c) => (
              <label key={c} className="flex items-center gap-2 text-sm">
                <input type="checkbox" checked={check.includes(c)} onChange={(e) => setCheck(e.target.checked ? [...check, c] : check.filter((x) => x !== c))} />
                {c}
              </label>
            ))}
          </div>
        </div>
        <label className="flex items-center gap-2 text-sm sm:col-span-2"><input type="checkbox" checked={visible} onChange={(e) => setVisible(e.target.checked)} /> Visible para el cliente en su portal</label>
        <div className="flex justify-end gap-2 sm:col-span-2"><Btn type="button" variant="secondary" onClick={onClose}>Cancelar</Btn><Btn type="submit">Guardar en la hoja de vida</Btn></div>
      </form>
    </Modal>
  )
}


import type {
  DB, Cotizacion, Equipo, EstadoCot, EstadoOT, FacturaCuenta, Intervencion, ItemCot, ItemOT, OT, PagoCotizacion, Tarea, Ticket, Informe, Usuario, Prioridad, TipoHw,
} from './types'
import {
  addDays, addMonths, calcAlertas, calcCot, fmtCLP, getItemPrice, getItemSubtotal, nextCode, nextId, today,
  TAREAS_MANTENCION, TAREAS_PROYECTO_WEB, TAREAS_SOFTWARE_MEDIDA, TAREAS_DISENO_BRANDING, fmtFecha,
} from './util'
import { API_URL } from './store'

const ahora = () => new Date().toISOString()

export function enviarCorreo(
  db: DB,
  c: {
    tipo: DB['correos'][number]['tipo']
    de?: string
    para: string
    cc?: string
    asunto: string
    cuerpo: string
    html?: string
    skipSmtp?: boolean
  },
) {
  const { skipSmtp, html, ...mailFields } = c
  const entry = {
    id: nextId(db.correos),
    fecha: ahora(),
    de: mailFields.de ?? `${db.config.razonSocial} <${db.config.email}>`,
    ...mailFields,
  }
  db.correos.unshift(entry)

  if (!skipSmtp && typeof window !== 'undefined' && typeof fetch === 'function') {
    fetch(`${API_URL}/send_email.php`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify({
        tipo: entry.tipo,
        remitente: db.config.email,
        remitenteNombre: db.config.razonSocial,
        para: entry.para,
        cc: entry.cc ?? db.config.email,
        asunto: entry.asunto,
        cuerpo: entry.cuerpo,
        ...(html ? { html } : {}),
      }),
    }).catch(() => {
      /* Fallback silencioso en modo local/caché */
    })
  }

  return entry
}

export interface DatosClienteForm {
  modo: 'CARTERA' | 'VALIDAR_O_NUEVO'
  usuarioId?: number
  tipoCliente: 'EMPRESA' | 'PERSONA'
  nombreContacto: string
  email: string
  telefono?: string
  rut: string
  password?: string
  razonSocial?: string
  giro?: string
  ciudad?: string
  direccion?: string
  inscribirAlertas?: boolean
}

const normRut = (r: string) => r.replace(/[^0-9kK]/g, '').toLowerCase()
const normEmail = (e: string) => e.split(',')[0].trim().toLowerCase()

/**
 * Valida si el cliente ya existe en la Cartera de Clientes (por ID, correo o RUT).
 * Si NO existe en la base de datos, lo registra automáticamente (Empresa B2B o Persona Particular).
 */
export function resolverORegistrarCliente(
  db: DB,
  d: DatosClienteForm,
): { usuarioId: number; empresaId?: number; email: string; esNuevo: boolean; nombreMostrar: string } {
  const cleanEmail = normEmail(d.email)
  const cleanRut = normRut(d.rut)

  // 1. Si viene seleccionado desde la cartera por usuarioId y no cambió de identidad
  if (d.modo === 'CARTERA' && d.usuarioId) {
    const existing = db.usuarios.find((u) => u.id === d.usuarioId)
    if (existing) {
      if (d.email.trim()) existing.email = cleanEmail || existing.email
      if (d.telefono?.trim()) existing.telefono = d.telefono.trim()
      const emp = db.empresas.find((e) => e.id === existing.empresaId)
      return {
        usuarioId: existing.id,
        empresaId: existing.empresaId,
        email: d.email.trim() || existing.email,
        esNuevo: false,
        nombreMostrar: emp?.razonSocial ?? existing.nombre,
      }
    }
  }

  // 2. Validar en la BD si ya existe por RUT de empresa, Razón Social, RUT de persona o Correo electrónico
  const empExistente = db.empresas.find(
    (e) =>
      (cleanRut && normRut(e.rut) === cleanRut) ||
      (d.razonSocial?.trim() && e.razonSocial.trim().toLowerCase() === d.razonSocial.trim().toLowerCase()),
  )
  if (empExistente) {
    const contacto = db.usuarios.find((u) => u.id === empExistente.contactoId)
    if (contacto) {
      if (cleanEmail) contacto.email = cleanEmail
      if (d.telefono?.trim()) contacto.telefono = d.telefono.trim()
      if (d.direccion?.trim()) empExistente.direccion = d.direccion.trim()
      if (d.ciudad?.trim()) empExistente.ciudad = d.ciudad.trim()
      return {
        usuarioId: contacto.id,
        empresaId: empExistente.id,
        email: d.email.trim() || contacto.email,
        esNuevo: false,
        nombreMostrar: empExistente.razonSocial,
      }
    }
  }

  const usuExistente = db.usuarios.find(
    (u) =>
      (u.rol === 'CLIENTE_EMPRESA' || u.rol === 'CLIENTE_PERSONA') &&
      ((cleanEmail && u.email.trim().toLowerCase() === cleanEmail) ||
        (cleanRut && u.rut && normRut(u.rut) === cleanRut)),
  )
  if (usuExistente) {
    if (d.email?.trim()) usuExistente.email = d.email.trim()
    if (d.nombreContacto?.trim()) usuExistente.nombre = d.nombreContacto.trim()
    if (d.telefono?.trim()) usuExistente.telefono = d.telefono.trim()
    if (d.direccion?.trim()) usuExistente.direccion = d.direccion.trim()
    if (d.ciudad?.trim()) usuExistente.ciudad = d.ciudad.trim()
    if (d.password?.trim()) {
      usuExistente.password = d.password.trim()
      usuExistente.esClavePorDefecto = (d.password.trim() === 'pcg123')
    }
    const emp = db.empresas.find((e) => e.id === usuExistente.empresaId)
    if (emp && d.direccion?.trim()) emp.direccion = d.direccion.trim()
    return {
      usuarioId: usuExistente.id,
      empresaId: usuExistente.empresaId,
      email: d.email.trim() || usuExistente.email,
      esNuevo: false,
      nombreMostrar: emp?.razonSocial ?? usuExistente.nombre,
    }
  }

  // 3. NO está en la base de datos → Registrarlo automáticamente en la Cartera de Clientes
  const nuevoUid = nextId(db.usuarios)
  if (d.tipoCliente === 'EMPRESA') {
    const nuevoEmpId = nextId(db.empresas)
    const razon = d.razonSocial?.trim() || d.nombreContacto.trim() || 'Nueva Empresa Cliente'
    db.usuarios.push({
      id: nuevoUid,
      nombre: d.nombreContacto.trim() || razon,
      email: cleanEmail || 'contacto@empresa.cl',
      password: d.password?.trim() || 'pcg123',
      rol: 'CLIENTE_EMPRESA',
      activo: true,
      empresaId: nuevoEmpId,
      cargo: 'Contacto Comercial',
      telefono: d.telefono?.trim() || undefined,
    })
    db.empresas.push({
      id: nuevoEmpId,
      razonSocial: razon,
      rut: d.rut.trim() || '76.000.000-0',
      giro: d.giro?.trim() || 'Servicios / Corporativo',
      ciudad: d.ciudad?.trim() || 'Santiago',
      direccion: d.direccion?.trim() || 'Dirección comercial por confirmar',
      contactoId: nuevoUid,
    })
    if (d.inscribirAlertas !== false) {
      db.programas.push({
        empresaId: nuevoEmpId,
        activo: true,
        periodicidadMeses: 6,
        diasAviso: 7,
        emails: d.email.trim() || cleanEmail,
        ccInterno: true,
      })
    }
    return {
      usuarioId: nuevoUid,
      empresaId: nuevoEmpId,
      email: d.email.trim() || cleanEmail,
      esNuevo: true,
      nombreMostrar: razon,
    }
  } else {
    const nombre = d.nombreContacto.trim() || d.razonSocial?.trim() || 'Cliente Particular'
    db.usuarios.push({
      id: nuevoUid,
      nombre,
      email: cleanEmail || 'cliente@correo.cl',
      password: d.password?.trim() || 'pcg123',
      rol: 'CLIENTE_PERSONA',
      activo: true,
      rut: d.rut.trim() || '15.000.000-0',
      telefono: d.telefono?.trim() || undefined,
      direccion: d.direccion?.trim() || undefined,
      ciudad: d.ciudad?.trim() || undefined,
    })
    return {
      usuarioId: nuevoUid,
      empresaId: undefined,
      email: d.email.trim() || cleanEmail,
      esNuevo: true,
      nombreMostrar: nombre,
    }
  }
}

export function crearTicket(
  db: DB,
  u: Usuario,
  d: {
    tipo: Ticket['tipo']
    asunto: string
    descripcion: string
    equipoIds: number[]
    cantEquipos: number
    usuarioId?: number
    empresaId?: number
    clienteTipo?: 'EMPRESA' | 'PERSONA'
  },
) {
  const targetUsuarioId = d.usuarioId ?? u.id
  const targetEmpresaId = d.empresaId !== undefined ? d.empresaId : u.empresaId
  const targetClienteTipo =
    d.clienteTipo ??
    (targetEmpresaId ? 'EMPRESA' : (db.usuarios.find((x) => x.id === targetUsuarioId)?.rol === 'CLIENTE_PERSONA' ? 'PERSONA' : 'EMPRESA'))

  const t: Ticket = {
    id: nextId(db.tickets),
    codigo: nextCode(db, 'TCK'),
    usuarioId: targetUsuarioId,
    empresaId: targetEmpresaId,
    clienteTipo: targetClienteTipo,
    tipo: d.tipo,
    asunto: d.asunto,
    descripcion: d.descripcion,
    equipoIds: d.equipoIds,
    cantEquipos: d.cantEquipos,
    estado: 'ABIERTO',
    mensajes: [],
    creado: ahora(),
  }
  db.tickets.push(t)
  return t
}

/**
 * Registra uno o más equipos declarados por el cliente (desde el portal público)
 * y devuelve los IDs creados para asociarlos al ticket.
 */
export function registrarEquiposCliente(
  db: DB,
  usuarioId: number,
  empresaId: number | undefined,
  equipos: { tipo: TipoHw; marca: string; modelo: string }[],
): number[] {
  const emp = empresaId ? db.empresas.find((e) => e.id === empresaId) : undefined
  const pref = emp
    ? emp.razonSocial
        .split(' ')
        .map((w) => w[0])
        .join('')
        .toUpperCase()
        .slice(0, 3)
    : 'PRT'
  const ids: number[] = []
  equipos
    .filter((e) => e.marca.trim() || e.modelo.trim())
    .forEach((e) => {
      const nuevoId = nextId(db.equipos)
      db.equipos.push({
        id: nuevoId,
        empresaId,
        usuarioId,
        codigo: `${pref}-${String(nuevoId).padStart(3, '0')}`,
        area: emp ? 'General' : 'Personal / Particular',
        tipo: e.tipo,
        marca: e.marca.trim() || 'Por confirmar',
        modelo: e.modelo.trim() || 'Estándar',
        serie: `SN-${nuevoId}00`,
        cpu: 'Por diagnosticar en taller',
        ramGb: 8,
        disipacion: 'STOCK',
        gpu: 'Integrada / Estándar',
        ubicacion: 'EN_PODER_CLIENTE',
      })
      ids.push(nuevoId)
    })
  return ids
}

export function esCotizacionCaducada(cot: Cotizacion): boolean {
  if (cot.estado === 'CADUCADA') return true
  if (cot.estado === 'ACEPTADA' || cot.estado === 'EN_PROCESO' || cot.estado === 'RECHAZADA') return false
  if (cot.aceptadaDentroDePlazo === true) return false
  if ((cot.porcentajePagado ?? 0) >= 50) return false
  return today() > cot.validaHasta
}

export function obtenerEstadoEfectivoCot(cot: Cotizacion): EstadoCot {
  return esCotizacionCaducada(cot) ? 'CADUCADA' : cot.estado
}

export function aplicaConvenio15DiasCot(cot: Cotizacion): boolean {
  // Regla general PCG SPA: sin descuentos por defecto.
  // El Convenio Exclusivo solo se activa cuando Admin/Finanzas marca que el cliente
  // aceptó dentro del plazo y abonó el 50%.
  return cot.aceptadaDentroDePlazo === true
}

export function calcularMontosMonetariosCot(cot: Cotizacion) {
  const ivaNormal = Math.round(cot.subtotalNormal * 0.19)
  const totalNormalIva = cot.subtotalNormal + ivaNormal
  const ivaConvenio = Math.round(cot.total * 0.19)
  const totalConvenioIva = cot.total + ivaConvenio
  const ahorroIva = Math.max(0, totalNormalIva - totalConvenioIva)
  const aplicaConvenio = aplicaConvenio15DiasCot(cot)
  const netoExigible = aplicaConvenio ? cot.total : cot.subtotalNormal
  const ivaExigible = aplicaConvenio ? ivaConvenio : ivaNormal
  const totalExigibleIva = aplicaConvenio ? totalConvenioIva : totalNormalIva
  const pctPagado = Math.min(100, Math.max(0, Number((cot.porcentajePagado ?? 0).toFixed(1))))
  const montoPagadoRaw =
    cot.montoPagado !== undefined && cot.montoPagado > 0
      ? cot.montoPagado
      : Math.round(totalExigibleIva * (pctPagado / 100))
  const montoPagado = pctPagado >= 100 ? totalExigibleIva : Math.min(totalExigibleIva, montoPagadoRaw)
  const pctRestante = Math.max(0, Number((100 - pctPagado).toFixed(1)))
  const saldoRestanteIva = Math.max(0, totalExigibleIva - montoPagado)
  const abono50ConvenioIva = Math.round(totalConvenioIva * 0.5)
  const abono50ConvenioNeto = Math.round(cot.total * 0.5)
  const abono50NormalIva = Math.round(totalNormalIva * 0.5)
  const abono50Iva = aplicaConvenio ? abono50ConvenioIva : abono50NormalIva
  const abono50Neto = Math.round(netoExigible * 0.5)

  return {
    ivaNormal,
    totalNormalIva,
    ivaConvenio,
    totalConvenioIva,
    ahorroIva,
    aplicaConvenio,
    netoExigible,
    ivaExigible,
    totalExigibleIva,
    pctPagado,
    montoPagado,
    pctRestante,
    saldoRestanteIva,
    abono50ConvenioIva,
    abono50ConvenioNeto,
    abono50NormalIva,
    abono50Iva,
    abono50Neto,
  }
}

export function registrarPagoCotizacion(
  db: DB,
  cotId: number,
  d: {
    porcentaje: number
    medio: PagoCotizacion['medio']
    glosa?: string
    usuarioNombre: string
    esCobroRestante?: boolean
    respetarConvenio15Dias?: boolean
  },
) {
  const c = db.cotizaciones.find((x) => x.id === cotId)
  if (!c) return
  if (d.respetarConvenio15Dias !== undefined) {
    c.aceptadaDentroDePlazo = d.respetarConvenio15Dias
  }
  const monAntes = calcularMontosMonetariosCot(c)
  const prevPct = monAntes.pctPagado
  const pctRestante = Math.max(0, Number((100 - prevPct).toFixed(1)))
  const deltaPct = d.esCobroRestante
    ? pctRestante
    : Math.min(pctRestante, Math.max(0.5, Number(d.porcentaje || 0)))
  if (deltaPct <= 0) return

  const nextPct = Math.min(100, Number((prevPct + deltaPct).toFixed(1)))
  const montoDelta =
    nextPct >= 100
      ? Math.max(0, monAntes.totalExigibleIva - monAntes.montoPagado)
      : Math.round(monAntes.totalExigibleIva * (deltaPct / 100))

  c.pagosCot = c.pagosCot ?? []
  c.pagosCot.push({
    id: nextId(c.pagosCot),
    fecha: today(),
    porcentaje: deltaPct,
    monto: montoDelta,
    medio: d.medio,
    glosa:
      d.glosa?.trim() ||
      (d.esCobroRestante || nextPct >= 100
        ? `Cobro restante (${deltaPct}% · 100% Pagado)`
        : prevPct === 0 && deltaPct >= 50 && c.aceptadaDentroDePlazo
          ? 'Abono inicial 50% (Cliente aceptó y activó Convenio Exclusivo)'
          : `Abono ${deltaPct}% a cotización`),
    registradoPor: d.usuarioNombre,
  })
  c.porcentajePagado = nextPct
  c.montoPagado = nextPct >= 100 ? monAntes.totalExigibleIva : Math.min(monAntes.totalExigibleIva, monAntes.montoPagado + montoDelta)

  const cli = db.usuarios.find((u) => u.id === c.usuarioId)
  const emp = db.empresas.find((e) => e.id === c.empresaId)
  const destino = c.emailDestino || cli?.email || db.config.email

  if (nextPct >= 50 && nextPct < 100) {
    if (c.estado === 'BORRADOR' || c.estado === 'ENVIADA' || c.estado === 'CADUCADA') {
      c.estado = 'EN_PROCESO'
    }
    if (prevPct < 50 && c.aceptadaDentroDePlazo === true) {
      const saldoRest = Math.max(0, monAntes.totalExigibleIva - c.montoPagado)
      enviarCorreo(db, {
        tipo: 'COTIZACION',
        de: `${db.config.razonSocial} <${db.config.email}>`,
        para: destino,
        cc: db.config.email,
        asunto: `✅ Abono 50% Recibido y Convenio Exclusivo Activado — ${c.numero} | ${db.config.razonSocial}`,
        cuerpo: `Estimado(a) ${cli?.nombre ?? 'Cliente'}${emp ? ` (${emp.razonSocial})` : ''},\n\nConfirmamos desde ${db.config.email} que se ha registrado su ACEPTACIÓN y ABONO INICIAL DEL 50% correspondiente a la Cotización ${c.numero}.\n\n• Tarifa Activada: COTIZACIÓN #2 — CONVENIO EXCLUSIVO + IVA\n• Total Convenio Exclusivo c/ IVA: ${fmtCLP(monAntes.totalConvenioIva)}\n• Abono 50% Recibido (${d.medio}): ${fmtCLP(montoDelta)}\n• Saldo restante (50% contra entrega tras finalizar OT): ${fmtCLP(saldoRest)}\n• Estado actual: EN PROCESO\n\nRegistrado por: ${d.usuarioNombre}\n\nAtentamente,\n${db.config.razonSocial}\n${db.config.email} · Tel / WhatsApp: ${db.config.telefono}`,
      })
    }
  } else if (nextPct >= 100 || d.esCobroRestante) {
    c.cobroRestanteRegistrado = true
    c.estado = 'ACEPTADA'
    if (prevPct < 100) {
      enviarCorreo(db, {
        tipo: 'COTIZACION',
        de: `${db.config.razonSocial} <${db.config.email}>`,
        para: destino,
        cc: db.config.email,
        asunto: `💰 Pago 100% Completado (Cobro Restante) — ${c.numero} | ${db.config.razonSocial}`,
        cuerpo: `Estimado(a) ${cli?.nombre ?? 'Cliente'}${emp ? ` (${emp.razonSocial})` : ''},\n\nConfirmamos la recepción del pago restante (${deltaPct}% · ${fmtCLP(montoDelta)}) de la Cotización ${c.numero}.\n\n• Total Pagado (100%): ${fmtCLP(monAntes.totalExigibleIva)} IVA incl.\n• Medio: ${d.medio}\n• Estado: PAGADO AL 100% / ACEPTADA\n\nGracias por preferir a ${db.config.razonSocial}.\nContacto: ${db.config.email} · ${db.config.telefono}`,
      })
    }
    const otLinks = new Set<number>([...(c.otId ? [c.otId] : []), ...(c.otIds ?? [])])
    for (const oid of otLinks) {
      const ot = db.ots.find((o) => o.id === oid)
      if (ot && ot.estadoPago !== 'PAGADO') {
        ot.estadoPago = 'PAGADO'
        ot.historial.push({
          estado: ot.estado,
          fecha: ahora(),
          nota: `Pago 100% completado desde ${c.numero} (${d.glosa?.trim() || 'Cobro restante registrado'})`,
        })
      }
    }
  }
}

export function buildDobleCotizacionEmailBody(db: DB, c: Cotizacion): string {
  const cli = db.usuarios.find((u) => u.id === c.usuarioId)
  const emp = db.empresas.find((e) => e.id === c.empresaId)
  const esEmpresa = Boolean(c.empresaId || emp || cli?.rol === 'CLIENTE_EMPRESA')
  const mon = calcularMontosMonetariosCot(c)

  const lineasNormal = c.items
    .map((it, idx) => {
      const titulo = it.descripcion.split('\n')[0]
      const sub = it.normal * it.cantidad
      return `   ${idx + 1}. ${titulo} (${it.cantidad} unid.) · Valor c/u: ${fmtCLP(it.normal)} → ${fmtCLP(sub)} neto`
    })
    .join('\n')

  if (!esEmpresa) {
    const fechaPlanTexto = c.planInicio
      ? c.planInicio === c.planFin
        ? `📅 Fecha programada de atención: ${fmtFecha(c.planInicio)}.`
        : `📅 Fecha tentativa de ejecución: ${fmtFecha(c.planInicio)} al ${fmtFecha(c.planFin)}.`
      : ''

    return `Estimado(a) ${cli?.nombre ?? 'Cliente'},

Desde la cuenta oficial de ${db.config.razonSocial} (${db.config.email}), adjuntamos el presupuesto de servicio correspondiente a su solicitud ${c.numero}:

================================================================
📄 PRESUPUESTO DE SERVICIO — TARIFA PARTICULAR
================================================================
${lineasNormal}

• Subtotal Neto: ${fmtCLP(c.subtotalNormal)}
• IVA (19%): ${fmtCLP(mon.ivaNormal)}
• TOTAL A PAGAR (IVA incluido): ${fmtCLP(mon.totalNormalIva)}

${fechaPlanTexto ? `${fechaPlanTexto}\n\n` : ''}Atentamente,
${db.config.razonSocial}
${db.config.giro}
Correo Oficial: ${db.config.email} · Tel / WhatsApp: ${db.config.telefono}`
  }

  const lineasConvenio = c.items
    .map((it, idx) => {
      const titulo = it.descripcion.split('\n')[0]
      const unitConv = c.modo === 'CONVENIO' ? it.convenio : Math.round((it.normal * c.total) / Math.max(1, c.subtotalNormal))
      const sub = unitConv * it.cantidad
      return `   ${idx + 1}. ${titulo} (${it.cantidad} unid.) · Convenio c/u: ${unitConv === 0 ? '100% BONIFICADO' : fmtCLP(unitConv)} → ${fmtCLP(sub)} neto`
    })
    .join('\n')

  return `Estimado(a) ${cli?.nombre ?? 'Cliente'}${emp ? ` (${emp.razonSocial})` : ''},

Desde la cuenta oficial de ${db.config.razonSocial} (${db.config.email}), adjuntamos las DOS COTIZACIONES correspondientes a su solicitud ${c.numero} (${c.cantEquipos} equipo(s)):

================================================================
📄 COTIZACIÓN #1 — TARIFA NORMAL + IVA (SIN DESCUENTO · VIGENTE POR DEFECTO)
================================================================
${lineasNormal}

• Subtotal Neto Normal: ${fmtCLP(c.subtotalNormal)}
• IVA (19%): ${fmtCLP(mon.ivaNormal)}
• TOTAL COTIZACIÓN #1 (Normal + IVA): ${fmtCLP(mon.totalNormalIva)}

================================================================
📄 COTIZACIÓN #2 — CONVENIO EXCLUSIVO + IVA (SUJETA A ACEPTACIÓN Y ABONO 50%)
================================================================
${lineasConvenio}

• Subtotal Neto Convenio: ${fmtCLP(c.total)}
• IVA (19%): ${fmtCLP(mon.ivaConvenio)}
• TOTAL COTIZACIÓN #2 (Convenio + IVA): ${fmtCLP(mon.totalConvenioIva)}
• Ahorro Total c/ IVA respecto a Tarifa Normal: ${fmtCLP(mon.ahorroIva)}
• Abono inicial del 50% requerido para activar Convenio: ${fmtCLP(mon.abono50ConvenioIva)} c/ IVA (y 50% restante al terminar las tareas en OT).

📌 REGLA DE ACTIVACIÓN DE CONVENIO (15 DÍAS HÁBILES):
Por regla general no existen descuentos automáticos; por defecto rige la COTIZACIÓN #1 (Tarifa Normal + IVA). Para que aplique la COTIZACIÓN #2 (Convenio Exclusivo + IVA), debe confirmar la ejecución dentro de los próximos 15 días hábiles (hasta el ${fmtFecha(c.validaHasta)}) y realizar el abono del 50% (${fmtCLP(mon.abono50ConvenioIva)} c/ IVA). Una vez verificado el abono, Administración/Finanzas activará el Convenio Exclusivo en su Orden de Trabajo.

${c.planInicio ? `📅 Fecha tentativa de ejecución en calendario: ${fmtFecha(c.planInicio)} al ${fmtFecha(c.planFin)}.\n\n` : ''}Atentamente,
${db.config.razonSocial}
${db.config.giro}
Correo Oficial: ${db.config.email} · Tel / WhatsApp: ${db.config.telefono}`
}

export function emitirCotizacion(
  db: DB,
  d: {
    ticketId?: number
    usuarioId: number
    empresaId?: number
    emailDestino?: string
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
    emitidaPor: number
  },
) {
  const { crearOtInmediata, enviarAlCrear, ...rest } = d
  const year = new Date().getFullYear()
  const key = `COT-${year}`
  db.seq[key] = (db.seq[key] ?? 0) + 1
  const sufijo = db.paquetes.find((p) => p.id === d.paqueteId)?.sufijo ?? 'GEN'
  const cli = db.usuarios.find((u) => u.id === d.usuarioId)
  const c: Cotizacion = {
    id: nextId(db.cotizaciones),
    numero: `COT-${year}-${String(db.seq[key]).padStart(3, '0')}-${sufijo}`,
    ...rest,
    emailDestino: d.emailDestino?.trim() || cli?.email,
    ...calcCot(db, d.items, d.cantEquipos, d.modo, {
      pct: d.descuentoCriterioPct,
      monto: d.descuentoCriterioMonto,
    }),
    estado: 'BORRADOR',
    fecha: today(),
    validaHasta: addDays(today(), db.config.condValidezDias),
    aceptadaDentroDePlazo: false,
    porcentajePagado: 0,
    montoPagado: 0,
    cobroRestanteRegistrado: false,
    pagosCot: [],
    otIds: [],
  }
  db.cotizaciones.push(c)
  const t = db.tickets.find((x) => x.id === d.ticketId)
  if (t) t.estado = 'EN_COTIZACION'
  if (enviarAlCrear !== false) {
    enviarCotizacion(db, c.id, c.emailDestino)
  }
  if (crearOtInmediata) {
    aceptarCotizacion(db, c.id, d.emitidaPor, {
      inicio: d.planInicio ?? today(),
      fin: d.planFin ?? (d.planInicio ?? today()),
      tecnicoId: d.planTecnicoId,
    })
  }
  return c
}

export function enviarCotizacion(db: DB, cotId: number, emailOverride?: string, skipSmtp?: boolean) {
  const c = db.cotizaciones.find((x) => x.id === cotId)
  if (!c) return
  const cli = db.usuarios.find((u) => u.id === c.usuarioId)
  const emp = db.empresas.find((e) => e.id === c.empresaId)
  const esEmpresa = Boolean(c.empresaId || emp || cli?.rol === 'CLIENTE_EMPRESA')
  if (emailOverride?.trim()) c.emailDestino = emailOverride.trim()
  const destino = c.emailDestino || cli?.email || ''
  if (c.estado === 'BORRADOR') c.estado = 'ENVIADA'
  const t = db.tickets.find((x) => x.id === c.ticketId)
  if (t && t.estado !== 'ACEPTADO') t.estado = 'COTIZADO'
  return enviarCorreo(db, {
    tipo: 'COTIZACION',
    de: `${db.config.razonSocial} <${db.config.email}>`,
    para: destino,
    cc: db.config.email,
    asunto: esEmpresa
      ? `Cotizaciones Oficiales (Normal + Convenio 50% Abono) ${c.numero} — ${emp?.razonSocial ?? cli?.nombre ?? 'Cliente'} | ${db.config.razonSocial}`
      : `Presupuesto Oficial ${c.numero} — ${cli?.nombre ?? 'Cliente'} | ${db.config.razonSocial}`,
    cuerpo: buildDobleCotizacionEmailBody(db, c),
    skipSmtp,
  })
}

export function obtenerTareasParaMantencion(
  equipo?: Equipo,
  servicios?: { descripcion?: string; servicioCodigo?: string; codigo?: string }[],
  isEmpresa?: boolean,
): { titulo: string; horas: number }[] {
  const descAll = (servicios ?? []).map((s) => s.descripcion || '').join(' ').toLowerCase()
  const esGamer =
    /gamer/i.test(equipo?.modelo || '') ||
    /gamer/i.test(equipo?.marca || '') ||
    /gamer/i.test(descAll) ||
    Boolean(equipo?.gpu && !/integrada|estándar|intel uhd/i.test(equipo.gpu))
  const esEmpresarial = Boolean(isEmpresa || (equipo?.area && equipo.area !== 'Personal / Particular'))
  const tieneWindows = /windows|sistema operativo|formateo|office/i.test(descAll)
  const tieneAntivirus = /avast|antivirus/i.test(descAll)

  const tareas: { titulo: string; horas: number }[] = [
    { titulo: 'Inspección inicial, análisis y diagnóstico del equipo informático (falla y componentes)', horas: 0.5 },
    { titulo: 'Preparar el equipo para mantención de hardware y desconexión segura', horas: 0.5 },
    { titulo: 'Limpieza superficial con brocha y soplado antiestático', horas: 0.5 },
    { titulo: 'Desensamble de piezas y desmontaje de sistema de refrigeración / disipador', horas: 1.0 },
    { titulo: 'Limpieza profunda de ventiladores y componentes internos', horas: 1.0 },
  ]

  if (esGamer || esEmpresarial) {
    tareas.push({
      titulo: 'Cambio de pasta térmica de alto rendimiento a procesador (CPU) y gráfica (GPU dedicada) + revisión de thermal pads',
      horas: 1.0,
    })
  } else {
    tareas.push({
      titulo: 'Cambio de pasta térmica de alto rendimiento a procesador (CPU)',
      horas: 0.5,
    })
  }

  tareas.push({ titulo: 'Armado, ensamble y conexionado seguro de componentes', horas: 0.75 })
  tareas.push({ titulo: 'Limpieza a fondo de exterior de carcasa, teclado y pantalla', horas: 0.5 })

  if (tieneWindows) {
    tareas.push({
      titulo: 'Instalación / optimización de Sistema Operativo, actualización de drivers y suite ofimática',
      horas: 1.5,
    })
  }

  if (tieneAntivirus) {
    tareas.push({
      titulo: 'Instalación y configuración de Antivirus corporativo Avast Ultimate con análisis completo',
      horas: 0.5,
    })
  }

  tareas.push({
    titulo: 'Pruebas de encendido, test de temperaturas bajo estrés y control de calidad final (QA)',
    horas: 0.5,
  })
  tareas.push({
    titulo: 'Registro de hoja de vida técnica, fotos de respaldo y entrega al cliente',
    horas: 0.25,
  })

  return tareas
}

export function crearTareasPlantilla(
  db: DB,
  otId: number,
  tecnicoId: number | undefined,
  inicio: string,
  tipo: OT['tipo'] = 'MANTENIMIENTO',
  equipoId?: number,
) {
  let templateList = TAREAS_MANTENCION
  if (tipo === 'WEB_SOFTWARE') {
    templateList = TAREAS_PROYECTO_WEB
  } else if (tipo === 'DESARROLLO') {
    templateList = TAREAS_SOFTWARE_MEDIDA
  } else if (tipo === 'DISENO_BRANDING') {
    templateList = TAREAS_DISENO_BRANDING
  } else if (tipo === 'MANTENIMIENTO') {
    const ot = db.ots.find((o) => o.id === otId)
    const eq = db.equipos.find((e) => e.id === (equipoId ?? ot?.equipoIds[0]))
    const isEmp = Boolean(ot?.empresaId || (eq?.area && eq.area !== 'Personal / Particular'))
    templateList = obtenerTareasParaMantencion(eq, ot?.serviciosRealizados, isEmp)
  }

  let prev: number | undefined
  templateList.forEach((t, i) => {
    const id = nextId(db.tareas)
    db.tareas.push({
      id,
      otId,
      titulo: t.titulo,
      asignadoId: tecnicoId,
      estado: 'PENDIENTE',
      prioridad: 'MEDIA',
      hEst: t.horas,
      inicio: addDays(inicio, Math.floor(i / 2)),
      limite: addDays(inicio, Math.floor(i / 2) + 2),
      equipoId,
      dependeDe: prev,
    })
    prev = id
  })
}

export function crearOT(
  db: DB,
  d: {
    titulo: string
    descripcion: string
    tipo: OT['tipo']
    prioridad: OT['prioridad']
    usuarioId: number
    empresaId?: number
    proyectoId?: number
    equipoIds: number[]
    tecnicoId?: number
    inicio: string
    fin: string
    horaCita?: string
    modalidadAtencion?: 'LABORATORIO' | 'DOMICILIO'
    origen: OT['origen']
    ticketId?: number
    cotizacionId?: number
    total?: number
    estadoPago?: OT['estadoPago']
    plantilla: boolean
    creadoPor: number
    tareasPersonalizadas?: {
      titulo: string
      asignadoId?: number
      hEst?: number
      dias?: number
      prioridad?: Prioridad
      estado?: Tarea['estado']
    }[]
  },
) {
  const { plantilla, creadoPor, total, estadoPago, tareasPersonalizadas, ...rest } = d
  const notaHora = d.horaCita
    ? ` · Hora agendada: ${d.horaCita} hrs (${d.modalidadAtencion === 'DOMICILIO' ? 'Domicilio / Terreno' : 'Laboratorio PCG SPA'})`
    : ''
  const notaProyecto = d.proyectoId
    ? ` · Vinculada a Proyecto #${d.proyectoId}`
    : ''
  const ot: OT = {
    id: nextId(db.ots),
    codigo: nextCode(db, 'PCG'),
    ...rest,
    estado: 'RECIBIDO',
    total: total ?? 0,
    estadoPago: estadoPago ?? 'PENDIENTE',
    historial: [{ estado: 'RECIBIDO', fecha: ahora(), nota: `OT creada${notaHora}${notaProyecto}` }],
    comentarios: [],
    creado: ahora(),
  }
  void creadoPor
  db.ots.push(ot)

  if (tareasPersonalizadas && tareasPersonalizadas.length > 0) {
    let prevId: number | undefined
    tareasPersonalizadas.forEach((t, i) => {
      const tid = nextId(db.tareas)
      db.tareas.push({
        id: tid,
        otId: ot.id,
        titulo: t.titulo,
        asignadoId: t.asignadoId ?? d.tecnicoId,
        estado: t.estado ?? 'PENDIENTE',
        prioridad: t.prioridad ?? d.prioridad ?? 'MEDIA',
        hEst: t.hEst ?? 2,
        inicio: addDays(d.inicio, Math.floor(i / 2)),
        limite: addDays(d.inicio, Math.floor(i / 2) + (t.dias ?? 2)),
        equipoId: d.equipoIds[0],
        dependeDe: prevId,
      })
      prevId = tid
    })
  } else if (plantilla) {
    crearTareasPlantilla(db, ot.id, d.tecnicoId, d.inicio, d.tipo, d.equipoIds[0])
  }

  notificarParticipantesNuevaOT(db, ot)

  return ot
}

function escHtml(s: string): string {
  return s
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
}

function notificarParticipantesNuevaOT(db: DB, ot: OT) {
  const tareasOt = db.tareas.filter((t) => t.otId === ot.id)
  const proy = ot.proyectoId ? db.proyectosWeb?.find((p) => p.id === ot.proyectoId) : undefined
  const emp = ot.empresaId ? db.empresas.find((e) => e.id === ot.empresaId) : undefined
  const cli = db.usuarios.find((u) => u.id === ot.usuarioId)
  const equiposOt = (ot.equipoIds ?? [])
    .map((id) => db.equipos.find((e) => e.id === id))
    .filter((e): e is Equipo => Boolean(e))

  const idsSet = new Set<number>()
  if (ot.tecnicoId) idsSet.add(ot.tecnicoId)
  if (ot.colaboradorId) idsSet.add(ot.colaboradorId)
  tareasOt.forEach((t) => {
    if (t.asignadoId) idsSet.add(t.asignadoId)
  })
  if (proy?.responsableId) idsSet.add(proy.responsableId)
  proy?.participantesIds?.forEach((pid) => idsSet.add(pid))

  const participantes = Array.from(idsSet)
    .map((id) => db.usuarios.find((u) => u.id === id))
    .filter(
      (u): u is Usuario =>
        Boolean(u && u.activo && ['ADMIN', 'DOC_PROCESS', 'WORKER'].includes(u.rol) && u.email && u.email.includes('@')),
    )

  if (participantes.length === 0) return

  const perteneceA = proy
    ? `Proyecto ${proy.nombreProyecto} (${proy.codigo}) · Cliente: ${proy.clienteNombre}`
    : emp
      ? `Empresa B2B: ${emp.razonSocial} (RUT ${emp.rut})`
      : ot.titulo.startsWith('[INTERNO')
        ? 'Trabajo Interno PCG SPA (Sin cobro)'
        : `Cliente: ${cli?.nombre ?? 'Particular'}`

  const fechaRegistro = ot.inicio
    ? `${fmtFecha(ot.inicio)}${ot.fin && ot.fin !== ot.inicio ? ` → ${fmtFecha(ot.fin)}` : ''}`
    : fmtFecha(today())
  const horaMod = `${ot.horaCita ? `${ot.horaCita} hrs` : 'Sin hora fija'} · ${
    ot.modalidadAtencion === 'DOMICILIO' ? 'Domicilio / Terreno' : 'Laboratorio PCG SPA'
  }`
  const equiposStr =
    equiposOt.length > 0
      ? equiposOt.map((e) => `${e.codigo} (${e.marca} ${e.modelo})`).join(', ')
      : 'No aplica / Sin equipo físico asociado'
  const linkPortal = `https://pcginformatica.cl/#/app/ot?ot=${ot.id}`

  for (const part of participantes) {
    const roles: string[] = []
    if (ot.tecnicoId === part.id) roles.push('Responsable Líder')
    if (ot.colaboradorId === part.id) roles.push('2° Colaborador')
    if (tareasOt.some((t) => t.asignadoId === part.id)) roles.push('Ejecutor de Fases/Tareas')
    if (roles.length === 0) roles.push('Participante del Proyecto')
    const rolTexto = roles.join(' · ')

    const asunto = `🛠️ Nueva OT Asignada ${ot.codigo}: ${ot.titulo} | ${db.config.razonSocial}`

    const tareasTexto =
      tareasOt.length > 0
        ? '\n\nFASES / TAREAS PLANIFICADAS:\n' +
          tareasOt
            .map((t, i) => {
              const resp = db.usuarios.find((u) => u.id === t.asignadoId)?.nombre ?? 'Sin asignar'
              return `${i + 1}. ${t.titulo} — Resp: ${resp} · Plazo: ${fmtFecha(t.limite)} (${t.hEst} h)`
            })
            .join('\n')
        : ''

    const cuerpo =
      `Hola ${part.nombre},\n\n` +
      `Se ha coordinado una nueva Orden de Trabajo en ${db.config.razonSocial} y fuiste agregado como participante:\n\n` +
      `• Código OT: ${ot.codigo}\n` +
      `• Trabajo / Título: ${ot.titulo}\n` +
      `• Pertenece a: ${perteneceA}\n` +
      `• Tu rol en la OT: ${rolTexto}\n` +
      `• Tipo y Prioridad: ${ot.tipo} · ${ot.prioridad}\n` +
      `• Fecha registrada: ${fechaRegistro}\n` +
      `• Horario y Modalidad: ${horaMod}\n` +
      `• Equipos: ${equiposStr}` +
      `${ot.descripcion ? `\n• Descripción: ${ot.descripcion}` : ''}` +
      tareasTexto +
      `\n\nRevisa y gestiona esta OT directamente en: ${linkPortal}\n\n` +
      `Atentamente,\n${db.config.razonSocial}`

    const filasTabla = [
      ['Código OT', `<strong>${escHtml(ot.codigo)}</strong>`],
      ['Trabajo / Título', `<strong>${escHtml(ot.titulo)}</strong>`],
      ['Pertenece a', escHtml(perteneceA)],
      ['Tu rol asignado', `<span style="color:#047857;font-weight:700;">${escHtml(rolTexto)}</span>`],
      ['Tipo &amp; Prioridad', `${escHtml(ot.tipo)} · <strong>${escHtml(ot.prioridad)}</strong>`],
      ['Fecha registrada', `📅 ${escHtml(fechaRegistro)}`],
      ['Hora y Modalidad', `🕒 ${escHtml(horaMod)}`],
      ['Equipos vinculados', escHtml(equiposStr)],
    ]
      .map(
        ([k, v], idx) => `
          <tr style="background-color:${idx % 2 === 0 ? '#ffffff' : '#f8fafc'};">
            <td style="padding:10px 14px;border-bottom:1px solid #e2e8f0;font-size:13px;font-weight:700;color:#475569;width:36%;">${k}</td>
            <td style="padding:10px 14px;border-bottom:1px solid #e2e8f0;font-size:13px;color:#0f172a;">${v}</td>
          </tr>`,
      )
      .join('')

    const tablaTareasHtml =
      tareasOt.length > 0
        ? `
          <p style="margin:22px 0 8px;font-size:13px;font-weight:800;color:#0f172a;text-transform:uppercase;letter-spacing:0.5px;">
            📋 Fases / Tareas Planificadas (${tareasOt.length})
          </p>
          <table width="100%" cellpadding="0" cellspacing="0" style="border-collapse:collapse;border:1px solid #e2e8f0;border-radius:10px;overflow:hidden;">
            <thead>
              <tr style="background-color:#0f172a;color:#ffffff;text-align:left;font-size:12px;">
                <th style="padding:9px 10px;">#</th>
                <th style="padding:9px 10px;">Fase / Tarea</th>
                <th style="padding:9px 10px;">Responsable</th>
                <th style="padding:9px 10px;">Plazo</th>
              </tr>
            </thead>
            <tbody>
              ${tareasOt
                .map((t, idx) => {
                  const resp = db.usuarios.find((u) => u.id === t.asignadoId)?.nombre ?? 'Sin asignar'
                  const esMio = t.asignadoId === part.id
                  return `
                    <tr style="background-color:${esMio ? '#ecfdf5' : idx % 2 === 0 ? '#ffffff' : '#f8fafc'};font-size:12px;color:#1e293b;">
                      <td style="padding:8px 10px;border-bottom:1px solid #e2e8f0;font-weight:700;">${idx + 1}</td>
                      <td style="padding:8px 10px;border-bottom:1px solid #e2e8f0;font-weight:${esMio ? '700' : '500'};">${escHtml(t.titulo)}</td>
                      <td style="padding:8px 10px;border-bottom:1px solid #e2e8f0;">${escHtml(resp)}${esMio ? ' ⭐' : ''}</td>
                      <td style="padding:8px 10px;border-bottom:1px solid #e2e8f0;">${escHtml(fmtFecha(t.limite))} (${t.hEst}h)</td>
                    </tr>`
                })
                .join('')}
            </tbody>
          </table>`
        : ''

    const html = `<!DOCTYPE html>
<html lang="es">
<body style="margin:0;padding:0;background-color:#0f172a;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Arial,sans-serif;">
  <table width="100%" cellpadding="0" cellspacing="0" style="background-color:#0f172a;padding:28px 12px;">
    <tr>
      <td align="center">
        <table width="620" cellpadding="0" cellspacing="0" style="max-width:620px;width:100%;background-color:#ffffff;border-radius:18px;overflow:hidden;box-shadow:0 16px 40px rgba(0,0,0,0.35);">
          <tr>
            <td style="background:linear-gradient(135deg,#064e3b 0%,#0f172a 100%);padding:24px 28px;color:#ffffff;">
              <div style="font-size:11px;font-weight:800;letter-spacing:1px;text-transform:uppercase;color:#34d399;">
                ${escHtml(db.config.razonSocial)} · Coordinación de Orden de Trabajo
              </div>
              <h1 style="margin:6px 0 0;font-size:21px;font-weight:800;color:#ffffff;">
                🛠️ Nueva OT Asignada: ${escHtml(ot.codigo)}
              </h1>
            </td>
          </tr>
          <tr>
            <td style="padding:24px 28px;">
              <p style="margin:0 0 16px;font-size:14px;line-height:1.6;color:#334155;">
                Hola <strong>${escHtml(part.nombre)}</strong>,<br/>
                Se ha coordinado una nueva Orden de Trabajo en el sistema y fuiste agregado/a como participante. Aquí tienes el detalle completo:
              </p>
              <table width="100%" cellpadding="0" cellspacing="0" style="border-collapse:collapse;border:1px solid #e2e8f0;border-radius:10px;overflow:hidden;">
                ${filasTabla}
              </table>
              ${
                ot.descripcion
                  ? `<div style="margin-top:16px;padding:12px 14px;background-color:#f8fafc;border-left:4px solid #10b981;border-radius:8px;font-size:13px;color:#334155;">
                      <strong>📝 Descripción / Alcance:</strong><br/>${escHtml(ot.descripcion)}
                    </div>`
                  : ''
              }
              ${tablaTareasHtml}
              <div style="margin-top:24px;text-align:center;">
                <a href="${linkPortal}" style="display:inline-block;background-color:#10b981;color:#052e16;text-decoration:none;font-size:14px;font-weight:800;padding:12px 24px;border-radius:12px;">
                  Abrir OT y Marcar Fases en PCG SPA →
                </a>
              </div>
            </td>
          </tr>
          <tr>
            <td style="background-color:#f1f5f9;padding:16px 28px;text-align:center;font-size:12px;color:#64748b;">
              Enviado automáticamente por <strong>${escHtml(db.config.razonSocial)}</strong> · ${escHtml(db.config.email)}
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>`

    enviarCorreo(db, {
      tipo: 'ESTADO_OT',
      para: part.email,
      cc: db.config.email,
      asunto,
      cuerpo,
      html,
    })
  }
}

export function agendarHoraMantencion(
  db: DB,
  d: {
    usuarioId: number
    empresaId?: number
    fechaCita: string
    horaCita: string
    modalidadAtencion: 'LABORATORIO' | 'DOMICILIO'
    direccionRetiro?: string
    servicioId?: number
    servicioCodigo?: string
    tituloServicio: string
    montoEstimado: number
    equipoExistenteId?: number
    nuevoEquipo?: {
      tipo: DB['equipos'][number]['tipo']
      marca: string
      modelo: string
      serie?: string
    }
    sintomasOComentarios?: string
    tecnicoId?: number
    creadoPor: number
  },
) {
  const cli = db.usuarios.find((u) => u.id === d.usuarioId)
  const emp = db.empresas.find((e) => e.id === d.empresaId)

  let equipoId = d.equipoExistenteId
  if (!equipoId && d.nuevoEquipo && d.nuevoEquipo.marca.trim()) {
    const nuevoId = nextId(db.equipos)
    const pref = emp
      ? emp.razonSocial
          .split(' ')
          .map((w) => w[0])
          .join('')
          .toUpperCase()
          .slice(0, 3)
      : 'PRT'
    const eq = {
      id: nuevoId,
      empresaId: d.empresaId,
      usuarioId: d.usuarioId,
      codigo: `${pref}-${String(nuevoId).padStart(3, '0')}`,
      area: emp ? 'General' : 'Personal / Particular',
      tipo: d.nuevoEquipo.tipo,
      marca: d.nuevoEquipo.marca.trim(),
      modelo: d.nuevoEquipo.modelo.trim() || 'Estándar',
      serie: d.nuevoEquipo.serie?.trim() || `SN-${nuevoId}00`,
      cpu: 'Por diagnosticar en taller',
      ramGb: 8,
      disipacion: 'STOCK' as const,
      gpu: 'Integrada / Estándar',
      ubicacion: 'EN_PODER_CLIENTE' as const,
    }
    db.equipos.push(eq)
    equipoId = eq.id
  }

  // Asignar técnico con menor carga o el indicado
  const workers = db.usuarios.filter((u) => u.rol === 'WORKER' && u.activo)
  const tecId = d.tecnicoId ?? workers[0]?.id ?? 3
  const tec = db.usuarios.find((u) => u.id === tecId)

  const modLabel = d.modalidadAtencion === 'DOMICILIO'
    ? `Retiro / Atención a Domicilio${d.direccionRetiro ? ` (Dirección: ${d.direccionRetiro})` : ''}`
    : 'Ingreso en Laboratorio PCG SPA'
  const eqObj = db.equipos.find((e) => e.id === equipoId)
  const eqDesc = eqObj ? `${eqObj.codigo} (${eqObj.marca} ${eqObj.modelo})` : '1 equipo'

  if (d.direccionRetiro) {
    if (cli) cli.direccion = d.direccionRetiro
    if (emp) emp.direccion = d.direccionRetiro
  }

  const ticket: Ticket = {
    id: nextId(db.tickets),
    codigo: nextCode(db, 'TCK'),
    usuarioId: d.usuarioId,
    empresaId: d.empresaId,
    tipo: 'MANTENCION',
    asunto: `Hora agendada (${d.horaCita} hrs): ${d.tituloServicio} — ${eqDesc}`,
    descripcion: `Reserva de hora de mantención para el ${fmtFecha(d.fechaCita)} a las ${d.horaCita} hrs (${modLabel}).${d.direccionRetiro ? `\n📍 Dirección de Retiro: ${d.direccionRetiro}` : ''}${d.sintomasOComentarios ? `\nIndicaciones del cliente: ${d.sintomasOComentarios}` : ''}`,
    equipoIds: equipoId ? [equipoId] : [],
    cantEquipos: 1,
    fechaCita: d.fechaCita,
    horaCita: d.horaCita,
    modalidadAtencion: d.modalidadAtencion,
    direccionRetiro: d.direccionRetiro,
    estado: 'ACEPTADO',
    mensajes: [
      {
        usuarioId: d.creadoPor,
        texto: `✅ Hora confirmada para el ${fmtFecha(d.fechaCita)} a las ${d.horaCita} hrs (${modLabel}). Técnico asignado: ${tec?.nombre ?? 'Por asignar'}.${d.direccionRetiro ? ` Retiro en: ${d.direccionRetiro}.` : ''}`,
        interno: false,
        fecha: ahora(),
      },
    ],
    creado: ahora(),
  }
  db.tickets.push(ticket)

  const ot = crearOT(db, {
    titulo: `${d.tituloServicio} (${d.horaCita} hrs) — ${eqObj ? `${eqObj.marca} ${eqObj.modelo}` : cli?.nombre ?? 'Cliente'}`,
    descripcion: `Hora agendada por ${emp?.razonSocial ?? cli?.nombre ?? 'Cliente Natural'} para el ${fmtFecha(d.fechaCita)} a las ${d.horaCita} hrs · Modalidad: ${modLabel}.${d.direccionRetiro ? `\n📍 Dirección de Retiro: ${d.direccionRetiro}` : ''}${d.sintomasOComentarios ? `\nNotas: ${d.sintomasOComentarios}` : ''}`,
    tipo: 'MANTENIMIENTO',
    prioridad: 'MEDIA',
    usuarioId: d.usuarioId,
    empresaId: d.empresaId,
    equipoIds: equipoId ? [equipoId] : [],
    tecnicoId: tecId,
    inicio: d.fechaCita,
    fin: addDays(d.fechaCita, 1),
    horaCita: d.horaCita,
    modalidadAtencion: d.modalidadAtencion,
    origen: 'TICKET',
    ticketId: ticket.id,
    total: d.montoEstimado,
    plantilla: true,
    creadoPor: d.creadoPor,
  })
  ot.direccionRetiro = d.direccionRetiro
  ticket.otId = ot.id

  // Vincular inmediatamente el servicio agendado a serviciosRealizados de la OT
  const srvCat = db.servicios.find(
    (s) =>
      (d.servicioCodigo && s.codigo === d.servicioCodigo) ||
      s.id === d.servicioId ||
      s.nombre.toLowerCase() === d.tituloServicio.toLowerCase() ||
      d.tituloServicio.toLowerCase().includes(s.nombre.toLowerCase()),
  )

  const srvItem: ItemOT = {
    id: `SRV-AGEND-${ot.id}`,
    codigo: srvCat?.codigo || d.servicioCodigo,
    servicioCodigo: srvCat?.codigo || d.servicioCodigo,
    descripcion: d.tituloServicio,
    cantidad: 1,
    precioUnitario: d.montoEstimado,
    tipoItem: 'SERVICIO',
    subtotal: d.montoEstimado,
    total: d.montoEstimado,
  }
  ot.serviciosRealizados = [srvItem]
  ot.total = d.montoEstimado
  ot.costoTotal = d.montoEstimado

  if (cli?.email) {
    enviarCorreo(db, {
      tipo: 'ESTADO_OT',
      de: `${db.config.razonSocial} <${db.config.email}>`,
      para: cli.email,
      cc: db.config.email,
      asunto: `Confirmación de Hora Agendada (${fmtFecha(d.fechaCita)} · ${d.horaCita} hrs) — ${ot.codigo} | ${db.config.razonSocial}`,
      cuerpo: `Hola ${cli.nombre},\n\nTu hora de mantención en ${db.config.razonSocial} ha quedado confirmada:\n\n• Orden de Trabajo: ${ot.codigo}\n• Servicio: ${d.tituloServicio}\n• Fecha reservada: ${fmtFecha(d.fechaCita)}\n• Bloque horario: ${d.horaCita} hrs\n• Modalidad: ${modLabel}${d.direccionRetiro ? `\n• Dirección de Retiro / Domicilio: ${d.direccionRetiro}` : ''}\n• Equipo: ${eqDesc}\n• Técnico responsable: ${tec?.nombre ?? 'Equipo Técnico PCG SPA'}\n• Valor estimado: $${d.montoEstimado.toLocaleString('es-CL')}\n\nContacto Laboratorio PCG SPA: ${db.config.email} · WhatsApp: ${db.config.telefono}.\n\n¡Te esperamos!\n${db.config.razonSocial}`,
    })
  }

  return { ot, ticket }
}

export function aceptarCotizacion(
  db: DB,
  cotId: number,
  porUsuarioId: number,
  plan?: {
    inicio?: string
    fin?: string
    tecnicoId?: number
    prioridad?: OT['prioridad']
    horaCita?: string
    modalidadAtencion?: 'LABORATORIO' | 'DOMICILIO'
    direccionRetiro?: string
  },
) {
  const c = db.cotizaciones.find((x) => x.id === cotId)
  if (!c) return
  c.estado = 'ACEPTADA'
  if (c.aceptadaDentroDePlazo === undefined || c.aceptadaDentroDePlazo === null) {
    c.aceptadaDentroDePlazo = (c.porcentajePagado ?? 0) >= 50
  }
  const t = db.tickets.find((x) => x.id === c.ticketId)
  if (t) {
    t.estado = 'ACEPTADO'
    if (plan?.inicio) t.fechaCita = plan.inicio
    if (plan?.horaCita) t.horaCita = plan.horaCita
    if (plan?.modalidadAtencion) t.modalidadAtencion = plan.modalidadAtencion
    if (plan?.direccionRetiro) t.direccionRetiro = plan.direccionRetiro
  }
  const inicio = plan?.inicio ?? c.planInicio ?? addDays(today(), 1)
  const fin = plan?.fin ?? c.planFin ?? addDays(inicio, 3)
  const javierTec = db.usuarios.find((u) => u.nombre.toLowerCase().includes('javier'))
  const defaultWorkerId = javierTec?.id ?? db.usuarios.find((u) => (u.rol === 'WORKER' || u.rol === 'ADMIN') && u.activo)?.id ?? 1
  const tieneDiseno = (c.items ?? []).some((it) =>
    /DIS-|AV-|logo|tarjeta|branding|foto|video/i.test(
      (it.servicioCodigo ?? '') + ' ' + (it.descripcion ?? '') + ' ' + (it.servicioId ? db.servicios.find((s) => s.id === it.servicioId)?.codigo ?? '' : ''),
    ),
  )
  const tecnicoId = plan?.tecnicoId !== undefined ? plan.tecnicoId : (c.planTecnicoId ?? (tieneDiseno && javierTec ? javierTec.id : defaultWorkerId))

  let targetOt: OT | undefined = undefined

  if (c.otId) {
    const existing = db.ots.find((o) => o.id === c.otId)
    if (existing) {
      targetOt = existing
      c.otIds = Array.from(new Set([...(c.otIds ?? []), existing.id]))
      existing.inicio = inicio
      existing.fin = fin
      existing.tecnicoId = tecnicoId
      if (plan?.horaCita) existing.horaCita = plan.horaCita
      if (plan?.modalidadAtencion) existing.modalidadAtencion = plan.modalidadAtencion
      if (plan?.direccionRetiro) existing.direccionRetiro = plan.direccionRetiro
      if (plan?.prioridad) existing.prioridad = plan.prioridad
      if (t) t.otId = existing.id
      for (const tarea of db.tareas.filter((x) => x.otId === existing.id)) {
        tarea.asignadoId = tecnicoId
      }
    }
  }

  if (!targetOt) {
    const eqEmpresa = c.empresaId ? db.equipos.filter((e) => e.empresaId === c.empresaId).map((e) => e.id) : []
    targetOt = crearOT(db, {
      titulo: t ? t.asunto : `Servicio según ${c.numero}`,
      descripcion: `Generada desde la cotización ${c.numero}${c.motivoDescuento ? ` · Descuento aplicado: ${c.motivoDescuento}` : ''}`,
      tipo: 'MANTENIMIENTO',
      prioridad: plan?.prioridad ?? 'MEDIA',
      usuarioId: c.usuarioId,
      empresaId: c.empresaId,
      equipoIds: t?.equipoIds.length ? t.equipoIds : eqEmpresa.slice(0, c.cantEquipos),
      tecnicoId,
      inicio,
      fin,
      horaCita: plan?.horaCita,
      modalidadAtencion: plan?.modalidadAtencion,
      origen: 'TICKET',
      ticketId: c.ticketId,
      cotizacionId: c.id,
      total: aplicaConvenio15DiasCot(c) ? c.total : c.subtotalNormal,
      plantilla: true,
      creadoPor: porUsuarioId,
    })
    if (plan?.direccionRetiro) targetOt.direccionRetiro = plan.direccionRetiro
  }

  // Si la OT no tiene servicios asociados o están sin precioUnitario, cargar y normalizar ítems de la cotización
  const list = targetOt.serviciosRealizados ?? []
  const needsFix = list.length === 0 || list.some((it: any) => it.precioUnitario === undefined || isNaN(Number(it.precioUnitario)))
  if (needsFix) {
    const modoConvenio = c.modo === 'CONVENIO'
    const sourceItems = (c.items && c.items.length > 0) ? c.items : (list.length > 0 ? list : [])
    targetOt.serviciosRealizados = sourceItems.map((it: any, idx) => {
      const srv = it.servicioId ? db.servicios.find((s) => s.id === it.servicioId) : undefined
      const pu = getItemPrice(it) || (modoConvenio ? (it.convenio ?? it.normal ?? srv?.tarifaCliente ?? 0) : (it.normal ?? it.convenio ?? srv?.tarifaCliente ?? 0))
      const cant = Math.max(1, Number(it.cantidad) || 1)
      return {
        id: String(it.id || idx + 1),
        codigo: it.codigo || srv?.codigo,
        servicioCodigo: it.servicioCodigo || srv?.codigo,
        descripcion: it.descripcion,
        cantidad: cant,
        precioUnitario: pu,
        tipoItem: (it.tipoItem as 'SERVICIO' | 'REPUESTO') || 'SERVICIO',
        subtotal: pu * cant,
        total: pu * cant,
      }
    })
    const tot = targetOt.serviciosRealizados.reduce((a, b) => a + (b.subtotal ?? b.precioUnitario * b.cantidad), 0)
    targetOt.total = tot
    targetOt.costoTotal = tot
  }

  // Tareas automáticas si la OT aún no tiene
  const tareasOt = db.tareas.filter((t) => t.otId === targetOt.id)
  if (tareasOt.length === 0) {
    crearTareasPlantilla(db, targetOt.id, tecnicoId, inicio, targetOt.tipo, targetOt.equipoIds[0])
  }

  c.otId = targetOt.id
  c.otIds = Array.from(new Set([...(c.otIds ?? []), targetOt.id]))
  c.planInicio = inicio
  c.planFin = fin
  c.planTecnicoId = tecnicoId

  const tecUser = db.usuarios.find((u) => u.id === tecnicoId)
  const horaStr = plan?.horaCita ? ` a las ${plan.horaCita} hrs` : (targetOt.horaCita ? ` a las ${targetOt.horaCita} hrs` : '')
  const modStr = (plan?.modalidadAtencion ?? targetOt.modalidadAtencion) === 'DOMICILIO' ? 'Retiro a Domicilio' : 'Laboratorio PCG SPA'

  if (t) {
    t.otId = targetOt.id
    t.estado = 'ACEPTADO'
    t.fechaCita = inicio
    if (plan?.horaCita) t.horaCita = plan.horaCita
    t.mensajes.push({
      usuarioId: porUsuarioId,
      texto: `🗓️ ¡Trabajo agendado con éxito! Cotización ${c.numero} aceptada y vinculada a la Orden de Trabajo ${targetOt.codigo}. Programada para el ${fmtFecha(inicio)}${horaStr} (${modStr}). Técnico asignado: ${tecUser?.nombre ?? 'Equipo Técnico PCG SPA'}.`,
      interno: false,
      fecha: ahora(),
    })
  }

  targetOt.historial.push({
    estado: targetOt.estado,
    fecha: ahora(),
    nota: `Trabajo agendado para el ${fmtFecha(inicio)}${horaStr} con técnico ${tecUser?.nombre ?? 'Técnico PCG'}`,
  })

  const cli = db.usuarios.find((u) => u.id === c.usuarioId)
  if (cli?.email) {
    enviarCorreo(db, {
      tipo: 'ESTADO_OT',
      de: `${db.config.razonSocial} <${db.config.email}>`,
      para: cli.email,
      cc: db.config.email,
      asunto: `Cotización ${c.numero} Aceptada → Orden de Trabajo ${targetOt.codigo} | ${db.config.razonSocial}`,
      cuerpo: `Hola ${cli.nombre},\n\nTu cotización ${c.numero} ha sido aprobada y convertida a la Orden de Trabajo ${targetOt.codigo}.\n\n• Fecha programada: ${fmtFecha(inicio)}${horaStr}\n• Modalidad: ${modStr}\n• Monto total: $${(aplicaConvenio15DiasCot(c) ? c.total : c.subtotalNormal).toLocaleString('es-CL')}\n\nPuedes consultar el estado de tu equipo desde tu portal de cliente.\n\nAtentamente,\n${db.config.razonSocial}`,
    })
  }

  return targetOt
}

export function calcularTotalServiciosOT(ot: OT): number {
  const list = ot.serviciosRealizados ?? []
  if (list.length > 0) {
    return list.reduce((acc, it) => acc + getItemSubtotal(it), 0)
  }
  return ot.total || ot.costoTotal || 0
}

export function emitirBoletaYEnviarCorreoOT(
  db: DB,
  otId: number,
  emailDestinoOverride?: string,
  enviadoPorNombre?: string,
): { folio: string; para: string; total: number; yaExistia: boolean } | null {
  const ot = db.ots.find((x) => x.id === otId)
  if (!ot) return null

  const cli = db.usuarios.find((u) => u.id === ot.usuarioId)
  const emp = ot.empresaId ? db.empresas.find((e) => e.id === ot.empresaId) : undefined
  const tec = db.usuarios.find((u) => u.id === ot.tecnicoId)
  const equiposDesc = ot.equipoIds
    .map((id) => {
      const e = db.equipos.find((x) => x.id === id)
      return e ? `${e.codigo} (${e.marca} ${e.modelo})` : null
    })
    .filter(Boolean)
    .join(', ')

  const items: ItemOT[] =
    ot.serviciosRealizados && ot.serviciosRealizados.length > 0
      ? ot.serviciosRealizados
      : [
          {
            id: `ITEM-BASE-${ot.id}`,
            descripcion: ot.titulo,
            cantidad: 1,
            precioUnitario: ot.total || ot.costoTotal || 0,
            subtotal: ot.total || ot.costoTotal || 0,
          },
        ]

  const totalBoleta = items.reduce(
    (acc, it) => acc + (it.subtotal ?? it.total ?? it.precioUnitario * it.cantidad),
    0,
  )
  ot.total = totalBoleta
  ot.costoTotal = totalBoleta

  const esEmpresa = Boolean(emp)
  const folio = ot.numeroFactura?.trim() || (esEmpresa ? `FAC-${1050 + ot.id}` : `BOL-${1000 + ot.id}`)
  ot.numeroFactura = folio

  if (!db.facturas) db.facturas = []
  const existingFac = db.facturas.find((f) => f.otId === ot.id || f.folio === folio)
  const neto = Math.round(totalBoleta / 1.19)
  const iva = Math.max(0, totalBoleta - neto)
  const hoy = today()
  const resumenTrabajos = items.map((it) => `${it.cantidad}x ${it.descripcion}`).join(', ')

  if (existingFac) {
    existingFac.montoNeto = neto
    existingFac.montoIva = iva
    existingFac.montoTotal = totalBoleta
    existingFac.concepto = `${ot.titulo} (${ot.codigo}) — ${resumenTrabajos}`
    if (ot.estadoPago === 'PAGADO') {
      existingFac.montoPagado = totalBoleta
      existingFac.estado = 'PAGADA'
      existingFac.fechaUltimoPago = existingFac.fechaUltimoPago ?? hoy
    }
  } else {
    const nuevoDoc: FacturaCuenta = {
      id: nextId(db.facturas),
      folio,
      direccion: 'POR_COBRAR',
      tipoDoc: esEmpresa ? 'FACTURA_AFECTA' : 'BOLETA',
      empresaId: ot.empresaId,
      usuarioId: ot.usuarioId,
      otId: ot.id,
      contraparteNombre: emp?.razonSocial ?? cli?.nombre ?? 'Cliente Particular',
      contraparteRut: emp?.rut ?? cli?.rut ?? '—',
      concepto: `${ot.titulo} (${ot.codigo}) — ${resumenTrabajos}`,
      categoria: esEmpresa ? 'Servicio Técnico Empresas B2B' : 'Servicio Técnico Persona Natural',
      fechaEmision: hoy,
      fechaVencimiento: addDays(hoy, esEmpresa ? 15 : 5),
      montoNeto: neto,
      montoIva: iva,
      montoTotal: totalBoleta,
      montoPagado: ot.estadoPago === 'PAGADO' ? totalBoleta : 0,
      estado: ot.estadoPago === 'PAGADO' ? 'PAGADA' : 'PENDIENTE',
      metodoPago: ot.estadoPago === 'PAGADO' ? 'TRANSFERENCIA' : undefined,
      fechaUltimoPago: ot.estadoPago === 'PAGADO' ? hoy : undefined,
      notas: `Documento emitido al finalizar OT ${ot.codigo} por ${enviadoPorNombre ?? tec?.nombre ?? 'Equipo Técnico PCG SPA'}.`,
    }
    db.facturas.push(nuevoDoc)
  }

  const destinatario = (emailDestinoOverride?.trim() || cli?.email || '').trim()
  if (destinatario) {
    const lineasDetalle = items
      .map((it, idx) => {
        const sub = it.subtotal ?? it.total ?? it.precioUnitario * it.cantidad
        return `  ${idx + 1}. ${it.descripcion} (${it.cantidad} × ${fmtCLP(it.precioUnitario)}) ...... ${fmtCLP(sub)}`
      })
      .join('\n')

    const estadoTexto =
      ot.estadoPago === 'PAGADO' ? '✓ PAGADA / CANCELADA CONFORME' : '⏳ PENDIENTE DE PAGO / CONTRA ENTREGA'
    const cuerpo = [
      `Estimado/a ${cli?.nombre ?? 'Cliente'},`,
      '',
      `¡Tu equipo ha finalizado su atención técnica en ${db.config.razonSocial}!`,
      `Adjuntamos el detalle oficial de tu ${esEmpresa ? 'Factura / Orden de Cobro' : 'Boleta Electrónica de Servicios'} correspondiente a la Orden de Trabajo ${ot.codigo}:`,
      '',
      `══════════════════════════════════════════════════`,
      `  ${esEmpresa ? 'DOCUMENTO TRIBUTARIO' : 'BOLETA ELECTRÓNICA DE SERVICIOS'} Nº ${folio}`,
      `  Fecha Emisión: ${fmtFecha(hoy)}`,
      `  Cliente: ${emp?.razonSocial ?? cli?.nombre ?? 'Cliente Natural'} (RUT: ${emp?.rut ?? cli?.rut ?? '—'})`,
      equiposDesc ? `  Equipo(s): ${equiposDesc}` : null,
      `  Técnico a cargo: ${enviadoPorNombre ?? tec?.nombre ?? 'Equipo Técnico PCG SPA'}`,
      `══════════════════════════════════════════════════`,
      '',
      `DETALLE DE TRABAJOS Y SERVICIOS REALIZADOS:`,
      lineasDetalle,
      '',
      `--------------------------------------------------`,
      `  Subtotal Neto: ${fmtCLP(neto)} | IVA (19%): ${fmtCLP(iva)}`,
      `  TOTAL A PAGAR / BOLETA: ${fmtCLP(totalBoleta)} CLP`,
      `  Estado de Pago: ${estadoTexto}`,
      `--------------------------------------------------`,
      '',
      `Este trabajo cuenta con garantía técnica PCG SPA de ${db.config.condGarantiaDias} días sobre los servicios realizados.`,
      `Ante cualquier consulta o envío de comprobante, responde a ${db.config.email} o escríbenos al WhatsApp ${db.config.telefono}.`,
      '',
      `Muchas gracias por confiar en ${db.config.razonSocial}!`,
      `RUT: ${db.config.rut} · ${db.config.email}`,
    ]
      .filter((x) => x !== null)
      .join('\n')

    enviarCorreo(db, {
      tipo: 'ESTADO_OT',
      de: `${db.config.razonSocial} <${db.config.email}>`,
      para: destinatario,
      cc: db.config.email,
      asunto: `Boleta ${folio} y Detalle de Trabajos Realizados — OT ${ot.codigo} (${fmtCLP(totalBoleta)}) | ${db.config.razonSocial}`,
      cuerpo,
    })
  }

  ot.historial.push({
    estado: ot.estado,
    fecha: ahora(),
    nota: `🧾 Boleta ${folio} (${fmtCLP(totalBoleta)}) emitida y enviada por correo a ${destinatario || 'sin correo'}${enviadoPorNombre ? ` por ${enviadoPorNombre}` : ''}`,
  })

  return { folio, para: destinatario, total: totalBoleta, yaExistia: Boolean(existingFac) }
}

export function cambiarEstadoOT(
  db: DB,
  otId: number,
  estado: EstadoOT,
  nota = '',
  enviarBoleta = true,
) {
  const ot = db.ots.find((x) => x.id === otId)
  if (!ot || ot.estado === estado) return
  ot.estado = estado
  const defaultNota =
    estado === 'ENTREGADO'
      ? 'OT marcada como Terminada / Entregada'
      : estado === 'CANCELADA'
        ? 'OT marcada como Cancelada por administración'
        : 'Cambio de estado'
  ot.historial.push({ estado, fecha: ahora(), nota: nota || defaultNota })
  if (estado === 'ENTREGADO') {
    for (const t of db.tareas.filter((x) => x.otId === ot.id)) {
      if (t.estado !== 'HECHA') {
        t.estado = 'HECHA'
        t.hReal = t.hReal ?? t.hEst
      }
    }
    if (enviarBoleta) {
      emitirBoletaYEnviarCorreoOT(db, ot.id)
    }
  }
}

export function registrarIntervencion(db: DB, d: Omit<Intervencion, 'id' | 'fecha'>) {
  const i: Intervencion = { ...d, id: nextId(db.intervenciones), fecha: today() }
  db.intervenciones.push(i)
  const e = db.equipos.find((x) => x.id === d.equipoId)
  if (e && d.tipo === 'PREVENTIVO') {
    e.ultimaMantencion = i.fecha
    const prog = db.programas.find((p) => p.empresaId === e.empresaId && p.activo)
    e.proximaMantencion = addMonths(i.fecha, prog?.periodicidadMeses ?? 6)
  }
  return i
}

export function crearInforme(
  db: DB,
  d: Omit<Informe, 'id' | 'codigo' | 'fecha'>,
) {
  const inf: Informe = { ...d, id: nextId(db.informes), codigo: nextCode(db, 'INF'), fecha: today() }
  db.informes.push(inf)
  return inf
}

/** Ejecución del cron diario de cPanel: un correo por empresa con los equipos por vencer. */
export function procesarCron(db: DB) {
  const pend = calcAlertas(db).filter((a) => a.estado === 'PENDIENTE' && a.debeAvisar)
  const porEmpresa = new Map<number, typeof pend>()
  for (const a of pend) porEmpresa.set(a.empresaId, [...(porEmpresa.get(a.empresaId) ?? []), a])
  for (const [empresaId, lista] of porEmpresa) {
    const emp = db.empresas.find((e) => e.id === empresaId)
    const prog = db.programas.find((p) => p.empresaId === empresaId)
    const lineas = lista.map((a) => {
      const e = db.equipos.find((x) => x.id === a.equipoId)!
      return `• ${e.codigo} — ${e.marca} ${e.modelo} (${e.area}) · mantención sugerida: ${fmtFecha(a.programada)}`
    })
    enviarCorreo(db, {
      tipo: 'ALERTA_PREVENTIVA',
      para: prog?.emails || db.usuarios.find((u) => u.id === emp?.contactoId)?.email || '',
      cc: prog?.ccInterno ? db.config.email : undefined,
      asunto: `Aviso preventivo: ${lista.length} equipo(s) de ${emp?.razonSocial} requieren mantención`,
      cuerpo: `Estimados ${emp?.razonSocial}:\n\nLos siguientes equipos se acercan a su fecha de mantención preventiva:\n\n${lineas.join('\n')}\n\nPuedes agendar la mantención desde tu portal PCG con el botón "Agendar mantención".\n\n${db.config.razonSocial}`,
    })
    for (const a of lista) db.alertasEnviadas[a.key] = 'ENVIADA'
  }
  return pend.length
}

export function agendarMantencion(db: DB, u: Usuario, equipoIds: number[]) {
  const t = crearTicket(db, u, {
    tipo: 'MANTENCION',
    asunto: `Agendar mantención preventiva (${equipoIds.length} equipo${equipoIds.length > 1 ? 's' : ''})`,
    descripcion: 'Ticket creado desde un aviso preventivo.',
    equipoIds,
    cantEquipos: equipoIds.length,
  })
  for (const a of calcAlertas(db)) if (equipoIds.includes(a.equipoId)) db.alertasEnviadas[a.key] = 'AGENDADA'
  return t
}

export function tareaToggle(t: Tarea, estado: Tarea['estado']) {
  t.estado = estado
}


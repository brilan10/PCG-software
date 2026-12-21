import { useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { motion } from 'framer-motion'
import ExcelJS from 'exceljs'
import { API_URL, useStore } from '@/lib/store'
import type {
  DetalleItemMovimiento,
  DireccionFactura,
  FacturaCuenta,
  ItemInventario,
  MetodoPago,
  MovimientoCaja,
  RubroMovimiento,
  TipoDocFactura,
} from '@/lib/types'
import { addDays, diffDays, fmtCLP, fmtFecha, nextId, today } from '@/lib/util'
import { Badge, Btn, Card, Empty, Field, Kpi, Modal, Table, cx, inputCls, td } from '@/components/kit'
import {
  AnimatedNumber,
  AnimatedPillTabs,
  BackgroundBeamsHeader,
  SpotlightCard,
} from '@/components/aceternity'

const daysUntil = (fecha: string) => diffDays(fecha, today())

type TabFinanzas = 'CAJA' | 'COMISIONES' | 'COBRAR' | 'PAGAR' | 'SALDOS' | 'BANCO'

type AlertaFinanzas = {
  tone: 'rose' | 'emerald' | 'amber' | 'sky'
  icono: string
  titulo: string
  detalle: string
}

const RUBRO_CHIP_STYLE: Record<RubroMovimiento | 'TODOS', { idle: string; active: string }> = {
  TODOS: {
    idle: 'border-slate-300 bg-slate-100 text-slate-800 hover:bg-slate-200',
    active: 'border-slate-900 bg-slate-900 text-white shadow-sm',
  },
  EQUIPOS: {
    idle: 'border-sky-200 bg-sky-50 text-sky-900 hover:bg-sky-100',
    active: 'border-sky-600 bg-gradient-to-r from-sky-600 to-blue-600 text-white shadow-sm',
  },
  HERRAMIENTAS: {
    idle: 'border-violet-200 bg-violet-50 text-violet-900 hover:bg-violet-100',
    active: 'border-violet-600 bg-gradient-to-r from-violet-600 to-purple-600 text-white shadow-sm',
  },
  REPUESTOS: {
    idle: 'border-amber-200 bg-amber-50 text-amber-900 hover:bg-amber-100',
    active: 'border-amber-600 bg-gradient-to-r from-amber-500 to-orange-600 text-white shadow-sm',
  },
  INSUMOS: {
    idle: 'border-teal-200 bg-teal-50 text-teal-900 hover:bg-teal-100',
    active: 'border-teal-600 bg-gradient-to-r from-teal-600 to-cyan-600 text-white shadow-sm',
  },
  SOFTWARE: {
    idle: 'border-indigo-200 bg-indigo-50 text-indigo-900 hover:bg-indigo-100',
    active: 'border-indigo-600 bg-gradient-to-r from-indigo-600 to-blue-700 text-white shadow-sm',
  },
  OPERACION: {
    idle: 'border-rose-200 bg-rose-50 text-rose-900 hover:bg-rose-100',
    active: 'border-rose-600 bg-gradient-to-r from-rose-600 to-red-600 text-white shadow-sm',
  },
  COMBUSTIBLE: {
    idle: 'border-orange-200 bg-orange-50 text-orange-900 hover:bg-orange-100',
    active: 'border-orange-600 bg-gradient-to-r from-orange-500 to-amber-600 text-white shadow-sm',
  },
  ABONO_ADELANTO: {
    idle: 'border-amber-200 bg-amber-50 text-amber-900 hover:bg-amber-100',
    active: 'border-amber-600 bg-gradient-to-r from-amber-500 to-orange-600 text-white shadow-sm',
  },
  INGRESO_OT: {
    idle: 'border-emerald-200 bg-emerald-50 text-emerald-900 hover:bg-emerald-100',
    active: 'border-emerald-600 bg-gradient-to-r from-emerald-600 to-teal-600 text-white shadow-sm',
  },
  INGRESO_CONVENIO: {
    idle: 'border-green-200 bg-green-50 text-green-900 hover:bg-green-100',
    active: 'border-green-600 bg-gradient-to-r from-green-600 to-emerald-600 text-white shadow-sm',
  },
  CAPITAL: {
    idle: 'border-cyan-200 bg-cyan-50 text-cyan-900 hover:bg-cyan-100',
    active: 'border-cyan-700 bg-gradient-to-r from-cyan-600 to-teal-700 text-white shadow-sm',
  },
}

const TIPO_DOC_LABEL: Record<TipoDocFactura, string> = {
  FACTURA_AFECTA: 'Factura Afecta (19% IVA)',
  FACTURA_EXENTA: 'Factura Exenta',
  BOLETA: 'Boleta Electrónica',
  NOTA_COBRO: 'Nota de Cobro / OT',
  PROVEEDOR: 'Factura Proveedor',
}

export const RUBRO_META: Record<
  RubroMovimiento,
  { label: string; short: string; icon: string; tone: 'blue' | 'violet' | 'amber' | 'green' | 'red' | 'slate'; colorBar: string }
> = {
  EQUIPOS: {
    label: 'Compra de Equipos, PC, Servidores y Racks',
    short: 'Equipos / PC / Servidor',
    icon: '🖥️',
    tone: 'blue',
    colorBar: 'bg-sky-500',
  },
  HERRAMIENTAS: {
    label: 'Herramientas de Taller y Laboratorio',
    short: 'Herramientas',
    icon: '🛠️',
    tone: 'violet',
    colorBar: 'bg-violet-500',
  },
  REPUESTOS: {
    label: 'Repuestos y Componentes (PC, Servidores, Discos SAS, RAM ECC, Fuentes)',
    short: 'Repuestos / Componentes Servidor',
    icon: '🔩',
    tone: 'amber',
    colorBar: 'bg-amber-500',
  },
  INSUMOS: {
    label: 'Insumos de Taller (Pasta térmica, Alcohol, Limpieza)',
    short: 'Insumos de Taller',
    icon: '🧴',
    tone: 'blue',
    colorBar: 'bg-teal-500',
  },
  SOFTWARE: {
    label: 'Software y Licencias (Office, Antivirus)',
    short: 'Licencias',
    icon: '💿',
    tone: 'slate',
    colorBar: 'bg-indigo-500',
  },
  OPERACION: {
    label: 'Gastos Operacionales (Internet, Arriendo, Transporte)',
    short: 'Operación',
    icon: '🏢',
    tone: 'red',
    colorBar: 'bg-rose-500',
  },
  COMBUSTIBLE: {
    label: 'Combustible, Bencina y Peajes (Movilidad)',
    short: 'Combustible',
    icon: '⛽',
    tone: 'amber',
    colorBar: 'bg-orange-500',
  },
  ABONO_ADELANTO: {
    label: 'Abono / Adelanto a Trabajador',
    short: 'Abono / Adelanto',
    icon: '💸',
    tone: 'amber',
    colorBar: 'bg-amber-500',
  },
  INGRESO_OT: {
    label: 'Ingreso por Orden de Trabajo / Taller',
    short: 'Ingreso OT',
    icon: '🔧',
    tone: 'green',
    colorBar: 'bg-emerald-500',
  },
  INGRESO_CONVENIO: {
    label: 'Ingreso Convenio Corporativo B2B',
    short: 'Convenio B2B',
    icon: '🤝',
    tone: 'green',
    colorBar: 'bg-emerald-600',
  },
  CAPITAL: {
    label: 'Capital Operativo / Saldo Inicial',
    short: 'Capital',
    icon: '🏦',
    tone: 'green',
    colorBar: 'bg-teal-600',
  },
}

/** Infiere el rubro si un movimiento antiguo no tenía el campo `rubro` definido */
function resolveRubro(m: MovimientoCaja): RubroMovimiento {
  if (m.rubro === 'ABONO_ADELANTO' || m.esAbonoAdelanto) return 'ABONO_ADELANTO'
  const text = `${m.categoria} ${m.concepto} ${m.itemComprado ?? ''}`.toLowerCase()
  if (text.includes('abono') || text.includes('adelanto') || text.includes('anticipo')) {
    return 'ABONO_ADELANTO'
  }
  if (m.rubro) return m.rubro
  if (m.tipo === 'INGRESO') {
    if (text.includes('convenio')) return 'INGRESO_CONVENIO'
    if (text.includes('capital') || text.includes('inicial')) return 'CAPITAL'
    return 'INGRESO_OT'
  }
  if (text.includes('combustible') || text.includes('bencina') || text.includes('copec') || text.includes('shell') || text.includes('petrobras') || text.includes('peaje')) {
    return 'COMBUSTIBLE'
  }
  if (text.includes('herramienta') || text.includes('soldadura') || text.includes('multímetro') || text.includes('ifixit') || text.includes('soplador')) {
    return 'HERRAMIENTAS'
  }
  if (text.includes('notebook') || text.includes('laptop') || text.includes('monitor') || text.includes('pc ') || text.includes('compra de equipo')) {
    return 'EQUIPOS'
  }
  if (text.includes('pasta') || text.includes('alcohol') || text.includes('insumo') || text.includes('limpieza')) {
    return 'INSUMOS'
  }
  if (text.includes('licencia') || text.includes('office') || text.includes('antivirus') || text.includes('software')) {
    return 'SOFTWARE'
  }
  if (text.includes('ssd') || text.includes('ram') || text.includes('repuesto') || text.includes('fuente') || text.includes('hardware')) {
    return 'REPUESTOS'
  }
  return 'OPERACION'
}

/** Recupera el desglose por producto/precio unitario (nativo en itemsDetalle o inferido desde itemComprado + inventario) */
function resolveItemsDetalle(m: MovimientoCaja, inventario: ItemInventario[]): DetalleItemMovimiento[] {
  if (m.itemsDetalle && m.itemsDetalle.length > 0) return m.itemsDetalle
  if (!m.itemComprado?.trim()) return []

  const partes = m.itemComprado
    .split(/\s+\+\s+/)
    .map((p) => p.trim())
    .filter(Boolean)

  return partes.map((parte, idx) => {
    const match = /^(\d+)x\s+(.+)$/i.exec(parte)
    const cantidad = match
      ? Math.max(1, Number(match[1]) || 1)
      : partes.length === 1 && idx === 0
        ? Math.max(1, m.cantidad ?? 1)
        : 1
    const nombre = (match ? match[2] : parte).trim()
    const key = nombre.toLowerCase()

    const invMatch =
      inventario.find(
        (inv) =>
          inv.nombre.trim().toLowerCase() === key &&
          inv.fechaUltimaCompra === m.fecha &&
          inv.stockActual === cantidad,
      ) ?? inventario.find((inv) => inv.nombre.trim().toLowerCase() === key)

    const precioUnitario = invMatch?.costoUnitario
      ? invMatch.costoUnitario
      : partes.length === 1
        ? Math.round(m.monto / cantidad)
        : 0

    return {
      nombre,
      cantidad,
      precioUnitario,
      subtotal: precioUnitario * cantidad,
    }
  })
}

const RUBRO_HEX_COLOR: Record<RubroMovimiento, string> = {
  EQUIPOS: '#0ea5e9',
  HERRAMIENTAS: '#8b5cf6',
  REPUESTOS: '#f59e0b',
  INSUMOS: '#14b8a6',
  SOFTWARE: '#6366f1',
  OPERACION: '#f43f5e',
  COMBUSTIBLE: '#f97316',
  ABONO_ADELANTO: '#f59e0b',
  INGRESO_OT: '#10b981',
  INGRESO_CONVENIO: '#16a34a',
  CAPITAL: '#0891b2',
}

function drawRoundedRectPath(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
) {
  const rad = Math.min(r, w / 2, Math.abs(h) / 2)
  ctx.beginPath()
  ctx.moveTo(x + rad, y)
  ctx.lineTo(x + w - rad, y)
  ctx.quadraticCurveTo(x + w, y, x + w, y + rad)
  ctx.lineTo(x + w, y + h - rad)
  ctx.quadraticCurveTo(x + w, y + h, x + w - rad, y + h)
  ctx.lineTo(x + rad, y + h)
  ctx.quadraticCurveTo(x, y + h, x, y + h - rad)
  ctx.lineTo(x, y + rad)
  ctx.quadraticCurveTo(x, y, x + rad, y)
  ctx.closePath()
}

function createHiDpiCanvas(width: number, height: number) {
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  const ctx = canvas.getContext('2d')
  if (ctx) {
    ctx.fillStyle = '#ffffff'
    ctx.fillRect(0, 0, width, height)
    ctx.strokeStyle = '#cbd5e1'
    ctx.lineWidth = 2
    drawRoundedRectPath(ctx, 2, 2, width - 4, height - 4, 18)
    ctx.stroke()
  }
  return { canvas, ctx }
}

/** Gráfico 1: Comparativa Ingresos vs Egresos vs Beneficio Neto (estilo 04. Dashboard financiero) */
function renderChartIngresosVsEgresosPng(
  ingresos: number,
  egresos: number,
  neto: number,
  periodoTexto: string,
  count: number,
): string {
  const W = 1120
  const H = 620
  const { canvas, ctx } = createHiDpiCanvas(W, H)
  if (!ctx) return ''

  // Header
  ctx.fillStyle = '#0f172a'
  ctx.font = 'bold 26px system-ui, -apple-system, Segoe UI, sans-serif'
  ctx.fillText('Comparativa Financiera: Ingresos vs Egresos vs Beneficio Neto', 38, 54)
  ctx.fillStyle = '#64748b'
  ctx.font = '18px system-ui, -apple-system, Segoe UI, sans-serif'
  const margen = ingresos > 0 ? ((neto / ingresos) * 100).toFixed(1) : '0.0'
  ctx.fillText(`Período: ${periodoTexto}  ·  ${count} movimiento(s)  ·  Margen Beneficio: ${margen}%`, 38, 86)

  const chartL = 130
  const chartR = W - 60
  const chartT = 135
  const chartB = H - 105
  const chartW = chartR - chartL
  const chartH = chartB - chartT

  const maxAbs = Math.max(ingresos, egresos, Math.abs(neto), 10000)
  const minVal = neto < 0 ? neto * 1.15 : 0
  const maxVal = Math.max(ingresos, egresos, neto, 10000) * 1.18
  const span = Math.max(1, maxVal - minVal || maxAbs)
  const yZero = chartB - ((0 - minVal) / span) * chartH

  // Grid lines
  ctx.font = '15px system-ui, -apple-system, Segoe UI, sans-serif'
  for (let i = 0; i <= 5; i++) {
    const val = minVal + (span * i) / 5
    const y = chartB - (i / 5) * chartH
    ctx.strokeStyle = '#e2e8f0'
    ctx.lineWidth = 1.5
    ctx.setLineDash([6, 5])
    ctx.beginPath()
    ctx.moveTo(chartL, y)
    ctx.lineTo(chartR, y)
    ctx.stroke()
    ctx.setLineDash([])
    ctx.fillStyle = '#64748b'
    ctx.textAlign = 'right'
    ctx.fillText(fmtCLP(Math.round(val)), chartL - 14, y + 5)
  }

  // Zero line
  ctx.strokeStyle = '#475569'
  ctx.lineWidth = 2
  ctx.beginPath()
  ctx.moveTo(chartL, yZero)
  ctx.lineTo(chartR, yZero)
  ctx.stroke()

  const series = [
    { label: 'Suma de Ingresos (+)', val: ingresos, cTop: '#10b981', cBot: '#047857', textCol: '#047857' },
    { label: 'Suma de Gastos / Egresos (-)', val: egresos, cTop: '#f97316', cBot: '#e11d48', textCol: '#be123c' },
    {
      label: 'Beneficio / Saldo Neto',
      val: neto,
      cTop: neto >= 0 ? '#3b82f6' : '#f43f5e',
      cBot: neto >= 0 ? '#4338ca' : '#9f1239',
      textCol: neto >= 0 ? '#1d4ed8' : '#be123c',
    },
  ]

  const barW = 150
  const gap = (chartW - series.length * barW) / (series.length + 1)

  series.forEach((s, idx) => {
    const x = chartL + gap * (idx + 1) + barW * idx
    const yVal = chartB - ((s.val - minVal) / span) * chartH
    const topY = Math.min(yVal, yZero)
    const barH = Math.max(8, Math.abs(yZero - yVal))

    const grad = ctx.createLinearGradient(x, topY, x, topY + barH)
    grad.addColorStop(0, s.cTop)
    grad.addColorStop(1, s.cBot)
    ctx.fillStyle = grad
    drawRoundedRectPath(ctx, x, topY, barW, barH, 12)
    ctx.fill()

    ctx.textAlign = 'center'
    ctx.fillStyle = s.textCol
    ctx.font = 'bold 22px system-ui, -apple-system, Segoe UI, sans-serif'
    const labelY = s.val >= 0 ? topY - 12 : topY + barH + 26
    ctx.fillText(fmtCLP(s.val), x + barW / 2, labelY)

    ctx.fillStyle = '#0f172a'
    ctx.font = 'bold 17px system-ui, -apple-system, Segoe UI, sans-serif'
    ctx.fillText(s.label, x + barW / 2, chartB + 36)
  })

  ctx.textAlign = 'left'
  ctx.fillStyle = '#0f172a'
  ctx.font = 'bold 16px system-ui, -apple-system, Segoe UI, sans-serif'
  ctx.fillText(`PCG SPA · Margen Beneficio Neto sobre Ingresos: ${margen}%`, 38, H - 24)

  return canvas.toDataURL('image/png')
}

/** Gráfico 2: Distribución por Rubro / Categoría (Donut Chart + Leyenda con montos y %) */
function renderChartDistribucionRubrosPng(
  rubrosData: Array<{ label: string; egresos: number; ingresos: number; colorHex: string }>,
): string {
  const W = 1120
  const H = 620
  const { canvas, ctx } = createHiDpiCanvas(W, H)
  if (!ctx) return ''

  const totalEgr = rubrosData.reduce((a, r) => a + r.egresos, 0)
  const usarEgresos = totalEgr > 0
  const items = rubrosData
    .map((r) => ({
      label: r.label,
      val: usarEgresos ? r.egresos : r.ingresos,
      colorHex: r.colorHex,
    }))
    .filter((r) => r.val > 0)
    .sort((a, b) => b.val - a.val)

  const total = items.reduce((a, r) => a + r.val, 0)

  ctx.fillStyle = '#0f172a'
  ctx.font = 'bold 26px system-ui, -apple-system, Segoe UI, sans-serif'
  ctx.fillText(
    usarEgresos ? 'Distribución de Gastos / Egresos por Rubro' : 'Distribución de Ingresos por Rubro',
    38,
    54,
  )
  ctx.fillStyle = '#64748b'
  ctx.font = '18px system-ui, -apple-system, Segoe UI, sans-serif'
  ctx.fillText(
    usarEgresos
      ? 'Participación porcentual de cada categoría de gasto del período'
      : 'Participación porcentual de cada categoría de ingreso del período',
    38,
    86,
  )

  if (items.length === 0 || total <= 0) {
    ctx.fillStyle = '#64748b'
    ctx.font = 'bold 22px system-ui, -apple-system, Segoe UI, sans-serif'
    ctx.textAlign = 'center'
    ctx.fillText('Sin movimientos con monto positivo en el período seleccionado', W / 2, H / 2)
    ctx.textAlign = 'left'
    return canvas.toDataURL('image/png')
  }

  const cxPos = 270
  const cyPos = 350
  const outerR = 175
  const innerR = 96

  let angle = -Math.PI / 2
  items.forEach((it) => {
    const slice = (it.val / total) * Math.PI * 2
    ctx.beginPath()
    ctx.moveTo(cxPos, cyPos)
    ctx.arc(cxPos, cyPos, outerR, angle, angle + slice)
    ctx.closePath()
    ctx.fillStyle = it.colorHex
    ctx.fill()
    ctx.strokeStyle = '#ffffff'
    ctx.lineWidth = 3
    ctx.stroke()
    angle += slice
  })

  // Center hole
  ctx.beginPath()
  ctx.arc(cxPos, cyPos, innerR, 0, Math.PI * 2)
  ctx.fillStyle = '#ffffff'
  ctx.fill()

  ctx.textAlign = 'center'
  ctx.fillStyle = '#64748b'
  ctx.font = 'bold 16px system-ui, -apple-system, Segoe UI, sans-serif'
  ctx.fillText(usarEgresos ? 'TOTAL GASTOS' : 'TOTAL INGRESOS', cxPos, cyPos - 10)
  ctx.fillStyle = usarEgresos ? '#be123c' : '#047857'
  ctx.font = 'bold 26px system-ui, -apple-system, Segoe UI, sans-serif'
  ctx.fillText(fmtCLP(total), cxPos, cyPos + 24)

  // Right legend
  ctx.textAlign = 'left'
  const legX = 505
  const maxShow = items.slice(0, 7)
  let rowY = 155
  maxShow.forEach((it) => {
    const pct = ((it.val / total) * 100).toFixed(1)
    ctx.fillStyle = '#f8fafc'
    drawRoundedRectPath(ctx, legX, rowY, 575, 56, 10)
    ctx.fill()
    ctx.strokeStyle = '#e2e8f0'
    ctx.lineWidth = 1
    ctx.stroke()

    ctx.fillStyle = it.colorHex
    drawRoundedRectPath(ctx, legX + 14, rowY + 17, 22, 22, 6)
    ctx.fill()

    ctx.fillStyle = '#0f172a'
    ctx.font = 'bold 17px system-ui, -apple-system, Segoe UI, sans-serif'
    ctx.fillText(it.label, legX + 48, rowY + 34)

    ctx.textAlign = 'right'
    ctx.fillStyle = '#0f172a'
    ctx.font = 'bold 18px system-ui, -apple-system, Segoe UI, sans-serif'
    ctx.fillText(`${fmtCLP(it.val)}  (${pct}%)`, legX + 558, rowY + 34)
    ctx.textAlign = 'left'

    rowY += 66
  })

  return canvas.toDataURL('image/png')
}

/** Gráfico 3: Evolución Cronológica Ingresos vs Gastos y Beneficio por Fecha */
function renderChartEvolucionFechasPng(
  fechasData: Array<{ fechaLabel: string; ingresos: number; egresos: number; neto: number }>,
): string {
  const W = 1120
  const H = 620
  const { canvas, ctx } = createHiDpiCanvas(W, H)
  if (!ctx) return ''

  ctx.fillStyle = '#0f172a'
  ctx.font = 'bold 26px system-ui, -apple-system, Segoe UI, sans-serif'
  ctx.fillText('Evolución por Fecha: Ingresos vs Egresos / Gastos', 38, 54)
  ctx.fillStyle = '#64748b'
  ctx.font = '18px system-ui, -apple-system, Segoe UI, sans-serif'
  ctx.fillText('Flujo diario dentro del rango exportado', 38, 86)

  // Legend top right
  const legItems = [
    { label: 'Ingresos', col: '#10b981' },
    { label: 'Gastos / Egresos', col: '#e11d48' },
    { label: 'Saldo Neto Día', col: '#3b82f6' },
  ]
  let lx = W - 520
  legItems.forEach((li) => {
    ctx.fillStyle = li.col
    drawRoundedRectPath(ctx, lx, 38, 16, 16, 4)
    ctx.fill()
    ctx.fillStyle = '#334155'
    ctx.font = 'bold 15px system-ui, -apple-system, Segoe UI, sans-serif'
    ctx.fillText(li.label, lx + 24, 52)
    lx += 165
  })

  const slice = fechasData.slice(-12)
  if (slice.length === 0) {
    ctx.fillStyle = '#64748b'
    ctx.font = 'bold 22px system-ui, -apple-system, Segoe UI, sans-serif'
    ctx.textAlign = 'center'
    ctx.fillText('Sin fechas registradas en el rango seleccionado', W / 2, H / 2)
    ctx.textAlign = 'left'
    return canvas.toDataURL('image/png')
  }

  const chartL = 130
  const chartR = W - 45
  const chartT = 125
  const chartB = H - 85
  const chartW = chartR - chartL
  const chartH = chartB - chartT

  const maxPos = Math.max(...slice.map((d) => Math.max(d.ingresos, d.egresos, d.neto)), 10000) * 1.15
  const minVal = Math.min(0, ...slice.map((d) => d.neto)) * 1.1
  const span = Math.max(1, maxPos - minVal)
  const yZero = chartB - ((0 - minVal) / span) * chartH

  ctx.font = '14px system-ui, -apple-system, Segoe UI, sans-serif'
  for (let i = 0; i <= 5; i++) {
    const val = minVal + (span * i) / 5
    const y = chartB - (i / 5) * chartH
    ctx.strokeStyle = '#e2e8f0'
    ctx.lineWidth = 1.5
    ctx.setLineDash([5, 5])
    ctx.beginPath()
    ctx.moveTo(chartL, y)
    ctx.lineTo(chartR, y)
    ctx.stroke()
    ctx.setLineDash([])
    ctx.fillStyle = '#64748b'
    ctx.textAlign = 'right'
    ctx.fillText(fmtCLP(Math.round(val)), chartL - 12, y + 5)
  }

  ctx.strokeStyle = '#475569'
  ctx.lineWidth = 2
  ctx.beginPath()
  ctx.moveTo(chartL, yZero)
  ctx.lineTo(chartR, yZero)
  ctx.stroke()

  const groupW = chartW / slice.length
  const barW = Math.min(34, Math.max(12, groupW * 0.28))

  const linePts: Array<{ x: number; y: number }> = []
  slice.forEach((d, idx) => {
    const cxGroup = chartL + groupW * idx + groupW / 2
    const xIng = cxGroup - barW - 3
    const xEgr = cxGroup + 3

    const yIng = chartB - ((d.ingresos - minVal) / span) * chartH
    const yEgr = chartB - ((d.egresos - minVal) / span) * chartH
    const yNeto = chartB - ((d.neto - minVal) / span) * chartH
    linePts.push({ x: cxGroup, y: yNeto })

    if (d.ingresos > 0) {
      ctx.fillStyle = '#10b981'
      drawRoundedRectPath(ctx, xIng, yIng, barW, Math.max(4, yZero - yIng), 5)
      ctx.fill()
    }
    if (d.egresos > 0) {
      ctx.fillStyle = '#e11d48'
      drawRoundedRectPath(ctx, xEgr, yEgr, barW, Math.max(4, yZero - yEgr), 5)
      ctx.fill()
    }

    ctx.textAlign = 'center'
    ctx.fillStyle = '#334155'
    ctx.font = 'bold 13px system-ui, -apple-system, Segoe UI, sans-serif'
    ctx.fillText(d.fechaLabel, cxGroup, chartB + 26)
  })

  if (linePts.length > 0) {
    ctx.strokeStyle = '#2563eb'
    ctx.lineWidth = 3.5
    ctx.beginPath()
    linePts.forEach((p, idx) => {
      if (idx === 0) ctx.moveTo(p.x, p.y)
      else ctx.lineTo(p.x, p.y)
    })
    ctx.stroke()
    linePts.forEach((p) => {
      ctx.fillStyle = '#ffffff'
      ctx.beginPath()
      ctx.arc(p.x, p.y, 6, 0, Math.PI * 2)
      ctx.fill()
      ctx.strokeStyle = '#2563eb'
      ctx.lineWidth = 3
      ctx.stroke()
    })
  }

  ctx.textAlign = 'left'
  return canvas.toDataURL('image/png')
}

export default function FinanzasPage() {
  const { db, user, mutate, syncWithMySQL } = useStore()
  const isClient = user?.rol === 'CLIENTE_EMPRESA' || user?.rol === 'CLIENTE_PERSONA'

  const [tab, setTab] = useState<TabFinanzas>(isClient ? 'COBRAR' : 'CAJA')
  const [filtroEstado, setFiltroEstado] = useState<'TODAS' | 'CON_DEUDA' | 'VENCIDAS' | 'PAGADAS'>('TODAS')
  const [busqueda, setBusqueda] = useState('')

  // Filtros avanzados para Compras y Libro de Caja
  const [filtroTipoMov, setFiltroTipoMov] = useState<'TODOS' | 'EGRESO' | 'INGRESO'>('TODOS')
  const [filtroRubro, setFiltroRubro] = useState<'TODOS' | RubroMovimiento>('TODOS')
  const [filtroMetodo, setFiltroMetodo] = useState<'TODOS' | MetodoPago>('TODOS')
  const [filtroPeriodo, setFiltroPeriodo] = useState<'TODOS' | '7D' | '15D' | '30D'>('TODOS')
  const [filtroTecnico, setFiltroTecnico] = useState<string>('TODOS')
  const [busquedaCaja, setBusquedaCaja] = useState('')

  // Modales y Alertas visuales
  const [modalNuevaFactura, setModalNuevaFactura] = useState<DireccionFactura | null>(null)
  const [modalAbonoFactura, setModalAbonoFactura] = useState<FacturaCuenta | null>(null)
  const [modalMovimiento, setModalMovimiento] = useState<{
    tipoInicial: 'INGRESO' | 'EGRESO'
    rubroInicial?: RubroMovimiento
    editando?: MovimientoCaja
  } | null>(null)
  const [modalDetalleMov, setModalDetalleMov] = useState<MovimientoCaja | null>(null)
  const [confirmDeleteMov, setConfirmDeleteMov] = useState<MovimientoCaja | null>(null)
  const [modalExportarExcel, setModalExportarExcel] = useState(false)
  const [syncingBank, setSyncingBank] = useState(false)
  const [syncNotice, setSyncNotice] = useState<string | null>(null)
  const [alertaFinanzas, setAlertaFinanzas] = useState<AlertaFinanzas | null>(null)

  // Estados para Liquidación de Técnicos (70/30 Servicios · 30/70 Utilidad Ventas · Comisiones Proyectos)
  type PeriodoComisionTipo =
    | '1D'
    | '2D'
    | '3D'
    | '7D'
    | '15D'
    | 'MES_ACTUAL'
    | 'MES_ANTERIOR'
    | '30D'
    | 'CUSTOM'
    | 'HISTORIAL'

  const [periodoComision, setPeriodoComision] = useState<PeriodoComisionTipo>('MES_ACTUAL')
  const [fechaDesdeComision, setFechaDesdeComision] = useState<string>(today().slice(0, 8) + '01')
  const [fechaHastaComision, setFechaHastaComision] = useState<string>(today())
  const [tecnicoComisionSel, setTecnicoComisionSel] = useState<string>('TODOS')
  const [filtroTipoItemComision, setFiltroTipoItemComision] = useState<'TODOS' | 'SERVICIO' | 'REPUESTO' | 'PROYECTO'>('TODOS')
  const [modalPagoComision, setModalPagoComision] = useState<{
    tecnico: (typeof db.usuarios)[number]
    monto: number
    metodo?: MetodoPago
    nroDocumento?: string
    resumen: string
    cantServicios: number
    cantVentas: number
    cantProyectos: number
    periodoTexto: string
    devengadoTotal: number
    pagadoEnCajaPrevio: number
    saldoPendienteOriginal: number
  } | null>(null)

  const [modalHistorialPagosTecnico, setModalHistorialPagosTecnico] = useState<{
    tecnico: (typeof db.usuarios)[number]
    pagos: MovimientoCaja[]
    ultimoPago?: MovimientoCaja | null
    totalHistorico: number
  } | null>(null)

  const getPeriodoTexto = (p: PeriodoComisionTipo) => {
    switch (p) {
      case '1D':
        return `Hoy (1 Día · ${fmtFecha(today())})`
      case '2D':
        return 'Últimos 2 Días'
      case '3D':
        return 'Últimos 3 Días'
      case '7D':
        return 'Últimos 7 Días (Semanal)'
      case '15D':
        return 'Últimos 15 Días (Quincenal)'
      case 'MES_ACTUAL':
        return 'Mes Actual (Noviembre 2026)'
      case 'MES_ANTERIOR':
        return 'Mes Anterior (Octubre 2026)'
      case '30D':
        return 'Últimos 30 Días'
      case 'CUSTOM':
        return `Rango Libre (${fmtFecha(fechaDesdeComision)} al ${fmtFecha(fechaHastaComision)})`
      case 'HISTORIAL':
        return 'Historial Completo'
    }
  }

  // Facturas visibles según rol
  const facturasVisibles = useMemo(() => {
    const list = db.facturas ?? []
    if (user?.rol === 'CLIENTE_EMPRESA') {
      return list.filter((f) => f.direccion === 'POR_COBRAR' && f.empresaId === user.empresaId)
    }
    if (user?.rol === 'CLIENTE_PERSONA') {
      return list.filter((f) => f.direccion === 'POR_COBRAR' && f.usuarioId === user.id)
    }
    return list
  }, [db.facturas, user])

  const movimientos = db.movimientos ?? []

  // Cálculos financieros globales + desglose por rubro de compra
  const kpis = useMemo(() => {
    const totalIngresos = movimientos
      .filter((m) => m.tipo === 'INGRESO')
      .reduce((acc, m) => acc + m.monto, 0)
    const totalEgresos = movimientos
      .filter((m) => m.tipo === 'EGRESO')
      .reduce((acc, m) => acc + m.monto, 0)
    const cajaActual = totalIngresos - totalEgresos

    const gastoEquipos = movimientos
      .filter((m) => m.tipo === 'EGRESO' && resolveRubro(m) === 'EQUIPOS')
      .reduce((acc, m) => acc + m.monto, 0)
    const gastoHerramientas = movimientos
      .filter((m) => m.tipo === 'EGRESO' && resolveRubro(m) === 'HERRAMIENTAS')
      .reduce((acc, m) => acc + m.monto, 0)
    const gastoRepuestos = movimientos
      .filter((m) => m.tipo === 'EGRESO' && resolveRubro(m) === 'REPUESTOS')
      .reduce((acc, m) => acc + m.monto, 0)
    const gastoInsumosOp = movimientos
      .filter((m) => m.tipo === 'EGRESO' && ['INSUMOS', 'SOFTWARE', 'OPERACION'].includes(resolveRubro(m)))
      .reduce((acc, m) => acc + m.monto, 0)

    const porCobrarList = facturasVisibles.filter((f) => f.direccion === 'POR_COBRAR' && f.estado !== 'ANULADA')
    const porPagarList = facturasVisibles.filter((f) => f.direccion === 'POR_PAGAR' && f.estado !== 'ANULADA')

    const meDebenTotal = porCobrarList.reduce((acc, f) => acc + Math.max(0, f.montoTotal - f.montoPagado), 0)
    const deboPagarTotal = porPagarList.reduce((acc, f) => acc + Math.max(0, f.montoTotal - f.montoPagado), 0)

    const facturasPorCobrarAbiertas = porCobrarList.filter((f) => f.montoTotal > f.montoPagado)
    const facturasPorPagarAbiertas = porPagarList.filter((f) => f.montoTotal > f.montoPagado)

    const cobrarVencidas = facturasPorCobrarAbiertas.filter((f) => daysUntil(f.fechaVencimiento) < 0)
    const pagarVencidas = facturasPorPagarAbiertas.filter((f) => daysUntil(f.fechaVencimiento) < 0)

    const proyectado = cajaActual + meDebenTotal - deboPagarTotal

    return {
      totalIngresos,
      totalEgresos,
      cajaActual,
      gastoEquipos,
      gastoHerramientas,
      gastoRepuestos,
      gastoInsumosOp,
      meDebenTotal,
      deboPagarTotal,
      facturasPorCobrarAbiertas: facturasPorCobrarAbiertas.length,
      facturasPorPagarAbiertas: facturasPorPagarAbiertas.length,
      cobrarVencidas: cobrarVencidas.length,
      pagarVencidas: pagarVencidas.length,
      proyectado,
    }
  }, [facturasVisibles, movimientos])

  // Fondo de Combustible & Viáticos de Terreno (Movilidad de Vehículo PCG)
  const fondoCombustible = useMemo(() => {
    const facturasCobro = (db.facturas ?? []).filter((f) => f.direccion === 'POR_COBRAR' && f.estado !== 'ANULADA')
    const totalFacturado = facturasCobro.reduce((acc, f) => acc + (f.montoCombustible || 0), 0)
    const totalCobrado = facturasCobro.reduce((acc, f) => {
      const mc = f.montoCombustible || 0
      if (mc <= 0 || f.montoTotal <= 0) return acc
      const proporcion = Math.min(1, Math.max(0, f.montoPagado / f.montoTotal))
      return acc + Math.round(mc * proporcion)
    }, 0)
    const totalPorCobrar = Math.max(0, totalFacturado - totalCobrado)

    const egresosCombustible = (db.movimientos ?? []).filter((m) => {
      if (m.tipo !== 'EGRESO') return false
      const r = resolveRubro(m)
      const cat = (m.categoria || '').toLowerCase()
      const con = (m.concepto || '').toLowerCase()
      return (
        r === 'COMBUSTIBLE' ||
        cat.includes('combustible') ||
        cat.includes('bencina') ||
        con.includes('combustible') ||
        con.includes('bencina') ||
        con.includes('peaje') ||
        con.includes('copec') ||
        con.includes('shell') ||
        con.includes('petrobras')
      )
    })
    const totalGastado = egresosCombustible.reduce((acc, m) => acc + m.monto, 0)
    const saldoDisponible = totalCobrado - totalGastado

    return {
      totalFacturado,
      totalCobrado,
      totalPorCobrar,
      totalGastado,
      saldoDisponible,
      cantidadCargas: egresosCombustible.length,
      facturasConCombustible: facturasCobro.filter((f) => (f.montoCombustible || 0) > 0).length,
    }
  }, [db.facturas, db.movimientos])

  // Técnicos autorizados de PCG SPA para análisis de ganancias
  const tecnicosStaff = useMemo(
    () => db.usuarios.filter((u) => ['WORKER', 'ADMIN', 'DOC_PROCESS'].includes(u.rol) && u.activo),
    [db.usuarios],
  )

  const getTecnicosDeMovimiento = (m: MovimientoCaja): (typeof db.usuarios)[number][] => {
    const ids = new Set<number>()
    if (m.tecnicoId) ids.add(m.tecnicoId)
    if (m.colaboradorId) ids.add(m.colaboradorId)
    if (m.otId) {
      const ot = db.ots.find((o) => o.id === m.otId)
      if (ot?.tecnicoId) ids.add(ot.tecnicoId)
      if (ot?.colaboradorId) ids.add(ot.colaboradorId)
    }
    if (m.facturaId) {
      const f = db.facturas?.find((x) => x.id === m.facturaId)
      if (f?.otId) {
        const ot = db.ots.find((o) => o.id === f.otId)
        if (ot?.tecnicoId) ids.add(ot.tecnicoId)
        if (ot?.colaboradorId) ids.add(ot.colaboradorId)
      }
    }
    for (const t of tecnicosStaff) {
      const firstName = t.nombre.split(' ')[0].toLowerCase()
      if (m.concepto.toLowerCase().includes(firstName)) ids.add(t.id)
    }
    return Array.from(ids)
      .map((id) => db.usuarios.find((u) => u.id === id))
      .filter((u): u is (typeof db.usuarios)[number] => !!u)
  }

  const getTecnicoDeMovimiento = (m: MovimientoCaja) => {
    const list = getTecnicosDeMovimiento(m)
    return list[0]
  }

  // Movimientos filtrados según los filtros de análisis
  const movimientosFiltrados = useMemo(() => {
    const hoyStr = today()
    return [...movimientos]
      .filter((m) => {
        if (filtroTipoMov !== 'TODOS' && m.tipo !== filtroTipoMov) return false
        const r = resolveRubro(m)
        if (filtroRubro !== 'TODOS' && r !== filtroRubro) return false
        if (filtroMetodo !== 'TODOS' && m.metodo !== filtroMetodo) return false
        if (filtroPeriodo !== 'TODOS') {
          const diasAtras = Math.abs(diffDays(hoyStr, m.fecha))
          if (filtroPeriodo === '7D' && diasAtras > 7) return false
          if (filtroPeriodo === '15D' && diasAtras > 15) return false
          if (filtroPeriodo === '30D' && diasAtras > 30) return false
        }
        if (filtroTecnico !== 'TODOS') {
          const tecs = getTecnicosDeMovimiento(m)
          if (!tecs.some((t) => String(t.id) === filtroTecnico)) return false
        }
        if (busquedaCaja.trim()) {
          const q = busquedaCaja.toLowerCase()
          const hay = `${m.concepto} ${m.itemComprado ?? ''} ${m.categoria} ${m.contraparte} ${m.nroDocumento ?? ''} ${RUBRO_META[r].label}`.toLowerCase()
          if (!hay.includes(q)) return false
        }
        return true
      })
      .sort((a, b) => b.fecha.localeCompare(a.fecha) || b.id - a.id)
  }, [movimientos, filtroTipoMov, filtroRubro, filtroMetodo, filtroPeriodo, filtroTecnico, busquedaCaja, db.ots, db.facturas, db.usuarios, tecnicosStaff])

  // Motor de Liquidaciones y Comisiones (70% Mano de Obra / 30% Utilidad Repuestos / Comisiones Proyectos)
  const liquidacionesData = useMemo(() => {
    const ahora = new Date()
    const anioActual = ahora.getFullYear()
    const mesActual = ahora.getMonth() // 0 a 11

    const ots = db.ots ?? []
    const proyectos = db.proyectosWeb ?? []
    const movimientosDb = db.movimientos ?? []

    // Función unificada para filtrar por período flexible (1D, 2D, 3D, 7D, 15D, MES, etc.)
    const filtrarPorPeriodo = (fechaStr?: string) => {
      if (!fechaStr) return true
      const f = fechaStr.slice(0, 10)
      const d = new Date(f + 'T12:00:00')
      if (isNaN(d.getTime())) return true

      if (periodoComision === '1D') {
        return f === today()
      }
      if (periodoComision === '2D') {
        const diff = diffDays(today(), f)
        return diff >= 0 && diff <= 1
      }
      if (periodoComision === '3D') {
        const diff = diffDays(today(), f)
        return diff >= 0 && diff <= 2
      }
      if (periodoComision === '7D') {
        const diff = diffDays(today(), f)
        return diff >= 0 && diff <= 6
      }
      if (periodoComision === '15D') {
        const diff = diffDays(today(), f)
        return diff >= 0 && diff <= 14
      }
      if (periodoComision === '30D') {
        const diff = diffDays(today(), f)
        return diff >= 0 && diff <= 29
      }
      if (periodoComision === 'MES_ACTUAL') {
        return d.getFullYear() === anioActual && d.getMonth() === mesActual
      }
      if (periodoComision === 'MES_ANTERIOR') {
        const mesAnt = mesActual === 0 ? 11 : mesActual - 1
        const anioAnt = mesActual === 0 ? anioActual - 1 : anioActual
        return d.getFullYear() === anioAnt && d.getMonth() === mesAnt
      }
      if (periodoComision === 'CUSTOM') {
        if (fechaDesdeComision && f < fechaDesdeComision) return false
        if (fechaHastaComision && f > fechaHastaComision) return false
        return true
      }
      return true // HISTORIAL
    }

    // Filtrar OTs según el período seleccionado
    const otsEnPeriodo = ots.filter((ot) => {
      const fechaStr = ot.fin || ot.inicio || ot.creado || ''
      return filtrarPorPeriodo(fechaStr)
    })

    // Filtrar Proyectos Web según el período seleccionado
    const proyectosEnPeriodo = proyectos.filter((p) => {
      const fechaStr = p.fechaEntrega || p.fechaInicio || ''
      return filtrarPorPeriodo(fechaStr)
    })

    // Filtrar Egresos de Caja según el período seleccionado
    const movimientosEgresoEnPeriodo = movimientosDb.filter((m) => {
      if (m.tipo !== 'EGRESO') return false
      return filtrarPorPeriodo(m.fecha)
    })

    // Construir liquidación para cada técnico del staff
    const tecnicosCalculados = tecnicosStaff.map((tec) => {
      let cantServicios = 0
      let cantVentas = 0
      let totalServiciosFacturado = 0
      let totalVentasFacturado = 0
      let totalCostoVentas = 0
      let totalUtilidadVentas = 0
      let comisionServicios = 0
      let comisionVentas = 0
      let margenPCG = 0

      type DetalleItemLiq = {
        otId: number
        otCodigo: string
        otTitulo: string
        fecha: string
        clienteNombre: string
        itemDescripcion: string
        tipoItem: 'SERVICIO' | 'REPUESTO'
        cantidad: number
        precioUnitario: number
        costoUnitario: number
        subtotal: number
        gananciaTotal: number
        comisionTecnico: number
        margenPCG: number
        esCompartido: boolean
        rolEnOT: 'LIDER' | 'COLABORADOR'
        otroTecnicoNombre?: string
      }

      const detalleItems: DetalleItemLiq[] = []

      otsEnPeriodo.forEach((ot) => {
        const esLider = ot.tecnicoId === tec.id
        const esColab = ot.colaboradorId === tec.id
        if (!esLider && !esColab) return

        const tieneColaborador = !!(ot.tecnicoId && ot.colaboradorId && ot.tecnicoId !== ot.colaboradorId)
        const divisor = tieneColaborador ? 2 : 1
        const rolEnOT: 'LIDER' | 'COLABORADOR' = esLider ? 'LIDER' : 'COLABORADOR'
        const otroTecId = esLider ? ot.colaboradorId : ot.tecnicoId
        const otroTec = otroTecId ? db.usuarios.find((u) => u.id === otroTecId) : undefined

        const cli = db.usuarios.find((u) => u.id === ot.usuarioId)
        const emp = ot.empresaId ? db.empresas.find((e) => e.id === ot.empresaId) : undefined
        const clienteNombre = emp?.razonSocial ?? cli?.nombre ?? 'Cliente Particular'

        const rawItems =
          ot.serviciosRealizados && ot.serviciosRealizados.length > 0
            ? ot.serviciosRealizados
            : [
              {
                descripcion: ot.titulo || 'Servicio técnico de mantención y taller',
                cantidad: 1,
                precioUnitario: ot.total || 0,
                subtotal: ot.total || 0,
                tipoItem: 'SERVICIO' as const,
              },
            ]

        rawItems.forEach((it) => {
          const sub = it.subtotal ?? (it.cantidad || 1) * (it.precioUnitario || 0)
          const descLower = (it.descripcion || '').toLowerCase()
          const isRepuesto =
            it.tipoItem === 'REPUESTO' ||
            (it.costoUnitario !== undefined && it.costoUnitario > 0) ||
            /disco|ssd|ram|memoria|fuente|pantalla|teclado|cargador|repuesto|gpu|placa|cooler|fan|adaptador/i.test(descLower)

          if (isRepuesto) {
            cantVentas += it.cantidad || 1
            const costoUnit = it.costoUnitario ?? Math.round((it.precioUnitario || 0) * 0.6)
            const costoTot = costoUnit * (it.cantidad || 1)
            const utilidad = Math.max(0, sub - costoTot)
            const comisionTecTotal = Math.round(utilidad * 0.3)
            const comisionParaEsteTec = Math.round(comisionTecTotal / divisor)
            const margenParaPCG = Math.round((utilidad * 0.7) / divisor) + Math.round(costoTot / divisor)

            totalVentasFacturado += Math.round(sub / divisor)
            totalCostoVentas += Math.round(costoTot / divisor)
            totalUtilidadVentas += Math.round(utilidad / divisor)
            comisionVentas += comisionParaEsteTec
            margenPCG += margenParaPCG

            detalleItems.push({
              otId: ot.id,
              otCodigo: ot.codigo,
              otTitulo: ot.titulo,
              fecha: ot.fin || ot.inicio || ot.creado,
              clienteNombre,
              itemDescripcion: it.descripcion,
              tipoItem: 'REPUESTO',
              cantidad: it.cantidad || 1,
              precioUnitario: it.precioUnitario || 0,
              costoUnitario: costoUnit,
              subtotal: sub,
              gananciaTotal: utilidad,
              comisionTecnico: comisionParaEsteTec,
              margenPCG: Math.round(utilidad * 0.7) + costoTot,
              esCompartido: tieneColaborador,
              rolEnOT,
              otroTecnicoNombre: otroTec?.nombre,
            })
          } else {
            cantServicios += it.cantidad || 1
            const comisionTecTotal = Math.round(sub * 0.7)
            const comisionParaEsteTec = Math.round(comisionTecTotal / divisor)
            const margenParaPCG = Math.round((sub * 0.3) / divisor)

            totalServiciosFacturado += Math.round(sub / divisor)
            comisionServicios += comisionParaEsteTec
            margenPCG += margenParaPCG

            detalleItems.push({
              otId: ot.id,
              otCodigo: ot.codigo,
              otTitulo: ot.titulo,
              fecha: ot.fin || ot.inicio || ot.creado,
              clienteNombre,
              itemDescripcion: it.descripcion,
              tipoItem: 'SERVICIO',
              cantidad: it.cantidad || 1,
              precioUnitario: it.precioUnitario || 0,
              costoUnitario: 0,
              subtotal: sub,
              gananciaTotal: sub,
              comisionTecnico: comisionParaEsteTec,
              margenPCG: Math.round(sub * 0.3),
              esCompartido: tieneColaborador,
              rolEnOT,
              otroTecnicoNombre: otroTec?.nombre,
            })
          }
        })
      })

      // Detalle y Comisiones de Proyectos Web & Software
      type DetalleProyectoLiq = {
        id: number
        codigo: string
        nombreProyecto: string
        clienteNombre: string
        valorProyecto: number
        montoCobrado: number
        estadoCobro: string
        tipoComision: 'PORCENTAJE' | 'MONTO_FIJO'
        porcentaje?: number
        montoFijo?: number
        montoComision: number
        clientePagoCompleto: boolean
        estadoComision: 'HABILITADA' | 'EN_ESPERA_CLIENTE'
        fecha: string
      }

      let cantProyectosHabilitados = 0
      let cantProyectosEnEspera = 0
      let comisionProyectosHabilitada = 0
      let comisionProyectosEnEspera = 0
      const detalleProyectos: DetalleProyectoLiq[] = []

      proyectosEnPeriodo.forEach((p) => {
        const esBeneficiario =
          p.comisionTecnicoId === tec.id || (!p.comisionTecnicoId && p.responsableId === tec.id)
        if (!esBeneficiario) return

        const valProy = p.valorProyecto || 0
        const cobrado = p.montoCobrado || 0
        const clientePagoCompleto = p.estadoCobro === 'PAGADO' || (valProy > 0 && cobrado >= valProy)

        const tipoComision: 'PORCENTAJE' | 'MONTO_FIJO' = p.comisionModo ?? 'PORCENTAJE'
        const pct = p.comisionPorcentaje ?? 30
        const fijo = p.comisionMontoFijo ?? 0

        const montoComision =
          tipoComision === 'PORCENTAJE'
            ? Math.round((valProy * pct) / 100)
            : fijo

        if (clientePagoCompleto) {
          cantProyectosHabilitados++
          comisionProyectosHabilitada += montoComision
          margenPCG += Math.max(0, valProy - montoComision)
        } else {
          cantProyectosEnEspera++
          comisionProyectosEnEspera += montoComision
        }

        detalleProyectos.push({
          id: p.id,
          codigo: p.codigo,
          nombreProyecto: p.nombreProyecto,
          clienteNombre: p.clienteNombre || 'Cliente',
          valorProyecto: valProy,
          montoCobrado: cobrado,
          estadoCobro: p.estadoCobro || 'PENDIENTE',
          tipoComision,
          porcentaje: pct,
          montoFijo: fijo,
          montoComision,
          clientePagoCompleto,
          estadoComision: clientePagoCompleto ? 'HABILITADA' : 'EN_ESPERA_CLIENTE',
          fecha: p.fechaEntrega || p.fechaInicio || '',
        })
      })

      // Devengado Total: Servicios + Repuestos + Proyectos habilitados (que el cliente ya pagó)
      const totalDevengado = comisionServicios + comisionVentas + comisionProyectosHabilitada

      // Egresos Pagados en Caja a este técnico en este período
      const pagosEnCaja = movimientosEgresoEnPeriodo.filter((m) => {
        const matchId = m.tecnicoId === tec.id
        const matchNombre =
          m.contraparte &&
          tec.nombre &&
          m.contraparte.toLowerCase().includes(tec.nombre.toLowerCase().split(' ')[0])
        const matchConcepto =
          m.concepto &&
          tec.nombre &&
          m.concepto.toLowerCase().includes(tec.nombre.toLowerCase().split(' ')[0])
        const esLiquidacion =
          m.categoria === 'Sueldos / Comisiones Técnicos' ||
          (m.concepto &&
            (m.concepto.toLowerCase().includes('liquidaci') ||
              m.concepto.toLowerCase().includes('comision')))
        return (matchId || matchNombre || matchConcepto) && esLiquidacion
      })

      // Devengado total que ya fue liquidado / cubierto mediante liquidaciones cerradas en este período
      // (considera el líquido pagado + deudas descontadas + retención voluntaria guardada para la empresa)
      const totalDevengadoLiquidado = pagosEnCaja.reduce((acc, m) => {
        if (m.esLiquidacionCerrada) {
          if (m.devengadoOriginal && m.devengadoOriginal > 0) {
            return acc + m.devengadoOriginal
          }
          const cubierto = m.monto + (m.descuentoVoluntario || 0) + (m.deudasDescontadas || 0)
          if (cubierto > 0) return acc + cubierto
        }
        const brutoMatch = m.concepto?.match(/\[Bruto:\s*\$?([\d.]+)/i)
        if (brutoMatch) {
          const val = Number(brutoMatch[1].replace(/\./g, ''))
          if (val > 0) return acc + val
        }
        return acc + m.monto
      }, 0)

      const totalPagadoEnCaja = pagosEnCaja.reduce((acc, m) => acc + m.monto, 0)
      const yaLiquidadoCompleto =
        pagosEnCaja.length > 0 &&
        (totalDevengadoLiquidado >= totalDevengado ||
          pagosEnCaja.some(
            (m) => m.esLiquidacionCerrada && (m.devengadoOriginal ?? 0) >= totalDevengado,
          ))

      const saldoPendiente = yaLiquidadoCompleto
        ? 0
        : Math.max(0, totalDevengado - Math.max(totalPagadoEnCaja, totalDevengadoLiquidado))

      // Historial COMPLETO de pagos de liquidación a este técnico (toda la historia)
      const todosLosPagosHistoricos = movimientosDb
        .filter((m) => {
          if (m.tipo !== 'EGRESO') return false
          const matchId = m.tecnicoId === tec.id
          const matchNombre =
            m.contraparte &&
            tec.nombre &&
            m.contraparte.toLowerCase().includes(tec.nombre.toLowerCase().split(' ')[0])
          const matchConcepto =
            m.concepto &&
            tec.nombre &&
            m.concepto.toLowerCase().includes(tec.nombre.toLowerCase().split(' ')[0])
          const esLiquidacion =
            m.categoria === 'Sueldos / Comisiones Técnicos' ||
            (m.concepto &&
              (m.concepto.toLowerCase().includes('liquidaci') ||
                m.concepto.toLowerCase().includes('comision')))
          return (matchId || matchNombre || matchConcepto) && esLiquidacion
        })
        .sort((a, b) => b.fecha.localeCompare(a.fecha) || b.id - a.id)

      const ultimoPago = todosLosPagosHistoricos[0] || null
      const totalHistoricoPagado = todosLosPagosHistoricos.reduce((acc, m) => acc + m.monto, 0)

      let estadoLiquidacion: 'PAGADO' | 'PARCIAL' | 'PENDIENTE' | 'AL_DIA' = 'AL_DIA'
      if (totalDevengado > 0) {
        if (saldoPendiente === 0 && (totalPagadoEnCaja > 0 || totalDevengadoLiquidado > 0 || yaLiquidadoCompleto)) {
          estadoLiquidacion = 'PAGADO'
        } else if (totalPagadoEnCaja > 0 && saldoPendiente > 0) {
          estadoLiquidacion = 'PARCIAL'
        } else {
          estadoLiquidacion = 'PENDIENTE'
        }
      } else if (totalPagadoEnCaja > 0) {
        estadoLiquidacion = 'PAGADO'
      }

      return {
        tecnico: tec,
        cantServicios,
        cantVentas,
        totalServiciosFacturado,
        comisionServicios,
        totalVentasFacturado,
        totalCostoVentas,
        totalUtilidadVentas,
        comisionVentas,
        cantProyectosHabilitados,
        cantProyectosEnEspera,
        comisionProyectosHabilitada,
        comisionProyectosEnEspera,
        detalleProyectos,
        totalDevengado,
        totalPagar: totalDevengado, // compatibilidad
        totalPagadoEnCaja,
        totalDevengadoLiquidado,
        yaLiquidadoCompleto,
        saldoPendiente,
        estadoLiquidacion,
        pagosEnCaja,
        todosLosPagosHistoricos,
        ultimoPago,
        totalHistoricoPagado,
        margenPCG,
        detalleItems,
      }
    })

    const totalDevengadoGlobal = tecnicosCalculados.reduce((a, t) => a + t.totalDevengado, 0)
    const totalPagadoGlobal = tecnicosCalculados.reduce((a, t) => a + t.totalPagadoEnCaja, 0)
    const totalPendienteGlobal = tecnicosCalculados.reduce((a, t) => a + t.saldoPendiente, 0)
    const totalMargenPCGGlobal = tecnicosCalculados.reduce((a, t) => a + t.margenPCG, 0)
    const totalServiciosGlobal = tecnicosCalculados.reduce((a, t) => a + t.cantServicios, 0)
    const totalVentasGlobal = tecnicosCalculados.reduce((a, t) => a + t.cantVentas, 0)
    const totalProyectosGlobal = tecnicosCalculados.reduce((a, t) => a + t.cantProyectosHabilitados, 0)

    return {
      periodo: periodoComision,
      tecnicos: tecnicosCalculados,
      totalComisionesGlobal: totalDevengadoGlobal,
      totalDevengadoGlobal,
      totalPagadoGlobal,
      totalPendienteGlobal,
      totalMargenPCGGlobal,
      totalServiciosGlobal,
      totalVentasGlobal,
      totalProyectosGlobal,
    }
  }, [
    db.ots,
    db.proyectosWeb,
    db.movimientos,
    db.usuarios,
    db.empresas,
    periodoComision,
    fechaDesdeComision,
    fechaHastaComision,
    tecnicosStaff,
  ])

  const resumenFiltroCaja = useMemo(() => {
    const ing = movimientosFiltrados.filter((m) => m.tipo === 'INGRESO').reduce((a, m) => a + m.monto, 0)
    const egr = movimientosFiltrados.filter((m) => m.tipo === 'EGRESO').reduce((a, m) => a + m.monto, 0)
    return { ing, egr, neto: ing - egr, count: movimientosFiltrados.length }
  }, [movimientosFiltrados])

  const handleExportarLiquidacionesExcel = async () => {
    const wb = new ExcelJS.Workbook()
    const wsResumen = wb.addWorksheet('Resumen Liquidaciones')
    wsResumen.columns = [
      { width: 10 },
      { width: 28 },
      { width: 22 },
      { width: 14 },
      { width: 18 },
      { width: 14 },
      { width: 18 },
      { width: 20 },
      { width: 20 },
      { width: 20 },
      { width: 20 },
      { width: 18 },
      { width: 20 },
    ]

    wsResumen.addRow(['PCG SPA — LIQUIDACIÓN DE COMISIONES Y REPARTO DE UTILIDADES TÉCNICOS'])
    wsResumen.addRow([`Período: ${getPeriodoTexto(periodoComision)} · Fecha de Emisión: ${fmtFecha(today())}`])
    wsResumen.addRow([])

    const headRes = wsResumen.addRow([
      'ID Téc.',
      'Nombre Técnico',
      'Rol / Especialidad',
      'Cant. Serv.',
      'Mano Obra (70%)',
      'Cant. Rep.',
      'Repuestos (30%)',
      'Proyectos Web',
      'Total Devengado',
      'Ya Pagado en Caja',
      'Saldo Pendiente',
      'Estado',
      'Margen Retenido PCG',
    ])
    headRes.font = { bold: true, color: { argb: 'FFFFFFFF' } }
    headRes.eachCell((cell) => {
      cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF0F172A' } }
      cell.alignment = { vertical: 'middle', horizontal: 'center' }
    })

    const moneyFmt = '$#,##0'
    liquidacionesData.tecnicos.forEach((t) => {
      const r = wsResumen.addRow([
        t.tecnico.id,
        t.tecnico.nombre,
        t.tecnico.rolEtiqueta || 'Técnico Taller',
        t.cantServicios,
        t.comisionServicios,
        t.cantVentas,
        t.comisionVentas,
        t.comisionProyectosHabilitada,
        t.totalDevengado,
        t.totalPagadoEnCaja,
        t.saldoPendiente,
        t.estadoLiquidacion,
        t.margenPCG,
      ])
      r.getCell(5).numFmt = moneyFmt
      r.getCell(7).numFmt = moneyFmt
      r.getCell(8).numFmt = moneyFmt
      r.getCell(9).numFmt = moneyFmt
      r.getCell(9).font = { bold: true, color: { argb: 'FF0F172A' } }
      r.getCell(10).numFmt = moneyFmt
      r.getCell(10).font = { bold: true, color: { argb: 'FF047857' } }
      r.getCell(11).numFmt = moneyFmt
      r.getCell(11).font = { bold: true, color: { argb: 'FFB45309' } }
      r.getCell(13).numFmt = moneyFmt
      r.getCell(13).font = { bold: true, color: { argb: 'FF4338CA' } }
    })

    // Hoja 2: Detalle de Ítems y OTs
    const wsDetalle = wb.addWorksheet('Detalle de Trabajos y OTs')
    wsDetalle.columns = [
      { width: 14 },
      { width: 14 },
      { width: 28 },
      { width: 24 },
      { width: 34 },
      { width: 18 },
      { width: 22 },
      { width: 16 },
      { width: 16 },
      { width: 16 },
      { width: 18 },
      { width: 18 },
    ]

    const headDet = wsDetalle.addRow([
      'Código OT',
      'Fecha',
      'Cliente / Empresa',
      'Técnico Asignado',
      'Descripción Ítem',
      'Tipo Regla',
      'Participación',
      'Cobro Venta',
      'Costo Repuesto',
      'Utilidad Real',
      'Comisión Técnico',
      'Margen PCG',
    ])
    headDet.font = { bold: true, color: { argb: 'FFFFFFFF' } }
    headDet.eachCell((cell) => {
      cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF0F172A' } }
      cell.alignment = { vertical: 'middle', horizontal: 'center' }
    })

    liquidacionesData.tecnicos.forEach((tec) => {
      tec.detalleItems.forEach((it) => {
        const r = wsDetalle.addRow([
          it.otCodigo,
          fmtFecha(it.fecha),
          it.clienteNombre,
          tec.tecnico.nombre,
          it.itemDescripcion,
          it.tipoItem === 'SERVICIO' ? 'Mano de Obra (70%)' : 'Repuesto (30% util.)',
          it.esCompartido ? `50/50 con ${it.otroTecnicoNombre}` : '100% Líder',
          it.subtotal,
          it.tipoItem === 'REPUESTO' ? it.costoUnitario * it.cantidad : 0,
          it.gananciaTotal,
          it.comisionTecnico,
          it.margenPCG,
        ])
        r.getCell(8).numFmt = moneyFmt
        r.getCell(9).numFmt = moneyFmt
        r.getCell(10).numFmt = moneyFmt
        r.getCell(11).numFmt = moneyFmt
        r.getCell(11).font = { bold: true, color: { argb: 'FF047857' } }
        r.getCell(12).numFmt = moneyFmt
      })
    })

    const buf = await wb.xlsx.writeBuffer()
    const blob = new Blob([buf], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = `Liquidacion_Comisiones_Tecnicos_${periodoComision}_${today()}.xlsx`
    a.click()
    URL.revokeObjectURL(url)

    setAlertaFinanzas({
      tone: 'emerald',
      icono: '📊',
      titulo: 'Planilla de Liquidación Descargada',
      detalle: `Se generó el archivo Excel con el detalle completo de comisiones (70/30 mano de obra y 30/70 utilidades) para ${periodoComision}.`,
    })
  }

  const handleExportarExcel = async ({
    desde,
    hasta,
    lista,
  }: {
    desde: string
    hasta: string
    lista: MovimientoCaja[]
  }) => {
    const ingRango = lista.filter((m) => m.tipo === 'INGRESO').reduce((a, m) => a + m.monto, 0)
    const egrRango = lista.filter((m) => m.tipo === 'EGRESO').reduce((a, m) => a + m.monto, 0)
    const netoRango = ingRango - egrRango
    const margenRango = ingRango > 0 ? netoRango / ingRango : 0
    const periodoTexto = `${fmtFecha(desde)} al ${fmtFecha(hasta)}`

    const wb = new ExcelJS.Workbook()

    // =========================================================================
    // HOJA 1: 📋 Libro de Caja PCG (Detalle de Movimientos)
    // =========================================================================
    const ws = wb.addWorksheet('📋 Libro de Caja PCG')
    ws.columns = [
      { width: 8 },
      { width: 14 },
      { width: 12 },
      { width: 18 },
      { width: 32 },
      { width: 34 },
      { width: 10 },
      { width: 42 },
      { width: 28 },
      { width: 18 },
      { width: 18 },
      { width: 16 },
    ]

    const titleRow = ws.addRow([
      'PCG SPA — LIBRO DE FINANZAS Y MOVIMIENTOS DE CAJA',
      '',
      '',
      '',
      '',
      '',
      '',
      '',
      '',
      'Período:',
      periodoTexto,
    ])
    titleRow.font = { bold: true, size: 13 }
    ws.addRow([
      `RUT: ${db.config.rut} | ${db.config.email}`,
      '',
      '',
      '',
      '',
      '',
      '',
      '',
      '',
      'Movimientos:',
      lista.length,
    ])
    ws.addRow([])

    const head = ws.addRow([
      'ID',
      'Fecha',
      'Tipo',
      'Rubro',
      'Categoría',
      'Ítem / Producto',
      'Cant.',
      'Concepto / Detalle',
      'Contraparte / Proveedor',
      'N° Documento',
      'Método Pago',
      'Monto ($ CLP)',
    ])
    head.font = { bold: true, color: { argb: 'FFFFFFFF' } }
    head.eachCell((cell) => {
      cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF0F172A' } }
      cell.alignment = { vertical: 'middle', horizontal: 'center' }
    })

    const moneyFmt = '$#,##0'
    lista.forEach((m) => {
      const rKey = resolveRubro(m)
      const signedMonto = m.tipo === 'INGRESO' ? m.monto : -m.monto
      const row = ws.addRow([
        m.id,
        fmtFecha(m.fecha),
        m.tipo,
        rKey,
        m.categoria,
        m.itemComprado ?? '—',
        m.cantidad ?? 1,
        m.concepto,
        m.contraparte,
        m.nroDocumento ?? '—',
        m.metodo,
        signedMonto,
      ])
      const montoCell = row.getCell(12)
      montoCell.numFmt = moneyFmt
      montoCell.font = { bold: true, color: { argb: m.tipo === 'INGRESO' ? 'FF047857' : 'FFBE123C' } }
      const tipoCell = row.getCell(3)
      tipoCell.font = { bold: true, color: { argb: m.tipo === 'INGRESO' ? 'FF047857' : 'FFBE123C' } }
    })

    ws.addRow([])
    const rIng = ws.addRow(['', '', '', '', '', '', '', '', '', '', 'TOTAL INGRESOS PERÍODO:', ingRango])
    rIng.font = { bold: true, color: { argb: 'FF047857' } }
    rIng.getCell(12).numFmt = moneyFmt

    const rEgr = ws.addRow(['', '', '', '', '', '', '', '', '', '', 'TOTAL EGRESOS / GASTOS:', -egrRango])
    rEgr.font = { bold: true, color: { argb: 'FFBE123C' } }
    rEgr.getCell(12).numFmt = moneyFmt

    const rNeto = ws.addRow(['', '', '', '', '', '', '', '', '', '', 'BALANCE NETO PERÍODO:', netoRango])
    rNeto.font = { bold: true, size: 11, color: { argb: 'FF0F172A' } }
    rNeto.getCell(12).numFmt = moneyFmt

    // =========================================================================
    // HOJA 2: 📊 Dashboard Financiero (basado en 04. Dashboard financiero.xlsx)
    // =========================================================================
    const wsDash = wb.addWorksheet('📊 Dashboard Financiero', {
      views: [{ showGridLines: true }],
    })
    wsDash.columns = [
      { width: 3 },  // A
      { width: 28 }, // B
      { width: 13 }, // C
      { width: 18 }, // D
      { width: 18 }, // E
      { width: 18 }, // F
      { width: 15 }, // G
      { width: 4 },  // H (espaciador antes del panel gráfico)
      { width: 16 }, // I..P zona de gráficos
      { width: 16 },
      { width: 16 },
      { width: 16 },
      { width: 16 },
      { width: 16 },
      { width: 16 },
      { width: 16 },
    ]

    // Encabezado Principal
    wsDash.mergeCells('B2:G2')
    const dashTitle = wsDash.getCell('B2')
    dashTitle.value = `PCG SPA — 📊 DASHBOARD FINANCIERO (${periodoTexto})`
    dashTitle.font = { bold: true, size: 14, color: { argb: 'FFFFFFFF' } }
    dashTitle.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF0F172A' } }
    dashTitle.alignment = { vertical: 'middle', horizontal: 'left', indent: 1 }
    wsDash.getRow(2).height = 28

    // Bloque 1: KPIs Ejecutivos (estilo Hoja5 de 04. Dashboard financiero.xlsx)
    const kpiHeads = ['Suma de Ingresos', 'Suma de Gastos', 'Suma de Beneficio', 'Margen Benef %', 'Movimientos']
    const kpiVals = [ingRango, egrRango, netoRango, margenRango, lista.length]
    const kpiRowHead = wsDash.getRow(4)
    const kpiRowVal = wsDash.getRow(5)
    kpiRowHead.height = 22
    kpiRowVal.height = 26

    kpiHeads.forEach((lbl, idx) => {
      const colIdx = idx + 2
      const hc = kpiRowHead.getCell(colIdx)
      hc.value = lbl
      hc.font = { bold: true, size: 10, color: { argb: 'FFFFFFFF' } }
      hc.fill = {
        type: 'pattern',
        pattern: 'solid',
        fgColor: {
          argb: idx === 0 ? 'FF047857' : idx === 1 ? 'FFBE123C' : idx === 2 ? 'FF1D4ED8' : 'FF334155',
        },
      }
      hc.alignment = { vertical: 'middle', horizontal: 'center' }

      const vc = kpiRowVal.getCell(colIdx)
      vc.value = kpiVals[idx]
      vc.font = {
        bold: true,
        size: 12,
        color: {
          argb:
            idx === 0
              ? 'FF047857'
              : idx === 1
                ? 'FFBE123C'
                : idx === 2
                  ? netoRango >= 0
                    ? 'FF1D4ED8'
                    : 'FFBE123C'
                  : 'FF0F172A',
        },
      }
      vc.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFF8FAFC' } }
      vc.alignment = { vertical: 'middle', horizontal: 'center' }
      vc.border = {
        left: { style: 'thin', color: { argb: 'FFE2E8F0' } },
        right: { style: 'thin', color: { argb: 'FFE2E8F0' } },
        bottom: { style: 'medium', color: { argb: 'FFCBD5E1' } },
      }
      if (idx < 3) vc.numFmt = moneyFmt
      else if (idx === 3) vc.numFmt = '0.0%'
      else vc.numFmt = '#,##0'
    })

    // Agrupar datos por Rubro (estilo Hoja4 de 04. Dashboard financiero.xlsx)
    const rubroMap = new Map<
      RubroMovimiento,
      { label: string; count: number; ingresos: number; egresos: number; colorHex: string }
    >()
    lista.forEach((m) => {
      const rKey = resolveRubro(m)
      const meta = RUBRO_META[rKey]
      const prev = rubroMap.get(rKey) ?? {
        label: `${meta.icon} ${meta.short}`,
        count: 0,
        ingresos: 0,
        egresos: 0,
        colorHex: RUBRO_HEX_COLOR[rKey],
      }
      prev.count += 1
      if (m.tipo === 'INGRESO') prev.ingresos += m.monto
      else prev.egresos += m.monto
      rubroMap.set(rKey, prev)
    })

    const rubrosSorted = [...rubroMap.values()].sort(
      (a, b) => b.egresos + b.ingresos - (a.egresos + a.ingresos),
    )

    // Escribir Bloque 2: Tabla por Rubro (Fila 7 en adelante)
    const rRubTitle = wsDash.getRow(7)
    rRubTitle.getCell(2).value = 'Etiquetas de fila (Rubro / Categoría)'
    rRubTitle.getCell(3).value = 'Movs.'
    rRubTitle.getCell(4).value = 'Suma de Ingresos'
    rRubTitle.getCell(5).value = 'Suma de Gastos'
    rRubTitle.getCell(6).value = 'Balance Neto'
    rRubTitle.getCell(7).value = '% Peso Gasto'
    for (let c = 2; c <= 7; c++) {
      const cell = rRubTitle.getCell(c)
      cell.font = { bold: true, size: 10, color: { argb: 'FFFFFFFF' } }
      cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF1E293B' } }
      cell.alignment = { vertical: 'middle', horizontal: c === 2 ? 'left' : 'right' }
    }

    let dashRowIdx = 8
    rubrosSorted.forEach((r) => {
      const row = wsDash.getRow(dashRowIdx++)
      const bal = r.ingresos - r.egresos
      const peso = egrRango > 0 ? r.egresos / egrRango : ingRango > 0 ? r.ingresos / ingRango : 0
      row.getCell(2).value = r.label
      row.getCell(2).font = { bold: true }
      row.getCell(3).value = r.count
      row.getCell(3).numFmt = '#,##0'
      row.getCell(4).value = r.ingresos
      row.getCell(4).numFmt = moneyFmt
      row.getCell(4).font = { color: { argb: 'FF047857' } }
      row.getCell(5).value = r.egresos
      row.getCell(5).numFmt = moneyFmt
      row.getCell(5).font = { color: { argb: 'FFBE123C' } }
      row.getCell(6).value = bal
      row.getCell(6).numFmt = moneyFmt
      row.getCell(6).font = { bold: true, color: { argb: bal >= 0 ? 'FF047857' : 'FFBE123C' } }
      row.getCell(7).value = peso
      row.getCell(7).numFmt = '0.0%'
    })

    const rRubTotal = wsDash.getRow(dashRowIdx++)
    rRubTotal.getCell(2).value = 'Total general'
    rRubTotal.getCell(3).value = lista.length
    rRubTotal.getCell(3).numFmt = '#,##0'
    rRubTotal.getCell(4).value = ingRango
    rRubTotal.getCell(4).numFmt = moneyFmt
    rRubTotal.getCell(5).value = egrRango
    rRubTotal.getCell(5).numFmt = moneyFmt
    rRubTotal.getCell(6).value = netoRango
    rRubTotal.getCell(6).numFmt = moneyFmt
    rRubTotal.getCell(7).value = 1
    rRubTotal.getCell(7).numFmt = '0.0%'
    for (let c = 2; c <= 7; c++) {
      rRubTotal.getCell(c).font = { bold: true, color: { argb: 'FF0F172A' } }
      rRubTotal.getCell(c).fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFE2E8F0' } }
    }

    // Agrupar datos por Fecha (estilo Hoja2 de 04. Dashboard financiero.xlsx)
    const fechaMap = new Map<string, { fechaIso: string; fechaLabel: string; ingresos: number; egresos: number }>()
    const ordenadosPorFecha = [...lista].sort((a, b) => a.fecha.localeCompare(b.fecha))
    ordenadosPorFecha.forEach((m) => {
      const prev = fechaMap.get(m.fecha) ?? {
        fechaIso: m.fecha,
        fechaLabel: fmtFecha(m.fecha),
        ingresos: 0,
        egresos: 0,
      }
      if (m.tipo === 'INGRESO') prev.ingresos += m.monto
      else prev.egresos += m.monto
      fechaMap.set(m.fecha, prev)
    })

    const fechasSerie = [...fechaMap.values()].map((d) => ({
      ...d,
      neto: d.ingresos - d.egresos,
    }))

    dashRowIdx += 2
    const rFecTitle = wsDash.getRow(dashRowIdx++)
    rFecTitle.getCell(2).value = 'Fecha'
    rFecTitle.getCell(3).value = 'Movs.'
    rFecTitle.getCell(4).value = 'Suma de Ingresos'
    rFecTitle.getCell(5).value = 'Suma de Gastos'
    rFecTitle.getCell(6).value = 'Suma de Beneficio'
    rFecTitle.getCell(7).value = 'Margen Benef'
    for (let c = 2; c <= 7; c++) {
      const cell = rFecTitle.getCell(c)
      cell.font = { bold: true, size: 10, color: { argb: 'FFFFFFFF' } }
      cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF1E293B' } }
      cell.alignment = { vertical: 'middle', horizontal: c === 2 ? 'left' : 'right' }
    }

    fechasSerie.forEach((f) => {
      const row = wsDash.getRow(dashRowIdx++)
      const countDia = lista.filter((m) => m.fecha === f.fechaIso).length
      const margDia = f.ingresos > 0 ? f.neto / f.ingresos : 0
      row.getCell(2).value = f.fechaLabel
      row.getCell(2).font = { bold: true }
      row.getCell(3).value = countDia
      row.getCell(3).numFmt = '#,##0'
      row.getCell(4).value = f.ingresos
      row.getCell(4).numFmt = moneyFmt
      row.getCell(4).font = { color: { argb: 'FF047857' } }
      row.getCell(5).value = f.egresos
      row.getCell(5).numFmt = moneyFmt
      row.getCell(5).font = { color: { argb: 'FFBE123C' } }
      row.getCell(6).value = f.neto
      row.getCell(6).numFmt = moneyFmt
      row.getCell(6).font = { bold: true, color: { argb: f.neto >= 0 ? 'FF047857' : 'FFBE123C' } }
      row.getCell(7).value = margDia
      row.getCell(7).numFmt = '0.0%'
    })

    const rFecTotal = wsDash.getRow(dashRowIdx++)
    rFecTotal.getCell(2).value = 'Total general'
    rFecTotal.getCell(3).value = lista.length
    rFecTotal.getCell(3).numFmt = '#,##0'
    rFecTotal.getCell(4).value = ingRango
    rFecTotal.getCell(4).numFmt = moneyFmt
    rFecTotal.getCell(5).value = egrRango
    rFecTotal.getCell(5).numFmt = moneyFmt
    rFecTotal.getCell(6).value = netoRango
    rFecTotal.getCell(6).numFmt = moneyFmt
    rFecTotal.getCell(7).value = margenRango
    rFecTotal.getCell(7).numFmt = '0.0%'
    for (let c = 2; c <= 7; c++) {
      rFecTotal.getCell(c).font = { bold: true, color: { argb: 'FF0F172A' } }
      rFecTotal.getCell(c).fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFE2E8F0' } }
    }

    // Incrustar los 3 Gráficos PNG en alta resolución en la columna I (col index 8)
    const b64Chart1 = renderChartIngresosVsEgresosPng(ingRango, egrRango, netoRango, periodoTexto, lista.length)
    const b64Chart2 = renderChartDistribucionRubrosPng(rubrosSorted)
    const b64Chart3 = renderChartEvolucionFechasPng(fechasSerie)

    if (b64Chart1) {
      const img1 = wb.addImage({ base64: b64Chart1, extension: 'png' })
      wsDash.addImage(img1, { tl: { col: 8, row: 1 }, ext: { width: 640, height: 354 } })
    }
    if (b64Chart2) {
      const img2 = wb.addImage({ base64: b64Chart2, extension: 'png' })
      wsDash.addImage(img2, { tl: { col: 8, row: 20 }, ext: { width: 640, height: 354 } })
    }
    if (b64Chart3) {
      const img3 = wb.addImage({ base64: b64Chart3, extension: 'png' })
      wsDash.addImage(img3, { tl: { col: 8, row: 39 }, ext: { width: 640, height: 354 } })
    }

    const buf = await wb.xlsx.writeBuffer()
    const blob = new Blob([buf], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    const fileName = `Libro_Caja_Finanzas_PCG_${desde}_a_${hasta}.xlsx`
    a.href = url
    a.download = fileName
    a.click()
    URL.revokeObjectURL(url)

    setAlertaFinanzas({
      tone: 'emerald',
      icono: '📊',
      titulo: `Libro de Finanzas + Dashboard Gráfico exportado (${fileName})`,
      detalle: `2 hojas generadas (📋 Libro de Caja PCG + 📊 Dashboard Financiero con 3 gráficos) · Período: ${periodoTexto} · ${lista.length} movimiento(s) · Ingresos: +${fmtCLP(ingRango)} · Egresos: -${fmtCLP(egrRango)} · Neto: ${fmtCLP(netoRango)}.`,
    })
  }

  // Agrupación de saldos por cliente y por proveedor
  const saldosPorEntidad = useMemo(() => {
    const clientesMap = new Map<
      string,
      {
        nombre: string
        rut: string
        empresaId?: number
        totalFacturado: number
        totalPagado: number
        deudaPendiente: number
        docsPendientes: number
        vencidas: number
      }
    >()
    const proveedoresMap = new Map<
      string,
      {
        nombre: string
        rut: string
        totalFacturado: number
        totalPagado: number
        deudaPendiente: number
        docsPendientes: number
        vencidas: number
      }
    >()

    for (const f of facturasVisibles) {
      if (f.estado === 'ANULADA') continue
      const saldo = Math.max(0, f.montoTotal - f.montoPagado)
      const vencida = saldo > 0 && daysUntil(f.fechaVencimiento) < 0

      if (f.direccion === 'POR_COBRAR') {
        const key = f.contraparteRut || f.contraparteNombre
        const prev = clientesMap.get(key) ?? {
          nombre: f.contraparteNombre,
          rut: f.contraparteRut,
          empresaId: f.empresaId,
          totalFacturado: 0,
          totalPagado: 0,
          deudaPendiente: 0,
          docsPendientes: 0,
          vencidas: 0,
        }
        prev.totalFacturado += f.montoTotal
        prev.totalPagado += f.montoPagado
        prev.deudaPendiente += saldo
        if (saldo > 0) prev.docsPendientes += 1
        if (vencida) prev.vencidas += 1
        clientesMap.set(key, prev)
      } else {
        const key = f.contraparteRut || f.contraparteNombre
        const prev = proveedoresMap.get(key) ?? {
          nombre: f.contraparteNombre,
          rut: f.contraparteRut,
          totalFacturado: 0,
          totalPagado: 0,
          deudaPendiente: 0,
          docsPendientes: 0,
          vencidas: 0,
        }
        prev.totalFacturado += f.montoTotal
        prev.totalPagado += f.montoPagado
        prev.deudaPendiente += saldo
        if (saldo > 0) prev.docsPendientes += 1
        if (vencida) prev.vencidas += 1
        proveedoresMap.set(key, prev)
      }
    }

    return {
      clientes: Array.from(clientesMap.values()).sort((a, b) => b.deudaPendiente - a.deudaPendiente),
      proveedores: Array.from(proveedoresMap.values()).sort((a, b) => b.deudaPendiente - a.deudaPendiente),
    }
  }, [facturasVisibles])

  // Filtrado de tabla activa (COBRAR o PAGAR)
  const facturasTabla = useMemo(() => {
    const dir: DireccionFactura = tab === 'PAGAR' ? 'POR_PAGAR' : 'POR_COBRAR'
    return facturasVisibles
      .filter((f) => f.direccion === dir)
      .filter((f) => {
        const saldo = Math.max(0, f.montoTotal - f.montoPagado)
        if (filtroEstado === 'CON_DEUDA') return saldo > 0
        if (filtroEstado === 'VENCIDAS') return saldo > 0 && daysUntil(f.fechaVencimiento) < 0
        if (filtroEstado === 'PAGADAS') return saldo === 0
        return true
      })
      .filter((f) => {
        if (!busqueda.trim()) return true
        const q = busqueda.toLowerCase()
        return (
          f.folio.toLowerCase().includes(q) ||
          f.contraparteNombre.toLowerCase().includes(q) ||
          f.contraparteRut.toLowerCase().includes(q) ||
          f.concepto.toLowerCase().includes(q)
        )
      })
  }, [facturasVisibles, tab, filtroEstado, busqueda])

  const banco = db.bancoConexion ?? {
    conectado: true,
    banco: 'BancoEstado Empresas / Cuenta Corriente',
    tipoCuenta: 'Cuenta Corriente Empresa (Solo Lectura)',
    numeroCuenta: '•••• •••• 4829-1',
    titular: 'PCG SPA',
    rutTitular: '77.806.251-8',
    proveedorApi: 'FINTOC_OPEN_BANKING' as const,
    ultimaSincronizacion: today(),
  }

  function handleSyncBank() {
    setSyncingBank(true)
    setSyncNotice(null)
    setTimeout(() => {
      mutate((d) => {
        const hoy = today()
        d.bancoConexion = {
          ...(d.bancoConexion ?? banco),
          conectado: true,
          ultimaSincronizacion: hoy,
        }
        // Si aún no se ha sincronizado este movimiento demo de banco, agregarlo
        const yaExiste = d.movimientos.some((m) => m.nroDocumento === 'SYNC-BNK-9041')
        if (!yaExiste) {
          d.movimientos.push({
            id: nextId(d.movimientos),
            fecha: hoy,
            tipo: 'EGRESO',
            rubro: 'HERRAMIENTAS',
            categoria: 'Herramientas de Taller y Laboratorio',
            itemComprado: 'Pinza Amperimétrica Digital True RMS + Juego Puntas Torx Seguridad',
            cantidad: 2,
            concepto: 'Compra con tarjeta débito empresa sincronizada desde cartola bancaria',
            contraparte: 'Ferretería Técnica / Compra Redcompra',
            monto: 42900,
            metodo: 'TARJETA',
            nroDocumento: 'SYNC-BNK-9041',
            conciliadoBanco: true,
          })
        }
      })
      setSyncingBank(false)
      setSyncNotice('✅ Cartola bancaria sincronizada en Modo Solo Lectura. Se verificó el saldo y se conciliaron los últimos movimientos.')
    }, 650)
  }

  return (
    <>
      {!isClient ? (
        <BackgroundBeamsHeader
          variant="emerald"
          badge={`🏦 ${banco.banco} (${banco.numeroCuenta}) · 🔒 Modo Consulta Solo Lectura Activo`}
          title={
            <>
              Finanzas, Compras de Taller &{' '}
              <span className="bg-gradient-to-r from-emerald-300 via-teal-200 to-sky-300 bg-clip-text text-transparent">
                Conexión Bancaria
              </span>
            </>
          }
          subtitle="Controla el dinero real de PCG SPA, registra qué se compra (Equipos, Herramientas, Repuestos, Insumos) con filtros analíticos y consulta tu cuenta bancaria en modo lectura."
          actions={
            <>
              <button
                type="button"
                onClick={() => setModalMovimiento({ tipoInicial: 'EGRESO', rubroInicial: 'INSUMOS' })}
                className="inline-flex items-center gap-1.5 rounded-2xl bg-gradient-to-r from-rose-600 via-red-600 to-orange-500 px-4 py-2 text-xs font-extrabold text-white shadow-lg shadow-rose-950/50 ring-2 ring-rose-300/60 transition hover:-translate-y-0.5 hover:from-rose-500 hover:to-orange-400 active:translate-y-0"
              >
                🛠️ + Registrar Gasto de Taller / Compra (Egreso)
              </button>
              <button
                type="button"
                onClick={() => setModalMovimiento({ tipoInicial: 'INGRESO', rubroInicial: 'INGRESO_OT' })}
                className="inline-flex items-center gap-1.5 rounded-2xl bg-gradient-to-r from-emerald-500 to-teal-600 px-3.5 py-2 text-xs font-extrabold text-white shadow-lg shadow-emerald-950/40 ring-1 ring-emerald-300/60 transition hover:-translate-y-0.5 hover:from-emerald-400 hover:to-teal-500 active:translate-y-0"
              >
                💵 + Registrar Ingreso Caja
              </button>
              <button
                type="button"
                onClick={() => setModalNuevaFactura('POR_PAGAR')}
                className="inline-flex items-center gap-1.5 rounded-2xl bg-gradient-to-r from-amber-500 to-orange-600 px-3.5 py-2 text-xs font-extrabold text-white shadow-lg shadow-amber-950/40 ring-1 ring-amber-300/60 transition hover:-translate-y-0.5 hover:from-amber-400 hover:to-orange-500 active:translate-y-0"
              >
                📤 + Factura Proveedor (Por Pagar)
              </button>
              <button
                type="button"
                onClick={() => setModalNuevaFactura('POR_COBRAR')}
                className="inline-flex items-center gap-1.5 rounded-2xl bg-gradient-to-r from-sky-500 to-indigo-600 px-3.5 py-2 text-xs font-extrabold text-white shadow-lg shadow-indigo-950/40 ring-1 ring-sky-300/60 transition hover:-translate-y-0.5 hover:from-sky-400 hover:to-indigo-500 active:translate-y-0"
              >
                📥 + Emitir Factura Cliente (Por Cobrar)
              </button>
            </>
          }
        />
      ) : (
        <BackgroundBeamsHeader
          variant="indigo"
          badge="Portal Financiero Clientes · PCG SPA"
          title="Mis Facturas y Estado de Cuenta"
          subtitle="Revisa tus facturas emitidas por PCG SPA, abonos realizados y saldos pendientes por pagar."
          actions={
            <Link
              to="/app/tickets?nuevo=1&asunto=Consulta%20sobre%20Facturación%20o%20Pagos"
              className="inline-flex items-center gap-1.5 rounded-2xl bg-white/10 px-3.5 py-2 text-xs font-bold text-white shadow-2xs backdrop-blur-md transition hover:bg-white/20"
            >
              ✉ Consultar o Informar Transferencia
            </Link>
          }
        />
      )}

      {alertaFinanzas && (
        <div
          role="alert"
          className={cx(
            'mb-4 flex flex-wrap items-center justify-between gap-3 rounded-2xl border-2 px-4 py-3.5 text-xs shadow-md transition-all',
            alertaFinanzas.tone === 'rose' && 'border-rose-400 bg-gradient-to-r from-rose-50 via-red-50 to-orange-50 text-rose-950',
            alertaFinanzas.tone === 'emerald' && 'border-emerald-400 bg-gradient-to-r from-emerald-50 via-teal-50 to-green-50 text-emerald-950',
            alertaFinanzas.tone === 'amber' && 'border-amber-400 bg-gradient-to-r from-amber-50 via-orange-50 to-yellow-50 text-amber-950',
            alertaFinanzas.tone === 'sky' && 'border-sky-400 bg-gradient-to-r from-sky-50 via-blue-50 to-indigo-50 text-sky-950',
          )}
        >
          <div className="flex items-start gap-3">
            <span
              className={cx(
                'flex h-8 w-8 shrink-0 items-center justify-center rounded-xl text-base text-white shadow-xs',
                alertaFinanzas.tone === 'rose' && 'bg-gradient-to-br from-rose-600 to-orange-500',
                alertaFinanzas.tone === 'emerald' && 'bg-gradient-to-br from-emerald-600 to-teal-500',
                alertaFinanzas.tone === 'amber' && 'bg-gradient-to-br from-amber-500 to-orange-600',
                alertaFinanzas.tone === 'sky' && 'bg-gradient-to-br from-sky-500 to-indigo-600',
              )}
            >
              {alertaFinanzas.icono}
            </span>
            <div>
              <div className="text-sm font-black">{alertaFinanzas.titulo}</div>
              <div className="mt-0.5 font-medium opacity-90">{alertaFinanzas.detalle}</div>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setAlertaFinanzas(null)}
            className="rounded-xl bg-white/80 px-3 py-1.5 text-xs font-extrabold text-slate-700 shadow-2xs hover:bg-white"
          >
            Cerrar Alerta ✕
          </button>
        </div>
      )}

      {syncNotice && (
        <div className="mb-4 flex items-center justify-between rounded-2xl border-2 border-emerald-400 bg-gradient-to-r from-emerald-50 to-teal-50 px-4 py-3 text-xs font-bold text-emerald-900 shadow-sm">
          <span>{syncNotice}</span>
          <button type="button" onClick={() => setSyncNotice(null)} className="rounded-lg bg-white/80 px-2.5 py-1 text-emerald-700 hover:bg-white">
            Cerrar ✕
          </button>
        </div>
      )}

      {/* KPIs principales de Finanzas */}
      {!isClient ? (
        <div className="mb-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <Kpi
            label="💰 Saldo Disponible (Caja / Banco)"
            value={fmtCLP(kpis.cajaActual)}
            tone="green"
            hint={`Entradas: ${fmtCLP(kpis.totalIngresos)} · Compras/Salidas: ${fmtCLP(kpis.totalEgresos)}`}
          />
          <Kpi
            label="📥 Me Deben (Cuentas por Cobrar)"
            value={fmtCLP(kpis.meDebenTotal)}
            tone="blue"
            hint={`${kpis.facturasPorCobrarAbiertas} doc(s) por cobrar · ${kpis.cobrarVencidas} vencida(s)`}
          />
          <Kpi
            label="📤 Debo Pagar (Facturas Proveedores)"
            value={fmtCLP(kpis.deboPagarTotal)}
            tone={kpis.pagarVencidas > 0 ? 'red' : 'amber'}
            hint={`${kpis.facturasPorPagarAbiertas} factura(s) por pagar · ${kpis.pagarVencidas} vencida(s)`}
          />
          <Kpi
            label="📈 Balance Neto Proyectado"
            value={fmtCLP(kpis.proyectado)}
            tone="violet"
            hint="Caja actual + Lo que me deben − Lo que debo"
          />
        </div>
      ) : (
        <div className="mb-6 grid gap-4 sm:grid-cols-3">
          <Kpi
            label="Saldo Pendiente de Pago"
            value={fmtCLP(kpis.meDebenTotal)}
            tone={kpis.meDebenTotal > 0 ? 'amber' : 'green'}
            hint={`${kpis.facturasPorCobrarAbiertas} documento(s) con saldo abierto`}
          />
          <Kpi
            label="Total Abonado / Pagado"
            value={fmtCLP(facturasVisibles.reduce((acc, f) => acc + f.montoPagado, 0))}
            tone="green"
            hint="Pagos recepcionados por PCG SPA"
          />
          <Kpi
            label="Documentos Vencidos"
            value={kpis.cobrarVencidas}
            tone={kpis.cobrarVencidas > 0 ? 'red' : 'blue'}
            hint={kpis.cobrarVencidas > 0 ? 'Requiere regularización' : 'Cuenta al día'}
          />
        </div>
      )}

      {/* WIDGET DESTACADO: FONDO DE COMBUSTIBLE & MOVILIDAD */}
      {!isClient && (
        <div className="mb-6 rounded-2xl border-2 border-orange-200/90 bg-gradient-to-br from-orange-50/90 via-amber-50/40 to-white p-4 shadow-sm">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-orange-200/80 pb-3">
            <div className="flex items-center gap-3">
              <span className="flex h-11 w-11 items-center justify-center rounded-2xl bg-gradient-to-br from-orange-500 to-amber-600 text-2xl text-white shadow-sm shadow-orange-200">
                ⛽
              </span>
              <div>
                <div className="flex items-center gap-2">
                  <h3 className="text-sm font-black text-slate-900 uppercase tracking-wide">
                    Fondo de Combustible & Viáticos de Terreno
                  </h3>
                  {fondoCombustible.saldoDisponible > 0 ? (
                    <span className="inline-flex items-center gap-1 rounded-full bg-emerald-100 border border-emerald-300 px-2 py-0.5 text-[10px] font-black text-emerald-800">
                      🟢 Saldo Disponible
                    </span>
                  ) : fondoCombustible.saldoDisponible < 0 ? (
                    <span className="inline-flex items-center gap-1 rounded-full bg-rose-100 border border-rose-300 px-2 py-0.5 text-[10px] font-black text-rose-800">
                      🔴 Déficit por Reponer
                    </span>
                  ) : (
                    <span className="inline-flex items-center gap-1 rounded-full bg-amber-100 border border-amber-300 px-2 py-0.5 text-[10px] font-black text-amber-800">
                      ⚪ Fondo en $0 (Sin cobros de bencina aún)
                    </span>
                  )}
                </div>
                <p className="text-xs text-slate-600">
                  Control de viáticos de combustible cobrados a clientes vs. egresos de bencina y peajes en caja del taller
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() =>
                  setModalMovimiento({
                    tipoInicial: 'EGRESO',
                    rubroInicial: 'COMBUSTIBLE',
                  })
                }
                className="inline-flex items-center gap-1.5 rounded-xl bg-gradient-to-r from-orange-600 to-amber-600 px-3.5 py-1.5 text-xs font-extrabold text-white shadow-xs transition hover:from-orange-500 hover:to-amber-500"
              >
                <span>⛽ + Registrar Carga Bencina (Gasto)</span>
              </button>
              <button
                type="button"
                onClick={() => setModalNuevaFactura('POR_COBRAR')}
                className="inline-flex items-center gap-1.5 rounded-xl border border-orange-300 bg-white px-3 py-1.5 text-xs font-bold text-orange-950 transition hover:bg-orange-100 shadow-2xs"
              >
                <span>📥 + Facturar con Combustible</span>
              </button>
            </div>
          </div>

          <div className="mt-3 grid gap-3 sm:grid-cols-4">
            <div className="rounded-xl border border-orange-200/90 bg-white p-3 shadow-2xs">
              <div className="text-[11px] font-bold text-slate-500 uppercase tracking-wider">
                Disponible para Combustible
              </div>
              <div
                className={cx(
                  'text-2xl font-black font-mono mt-0.5',
                  fondoCombustible.saldoDisponible > 0
                    ? 'text-emerald-700'
                    : fondoCombustible.saldoDisponible < 0
                      ? 'text-rose-600'
                      : 'text-slate-800',
                )}
              >
                {fmtCLP(fondoCombustible.saldoDisponible)}
              </div>
              <div className="mt-1 text-[11px] text-slate-500">
                {fondoCombustible.saldoDisponible > 0
                  ? 'Fondo disponible para cargar bencina'
                  : fondoCombustible.saldoDisponible < 0
                    ? `Déficit de ${fmtCLP(Math.abs(fondoCombustible.saldoDisponible))} por reponer`
                    : 'Actualmente en $0 (sin cobros de bencina)'}
              </div>
            </div>

            <div className="rounded-xl border border-orange-200/90 bg-white p-3 shadow-2xs">
              <div className="text-[11px] font-bold text-slate-500 uppercase tracking-wider">
                Cobrado a Clientes (Recaudado)
              </div>
              <div className="text-2xl font-black font-mono text-sky-800 mt-0.5">
                +{fmtCLP(fondoCombustible.totalCobrado)}
              </div>
              <div className="mt-1 text-[11px] text-slate-500">
                De {fmtCLP(fondoCombustible.totalFacturado)} facturados ({fondoCombustible.facturasConCombustible} factura(s))
              </div>
            </div>

            <div className="rounded-xl border border-orange-200/90 bg-white p-3 shadow-2xs">
              <div className="text-[11px] font-bold text-slate-500 uppercase tracking-wider">
                Gastado en Bencina / Peajes
              </div>
              <div className="text-2xl font-black font-mono text-rose-600 mt-0.5">
                -{fmtCLP(fondoCombustible.totalGastado)}
              </div>
              <div className="mt-1 text-[11px] text-slate-500">
                {fondoCombustible.cantidadCargas} carga(s) registrada(s) en caja
              </div>
            </div>

            <div className="rounded-xl border border-orange-200/90 bg-white p-3 shadow-2xs">
              <div className="text-[11px] font-bold text-slate-500 uppercase tracking-wider">
                En Espera de Pago Cliente
              </div>
              <div className="text-2xl font-black font-mono text-amber-700 mt-0.5">
                ⏳ {fmtCLP(fondoCombustible.totalPorCobrar)}
              </div>
              <div className="mt-1 text-[11px] text-slate-500">
                Pasará a Disponible cuando paguen la factura
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Pestañas de navegación de Finanzas con Motion layoutId */}
      {!isClient && (
        <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
          <AnimatedPillTabs
            layoutId="finanzas-main-tabs"
            active={tab}
            onChange={setTab}
            tabs={[
              { id: 'CAJA', label: '🛠️ Compras, Herramientas y Libro de Caja', badge: movimientos.length },
              { id: 'COMISIONES', label: '💼 Liquidación Técnicos (70/30 · 30/70)', badge: tecnicosStaff.length },
              { id: 'COBRAR', label: '📥 Me deben (Por Cobrar)', badge: kpis.facturasPorCobrarAbiertas },
              { id: 'PAGAR', label: '📤 Debo pagar (Proveedores)', badge: kpis.facturasPorPagarAbiertas },
              { id: 'SALDOS', label: '👥 ¿Quién me debe / A quién debo?' },
              { id: 'BANCO', label: '🏦 Cuenta Bancaria (Solo Lectura)', badge: 'ONLINE' },
            ]}
          />
          <div className="flex flex-wrap items-center gap-2">
            {tab === 'COMISIONES' && (() => {
              const tec = tecnicosStaff.find((t) => String(t.id) === tecnicoComisionSel) || tecnicosStaff[0]
              const liq = tec ? liquidacionesData.tecnicos.find((x) => x.tecnico.id === tec.id) : null
              const saldo = liq?.saldoPendiente ?? 0
              if (saldo <= 0) {
                return (
                  <span className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-50 border border-emerald-300 px-3.5 py-2 text-xs font-bold text-emerald-800 shadow-2xs">
                    ✓ Comisiones al Día ($0 pendiente)
                  </span>
                )
              }
              return (
                <button
                  type="button"
                  onClick={() => {
                    if (tec) {
                      setModalPagoComision({
                        tecnico: tec,
                        monto: saldo,
                        metodo: 'TRANSFERENCIA',
                        nroDocumento: `LIQ-${Date.now().toString().slice(-6)}`,
                        resumen: `${liq?.cantServicios || 0} servicios mano de obra (70%), ${liq?.cantVentas || 0} repuestos (30% util.), ${liq?.cantProyectosHabilitados || 0} proyectos web`,
                        cantServicios: liq?.cantServicios || 0,
                        cantVentas: liq?.cantVentas || 0,
                        cantProyectos: liq?.cantProyectosHabilitados || 0,
                        periodoTexto: getPeriodoTexto(periodoComision),
                        devengadoTotal: liq?.totalDevengado || 0,
                        pagadoEnCajaPrevio: liq?.totalPagadoEnCaja || 0,
                        saldoPendienteOriginal: saldo,
                      })
                    }
                  }}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-gradient-to-r from-emerald-600 to-teal-500 px-3.5 py-2 text-xs font-extrabold text-white shadow-sm shadow-emerald-200 transition hover:from-emerald-500 hover:to-teal-400"
                >
                  💸 + Pagar Comisión en Caja ({fmtCLP(saldo)})
                </button>
              )
            })()}
            <button
              type="button"
              onClick={() => setModalMovimiento({ tipoInicial: 'EGRESO', rubroInicial: 'INSUMOS' })}
              className="inline-flex items-center gap-1.5 rounded-xl bg-gradient-to-r from-rose-600 to-orange-500 px-3.5 py-2 text-xs font-extrabold text-white shadow-sm shadow-rose-200 transition hover:from-rose-500 hover:to-orange-400"
            >
              🛠️ + Registrar Movimiento
            </button>
            <button
              type="button"
              onClick={() => setModalExportarExcel(true)}
              className="inline-flex items-center gap-1.5 rounded-xl bg-gradient-to-r from-emerald-600 to-green-600 px-3.5 py-2 text-xs font-extrabold text-white shadow-sm shadow-emerald-200 transition hover:from-emerald-500 hover:to-green-500"
            >
              📊 Exportar a Excel (.xlsx)
            </button>
          </div>
        </div>
      )}

      {/* =====================================================================
          VISTA 1: COMPRAS (EQUIPOS, HERRAMIENTAS, REPUESTOS) Y LIBRO DE CAJA
         ===================================================================== */}
      {tab === 'CAJA' && !isClient && (
        <div className="space-y-5">
          {/* Tarjetas Analíticas de En Qué se Gasta / Compra */}
          <div className="grid gap-3.5 sm:grid-cols-2 lg:grid-cols-4">
            <SpotlightCard
              onClick={() => {
                setFiltroTipoMov('EGRESO')
                setFiltroRubro(filtroRubro === 'EQUIPOS' ? 'TODOS' : 'EQUIPOS')
              }}
              spotlightColor="rgba(14, 165, 233, 0.22)"
              className={cx(
                'cursor-pointer p-4 transition',
                filtroRubro === 'EQUIPOS' ? 'ring-2 ring-sky-500 bg-sky-50/40' : '',
              )}
            >
              <div className="flex items-center justify-between">
                <span className="text-xs font-extrabold uppercase text-sky-700">💻 Compra de Equipos / PC</span>
                <Badge tone="blue">Clic para filtrar</Badge>
              </div>
              <div className="mt-1.5 text-2xl font-extrabold text-slate-900">
                <AnimatedNumber value={kpis.gastoEquipos} formatCLP />
              </div>
              <div className="mt-0.5 text-xs text-slate-500">Notebooks, PCs, monitores y equipos adquiridos</div>
            </SpotlightCard>

            <SpotlightCard
              onClick={() => {
                setFiltroTipoMov('EGRESO')
                setFiltroRubro(filtroRubro === 'HERRAMIENTAS' ? 'TODOS' : 'HERRAMIENTAS')
              }}
              spotlightColor="rgba(139, 92, 246, 0.22)"
              className={cx(
                'cursor-pointer p-4 transition',
                filtroRubro === 'HERRAMIENTAS' ? 'ring-2 ring-violet-500 bg-violet-50/40' : '',
              )}
            >
              <div className="flex items-center justify-between">
                <span className="text-xs font-extrabold uppercase text-violet-700">🛠️ Herramientas de Taller</span>
                <Badge tone="violet">Clic para filtrar</Badge>
              </div>
              <div className="mt-1.5 text-2xl font-extrabold text-slate-900">
                <AnimatedNumber value={kpis.gastoHerramientas} formatCLP />
              </div>
              <div className="mt-0.5 text-xs text-slate-500">Estaciones SMD, multímetros, kits iFixit, testers</div>
            </SpotlightCard>

            <SpotlightCard
              onClick={() => {
                setFiltroTipoMov('EGRESO')
                setFiltroRubro(filtroRubro === 'REPUESTOS' ? 'TODOS' : 'REPUESTOS')
              }}
              spotlightColor="rgba(245, 158, 11, 0.22)"
              className={cx(
                'cursor-pointer p-4 transition',
                filtroRubro === 'REPUESTOS' ? 'ring-2 ring-amber-500 bg-amber-50/40' : '',
              )}
            >
              <div className="flex items-center justify-between">
                <span className="text-xs font-extrabold uppercase text-amber-700">🔩 Repuestos (SSD, RAM, PSU)</span>
                <Badge tone="amber">Clic para filtrar</Badge>
              </div>
              <div className="mt-1.5 text-2xl font-extrabold text-slate-900">
                <AnimatedNumber value={kpis.gastoRepuestos} formatCLP />
              </div>
              <div className="mt-0.5 text-xs text-slate-500">Discos SSD, memorias RAM, fuentes y pantallas</div>
            </SpotlightCard>

            <SpotlightCard
              onClick={() => {
                setFiltroTipoMov('EGRESO')
                setFiltroRubro(filtroRubro === 'INSUMOS' ? 'TODOS' : 'INSUMOS')
              }}
              spotlightColor="rgba(20, 184, 166, 0.22)"
              className={cx(
                'cursor-pointer p-4 transition',
                filtroRubro === 'INSUMOS' ? 'ring-2 ring-teal-500 bg-teal-50/40' : '',
              )}
            >
              <div className="flex items-center justify-between">
                <span className="text-xs font-extrabold uppercase text-teal-700">🧴 Insumos y Operación</span>
                <Badge tone="blue">Clic para filtrar</Badge>
              </div>
              <div className="mt-1.5 text-2xl font-extrabold text-slate-900">
                <AnimatedNumber value={kpis.gastoInsumosOp} formatCLP />
              </div>
              <div className="mt-0.5 text-xs text-slate-500">Pasta térmica, alcohol isopropílico, fibra y licencias</div>
            </SpotlightCard>
          </div>

          {/* Barra visual de distribución de compras */}
          <Card className="p-4">
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
              <span className="font-extrabold uppercase tracking-wider text-slate-500">
                📊 Distribución Analítica de Compras e Inversión ({fmtCLP(kpis.totalEgresos)} total egresos)
              </span>
              <div className="flex flex-wrap gap-3 font-semibold">
                <span className="text-sky-700">💻 Equipos: {fmtCLP(kpis.gastoEquipos)}</span>
                <span className="text-violet-700">🛠️ Herramientas: {fmtCLP(kpis.gastoHerramientas)}</span>
                <span className="text-amber-700">🔩 Repuestos: {fmtCLP(kpis.gastoRepuestos)}</span>
                <span className="text-teal-700">🧴 Insumos/Op: {fmtCLP(kpis.gastoInsumosOp)}</span>
              </div>
            </div>
            <div className="mt-2.5 flex h-3 w-full overflow-hidden rounded-full bg-slate-100 p-0.5">
              {[
                { val: kpis.gastoEquipos, cls: 'bg-sky-500', label: 'Equipos' },
                { val: kpis.gastoHerramientas, cls: 'bg-violet-500', label: 'Herramientas' },
                { val: kpis.gastoRepuestos, cls: 'bg-amber-500', label: 'Repuestos' },
                { val: kpis.gastoInsumosOp, cls: 'bg-teal-500', label: 'Insumos y Operación' },
              ].map((b, i) => {
                const pct = kpis.totalEgresos > 0 ? Math.round((b.val / kpis.totalEgresos) * 100) : 0
                if (pct <= 0) return null
                return (
                  <motion.div
                    key={b.label}
                    initial={{ width: 0 }}
                    animate={{ width: `${pct}%` }}
                    transition={{ duration: 0.6, delay: i * 0.08 }}
                    className={cx('h-full first:rounded-l-full last:rounded-r-full', b.cls)}
                    title={`${b.label}: ${fmtCLP(b.val)} (${pct}%)`}
                  />
                )
              })}
            </div>
          </Card>

          {/* Panel de Filtros Avanzados para Analizar Compras y Movimientos */}
          <Card className="p-4">
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
              <div className="text-xs font-extrabold uppercase tracking-wider text-slate-700">
                🔎 Filtros Inteligentes de Análisis (Filtra por Técnico, Equipos, Herramientas, Repuestos, Método o Fecha)
              </div>
              {(filtroTipoMov !== 'TODOS' ||
                filtroRubro !== 'TODOS' ||
                filtroMetodo !== 'TODOS' ||
                filtroPeriodo !== 'TODOS' ||
                filtroTecnico !== 'TODOS' ||
                busquedaCaja.trim() !== '') && (
                  <button
                    type="button"
                    onClick={() => {
                      setFiltroTipoMov('TODOS')
                      setFiltroRubro('TODOS')
                      setFiltroMetodo('TODOS')
                      setFiltroPeriodo('TODOS')
                      setFiltroTecnico('TODOS')
                      setBusquedaCaja('')
                    }}
                    className="rounded-lg bg-rose-50 px-2.5 py-1 text-xs font-bold text-rose-700 hover:bg-rose-100"
                  >
                    ✕ Limpiar todos los filtros
                  </button>
                )}
            </div>

            {/* Chips rápidos por Rubro / Qué se compró */}
            <div className="mb-3 flex flex-wrap gap-1.5">
              {(
                [
                  ['TODOS', '📋 Todos los rubros'],
                  ['EQUIPOS', '💻 Equipos / PC'],
                  ['HERRAMIENTAS', '🛠️ Herramientas Taller'],
                  ['REPUESTOS', '🔩 Repuestos (SSD/RAM)'],
                  ['INSUMOS', '🧴 Insumos de Taller (Pasta/Alcohol)'],
                  ['SOFTWARE', '💿 Software / Licencias'],
                  ['OPERACION', '🏢 Gastos Operacionales'],
                  ['COMBUSTIBLE', '⛽ Combustible / Bencina'],
                  ['INGRESO_OT', '🔧 Ingresos OT'],
                  ['INGRESO_CONVENIO', '🤝 Convenios B2B'],
                ] as const
              ).map(([key, label]) => {
                const chipStyle = RUBRO_CHIP_STYLE[key]
                return (
                  <button
                    key={key}
                    type="button"
                    onClick={() => setFiltroRubro(key)}
                    className={cx(
                      'rounded-xl border px-3 py-1.5 text-xs font-bold transition',
                      filtroRubro === key ? chipStyle.active : chipStyle.idle,
                    )}
                  >
                    {label}
                  </button>
                )
              })}
            </div>

            {/* Chips rápidos por Técnico / Ganancias por Técnico */}
            <div className="mb-3 flex flex-wrap items-center gap-1.5 rounded-xl bg-slate-50 border border-slate-200/80 p-2">
              <span className="text-[11px] font-black uppercase text-indigo-950 mr-1 flex items-center gap-1">
                👨‍🔧 Ganancias por Técnico:
              </span>
              <button
                type="button"
                onClick={() => setFiltroTecnico('TODOS')}
                className={cx(
                  'rounded-lg border px-2.5 py-1 text-xs font-bold transition',
                  filtroTecnico === 'TODOS'
                    ? 'border-indigo-600 bg-indigo-600 text-white shadow-xs'
                    : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-100',
                )}
              >
                Todos los Técnicos
              </button>
              {tecnicosStaff.map((t) => {
                const totalTec = movimientos
                  .filter((m) => m.tipo === 'INGRESO' && getTecnicoDeMovimiento(m)?.id === t.id)
                  .reduce((acc, m) => acc + m.monto, 0)
                const isSelected = filtroTecnico === String(t.id)
                return (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => setFiltroTecnico(isSelected ? 'TODOS' : String(t.id))}
                    className={cx(
                      'inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-xs font-bold transition',
                      isSelected
                        ? 'border-indigo-600 bg-indigo-600 text-white shadow-xs'
                        : 'border-slate-200 bg-white text-slate-700 hover:border-indigo-300 hover:bg-indigo-50/60',
                    )}
                  >
                    <span>👨‍🔧 {t.nombre}</span>
                    <span
                      className={cx(
                        'rounded px-1.5 py-0.2 font-mono text-[10px] font-black',
                        isSelected ? 'bg-white/25 text-white' : 'bg-emerald-100 text-emerald-800',
                      )}
                    >
                      +{fmtCLP(totalTec)}
                    </span>
                  </button>
                )
              })}
            </div>

            {/* Segunda fila de filtros: Tipo, Técnico, Método, Periodo y Buscador */}
            <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-5">
              <select
                className={inputCls}
                value={filtroTipoMov}
                onChange={(e) => setFiltroTipoMov(e.target.value as 'TODOS' | 'EGRESO' | 'INGRESO')}
              >
                <option value="TODOS">Flujo: Todos (Ingresos y Compras)</option>
                <option value="EGRESO">▼ Solo Compras / Gastos (Salidas)</option>
                <option value="INGRESO">▲ Solo Ingresos (Entradas)</option>
              </select>

              <select
                className={inputCls}
                value={filtroTecnico}
                onChange={(e) => setFiltroTecnico(e.target.value)}
              >
                <option value="TODOS">👨‍🔧 Técnico: Todos los Técnicos</option>
                {tecnicosStaff.map((t) => (
                  <option key={t.id} value={String(t.id)}>
                    👨‍🔧 {t.nombre} ({t.rolEtiqueta?.split(' ')[1] || 'Técnico'})
                  </option>
                ))}
              </select>

              <select
                className={inputCls}
                value={filtroMetodo}
                onChange={(e) => setResultadoMetodo(e.target.value as 'TODOS' | MetodoPago, setFiltroMetodo)}
              >
                <option value="TODOS">Método: Todos los medios de pago</option>
                <option value="TRANSFERENCIA">🏦 Transferencia Bancaria</option>
                <option value="TARJETA">💳 Tarjeta Débito / Crédito</option>
                <option value="EFECTIVO">💵 Efectivo</option>
                <option value="CHEQUE">📄 Cheque</option>
              </select>

              <select
                className={inputCls}
                value={filtroPeriodo}
                onChange={(e) => setFiltroPeriodo(e.target.value as 'TODOS' | '7D' | '15D' | '30D')}
              >
                <option value="TODOS">Fecha: Todo el historial</option>
                <option value="7D">📅 Últimos 7 días</option>
                <option value="15D">📅 Últimos 15 días</option>
                <option value="30D">📅 Últimos 30 días</option>
              </select>

              <input
                className={inputCls}
                placeholder="Buscar herramienta, equipo, proveedor, factura..."
                value={busquedaCaja}
                onChange={(e) => setBusquedaCaja(e.target.value)}
              />
            </div>

            {/* Barra de totales del filtro activo */}
            <div className="mt-3 flex flex-wrap items-center justify-between gap-3 rounded-xl bg-slate-900 px-4 py-2.5 text-xs text-white">
              <div className="flex flex-wrap items-center gap-2 font-semibold">
                <span>
                  Mostrando <strong className="text-emerald-300">{resumenFiltroCaja.count}</strong> movimiento(s) según tu filtro:
                </span>
                {filtroTecnico !== 'TODOS' && (() => {
                  const tec = tecnicosStaff.find((x) => String(x.id) === filtroTecnico)
                  return tec ? (
                    <span className="rounded bg-indigo-500/30 border border-indigo-400/40 px-2 py-0.5 text-[11px] text-indigo-200 font-bold">
                      👨‍🔧 Filtrado por: {tec.nombre}
                    </span>
                  ) : null
                })()}
              </div>
              <div className="flex flex-wrap items-center gap-4">
                <span>
                  Ingresos filtro: <strong className="text-emerald-400">+{fmtCLP(resumenFiltroCaja.ing)}</strong>
                </span>
                <span>
                  Compras / Gastos filtro: <strong className="text-rose-400">-{fmtCLP(resumenFiltroCaja.egr)}</strong>
                </span>
                <span className="rounded-lg bg-white/10 px-2.5 py-1 font-extrabold">
                  Neto filtro: {fmtCLP(resumenFiltroCaja.neto)}
                </span>
              </div>
            </div>
          </Card>

          {/* Tabla detallada de Compras, Herramientas, Equipos y Movimientos */}
          {movimientosFiltrados.length === 0 ? (
            <Empty>No hay compras ni movimientos que coincidan con los filtros seleccionados.</Empty>
          ) : (
            <Table
              head={[
                'Fecha / Doc',
                'Flujo',
                'Rubro / Clasificación',
                '¿Qué se compró? / Detalle del Movimiento',
                'Proveedor / Cliente',
                'Método & Banco',
                'Monto',
                'Acción / Detalle',
              ]}
            >
              {movimientosFiltrados.map((m) => {
                const r = resolveRubro(m)
                const meta = RUBRO_META[r]
                const detalles = resolveItemsDetalle(m, db.inventario ?? [])
                return (
                  <tr
                    key={m.id}
                    onClick={() => setModalDetalleMov(m)}
                    className="cursor-pointer transition hover:bg-sky-50/50"
                  >
                    <td className={td}>
                      <div className="font-semibold text-slate-900">{fmtFecha(m.fecha)}</div>
                      {m.nroDocumento && (
                        <div className="font-mono text-[11px] font-bold text-slate-500">Doc: {m.nroDocumento}</div>
                      )}
                    </td>
                    <td className={td}>
                      <Badge tone={m.tipo === 'INGRESO' ? 'green' : 'red'}>
                        {m.tipo === 'INGRESO' ? '▲ INGRESO' : '▼ COMPRA / GASTO'}
                      </Badge>
                    </td>
                    <td className={td}>
                      <Badge tone={meta.tone}>
                        {meta.icon} {meta.short}
                      </Badge>
                      <div className="mt-0.5 text-[11px] text-slate-400">{m.categoria}</div>
                    </td>
                    <td className={td}>
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="font-extrabold text-slate-900">{m.concepto}</span>
                        {(m.porEtiquetarBanco ||
                          (m.nroDocumento?.startsWith('BCH-IMAP-') &&
                            !m.esPrestamoPersonal &&
                            (m.concepto.startsWith('Cargo / Compra Banco') ||
                              m.concepto.startsWith('Abono / Transferencia Banco')))) && (
                          <span className="inline-flex items-center gap-1 rounded-md border border-amber-300 bg-amber-50 px-1.5 py-0.5 text-[10px] font-extrabold text-amber-800">
                            🏷️ Banco · Por etiquetar
                          </span>
                        )}
                      </div>
                      {m.itemComprado && m.itemComprado.trim().toLowerCase() !== m.concepto.trim().toLowerCase() && (
                        <div className="mt-0.5 text-xs text-slate-500">
                          {m.cantidad && m.cantidad > 1 ? `${m.cantidad}x ` : ''}
                          {m.itemComprado}
                        </div>
                      )}
                      {detalles.length > 0 && (
                        <div className="mt-1.5 flex flex-wrap gap-1.5">
                          {detalles.map((it, idx) => (
                            <span
                              key={idx}
                              className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2 py-0.5 text-[11px] font-semibold text-slate-700 shadow-2xs"
                            >
                              <strong className="text-slate-900">{it.cantidad}×</strong> {it.nombre}
                              {it.precioUnitario > 0 && (
                                <span className={m.tipo === 'EGRESO' ? 'font-bold text-rose-700' : 'font-bold text-emerald-700'}>
                                  · {fmtCLP(it.precioUnitario)} c/u = {fmtCLP(it.subtotal)}
                                </span>
                              )}
                            </span>
                          ))}
                        </div>
                      )}
                    </td>
                    <td className={td}>
                      <div className="font-semibold text-slate-800">{m.contraparte}</div>
                      {(() => {
                        const tec = getTecnicoDeMovimiento(m)
                        if (!tec) return null
                        if (m.esPrestamoPersonal) {
                          return (
                            <div className="mt-1">
                              <span className="inline-flex items-center gap-1 rounded-md border border-violet-300 bg-violet-50 px-1.5 py-0.5 text-[10px] font-extrabold text-violet-800 shadow-2xs">
                                💳 Cargado a {tec.nombre}
                              </span>
                            </div>
                          )
                        }
                        return (
                          <div className="mt-1">
                            <span className="inline-flex items-center gap-1 rounded-md bg-indigo-50 border border-indigo-200 px-1.5 py-0.5 text-[10px] font-bold text-indigo-700 shadow-2xs">
                              👨‍🔧 {tec.nombre}
                            </span>
                          </div>
                        )
                      })()}
                    </td>
                    <td className={td}>
                      <div className="text-xs font-bold text-slate-700">{m.metodo}</div>
                      {m.conciliadoBanco && (
                        <span className="mt-0.5 inline-flex items-center gap-1 rounded-md bg-emerald-50 px-1.5 py-0.5 text-[10px] font-bold text-emerald-700 ring-1 ring-emerald-200">
                          🏦 Conciliado Banco
                        </span>
                      )}
                    </td>
                    <td
                      className={`${td} text-right font-extrabold ${m.tipo === 'INGRESO' ? 'text-emerald-700' : 'text-rose-600'
                        }`}
                    >
                      {m.tipo === 'INGRESO' ? `+${fmtCLP(m.monto)}` : `-${fmtCLP(m.monto)}`}
                    </td>
                    <td className={`${td} text-right`} onClick={(e) => e.stopPropagation()}>
                      <div className="inline-flex flex-wrap items-center justify-end gap-1.5">
                        <button
                          type="button"
                          onClick={() => setModalDetalleMov(m)}
                          title="Ver detalle completo"
                          className="inline-flex items-center gap-1 rounded-xl bg-gradient-to-r from-sky-500 to-indigo-600 px-2.5 py-1.5 text-[11px] font-extrabold text-white shadow-2xs transition hover:from-sky-400 hover:to-indigo-500"
                        >
                          🔍 Detalle
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            setModalMovimiento({
                              tipoInicial: m.tipo,
                              rubroInicial: resolveRubro(m),
                              editando: m,
                            })
                          }
                          title="Editar movimiento"
                          className="inline-flex items-center gap-1 rounded-xl bg-gradient-to-r from-amber-500 to-orange-500 px-2.5 py-1.5 text-[11px] font-extrabold text-white shadow-2xs transition hover:from-amber-400 hover:to-orange-400"
                        >
                          ✏️ Editar
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteMov(m)}
                          title="Eliminar movimiento"
                          className="inline-flex items-center gap-1 rounded-xl bg-gradient-to-r from-rose-600 to-red-600 px-2.5 py-1.5 text-[11px] font-extrabold text-white shadow-2xs transition hover:from-rose-500 hover:to-red-500"
                        >
                          🗑️ Eliminar
                        </button>
                      </div>
                    </td>
                  </tr>
                )
              })}
            </Table>
          )}
        </div>
      )}

      {/* =====================================================================
          VISTA: LIQUIDACIÓN Y COMISIONES DE TÉCNICOS (70/30 SERVICIOS · 30/70 VENTAS)
         ===================================================================== */}
      {tab === 'COMISIONES' && !isClient && (
        <div className="space-y-5">
          {/* Banner de Reglas del Modelo de Negocio */}
          <div className="rounded-2xl border-2 border-emerald-300 bg-gradient-to-r from-emerald-50 via-white to-teal-50/70 p-4 shadow-2xs">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-3">
                <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-slate-900 text-xl text-emerald-400 shadow">
                  💼
                </div>
                <div>
                  <h3 className="text-sm font-extrabold text-slate-900">
                    Módulo Oficial de Liquidación y Reparto de Utilidades Técnicas
                  </h3>
                  <p className="text-xs text-slate-600 mt-0.5">
                    Regla transparente y automática aplicada según el registro de Órdenes de Trabajo (OT) y boletas.
                  </p>
                </div>
              </div>
              <div className="flex flex-wrap gap-2 text-xs">
                <div className="rounded-lg bg-emerald-100 border border-emerald-300 px-3 py-1.5 font-bold text-emerald-900">
                  🛠️ Mano de Obra: <span className="underline">70% Trabajador</span> · 30% PCG
                </div>
                <div className="rounded-lg bg-indigo-100 border border-indigo-300 px-3 py-1.5 font-bold text-indigo-900">
                  📦 Venta Repuestos: <span className="underline">30% Ganancia Técnico</span> · 70% PCG
                </div>
                <div className="rounded-lg bg-amber-100 border border-amber-300 px-3 py-1.5 font-bold text-amber-900">
                  🤝 2 Técnicos en OT: Se divide <span className="underline">50/50</span> entre ambos
                </div>
              </div>
            </div>
          </div>

          {/* Filtros de Período y Selección de Técnico */}
          <Card className="p-4">
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
              <div className="text-xs font-extrabold uppercase tracking-wider text-slate-700">
                🔎 Período a Liquidar y Selección de Técnico
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={handleExportarLiquidacionesExcel}
                  className="rounded-lg bg-emerald-50 border border-emerald-200 px-3 py-1 text-xs font-bold text-emerald-800 hover:bg-emerald-100 transition shadow-2xs"
                >
                  📊 Descargar Planilla Excel (.xlsx)
                </button>
              </div>
            </div>

            {/* Chips de Período Flexible */}
            <div className="flex flex-wrap items-center gap-1.5 pb-3 border-b border-slate-100">
              <span className="text-xs font-semibold text-slate-500 mr-1">Período de Liquidación:</span>
              {(
                [
                  ['1D', '⚡ Hoy (1D)'],
                  ['2D', '2 Días'],
                  ['3D', '3 Días'],
                  ['7D', '7 Días (Semanal)'],
                  ['15D', '15 Días (Quincenal)'],
                  ['MES_ACTUAL', '📅 Mes Actual'],
                  ['MES_ANTERIOR', '⏮️ Mes Anterior'],
                  ['30D', '⏱️ 30 Días'],
                  ['CUSTOM', '📆 Rango Libre'],
                  ['HISTORIAL', '🌐 Historial'],
                ] as const
              ).map(([key, label]) => (
                <button
                  key={key}
                  type="button"
                  onClick={() => setPeriodoComision(key)}
                  className={`rounded-lg px-2.5 py-1 text-xs font-bold transition ${periodoComision === key
                      ? 'bg-slate-900 text-white shadow-xs'
                      : 'bg-white border border-slate-200 text-slate-600 hover:bg-slate-100'
                    }`}
                >
                  {label}
                </button>
              ))}

              {/* Selector de Rango Libre si CUSTOM */}
              {periodoComision === 'CUSTOM' && (
                <div className="flex items-center gap-2 rounded-xl border border-indigo-200 bg-indigo-50/70 px-3 py-1 text-xs ml-1">
                  <span className="font-extrabold text-indigo-900">Desde:</span>
                  <input
                    type="date"
                    className="rounded border border-slate-300 bg-white px-2 py-0.5 text-xs font-semibold text-slate-800"
                    value={fechaDesdeComision}
                    onChange={(e) => setFechaDesdeComision(e.target.value)}
                  />
                  <span className="font-extrabold text-indigo-900">Hasta:</span>
                  <input
                    type="date"
                    className="rounded border border-slate-300 bg-white px-2 py-0.5 text-xs font-semibold text-slate-800"
                    value={fechaHastaComision}
                    onChange={(e) => setFechaHastaComision(e.target.value)}
                  />
                </div>
              )}
            </div>

            {/* Chips de Selección de Técnico */}
            <div className="mt-3 flex flex-wrap items-center gap-1.5">
              <span className="text-xs font-semibold text-slate-500 mr-1">Técnico:</span>
              <button
                type="button"
                onClick={() => setTecnicoComisionSel('TODOS')}
                className={`rounded-lg px-3 py-1 text-xs font-bold transition ${tecnicoComisionSel === 'TODOS'
                    ? 'bg-indigo-600 text-white shadow-xs'
                    : 'bg-white border border-slate-200 text-slate-700 hover:bg-slate-100'
                  }`}
              >
                👥 Todo el Staff PCG (+{fmtCLP(liquidacionesData.totalComisionesGlobal)})
              </button>

              {liquidacionesData.tecnicos.map((t) => {
                const isSelected = tecnicoComisionSel === String(t.tecnico.id)
                return (
                  <button
                    key={t.tecnico.id}
                    type="button"
                    onClick={() => setTecnicoComisionSel(isSelected ? 'TODOS' : String(t.tecnico.id))}
                    className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-1 text-xs font-bold transition ${isSelected
                        ? 'border-indigo-600 bg-indigo-600 text-white shadow-xs'
                        : 'border-slate-200 bg-white text-slate-700 hover:border-indigo-300 hover:bg-indigo-50/60'
                      }`}
                  >
                    <span>👨‍🔧 {t.tecnico.nombre}</span>
                    <span
                      className={`rounded px-1.5 py-0.2 font-mono text-[10px] font-black ${t.estadoLiquidacion === 'PAGADO'
                          ? isSelected ? 'bg-emerald-400 text-slate-900' : 'bg-emerald-100 text-emerald-800'
                          : t.saldoPendiente > 0
                            ? isSelected ? 'bg-amber-300 text-slate-900' : 'bg-amber-100 text-amber-900'
                            : isSelected ? 'bg-white/25 text-white' : 'bg-slate-100 text-slate-600'
                        }`}
                    >
                      {t.estadoLiquidacion === 'PAGADO'
                        ? '✓ Pagado'
                        : t.saldoPendiente > 0
                          ? `Pend: ${fmtCLP(t.saldoPendiente)}`
                          : '$0'}
                    </span>
                  </button>
                )
              })}
            </div>
          </Card>

          {/* Tarjetas KPI para la Selección Actual */}
          {(() => {
            const tecActual =
              tecnicoComisionSel !== 'TODOS'
                ? liquidacionesData.tecnicos.find((x) => String(x.tecnico.id) === tecnicoComisionSel)
                : null

            const kpiTotalDevengado = tecActual ? tecActual.totalDevengado : liquidacionesData.totalDevengadoGlobal
            const kpiTotalPagado = tecActual ? tecActual.totalPagadoEnCaja : liquidacionesData.totalPagadoGlobal
            const kpiSaldoPendiente = tecActual ? tecActual.saldoPendiente : liquidacionesData.totalPendienteGlobal
            const kpiMargenPCG = tecActual ? tecActual.margenPCG : liquidacionesData.totalMargenPCGGlobal

            const kpiComisionServicios = tecActual
              ? tecActual.comisionServicios
              : liquidacionesData.tecnicos.reduce((a, t) => a + t.comisionServicios, 0)
            const kpiCantServicios = tecActual
              ? tecActual.cantServicios
              : liquidacionesData.totalServiciosGlobal
            const kpiComisionVentas = tecActual
              ? tecActual.comisionVentas
              : liquidacionesData.tecnicos.reduce((a, t) => a + t.comisionVentas, 0)
            const kpiCantVentas = tecActual
              ? tecActual.cantVentas
              : liquidacionesData.totalVentasGlobal
            const kpiComisionProyectos = tecActual
              ? tecActual.comisionProyectosHabilitada
              : liquidacionesData.tecnicos.reduce((a, t) => a + t.comisionProyectosHabilitada, 0)
            const kpiCantProyectos = tecActual
              ? tecActual.cantProyectosHabilitados
              : liquidacionesData.totalProyectosGlobal

            return (
              <div className="grid gap-3.5 sm:grid-cols-2 lg:grid-cols-4">
                {/* 1. Total Devengado a Liquidar */}
                <SpotlightCard
                  spotlightColor="rgba(16, 185, 129, 0.25)"
                  className="rounded-2xl border border-sky-300 bg-gradient-to-br from-sky-500/10 via-white to-sky-500/5 p-4"
                >
                  <div className="text-[11px] font-black uppercase tracking-wider text-sky-900 flex items-center justify-between">
                    <span>💰 Total Devengado</span>
                    <span className="text-[10px] font-bold text-sky-700">
                      {tecActual ? tecActual.tecnico.nombre.split(' ')[0] : 'Todo el Staff'}
                    </span>
                  </div>
                  <div className="mt-2 text-2xl font-black text-sky-800 font-mono">
                    {fmtCLP(kpiTotalDevengado)}
                  </div>
                  <div className="mt-1 text-xs text-slate-600">
                    {kpiCantServicios} servicios ({fmtCLP(kpiComisionServicios)}) · {kpiCantVentas} rep. ({fmtCLP(kpiComisionVentas)}) · {kpiCantProyectos} proy. ({fmtCLP(kpiComisionProyectos)})
                  </div>
                </SpotlightCard>

                {/* 2. Total Ya Pagado en Caja */}
                <SpotlightCard
                  spotlightColor="rgba(16, 185, 129, 0.25)"
                  className="rounded-2xl border border-emerald-300 bg-gradient-to-br from-emerald-500/10 via-white to-emerald-500/5 p-4"
                >
                  <div className="text-[11px] font-black uppercase tracking-wider text-emerald-900 flex items-center justify-between">
                    <span>✅ Ya Pagado en Caja</span>
                    <span className="text-[10px] font-bold text-emerald-700">Egresos Reales</span>
                  </div>
                  <div className="mt-2 text-2xl font-black text-emerald-700 font-mono">
                    {fmtCLP(kpiTotalPagado)}
                  </div>
                  <div className="mt-1 text-xs text-slate-600">
                    Monto total transferido o pagado en caja en este período
                  </div>
                </SpotlightCard>

                {/* 3. Saldo Pendiente de Pago */}
                <SpotlightCard
                  spotlightColor="rgba(245, 158, 11, 0.25)"
                  className={`rounded-2xl border-2 p-4 transition ${kpiSaldoPendiente > 0
                      ? 'border-amber-400 bg-gradient-to-br from-amber-500/15 via-white to-amber-500/5'
                      : 'border-emerald-300 bg-emerald-50/50'
                    }`}
                >
                  <div className="text-[11px] font-black uppercase tracking-wider flex items-center justify-between">
                    <span className={kpiSaldoPendiente > 0 ? 'text-amber-900' : 'text-emerald-900'}>
                      ⏳ Saldo Pendiente
                    </span>
                    {kpiSaldoPendiente === 0 && kpiTotalDevengado > 0 && (
                      <span className="rounded-full bg-emerald-100 border border-emerald-300 px-2 py-0.2 text-[10px] font-black text-emerald-800">
                        100% AL DÍA
                      </span>
                    )}
                  </div>
                  <div className={`mt-2 text-2xl font-black font-mono ${kpiSaldoPendiente > 0 ? 'text-amber-700' : 'text-emerald-700'
                    }`}>
                    {fmtCLP(kpiSaldoPendiente)}
                  </div>
                  <div className="mt-1 text-xs text-slate-600">
                    {kpiSaldoPendiente > 0 ? 'Monto restante pendiente de pago al técnico' : 'Liquidación pagada en su totalidad'}
                  </div>
                </SpotlightCard>

                {/* 4. Margen Retenido Empresa PCG */}
                <SpotlightCard
                  spotlightColor="rgba(99, 102, 241, 0.25)"
                  className="rounded-2xl border border-indigo-200 bg-gradient-to-br from-indigo-50/70 via-white to-sky-50/50 p-4"
                >
                  <div className="text-[11px] font-black uppercase tracking-wider text-indigo-900">
                    🏢 Margen Retenido Empresa PCG
                  </div>
                  <div className="mt-2 text-2xl font-black text-indigo-700 font-mono">
                    {fmtCLP(kpiMargenPCG)}
                  </div>
                  <div className="mt-1 text-xs text-slate-600">
                    30% mano de obra + 70% repuestos + proyectos + costos
                  </div>
                </SpotlightCard>
              </div>
            )
          })()}

          {/* Tabla de Técnicos (cuando se selecciona "Todo el Staff") */}
          {tecnicoComisionSel === 'TODOS' && (
            <Card className="overflow-hidden">
              <div className="border-b border-slate-200 bg-slate-900 px-4 py-3 text-xs font-extrabold text-white flex flex-wrap items-center justify-between gap-2">
                <span>👥 Resumen de Liquidaciones por Cada Miembro del Staff PCG</span>
                <span className="font-mono text-[11px] text-emerald-400">
                  {liquidacionesData.tecnicos.length} técnico(s) registrados · Período: {getPeriodoTexto(periodoComision)}
                </span>
              </div>
              <Table head={['Técnico', 'Rol / Especialidad', 'Mano de Obra (70%)', 'Repuestos (30%)', 'Proyectos Web', 'Total Devengado', 'Ya Pagado en Caja', 'Saldo Pendiente', 'Estado', 'Acción']}>
                {liquidacionesData.tecnicos.map((t) => (
                  <tr key={t.tecnico.id} className="hover:bg-slate-50 transition">
                    <td className={`${td} font-bold text-slate-900`}>
                      <button
                        type="button"
                        onClick={() => setTecnicoComisionSel(String(t.tecnico.id))}
                        className="text-left hover:underline text-indigo-700 font-extrabold flex items-center gap-1.5"
                      >
                        <span>👨‍🔧 {t.tecnico.nombre}</span>
                      </button>
                    </td>
                    <td className={td}>
                      <Badge tone="blue">{t.tecnico.rolEtiqueta || 'Técnico Taller'}</Badge>
                    </td>
                    <td className={td}>
                      <div className="font-mono font-bold text-sky-700">{fmtCLP(t.comisionServicios)}</div>
                      <div className="text-[10px] text-slate-500">{t.cantServicios} servicio(s)</div>
                    </td>
                    <td className={td}>
                      <div className="font-mono font-bold text-amber-700">{fmtCLP(t.comisionVentas)}</div>
                      <div className="text-[10px] text-slate-500">{t.cantVentas} repuesto(s)</div>
                    </td>
                    <td className={td}>
                      <div className="font-mono font-bold text-indigo-700">{fmtCLP(t.comisionProyectosHabilitada)}</div>
                      {t.comisionProyectosEnEspera > 0 && (
                        <div className="text-[10px] text-amber-700 font-medium" title="En espera que el cliente complete el pago total">
                          ⏳ +{fmtCLP(t.comisionProyectosEnEspera)} espera cliente
                        </div>
                      )}
                    </td>
                    <td className={`${td} font-mono font-extrabold text-slate-900 text-sm`}>
                      {fmtCLP(t.totalDevengado)}
                    </td>
                    <td className={`${td} font-mono`}>
                      <div className="font-extrabold text-emerald-700">
                        {t.totalPagadoEnCaja > 0 ? (
                          fmtCLP(t.totalPagadoEnCaja)
                        ) : t.totalDevengadoLiquidado > 0 ? (
                          <span
                            className="text-indigo-800 font-bold text-xs"
                            title={`Liquidación procesada por ${fmtCLP(t.totalDevengadoLiquidado)} con $0 líquidos transferidos (retención voluntaria para caja de la empresa / deudas)`}
                          >
                            $0 (Liq. 100%)
                          </span>
                        ) : (
                          <span className="text-slate-400 font-normal">$0</span>
                        )}
                      </div>
                      {t.ultimoPago ? (
                        <div className="mt-1 flex flex-wrap items-center gap-1 text-[10px]" title={`Último pago: ${t.ultimoPago.concepto}`}>
                          <span className="text-slate-400">🕒 Último:</span>
                          <span className="font-bold text-slate-700">{fmtFecha(t.ultimoPago.fecha)}</span>
                          <span className="font-black text-emerald-700 font-mono">({fmtCLP(t.ultimoPago.monto)})</span>
                        </div>
                      ) : (
                        <div className="mt-0.5 text-[10px] text-slate-400">Sin pagos previos</div>
                      )}
                    </td>
                    <td className={td}>
                      {t.saldoPendiente > 0 ? (
                        <span className="font-mono font-black text-amber-700 bg-amber-50 px-2 py-0.5 rounded border border-amber-200">
                          {fmtCLP(t.saldoPendiente)}
                        </span>
                      ) : t.totalDevengado > 0 ? (
                        <span className="font-mono font-bold text-emerald-700">$0</span>
                      ) : (
                        <span className="font-mono text-slate-400">$0</span>
                      )}
                    </td>
                    <td className={td}>
                      {t.estadoLiquidacion === 'PAGADO' ? (
                        <span className="inline-flex items-center gap-1 rounded-full bg-emerald-100 border border-emerald-300 px-2.5 py-0.5 text-xs font-black text-emerald-800 shadow-2xs">
                          ✅ 100% PAGADO
                        </span>
                      ) : t.estadoLiquidacion === 'PARCIAL' ? (
                        <span className="inline-flex items-center gap-1 rounded-full bg-amber-100 border border-amber-300 px-2.5 py-0.5 text-xs font-black text-amber-800 shadow-2xs">
                          ⚠️ PAGO PARCIAL
                        </span>
                      ) : t.estadoLiquidacion === 'PENDIENTE' ? (
                        <span className="inline-flex items-center gap-1 rounded-full bg-sky-100 border border-sky-300 px-2.5 py-0.5 text-xs font-bold text-sky-800 shadow-2xs">
                          ⏳ PENDIENTE
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 rounded-full bg-slate-100 border border-slate-200 px-2.5 py-0.5 text-xs font-semibold text-slate-600">
                          ✓ AL DÍA
                        </span>
                      )}
                    </td>
                    <td className={`${td} text-right`}>
                      <div className="flex justify-end gap-1.5 items-center">
                        <button
                          type="button"
                          onClick={() => setTecnicoComisionSel(String(t.tecnico.id))}
                          className="rounded-lg bg-slate-100 hover:bg-slate-200 px-2.5 py-1 text-xs font-bold text-slate-700 transition"
                        >
                          Ver Detalle →
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            setModalHistorialPagosTecnico({
                              tecnico: t.tecnico,
                              pagos: t.todosLosPagosHistoricos,
                              ultimoPago: t.ultimoPago,
                              totalHistorico: t.totalHistoricoPagado,
                            })
                          }
                          className="rounded-lg bg-indigo-50 border border-indigo-200 hover:bg-indigo-100 px-2 py-1 text-xs font-bold text-indigo-800 transition shadow-2xs flex items-center gap-1"
                          title="Ver historial de todas las liquidaciones y pagos realizados a este colaborador"
                        >
                          <span>📜 Historial</span>
                          {t.todosLosPagosHistoricos.length > 0 && (
                            <span className="rounded bg-indigo-200 px-1 py-0.2 text-[10px] font-mono font-black">
                              {t.todosLosPagosHistoricos.length}
                            </span>
                          )}
                        </button>
                        {t.saldoPendiente > 0 ? (
                          <button
                            type="button"
                            onClick={() =>
                              setModalPagoComision({
                                tecnico: t.tecnico,
                                monto: t.saldoPendiente,
                                metodo: 'TRANSFERENCIA',
                                nroDocumento: `LIQ-${Date.now().toString().slice(-6)}`,
                                resumen: `${t.cantServicios} serv. (70%), ${t.cantVentas} rep. (30%), ${t.cantProyectosHabilitados} proy.`,
                                cantServicios: t.cantServicios,
                                cantVentas: t.cantVentas,
                                cantProyectos: t.cantProyectosHabilitados,
                                periodoTexto: getPeriodoTexto(periodoComision),
                                devengadoTotal: t.totalDevengado,
                                pagadoEnCajaPrevio: t.totalPagadoEnCaja,
                                saldoPendienteOriginal: t.saldoPendiente,
                              })
                            }
                            className="rounded-lg bg-emerald-600 hover:bg-emerald-700 px-2.5 py-1 text-xs font-bold text-white shadow-xs transition"
                          >
                            💸 Pagar Saldo ({fmtCLP(t.saldoPendiente)})
                          </button>
                        ) : t.estadoLiquidacion === 'PAGADO' ? (
                          <span className="inline-flex items-center gap-1 rounded-lg bg-emerald-50 border border-emerald-300 px-2.5 py-1 text-xs font-extrabold text-emerald-800">
                            ✓ Pagado en Caja
                          </span>
                        ) : null}
                      </div>
                    </td>
                  </tr>
                ))}
              </Table>
            </Card>
          )}

          {/* Banner de Cabecera al Ver un Técnico Específico con Información de su Último Pago e Historial */}
          {tecnicoComisionSel !== 'TODOS' && (() => {
            const tecActual = liquidacionesData.tecnicos.find((x) => String(x.tecnico.id) === tecnicoComisionSel)
            if (!tecActual) return null

            return (
              <div className="rounded-2xl border border-indigo-200 bg-gradient-to-r from-indigo-50/90 via-white to-sky-50/70 p-4 shadow-2xs flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-3">
                  <div className="rounded-xl bg-indigo-600 p-2.5 text-white text-lg">
                    👨‍🔧
                  </div>
                  <div>
                    <div className="text-sm font-black text-slate-900 flex items-center gap-2">
                      <span>{tecActual.tecnico.nombre}</span>
                      <Badge tone="blue">{tecActual.tecnico.rolEtiqueta || 'Técnico Staff'}</Badge>
                    </div>
                    <div className="text-xs text-slate-600 mt-0.5">
                      {tecActual.ultimoPago ? (
                        <span>
                          🕒 <strong>Último pago recibido:</strong> {fmtFecha(tecActual.ultimoPago.fecha)} por{' '}
                          <strong className="text-emerald-700 font-mono font-black">{fmtCLP(tecActual.ultimoPago.monto)}</strong>{' '}
                          ({tecActual.ultimoPago.nroDocumento || 'Comprobante'}).
                        </span>
                      ) : (
                        <span className="text-slate-500">Sin pagos previos registrados en el Libro de Caja.</span>
                      )}
                    </div>
                  </div>
                </div>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() =>
                      setModalHistorialPagosTecnico({
                        tecnico: tecActual.tecnico,
                        pagos: tecActual.todosLosPagosHistoricos,
                        ultimoPago: tecActual.ultimoPago,
                        totalHistorico: tecActual.totalHistoricoPagado,
                      })
                    }
                    className="rounded-xl bg-white border border-indigo-200 hover:bg-indigo-50 px-3 py-1.5 text-xs font-bold text-indigo-900 transition shadow-2xs flex items-center gap-1.5"
                  >
                    <span>📜 Ver Historial Completo de Pagos</span>
                    <span className="rounded-full bg-indigo-100 px-1.5 py-0.2 text-[10px] font-mono font-extrabold text-indigo-800">
                      {tecActual.todosLosPagosHistoricos.length}
                    </span>
                  </button>

                  <button
                    type="button"
                    onClick={() => setTecnicoComisionSel('TODOS')}
                    className="rounded-xl bg-slate-100 hover:bg-slate-200 px-3 py-1.5 text-xs font-bold text-slate-700 transition"
                  >
                    ← Volver a Todo el Staff
                  </button>
                </div>
              </div>
            )
          })()}

          {/* Tabla de Detalle de Trabajos y OTs */}
          {(() => {
            const tecsAMostrar =
              tecnicoComisionSel === 'TODOS'
                ? liquidacionesData.tecnicos
                : liquidacionesData.tecnicos.filter((t) => String(t.tecnico.id) === tecnicoComisionSel)

            const todosLosItems = tecsAMostrar.flatMap((t) =>
              t.detalleItems.map((it) => ({ ...it, tecnicoNombre: t.tecnico.nombre, tecnicoId: t.tecnico.id })),
            )

            const itemsFiltrados = todosLosItems.filter((it) => {
              if (filtroTipoItemComision === 'TODOS') return true
              return it.tipoItem === filtroTipoItemComision
            })

            return (
              <Card className="overflow-hidden">
                <div className="border-b border-slate-200 bg-slate-900 px-4 py-3 text-xs font-extrabold text-white flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <span>📋 Detalle de Trabajos Realizados y Reparto de Ganancias</span>
                    <span className="rounded bg-white/20 px-2 py-0.5 font-mono text-[11px]">
                      {itemsFiltrados.length} ítem(s)
                    </span>
                  </div>
                  <div className="flex flex-wrap items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => setFiltroTipoItemComision('TODOS')}
                      className={`rounded px-2 py-0.5 text-[11px] font-bold transition ${filtroTipoItemComision === 'TODOS'
                          ? 'bg-emerald-500 text-white'
                          : 'bg-white/10 text-slate-300 hover:bg-white/20'
                        }`}
                    >
                      Todos
                    </button>
                    <button
                      type="button"
                      onClick={() => setFiltroTipoItemComision('SERVICIO')}
                      className={`rounded px-2 py-0.5 text-[11px] font-bold transition ${filtroTipoItemComision === 'SERVICIO'
                          ? 'bg-sky-500 text-white'
                          : 'bg-white/10 text-slate-300 hover:bg-white/20'
                        }`}
                    >
                      🛠️ Solo Mano de Obra (70%)
                    </button>
                    <button
                      type="button"
                      onClick={() => setFiltroTipoItemComision('REPUESTO')}
                      className={`rounded px-2 py-0.5 text-[11px] font-bold transition ${filtroTipoItemComision === 'REPUESTO'
                          ? 'bg-amber-500 text-white'
                          : 'bg-white/10 text-slate-300 hover:bg-white/20'
                        }`}
                    >
                      📦 Solo Repuestos (30% util.)
                    </button>
                  </div>
                </div>

                {itemsFiltrados.length === 0 ? (
                  <Empty>No hay trabajos ni repuestos registrados en el período seleccionado.</Empty>
                ) : (
                  <Table head={['OT / Código', 'Fecha', 'Cliente / Empresa', 'Técnico Asignado', 'Trabajo / Repuesto', 'Tipo / Regla', 'Participación', 'Cobro Venta', 'Costo', 'Utilidad', 'Pago Técnico ($)', 'Margen PCG']}>
                    {itemsFiltrados.map((it, idx) => (
                      <tr key={idx} className="hover:bg-slate-50 transition">
                        <td className={`${td} font-bold`}>
                          <Link to={`/app/ot?ot=${it.otId}`} className="text-emerald-700 hover:underline">
                            {it.otCodigo}
                          </Link>
                        </td>
                        <td className={`${td} text-xs text-slate-500`}>{fmtFecha(it.fecha)}</td>
                        <td className={td}>
                          <div className="font-semibold text-slate-900">{it.clienteNombre}</div>
                        </td>
                        <td className={td}>
                          <span className="font-bold text-slate-800">👨‍🔧 {it.tecnicoNombre}</span>
                        </td>
                        <td className={td}>
                          <div className="font-semibold text-slate-900">{it.itemDescripcion}</div>
                          {it.cantidad > 1 && (
                            <span className="text-[10px] text-slate-500 font-mono">({it.cantidad} unidades)</span>
                          )}
                        </td>
                        <td className={td}>
                          {it.tipoItem === 'SERVICIO' ? (
                            <span className="inline-block rounded bg-sky-100 border border-sky-300 px-2 py-0.5 text-[10px] font-extrabold text-sky-900">
                              🛠️ Mano de Obra (70%)
                            </span>
                          ) : (
                            <span className="inline-block rounded bg-amber-100 border border-amber-300 px-2 py-0.5 text-[10px] font-extrabold text-amber-900">
                              📦 Repuesto (30% util.)
                            </span>
                          )}
                        </td>
                        <td className={td}>
                          {it.esCompartido ? (
                            <span className="inline-block rounded bg-indigo-100 border border-indigo-300 px-1.5 py-0.5 text-[10px] font-bold text-indigo-900">
                              🤝 50/50 con {it.otroTecnicoNombre || '2do técnico'}
                            </span>
                          ) : (
                            <span className="text-[11px] font-semibold text-slate-600">
                              👨‍🔧 100% Líder
                            </span>
                          )}
                        </td>
                        <td className={`${td} font-mono font-bold text-slate-800`}>{fmtCLP(it.subtotal)}</td>
                        <td className={`${td} font-mono text-slate-500`}>
                          {it.tipoItem === 'REPUESTO' ? fmtCLP(it.costoUnitario * it.cantidad) : '—'}
                        </td>
                        <td className={`${td} font-mono font-semibold text-slate-700`}>
                          {it.tipoItem === 'REPUESTO' ? fmtCLP(it.gananciaTotal) : fmtCLP(it.subtotal)}
                        </td>
                        <td className={`${td} font-mono font-extrabold text-emerald-700 text-sm`}>
                          +{fmtCLP(it.comisionTecnico)}
                        </td>
                        <td className={`${td} font-mono font-semibold text-indigo-700`}>
                          {fmtCLP(it.margenPCG)}
                        </td>
                      </tr>
                    ))}
                  </Table>
                )}
              </Card>
            )
          })()}

          {/* Sub-sección 1: Comisiones por Proyectos Web & Software */}
          {(() => {
            const tecsAMostrar =
              tecnicoComisionSel === 'TODOS'
                ? liquidacionesData.tecnicos
                : liquidacionesData.tecnicos.filter((t) => String(t.tecnico.id) === tecnicoComisionSel)

            const todosLosProyectos = tecsAMostrar.flatMap((t) =>
              t.detalleProyectos.map((p) => ({ ...p, tecnicoNombre: t.tecnico.nombre, tecnicoId: t.tecnico.id })),
            )

            if (todosLosProyectos.length === 0) return null

            return (
              <Card className="overflow-hidden mt-4">
                <div className="border-b border-indigo-200 bg-gradient-to-r from-indigo-900 to-slate-900 px-4 py-3 text-xs font-extrabold text-white flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <span className="text-base">💻</span>
                    <span>Comisiones por Venta y Desarrollo de Proyectos Web & Software</span>
                    <span className="rounded bg-white/20 px-2 py-0.5 font-mono text-[11px]">
                      {todosLosProyectos.length} proyecto(s)
                    </span>
                  </div>
                  <div className="text-[11px] text-indigo-200 font-normal">
                    📌 Regla: Se liquida al colaborador una vez que el cliente haya completado el pago del proyecto.
                  </div>
                </div>

                <Table head={['Código / Proyecto', 'Fecha', 'Cliente / Empresa', 'Colaborador', 'Valor Proyecto', 'Cobrado Cliente', 'Comisión Regla', 'Monto Comisión', 'Estado Liquidación', 'Acción']}>
                  {todosLosProyectos.map((p) => (
                    <tr key={p.id} className="hover:bg-slate-50 transition">
                      <td className={`${td} font-bold`}>
                        <Link to="/app/proyectos" className="text-indigo-700 hover:underline">
                          {p.codigo}
                        </Link>
                        <div className="text-[11px] text-slate-600 font-semibold">{p.nombreProyecto}</div>
                      </td>
                      <td className={`${td} text-xs text-slate-500`}>{fmtFecha(p.fecha)}</td>
                      <td className={`${td} font-semibold text-slate-900`}>{p.clienteNombre}</td>
                      <td className={`${td} font-bold text-slate-800`}>👨‍🔧 {p.tecnicoNombre}</td>
                      <td className={`${td} font-mono font-bold text-slate-800`}>{fmtCLP(p.valorProyecto)}</td>
                      <td className={td}>
                        <div className="font-mono text-xs font-bold text-slate-700">{fmtCLP(p.montoCobrado)}</div>
                        <span className={`inline-block rounded px-1.5 py-0.2 text-[10px] font-black ${p.clientePagoCompleto ? 'bg-emerald-100 text-emerald-800' : 'bg-amber-100 text-amber-800'
                          }`}>
                          {p.clientePagoCompleto ? '✅ 100% Pagado' : `Abono ${Math.round((p.montoCobrado / (p.valorProyecto || 1)) * 100)}%`}
                        </span>
                      </td>
                      <td className={td}>
                        <Badge tone="blue">
                          {p.tipoComision === 'PORCENTAJE' ? `${p.porcentaje}% Venta` : '$ Monto Fijo'}
                        </Badge>
                      </td>
                      <td className={`${td} font-mono font-extrabold text-emerald-700 text-sm`}>
                        +{fmtCLP(p.montoComision)}
                      </td>
                      <td className={td}>
                        {p.estadoComision === 'HABILITADA' ? (
                          <span className="inline-flex items-center gap-1 rounded-full bg-emerald-100 border border-emerald-300 px-2.5 py-0.5 text-xs font-black text-emerald-800 shadow-2xs">
                            ✅ Habilitada para Pago
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 rounded-full bg-amber-100 border border-amber-300 px-2.5 py-0.5 text-xs font-bold text-amber-800 shadow-2xs" title="El cliente aún no completa el pago del proyecto">
                            ⏳ En espera pago cliente
                          </span>
                        )}
                      </td>
                      <td className={`${td} text-right`}>
                        {p.estadoComision === 'HABILITADA' ? (
                          <span className="text-[11px] font-bold text-emerald-700">✓ Incluido en Devengado</span>
                        ) : (
                          <span className="text-[11px] font-semibold text-slate-400">Bloqueado</span>
                        )}
                      </td>
                    </tr>
                  ))}
                </Table>
              </Card>
            )
          })()}

          {/* Sub-sección 2: Historial de Comprobantes de Pago Realizados en Caja */}
          {(() => {
            const tecsAMostrar =
              tecnicoComisionSel === 'TODOS'
                ? liquidacionesData.tecnicos
                : liquidacionesData.tecnicos.filter((t) => String(t.tecnico.id) === tecnicoComisionSel)

            const todosLosPagos = tecsAMostrar.flatMap((t) =>
              t.pagosEnCaja.map((m) => ({ ...m, tecnicoNombre: t.tecnico.nombre })),
            )

            if (todosLosPagos.length === 0) return null

            return (
              <Card className="overflow-hidden mt-4">
                <div className="border-b border-emerald-300 bg-gradient-to-r from-emerald-950 via-slate-900 to-teal-950 px-4 py-3 text-xs font-extrabold text-white flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <span className="text-base">🧾</span>
                    <span>Comprobantes y Pagos Registrados en Libro de Caja (Egresos Efectivos)</span>
                    <span className="rounded bg-white/20 px-2 py-0.5 font-mono text-[11px]">
                      {todosLosPagos.length} comprobante(s)
                    </span>
                  </div>
                  <div className="font-mono text-emerald-300 text-xs font-bold">
                    Total Pagado: {fmtCLP(todosLosPagos.reduce((a, m) => a + m.monto, 0))}
                  </div>
                </div>

                <Table head={['Fecha', 'N° Comprobante / Voucher', 'Técnico Beneficiario', 'Glosa / Concepto', 'Medio de Pago', 'Monto Egresado', 'Estado']}>
                  {todosLosPagos.map((m) => (
                    <tr key={m.id} className="hover:bg-slate-50 transition">
                      <td className={`${td} text-xs font-bold text-slate-700`}>{fmtFecha(m.fecha)}</td>
                      <td className={`${td} font-mono font-bold text-emerald-700`}>
                        {m.nroDocumento || `LIQ-${m.id}`}
                      </td>
                      <td className={`${td} font-bold text-slate-900`}>👨‍🔧 {m.contraparte || m.tecnicoNombre}</td>
                      <td className={`${td} text-xs text-slate-700 max-w-xs truncate`}>{m.concepto}</td>
                      <td className={td}>
                        <Badge tone="blue">{m.metodo || 'TRANSFERENCIA'}</Badge>
                      </td>
                      <td className={`${td} font-mono font-extrabold text-emerald-700 text-sm`}>
                        -{fmtCLP(m.monto)}
                      </td>
                      <td className={td}>
                        <span className="inline-flex items-center gap-1 rounded-full bg-emerald-100 border border-emerald-300 px-2 py-0.5 text-xs font-black text-emerald-800">
                          ✅ ASENTADO EN CAJA
                        </span>
                      </td>
                    </tr>
                  ))}
                </Table>
              </Card>
            )
          })()}
        </div>
      )}

      {/* =====================================================================
          VISTA 2 y 3: TABLA DE FACTURAS POR COBRAR O POR PAGAR
         ===================================================================== */}
      {(tab === 'COBRAR' || tab === 'PAGAR') && (
        <>
          {/* Barra comparativa rápida: ¿Cuánto me deben vs cuánto debo? */}
          {!isClient && (
            <Card className="mb-5 p-4">
              <div className="flex flex-wrap items-center justify-between gap-4">
                <div>
                  <div className="text-xs font-extrabold tracking-wider text-slate-400 uppercase">
                    Termómetro de Deudas Activas (Clientes vs Proveedores)
                  </div>
                  <div className="mt-1 text-sm text-slate-700">
                    Los clientes te deben <strong className="text-emerald-700">{fmtCLP(kpis.meDebenTotal)}</strong> y PCG SPA debe pagar{' '}
                    <strong className="text-rose-600">{fmtCLP(kpis.deboPagarTotal)}</strong> en facturas de proveedores.
                  </div>
                </div>
                <div className="text-right">
                  <span
                    className={`inline-flex items-center rounded-xl px-3 py-1 text-xs font-extrabold ${kpis.meDebenTotal >= kpis.deboPagarTotal
                        ? 'bg-emerald-100 text-emerald-800'
                        : 'bg-amber-100 text-amber-800'
                      }`}
                  >
                    Diferencia a favor por cobrar: {fmtCLP(kpis.meDebenTotal - kpis.deboPagarTotal)}
                  </span>
                </div>
              </div>
              <div className="mt-3 flex h-3.5 overflow-hidden rounded-full bg-slate-100">
                {kpis.meDebenTotal + kpis.deboPagarTotal > 0 && (
                  <>
                    <div
                      className="bg-gradient-to-r from-emerald-500 to-teal-500 transition-all"
                      style={{
                        width: `${Math.round((kpis.meDebenTotal / (kpis.meDebenTotal + kpis.deboPagarTotal)) * 100)}%`,
                      }}
                    />
                    <div
                      className="bg-gradient-to-r from-rose-500 to-orange-500 transition-all"
                      style={{
                        width: `${Math.round((kpis.deboPagarTotal / (kpis.meDebenTotal + kpis.deboPagarTotal)) * 100)}%`,
                      }}
                    />
                  </>
                )}
              </div>
            </Card>
          )}

          <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap gap-1.5">
              {(
                [
                  ['TODAS', 'Todas'],
                  ['CON_DEUDA', tab === 'COBRAR' ? 'Pendientes de cobro (Me deben)' : 'Pendientes de pago (Debo)'],
                  ['VENCIDAS', '⚠️ Solo vencidas'],
                  ['PAGADAS', '✅ Pagadas al 100%'],
                ] as const
              ).map(([k, label]) => (
                <button
                  key={k}
                  type="button"
                  onClick={() => setFiltroEstado(k)}
                  className={`rounded-xl px-3 py-1.5 text-xs font-semibold transition ${filtroEstado === k
                      ? 'bg-slate-900 text-white shadow-xs'
                      : 'border border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
                    }`}
                >
                  {label}
                </button>
              ))}
            </div>
            <input
              className={`${inputCls} max-w-xs`}
              placeholder="Buscar folio, cliente/proveedor, RUT..."
              value={busqueda}
              onChange={(e) => setBusqueda(e.target.value)}
            />
          </div>

          {facturasTabla.length === 0 ? (
            <Empty>
              {tab === 'COBRAR'
                ? 'No se encontraron facturas emitidas con el filtro actual.'
                : 'No tienes facturas por pagar con el filtro actual.'}
            </Empty>
          ) : (
            <Table
              head={[
                'Folio / Tipo',
                isClient ? 'Receptor / Empresa' : (tab === 'COBRAR' ? 'Cliente (Quién nos debe)' : 'Proveedor (A quién debemos)'),
                'Concepto / OT',
                'Emisión y Vencimiento',
                'Total Factura',
                isClient ? 'Monto Pagado / Saldo' : (tab === 'COBRAR' ? 'Cobrado / Me deben' : 'Pagado / Debo pagar'),
                'Estado',
                '',
              ]}
            >
              {facturasTabla.map((f) => {
                const saldo = Math.max(0, f.montoTotal - f.montoPagado)
                const pct = f.montoTotal > 0 ? Math.min(100, Math.round((f.montoPagado / f.montoTotal) * 100)) : 100
                const dias = daysUntil(f.fechaVencimiento)
                const vencida = saldo > 0 && dias < 0
                const porVencer = saldo > 0 && dias >= 0 && dias <= 5
                const ot = f.otId ? db.ots.find((o) => o.id === f.otId) : undefined

                return (
                  <tr key={f.id} className={vencida ? 'bg-rose-50/40' : undefined}>
                    <td className={td}>
                      <div className="font-mono text-xs font-extrabold text-slate-900">{f.folio}</div>
                      <div className="text-[11px] text-slate-500">{TIPO_DOC_LABEL[f.tipoDoc]}</div>
                    </td>
                    <td className={td}>
                      <div className="font-bold text-slate-900">{f.contraparteNombre}</div>
                      <div className="font-mono text-xs text-slate-500">RUT: {f.contraparteRut}</div>
                    </td>
                    <td className={td}>
                      <div className="max-w-xs text-xs font-medium text-slate-800">{f.concepto}</div>
                      <div className="mt-1 flex flex-wrap items-center gap-1.5">
                        <Badge tone="slate">{f.categoria}</Badge>
                        {f.montoCombustible && f.montoCombustible > 0 && (
                          <span
                            className="inline-flex items-center gap-1 rounded-md bg-orange-100 border border-orange-300 px-1.5 py-0.5 text-[10px] font-black text-orange-900 shadow-2xs"
                            title={`Esta factura incluye ${fmtCLP(f.montoCombustible)} por concepto de combustible / viático de traslado`}
                          >
                            ⛽ Combustible: {fmtCLP(f.montoCombustible)}
                          </span>
                        )}
                        {ot && (
                          <Link to="/app/ot" className="text-[11px] font-bold text-emerald-700 hover:underline">
                            Ver {ot.codigo} →
                          </Link>
                        )}
                      </div>
                      {f.notas && <div className="mt-1 text-[11px] italic text-slate-500">{f.notas}</div>}
                    </td>
                    <td className={td}>
                      <div className="text-xs text-slate-600">Emitida: {fmtFecha(f.fechaEmision)}</div>
                      <div className="text-xs font-semibold text-slate-800">Vence: {fmtFecha(f.fechaVencimiento)}</div>
                      {saldo > 0 && (
                        <div className="mt-1">
                          {vencida ? (
                            <Badge tone="red">⚠️ Vencida hace {Math.abs(dias)} día(s)</Badge>
                          ) : porVencer ? (
                            <Badge tone="amber">⏳ Vence en {dias} día(s)</Badge>
                          ) : (
                            <Badge tone="blue">Al día ({dias}d restantes)</Badge>
                          )}
                        </div>
                      )}
                    </td>
                    <td className={td}>
                      <div className="text-sm font-extrabold text-slate-900">{fmtCLP(f.montoTotal)}</div>
                      <div className="text-[11px] text-slate-400">
                        Neto {fmtCLP(f.montoNeto)} + IVA {fmtCLP(f.montoIva)}
                      </div>
                    </td>
                    <td className={td}>
                      <div className="w-44">
                        <div className="flex justify-between text-xs">
                          <span className="text-slate-500">
                            {tab === 'COBRAR' ? 'Cobrado:' : 'Pagado:'} <strong className="text-slate-700">{fmtCLP(f.montoPagado)}</strong>
                          </span>
                          <span className="font-bold text-slate-600">{pct}%</span>
                        </div>
                        <div className="my-1 h-2 overflow-hidden rounded-full bg-slate-100">
                          <div
                            className={`h-full rounded-full ${saldo === 0
                                ? 'bg-emerald-500'
                                : tab === 'COBRAR'
                                  ? 'bg-sky-500'
                                  : 'bg-amber-500'
                              }`}
                            style={{ width: `${pct}%` }}
                          />
                        </div>
                        {saldo > 0 ? (
                          <div
                            className={`text-xs font-extrabold ${isClient
                                ? 'text-amber-700'
                                : tab === 'COBRAR'
                                  ? 'text-emerald-700'
                                  : 'text-rose-600'
                              }`}
                          >
                            {isClient
                              ? `Saldo pendiente: ${fmtCLP(saldo)}`
                              : tab === 'COBRAR'
                                ? `Me deben: ${fmtCLP(saldo)}`
                                : `Debo pagar: ${fmtCLP(saldo)}`}
                          </div>
                        ) : (
                          <div className="text-xs font-bold text-emerald-600">
                            ✓ Saldo $0 ({f.fechaUltimoPago ? `pagado ${fmtFecha(f.fechaUltimoPago)}` : 'al día'})
                          </div>
                        )}
                      </div>
                    </td>
                    <td className={td}>
                      <Badge
                        tone={
                          saldo === 0
                            ? 'green'
                            : f.montoPagado > 0
                              ? 'amber'
                              : vencida
                                ? 'red'
                                : 'slate'
                        }
                      >
                        {saldo === 0 ? 'PAGADA' : f.montoPagado > 0 ? 'ABONADA PARCIAL' : 'PENDIENTE'}
                      </Badge>
                    </td>
                    <td className={`${td} text-right`}>
                      {!isClient && saldo > 0 && (
                        <Btn
                          size="sm"
                          variant={tab === 'COBRAR' ? 'primary' : 'danger'}
                          onClick={() => setModalAbonoFactura(f)}
                        >
                          {tab === 'COBRAR' ? '💵 Registrar cobro' : '💸 Pagar factura'}
                        </Btn>
                      )}
                      {isClient && saldo > 0 && (
                        <Link
                          to={`/app/tickets?nuevo=1&asunto=${encodeURIComponent(`Comprobante de Pago Factura ${f.folio}`)}`}
                          className="inline-flex items-center gap-1 rounded-xl bg-indigo-600 px-2.5 py-1 text-xs font-bold text-white shadow-2xs hover:bg-indigo-700 transition"
                        >
                          ✉ Informar Pago
                        </Link>
                      )}
                      {isClient && saldo === 0 && (
                        <span className="inline-flex items-center gap-1 rounded-lg bg-emerald-50 px-2 py-1 text-xs font-bold text-emerald-700">
                          ✓ Al día
                        </span>
                      )}
                    </td>
                  </tr>
                )
              })}
            </Table>
          )}
        </>
      )}

      {/* =====================================================================
          VISTA 4: RESUMEN POR CLIENTE Y PROVEEDOR
         ===================================================================== */}
      {tab === 'SALDOS' && !isClient && (
        <div className="grid gap-6 lg:grid-cols-2">
          <Card className="p-5">
            <div className="mb-4 flex items-center justify-between border-b border-slate-100 pb-3">
              <div>
                <h3 className="text-base font-extrabold text-slate-900">
                  📥 Clientes — ¿Quién me debe dinero?
                </h3>
                <p className="text-xs text-slate-500">
                  Estado consolidado de deuda por empresa B2B o cliente particular
                </p>
              </div>
              <Badge tone="green">Total por cobrar: {fmtCLP(kpis.meDebenTotal)}</Badge>
            </div>

            <div className="space-y-3">
              {saldosPorEntidad.clientes.map((c) => (
                <div
                  key={c.rut + c.nombre}
                  className={`rounded-2xl border p-4 transition ${c.deudaPendiente > 0
                      ? 'border-emerald-200 bg-emerald-50/35'
                      : 'border-slate-200/80 bg-slate-50/50'
                    }`}
                >
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div>
                      <div className="font-bold text-slate-900">{c.nombre}</div>
                      <div className="font-mono text-xs text-slate-500">RUT: {c.rut}</div>
                    </div>
                    <div className="text-right">
                      <div className="text-[11px] font-semibold uppercase text-slate-400">Nos debe</div>
                      <div
                        className={`text-lg font-extrabold ${c.deudaPendiente > 0 ? 'text-emerald-700' : 'text-slate-400'
                          }`}
                      >
                        {fmtCLP(c.deudaPendiente)}
                      </div>
                    </div>
                  </div>
                  <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-slate-200/60 pt-2.5 text-xs">
                    <div className="text-slate-600">
                      Facturado: <strong>{fmtCLP(c.totalFacturado)}</strong> · Cobrado:{' '}
                      <strong className="text-emerald-700">{fmtCLP(c.totalPagado)}</strong>
                    </div>
                    <div className="flex items-center gap-1.5">
                      {c.vencidas > 0 && <Badge tone="red">{c.vencidas} vencida(s)</Badge>}
                      <Badge tone={c.deudaPendiente > 0 ? 'amber' : 'green'}>
                        {c.deudaPendiente > 0 ? `${c.docsPendientes} doc(s) por cobrar` : 'Sin deuda'}
                      </Badge>
                      <button
                        type="button"
                        onClick={() => {
                          setBusqueda(c.nombre)
                          setFiltroEstado('TODAS')
                          setTab('COBRAR')
                        }}
                        className="ml-1 text-xs font-bold text-emerald-700 hover:underline"
                      >
                        Ver facturas →
                      </button>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </Card>

          <Card className="p-5">
            <div className="mb-4 flex items-center justify-between border-b border-slate-100 pb-3">
              <div>
                <h3 className="text-base font-extrabold text-slate-900">
                  📤 Proveedores — ¿A quién le debo pagar?
                </h3>
                <p className="text-xs text-slate-500">
                  Facturas de compra de hardware, insumos y servicios por pagar
                </p>
              </div>
              <Badge tone="red">Total por pagar: {fmtCLP(kpis.deboPagarTotal)}</Badge>
            </div>

            <div className="space-y-3">
              {saldosPorEntidad.proveedores.map((p) => (
                <div
                  key={p.rut + p.nombre}
                  className={`rounded-2xl border p-4 transition ${p.deudaPendiente > 0 ? 'border-rose-200 bg-rose-50/35' : 'border-slate-200/80 bg-slate-50/50'
                    }`}
                >
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div>
                      <div className="font-bold text-slate-900">{p.nombre}</div>
                      <div className="font-mono text-xs text-slate-500">RUT: {p.rut}</div>
                    </div>
                    <div className="text-right">
                      <div className="text-[11px] font-semibold uppercase text-slate-400">Debemos pagar</div>
                      <div
                        className={`text-lg font-extrabold ${p.deudaPendiente > 0 ? 'text-rose-600' : 'text-slate-400'
                          }`}
                      >
                        {fmtCLP(p.deudaPendiente)}
                      </div>
                    </div>
                  </div>
                  <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-slate-200/60 pt-2.5 text-xs">
                    <div className="text-slate-600">
                      Total compras: <strong>{fmtCLP(p.totalFacturado)}</strong> · Pagado:{' '}
                      <strong>{fmtCLP(p.totalPagado)}</strong>
                    </div>
                    <div className="flex items-center gap-1.5">
                      {p.vencidas > 0 && <Badge tone="red">{p.vencidas} vencida(s)</Badge>}
                      <Badge tone={p.deudaPendiente > 0 ? 'amber' : 'green'}>
                        {p.deudaPendiente > 0 ? `${p.docsPendientes} factura(s) por pagar` : 'Al día'}
                      </Badge>
                      <button
                        type="button"
                        onClick={() => {
                          setBusqueda(p.nombre)
                          setFiltroEstado('TODAS')
                          setTab('PAGAR')
                        }}
                        className="ml-1 text-xs font-bold text-rose-600 hover:underline"
                      >
                        Ver facturas →
                      </button>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </Card>
        </div>
      )}

      {/* =====================================================================
          VISTA 5: VINCULACIÓN DE CUENTA BANCARIA (MODO SOLO LECTURA)
         ===================================================================== */}
      {tab === 'BANCO' && !isClient && (
        <div className="grid gap-6 lg:grid-cols-3">
          <Card className="p-5 lg:col-span-2" accent="emerald" title="🏦 Conexión de Cuenta Bancaria en Modo Consulta (Solo Lectura)">
            <div className="rounded-2xl border border-emerald-200 bg-gradient-to-r from-emerald-50/80 via-white to-sky-50/60 p-4">
              <div className="flex flex-wrap items-center justify-between gap-4">
                <div className="flex items-center gap-3">
                  <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-slate-900 text-xl text-emerald-400 shadow">
                    🏦
                  </div>
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="font-extrabold text-slate-900">{banco.banco}</span>
                      <Badge tone="green">🔒 SOLO LECTURA ACTIVO</Badge>
                    </div>
                    <div className="text-xs text-slate-600">
                      Titular: <strong>{banco.titular}</strong> ({banco.rutTitular}) · Cuenta: <span className="font-mono font-bold">{banco.numeroCuenta}</span>
                    </div>
                    <div className="text-[11px] text-slate-500">
                      Última sincronización de cartola: <strong>{fmtFecha(banco.ultimaSincronizacion)}</strong> · Saldo conciliado: <strong className="text-emerald-700">{fmtCLP(kpis.cajaActual)}</strong>
                    </div>
                  </div>
                </div>
                <Btn onClick={handleSyncBank} disabled={syncingBank}>
                  {syncingBank ? '🔄 Consultando banco...' : '🔄 Sincronizar Movimientos Ahora'}
                </Btn>
              </div>
            </div>

            <div className="mt-5 grid gap-3 sm:grid-cols-3">
              <Field label="Banco Chileno Vinculado">
                <select
                  className={inputCls}
                  value={banco.banco}
                  onChange={(e) =>
                    mutate((d) => {
                      d.bancoConexion = { ...(d.bancoConexion ?? banco), banco: e.target.value }
                    })
                  }
                >
                  <option value="BancoEstado Empresas / Cuenta Corriente">BancoEstado Empresas / CuentaRUT Pro</option>
                  <option value="Banco de Chile — Cuenta Corriente Pyme">Banco de Chile — Cuenta Corriente Pyme</option>
                  <option value="Banco Santander — Work/Café Empresas">Banco Santander — Work/Café Empresas</option>
                  <option value="Banco BCI — Empresarios / Mach Empresas">Banco BCI — Empresarios</option>
                  <option value="Scotiabank Chile — Cuenta Corriente">Scotiabank Chile — Cuenta Corriente</option>
                  <option value="Banco Itaú — Cuenta Empresa">Banco Itaú — Cuenta Empresa</option>
                </select>
              </Field>
              <Field label="Método de Lectura">
                <select
                  className={inputCls}
                  value={banco.proveedorApi}
                  onChange={(e) =>
                    mutate((d) => {
                      d.bancoConexion = {
                        ...(d.bancoConexion ?? banco),
                        proveedorApi: e.target.value as typeof banco.proveedorApi,
                      }
                    })
                  }
                >
                  <option value="FINTOC_OPEN_BANKING">API Open Banking (Fintoc Chile · Read-Only)</option>
                  <option value="CORREO_NOTIFICACIONES">Lectura Avisos Correo (serviciotecnicopcg@gmail.com)</option>
                  <option value="CARTOLA_CSV">Importación Cartola Excel / CSV del Banco</option>
                </select>
              </Field>
              <Field label="Nº Cuenta (Enmascarado)">
                <input
                  className={inputCls}
                  value={banco.numeroCuenta}
                  onChange={(e) =>
                    mutate((d) => {
                      d.bancoConexion = { ...(d.bancoConexion ?? banco), numeroCuenta: e.target.value }
                    })
                  }
                />
              </Field>
            </div>

            <BancoImapSyncCard onSynced={() => void syncWithMySQL()} />

            <div className="mt-5 rounded-2xl border border-slate-200 bg-slate-50 p-4 text-xs text-slate-700 space-y-2">
              <div className="font-extrabold text-slate-900">
                💡 ¿Cómo funciona técnicamente vincular tu banco solo para ver dinero y movimientos en Chile?
              </div>
              <p>
                <strong>1. Vía API Open Banking en Chile (Fintoc / Clay / Floid):</strong> Se conecta un token de <strong>solo lectura (Read-Only)</strong>. El banco jamás entrega permisos para transferir ni pide Digipass/Clave Dinámica; únicamente permite consultar <code>GET /v1/accounts/balance</code> y <code>GET /v1/movements</code> para que veas tu saldo real y cada compra o pago recibido.
              </p>
              <p>
                <strong>2. Vía Notificaciones de Correo Bancario (100% Gratis):</strong> Como ya usarás el correo de <strong>PCG SPA</strong>, cada vez que tu banco envíe un aviso automático de <em>&ldquo;Transferencia recibida&rdquo;</em> o <em>&ldquo;Compra con tarjeta&rdquo;</em>, el sistema lee el monto y lo agrega automáticamente al Libro de Caja.
              </p>
              <p>
                <strong>3. Vía Cartola Excel/CSV:</strong> Puedes descargar la cartola mensual desde el portal web de tu banco y cargarla para clasificar rápidamente compras de equipos, herramientas o pagos de clientes.
              </p>
            </div>
          </Card>

          <Card className="p-5" accent="blue" title="🔒 Seguridad Modo Consulta">
            <ul className="space-y-2.5 text-xs text-slate-600">
              <li className="flex items-start gap-2">
                <span className="text-emerald-600 font-bold">✓</span>
                <span><strong>Cero permisos de giro:</strong> La vinculación de consulta jamás puede mover dinero ni autorizar transferencias.</span>
              </li>
              <li className="flex items-start gap-2">
                <span className="text-emerald-600 font-bold">✓</span>
                <span><strong>Clasificación automática:</strong> Al sincronizar un cargo del banco (ej. compra en PC Factory o Sodimac), puedes etiquetarlo como <strong>💻 Equipos</strong> o <strong>🛠️ Herramientas</strong>.</span>
              </li>
              <li className="flex items-start gap-2">
                <span className="text-emerald-600 font-bold">✓</span>
                <span><strong>Conciliación con Facturas:</strong> Los abonos recibidos por transferencia se cruzan con las facturas emitidas a tus empresas B2B.</span>
              </li>
            </ul>
          </Card>
        </div>
      )}

      {/* MODAL 0: REGISTRAR PAGO DE LIQUIDACIÓN DE COMISIONES EN CAJA */}
      {modalPagoComision && (
        <Modal
          open
          onClose={() => setModalPagoComision(null)}
          title={`💸 Registrar Pago de Comisiones · ${modalPagoComision.tecnico.nombre}`}
        >
          <form
            onSubmit={(e) => {
              e.preventDefault()
              const movId = nextId(db.movimientos ?? [])
              const metodoFinal = modalPagoComision.metodo || 'TRANSFERENCIA'
              const nroDocFinal = modalPagoComision.nroDocumento || `LIQ-${Date.now().toString().slice(-6)}`
              mutate((d) => {
                d.movimientos.push({
                  id: movId,
                  fecha: today(),
                  tipo: 'EGRESO',
                  rubro: 'OPERACION',
                  categoria: 'Sueldos / Comisiones Técnicos',
                  concepto: `Liquidación Comisiones ${modalPagoComision.periodoTexto}: ${modalPagoComision.tecnico.nombre} (${modalPagoComision.resumen})`,
                  contraparte: modalPagoComision.tecnico.nombre,
                  monto: modalPagoComision.monto,
                  metodo: metodoFinal,
                  nroDocumento: nroDocFinal,
                  tecnicoId: modalPagoComision.tecnico.id,
                })
              })
              setAlertaFinanzas({
                tone: 'emerald',
                icono: '💰',
                titulo: 'Pago de Comisión Asentado en Caja',
                detalle: `Se generó el egreso por ${fmtCLP(modalPagoComision.monto)} (${nroDocFinal}) a ${modalPagoComision.tecnico.nombre} en el Libro de Caja. Estado actualizado a PAGADO.`,
              })
              setModalPagoComision(null)
            }}
            className="space-y-4"
          >
            <div className="rounded-xl border border-emerald-200 bg-emerald-50/70 p-3.5 text-xs text-emerald-950 space-y-2">
              <div className="flex items-center justify-between border-b border-emerald-200/80 pb-2">
                <div className="font-extrabold text-sm text-emerald-900">
                  👨‍🔧 {modalPagoComision.tecnico.nombre}
                </div>
                <Badge tone="green">{modalPagoComision.periodoTexto}</Badge>
              </div>

              <div className="grid grid-cols-3 gap-2 text-center pt-1">
                <div className="rounded-lg bg-white p-2 border border-emerald-200">
                  <div className="text-[10px] uppercase font-bold text-slate-500">Devengado Total</div>
                  <div className="font-mono font-black text-slate-800 text-sm">{fmtCLP(modalPagoComision.devengadoTotal)}</div>
                </div>
                <div className="rounded-lg bg-white p-2 border border-emerald-200">
                  <div className="text-[10px] uppercase font-bold text-slate-500">Ya Pagado en Caja</div>
                  <div className="font-mono font-bold text-emerald-700 text-sm">{fmtCLP(modalPagoComision.pagadoEnCajaPrevio)}</div>
                </div>
                <div className="rounded-lg bg-amber-50 p-2 border border-amber-300">
                  <div className="text-[10px] uppercase font-bold text-amber-800">Saldo Pendiente</div>
                  <div className="font-mono font-black text-amber-800 text-sm">{fmtCLP(modalPagoComision.saldoPendienteOriginal)}</div>
                </div>
              </div>

              <div className="text-[11px] text-slate-600 pt-1">
                Resumen: {modalPagoComision.resumen}
              </div>
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              <Field label="Monto a Pagar / Liquidar ($ CLP)">
                <input
                  type="number"
                  min={1}
                  required
                  className={`${inputCls} font-mono font-extrabold text-lg text-emerald-700`}
                  value={modalPagoComision.monto}
                  onChange={(e) =>
                    setModalPagoComision({ ...modalPagoComision, monto: Math.max(0, Number(e.target.value)) })
                  }
                />
              </Field>

              <Field label="Medio de Pago">
                <select
                  className={inputCls}
                  value={modalPagoComision.metodo || 'TRANSFERENCIA'}
                  onChange={(e) =>
                    setModalPagoComision({ ...modalPagoComision, metodo: e.target.value as MetodoPago })
                  }
                >
                  <option value="TRANSFERENCIA">🏦 Transferencia Bancaria</option>
                  <option value="EFECTIVO">💵 Efectivo en Caja</option>
                  <option value="DEBITO">💳 Redcompra / Débito</option>
                  <option value="CREDITO">💳 Tarjeta de Crédito</option>
                </select>
              </Field>
            </div>

            <Field label="N° Comprobante / Voucher Transferencia">
              <input
                type="text"
                className={`${inputCls} font-mono`}
                value={modalPagoComision.nroDocumento || ''}
                onChange={(e) =>
                  setModalPagoComision({ ...modalPagoComision, nroDocumento: e.target.value })
                }
                placeholder="Ej: LIQ-481920 o N° Operación Banco"
              />
            </Field>

            <Field label="Glosa / Concepto para el Libro de Caja">
              <input
                type="text"
                required
                className={inputCls}
                value={`Liquidación Comisiones ${modalPagoComision.periodoTexto}: ${modalPagoComision.tecnico.nombre} (${modalPagoComision.resumen})`}
                readOnly
              />
            </Field>

            <div className="flex justify-end gap-2 pt-2 border-t border-slate-100">
              <Btn variant="secondary" onClick={() => setModalPagoComision(null)}>
                Cancelar
              </Btn>
              <Btn type="submit" variant="primary">
                ✓ Confirmar y Asentar Egreso en Caja
              </Btn>
            </div>
          </form>
        </Modal>
      )}

      {/* MODAL HISTORIAL DE PAGOS DEL TÉCNICO */}
      {modalHistorialPagosTecnico && (
        <Modal
          open
          onClose={() => setModalHistorialPagosTecnico(null)}
          title={`📜 Historial de Pagos de Liquidación · ${modalHistorialPagosTecnico.tecnico.nombre}`}
          wide
        >
          <div className="space-y-4">
            {/* Header con Resumen de Pagos */}
            <div className="rounded-2xl border border-indigo-200 bg-gradient-to-br from-indigo-50/90 via-white to-sky-50/60 p-4 shadow-2xs">
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-indigo-100 pb-3">
                <div className="flex items-center gap-2.5">
                  <div className="rounded-xl bg-indigo-600 text-white p-2 font-black text-sm">
                    👨‍🔧
                  </div>
                  <div>
                    <div className="font-extrabold text-slate-900 text-sm">
                      {modalHistorialPagosTecnico.tecnico.nombre}
                    </div>
                    <div className="text-xs text-slate-500">
                      {modalHistorialPagosTecnico.tecnico.email} · {modalHistorialPagosTecnico.tecnico.rolEtiqueta || 'Colaborador PCG'}
                    </div>
                  </div>
                </div>

                <div className="flex items-center gap-2">
                  <Badge tone="blue">
                    {modalHistorialPagosTecnico.pagos.length} comprobante(s) en total
                  </Badge>
                </div>
              </div>

              {/* KPIs de Pagos */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 pt-3">
                <div className="rounded-xl bg-white p-2.5 border border-slate-200 shadow-2xs text-center">
                  <div className="text-[10px] font-black uppercase text-slate-500 tracking-wider">
                    Total Histórico Pagado
                  </div>
                  <div className="font-mono text-lg font-black text-emerald-700 mt-0.5">
                    {fmtCLP(modalHistorialPagosTecnico.totalHistorico)}
                  </div>
                </div>

                <div className="rounded-xl bg-white p-2.5 border border-slate-200 shadow-2xs text-center">
                  <div className="text-[10px] font-black uppercase text-slate-500 tracking-wider">
                    Fecha Último Pago
                  </div>
                  <div className="font-mono text-base font-bold text-slate-800 mt-0.5">
                    {modalHistorialPagosTecnico.ultimoPago
                      ? fmtFecha(modalHistorialPagosTecnico.ultimoPago.fecha)
                      : '—'}
                  </div>
                </div>

                <div className="rounded-xl bg-white p-2.5 border border-slate-200 shadow-2xs text-center">
                  <div className="text-[10px] font-black uppercase text-slate-500 tracking-wider">
                    Monto Último Pago
                  </div>
                  <div className="font-mono text-lg font-black text-indigo-700 mt-0.5">
                    {modalHistorialPagosTecnico.ultimoPago
                      ? fmtCLP(modalHistorialPagosTecnico.ultimoPago.monto)
                      : '$0'}
                  </div>
                </div>
              </div>
            </div>

            {/* Tabla de Pagos */}
            {modalHistorialPagosTecnico.pagos.length === 0 ? (
              <Empty>Aún no se registran pagos de comisiones en el Libro de Caja para este colaborador.</Empty>
            ) : (
              <div className="max-h-[380px] overflow-y-auto rounded-xl border border-slate-200">
                <Table head={['Fecha', 'N° Comprobante / Voucher', 'Glosa / Período Liquidado', 'Medio de Pago', 'Monto Pagado', 'Estado']}>
                  {modalHistorialPagosTecnico.pagos.map((m) => (
                    <tr key={m.id} className="hover:bg-slate-50 transition">
                      <td className={`${td} text-xs font-bold text-slate-800 whitespace-nowrap`}>
                        {fmtFecha(m.fecha)}
                      </td>
                      <td className={`${td} font-mono font-bold text-emerald-700 whitespace-nowrap`}>
                        {m.nroDocumento || `LIQ-${m.id}`}
                      </td>
                      <td className={`${td} text-xs text-slate-700`}>
                        <div>{m.concepto}</div>
                      </td>
                      <td className={td}>
                        <Badge tone="blue">{m.metodo || 'TRANSFERENCIA'}</Badge>
                      </td>
                      <td className={`${td} font-mono font-black text-emerald-700 text-sm whitespace-nowrap`}>
                        {fmtCLP(m.monto)}
                      </td>
                      <td className={td}>
                        <span className="inline-flex items-center gap-1 rounded-full bg-emerald-100 border border-emerald-300 px-2 py-0.5 text-[10px] font-black text-emerald-800">
                          ✅ ASENTADO EN CAJA
                        </span>
                      </td>
                    </tr>
                  ))}
                </Table>
              </div>
            )}

            <div className="flex justify-end pt-2 border-t border-slate-100">
              <Btn variant="secondary" onClick={() => setModalHistorialPagosTecnico(null)}>
                Cerrar Historial
              </Btn>
            </div>
          </div>
        </Modal>
      )}

      {/* MODAL 1: REGISTRAR ABONO O PAGO DE FACTURA */}
      {modalAbonoFactura && (
        <ModalAbonoFactura
          factura={modalAbonoFactura}
          onClose={() => setModalAbonoFactura(null)}
          onConfirm={(montoAbono, metodo, nota) => {
            const esCobro = modalAbonoFactura.direccion === 'POR_COBRAR'
            const nuevoTotalPagado = Math.min(modalAbonoFactura.montoTotal, modalAbonoFactura.montoPagado + montoAbono)
            const estadoResultante = nuevoTotalPagado >= modalAbonoFactura.montoTotal ? 'PAGADA' : 'ABONADA'
            const folioDoc = modalAbonoFactura.folio
            const contraparteDoc = modalAbonoFactura.contraparteNombre

            mutate((d) => {
              const target = d.facturas.find((x) => x.id === modalAbonoFactura.id)
              if (!target) return
              const hoy = today()
              target.montoPagado = Math.min(target.montoTotal, target.montoPagado + montoAbono)
              target.estado = target.montoPagado >= target.montoTotal ? 'PAGADA' : 'ABONADA'
              target.metodoPago = metodo
              target.fechaUltimoPago = hoy
              if (nota.trim()) target.notas = nota.trim()

              if (target.otId && target.estado === 'PAGADA') {
                const ot = d.ots.find((o) => o.id === target.otId)
                if (ot) {
                  ot.estadoPago = 'PAGADO'
                  ot.numeroFactura = target.folio
                }
              }

              d.movimientos.push({
                id: nextId(d.movimientos),
                fecha: hoy,
                tipo: target.direccion === 'POR_COBRAR' ? 'INGRESO' : 'EGRESO',
                rubro: target.direccion === 'POR_COBRAR' ? 'INGRESO_OT' : 'REPUESTOS',
                categoria: target.categoria,
                concepto: `${target.direccion === 'POR_COBRAR' ? 'Cobro' : 'Pago'
                  } ${target.estado === 'PAGADA' ? 'total' : 'parcial'} ${target.folio} — ${target.concepto}`,
                contraparte: target.contraparteNombre,
                monto: montoAbono,
                metodo,
                nroDocumento: target.folio,
                conciliadoBanco: metodo !== 'EFECTIVO',
                facturaId: target.id,
                otId: target.otId,
              })
            })
            setAlertaFinanzas({
              tone: esCobro ? 'emerald' : 'rose',
              icono: esCobro ? '💵' : '💸',
              titulo: esCobro
                ? `Cobro registrado en ${folioDoc} (+${fmtCLP(montoAbono)})`
                : `Pago a proveedor registrado en ${folioDoc} (-${fmtCLP(montoAbono)})`,
              detalle: `${contraparteDoc} · Estado actualizado a ${estadoResultante} vía ${metodo} y reflejado en Libro de Caja.`,
            })
            setModalAbonoFactura(null)
          }}
        />
      )}

      {/* MODAL 2: EMITIR FACTURA A CLIENTE O REGISTRAR FACTURA DE PROVEEDOR */}
      {modalNuevaFactura && (
        <ModalNuevaFactura
          direccionInicial={modalNuevaFactura}
          onClose={() => setModalNuevaFactura(null)}
          onSuccess={(al) => setAlertaFinanzas(al)}
        />
      )}

      {/* MODAL 3: REGISTRAR O EDITAR COMPRA / MOVIMIENTO DE CAJA */}
      {modalMovimiento && (
        <ModalNuevoMovimiento
          tipoInicial={modalMovimiento.tipoInicial}
          rubroInicial={modalMovimiento.rubroInicial}
          editando={modalMovimiento.editando}
          inventario={db.inventario ?? []}
          onClose={() => setModalMovimiento(null)}
          onSuccess={(al) => setAlertaFinanzas(al)}
        />
      )}

      {/* MODAL 4: VER DETALLE COMPLETO Y DESGLOSE DE PRODUCTOS DEL MOVIMIENTO */}
      {modalDetalleMov && (
        <ModalDetalleMovimiento
          movimiento={modalDetalleMov}
          inventario={db.inventario ?? []}
          onClose={() => setModalDetalleMov(null)}
          onEdit={(m) => {
            setModalDetalleMov(null)
            setModalMovimiento({ tipoInicial: m.tipo, rubroInicial: resolveRubro(m), editando: m })
          }}
          onDelete={(m) => {
            setModalDetalleMov(null)
            setConfirmDeleteMov(m)
          }}
        />
      )}

      {/* MODAL 5: CONFIRMAR ELIMINACIÓN DE MOVIMIENTO */}
      {confirmDeleteMov && (
        <ModalEliminarMovimiento
          movimiento={confirmDeleteMov}
          inventario={db.inventario ?? []}
          onClose={() => setConfirmDeleteMov(null)}
          onSuccess={(al) => setAlertaFinanzas(al)}
        />
      )}

      {/* MODAL 6: EXPORTAR LIBRO DE FINANZAS A EXCEL CON SELECTOR DE FECHAS */}
      {modalExportarExcel && (
        <ModalExportarExcel
          movimientos={movimientos}
          onClose={() => setModalExportarExcel(false)}
          onExport={async (params) => {
            await handleExportarExcel(params)
            setModalExportarExcel(false)
          }}
        />
      )}
    </>
  )
}

function setResultadoMetodo(val: 'TODOS' | MetodoPago, setter: (v: 'TODOS' | MetodoPago) => void) {
  setter(val)
}

function ModalAbonoFactura({
  factura,
  onClose,
  onConfirm,
}: {
  factura: FacturaCuenta
  onClose: () => void
  onConfirm: (monto: number, metodo: MetodoPago, nota: string) => void
}) {
  const saldoPendiente = Math.max(0, factura.montoTotal - factura.montoPagado)
  const [monto, setMonto] = useState(saldoPendiente)
  const [metodo, setMetodo] = useState<MetodoPago>('TRANSFERENCIA')
  const [nota, setNota] = useState(factura.notas ?? '')

  const esCobro = factura.direccion === 'POR_COBRAR'

  return (
    <Modal
      open
      onClose={onClose}
      title={
        esCobro
          ? `💵 Registrar cobro de ${factura.folio} (${factura.contraparteNombre})`
          : `💸 Registrar pago de ${factura.folio} (${factura.contraparteNombre})`
      }
    >
      <form
        className="space-y-4"
        onSubmit={(e) => {
          e.preventDefault()
          if (monto <= 0) return
          onConfirm(Math.min(saldoPendiente, Number(monto)), metodo, nota)
        }}
      >
        <div className="rounded-2xl border border-slate-200 bg-slate-50 p-3.5 text-xs">
          <div className="font-bold text-slate-900">{factura.concepto}</div>
          <div className="mt-2 grid grid-cols-3 gap-2 border-t border-slate-200 pt-2">
            <div>
              <div className="text-slate-400">Total factura</div>
              <div className="font-bold text-slate-800">{fmtCLP(factura.montoTotal)}</div>
            </div>
            <div>
              <div className="text-slate-400">{esCobro ? 'Ya cobrado' : 'Ya pagado'}</div>
              <div className="font-bold text-emerald-700">{fmtCLP(factura.montoPagado)}</div>
            </div>
            <div>
              <div className="text-slate-400">{esCobro ? 'Saldo que nos deben' : 'Saldo por pagar'}</div>
              <div className="font-extrabold text-rose-600">{fmtCLP(saldoPendiente)}</div>
            </div>
          </div>
          {esCobro && factura.montoCombustible && factura.montoCombustible > 0 && (
            <div className="mt-2.5 rounded-xl border border-orange-200 bg-orange-50/90 p-2.5 text-xs text-orange-950 flex flex-wrap items-center justify-between gap-2">
              <span className="flex items-center gap-1.5 font-bold">
                <span>⛽ Combustible asignado en factura:</span>
                <span className="font-mono text-orange-900 font-extrabold">{fmtCLP(factura.montoCombustible)}</span>
              </span>
              <span className="text-[10px] bg-orange-100 border border-orange-300 text-orange-900 px-2 py-0.5 rounded-full font-bold">
                Al cobrar alimenta el Fondo de Bencina
              </span>
            </div>
          )}
        </div>

        <div className="flex gap-2">
          <Btn type="button" size="sm" variant="secondary" onClick={() => setMonto(saldoPendiente)}>
            100% Saldo total ({fmtCLP(saldoPendiente)})
          </Btn>
          <Btn type="button" size="sm" variant="secondary" onClick={() => setMonto(Math.round(saldoPendiente / 2))}>
            50% Abono ({fmtCLP(Math.round(saldoPendiente / 2))})
          </Btn>
        </div>

        <div className="grid gap-3 sm:grid-cols-2">
          <Field label={esCobro ? 'Monto a cobrar ahora ($ CLP)' : 'Monto a pagar ahora ($ CLP)'}>
            <input
              type="number"
              min={1}
              max={saldoPendiente}
              className={inputCls}
              value={monto}
              onChange={(e) => setMonto(Number(e.target.value))}
              required
            />
          </Field>
          <Field label="Método de pago">
            <select className={inputCls} value={metodo} onChange={(e) => setMetodo(e.target.value as MetodoPago)}>
              <option value="TRANSFERENCIA">Transferencia bancaria</option>
              <option value="EFECTIVO">Efectivo</option>
              <option value="TARJETA">Tarjeta Débito / Crédito</option>
              <option value="CHEQUE">Cheque / Vale Vista</option>
            </select>
          </Field>
        </div>

        <Field label="Nota / Comprobante de operación">
          <input
            className={inputCls}
            value={nota}
            onChange={(e) => setNota(e.target.value)}
            placeholder="Ej: Transferencia Banco BCI operación #948120"
          />
        </Field>

        <div className="flex justify-end gap-2 pt-2">
          <Btn type="button" variant="secondary" onClick={onClose}>
            Cancelar
          </Btn>
          <Btn type="submit" variant={esCobro ? 'primary' : 'danger'}>
            {esCobro ? `Confirmar ingreso (+${fmtCLP(monto)})` : `Confirmar pago (-${fmtCLP(monto)})`}
          </Btn>
        </div>
      </form>
    </Modal>
  )
}

function ModalNuevaFactura({
  direccionInicial,
  onClose,
  onSuccess,
}: {
  direccionInicial: DireccionFactura
  onClose: () => void
  onSuccess?: (alerta: AlertaFinanzas) => void
}) {
  const { db, mutate } = useStore()
  const [direccion, setDireccion] = useState<DireccionFactura>(direccionInicial)
  const esCobro = direccion === 'POR_COBRAR'

  const [folio, setFolio] = useState(
    esCobro ? `FAC-${1043 + (db.facturas?.length ?? 0)}` : `PROV-${20100 + (db.facturas?.length ?? 0)}`,
  )
  const [tipoDoc, setTipoDoc] = useState<TipoDocFactura>(esCobro ? 'FACTURA_AFECTA' : 'PROVEEDOR')
  const [empresaId, setEmpresaId] = useState<string>(esCobro ? '1' : '')
  const [otId, setOtId] = useState<string>('')
  const [contraparteNombre, setContraparteNombre] = useState(
    esCobro ? db.empresas[0]?.razonSocial ?? '' : 'Tecnoglobal S.A.',
  )
  const [contraparteRut, setContraparteRut] = useState(esCobro ? db.empresas[0]?.rut ?? '' : '96.543.210-K')
  const [concepto, setConcepto] = useState('')
  const [categoria, setCategoria] = useState(esCobro ? 'Mantención B2B' : 'Repuestos y Hardware')
  const [fechaEmision, setFechaEmision] = useState(today())
  const [fechaVencimiento, setFechaVencimiento] = useState(addDays(today(), 15))
  const [montoTotal, setMontoTotal] = useState(150000)
  const [montoCombustible, setMontoCombustible] = useState(0)
  const [montoPagadoInicial, setMontoPagadoInicial] = useState(0)
  const [metodo, setMetodo] = useState<MetodoPago>('TRANSFERENCIA')
  const [notas, setNotas] = useState('')

  const handleSelectEmpresa = (idStr: string) => {
    setEmpresaId(idStr)
    const emp = db.empresas.find((e) => e.id === Number(idStr))
    if (emp) {
      setContraparteNombre(emp.razonSocial)
      setContraparteRut(emp.rut)
    }
  }

  const handleSelectOT = (idStr: string) => {
    setOtId(idStr)
    const ot = db.ots.find((o) => o.id === Number(idStr))
    if (ot) {
      setConcepto(`${ot.titulo} (${ot.codigo})`)
      if (ot.total > 0) setMontoTotal(ot.total)
      if (ot.empresaId) handleSelectEmpresa(String(ot.empresaId))
    }
  }

  const exenta = tipoDoc === 'FACTURA_EXENTA'
  const neto = exenta ? montoTotal : Math.round(montoTotal / 1.19)
  const iva = exenta ? 0 : montoTotal - neto

  return (
    <Modal
      open
      onClose={onClose}
      title={
        esCobro
          ? '📥 Emitir Factura / Documento por Cobrar a Cliente'
          : '📤 Registrar Factura por Pagar a Proveedor'
      }
      wide
    >
      <form
        className="space-y-4"
        onSubmit={(e) => {
          e.preventDefault()
          mutate((d) => {
            const id = nextId(d.facturas)
            const pagado = Math.min(montoTotal, Math.max(0, Number(montoPagadoInicial)))
            const estado = pagado >= montoTotal ? 'PAGADA' : pagado > 0 ? 'ABONADA' : 'PENDIENTE'
            const nueva: FacturaCuenta = {
              id,
              folio,
              direccion,
              tipoDoc,
              empresaId: esCobro && empresaId ? Number(empresaId) : undefined,
              otId: esCobro && otId ? Number(otId) : undefined,
              contraparteNombre,
              contraparteRut,
              concepto,
              categoria,
              fechaEmision,
              fechaVencimiento,
              montoNeto: neto,
              montoIva: iva,
              montoTotal: Number(montoTotal),
              montoPagado: pagado,
              estado,
              metodoPago: pagado > 0 ? metodo : undefined,
              fechaUltimoPago: pagado > 0 ? fechaEmision : undefined,
              notas: notas.trim() || undefined,
              montoCombustible: esCobro ? Math.max(0, Number(montoCombustible) || 0) : 0,
            }
            d.facturas.push(nueva)

            if (pagado > 0) {
              d.movimientos.push({
                id: nextId(d.movimientos),
                fecha: fechaEmision,
                tipo: direccion === 'POR_COBRAR' ? 'INGRESO' : 'EGRESO',
                rubro: direccion === 'POR_COBRAR' ? 'INGRESO_OT' : 'REPUESTOS',
                categoria,
                concepto: `${direccion === 'POR_COBRAR' ? 'Cobro' : 'Pago'} inicial ${folio} — ${concepto}`,
                contraparte: contraparteNombre,
                monto: pagado,
                metodo,
                nroDocumento: folio,
                conciliadoBanco: metodo !== 'EFECTIVO',
                facturaId: id,
                otId: nueva.otId,
              })
            }
          })
          onSuccess?.({
            tone: esCobro ? 'sky' : 'amber',
            icono: esCobro ? '📥' : '📤',
            titulo: esCobro
              ? `Factura Cliente ${folio} emitida por ${fmtCLP(Number(montoTotal))}`
              : `Factura Proveedor ${folio} registrada por ${fmtCLP(Number(montoTotal))}`,
            detalle: `${contraparteNombre} · ${concepto || categoria} · Vence el ${fmtFecha(fechaVencimiento)}.`,
          })
          onClose()
        }}
      >
        <div className="grid grid-cols-2 gap-2">
          <button
            type="button"
            onClick={() => {
              setDireccion('POR_COBRAR')
              setFolio(`FAC-${1043 + (db.facturas?.length ?? 0)}`)
              setTipoDoc('FACTURA_AFECTA')
            }}
            className={`rounded-xl border p-2.5 text-left text-xs font-bold transition ${esCobro
                ? 'border-emerald-500 bg-emerald-50 text-emerald-900'
                : 'border-slate-200 bg-white text-slate-600'
              }`}
          >
            📥 Me deben (Factura / Boleta emitida a Cliente)
          </button>
          <button
            type="button"
            onClick={() => {
              setDireccion('POR_PAGAR')
              setFolio(`PROV-${20100 + (db.facturas?.length ?? 0)}`)
              setTipoDoc('PROVEEDOR')
              setEmpresaId('')
              setContraparteNombre('Tecnoglobal S.A.')
              setContraparteRut('96.543.210-K')
            }}
            className={`rounded-xl border p-2.5 text-left text-xs font-bold transition ${!esCobro ? 'border-rose-500 bg-rose-50 text-rose-900' : 'border-slate-200 bg-white text-slate-600'
              }`}
          >
            📤 Debo pagar (Factura recibida de Proveedor)
          </button>
        </div>

        <div className="grid gap-3 sm:grid-cols-3">
          <Field label="Folio / Nº Factura">
            <input className={inputCls} value={folio} onChange={(e) => setFolio(e.target.value)} required />
          </Field>
          <Field label="Tipo de documento">
            <select
              className={inputCls}
              value={tipoDoc}
              onChange={(e) => setTipoDoc(e.target.value as TipoDocFactura)}
            >
              <option value="FACTURA_AFECTA">Factura Afecta (19% IVA)</option>
              <option value="FACTURA_EXENTA">Factura Exenta</option>
              <option value="BOLETA">Boleta Electrónica</option>
              <option value="NOTA_COBRO">Nota de Cobro / OT</option>
              <option value="PROVEEDOR">Factura Proveedor</option>
            </select>
          </Field>
          <Field label="Categoría">
            <input className={inputCls} value={categoria} onChange={(e) => setCategoria(e.target.value)} required />
          </Field>

          {esCobro && (
            <>
              <Field label="Autocompletar Empresa B2B (opcional)">
                <select className={inputCls} value={empresaId} onChange={(e) => handleSelectEmpresa(e.target.value)}>
                  <option value="">— Cliente Particular / Otro —</option>
                  {db.empresas.map((em) => (
                    <option key={em.id} value={em.id}>
                      {em.razonSocial} ({em.rut})
                    </option>
                  ))}
                </select>
              </Field>
              <div className="sm:col-span-2">
                <Field label="Vincular a Orden de Trabajo OT (opcional)">
                  <select className={inputCls} value={otId} onChange={(e) => handleSelectOT(e.target.value)}>
                    <option value="">— Sin OT vinculada —</option>
                    {db.ots.map((o) => (
                      <option key={o.id} value={o.id}>
                        {o.codigo} · {o.titulo} ({fmtCLP(o.total)})
                      </option>
                    ))}
                  </select>
                </Field>
              </div>
            </>
          )}

          <div className="sm:col-span-2">
            <Field label={esCobro ? 'Razón Social / Nombre del Cliente' : 'Razón Social del Proveedor'}>
              <input
                className={inputCls}
                value={contraparteNombre}
                onChange={(e) => setContraparteNombre(e.target.value)}
                required
              />
            </Field>
          </div>
          <Field label="RUT">
            <input
              className={inputCls}
              value={contraparteRut}
              onChange={(e) => setContraparteRut(e.target.value)}
              required
            />
          </Field>

          <div className="sm:col-span-3">
            <Field label="Concepto / Glosa de la factura">
              <input
                className={inputCls}
                value={concepto}
                onChange={(e) => setConcepto(e.target.value)}
                placeholder={
                  esCobro
                    ? 'Ej: Mantención preventiva parque 9 equipos según convenio'
                    : 'Ej: Compra de 5 discos SSD NVMe 1TB + Pasta térmica'
                }
                required
              />
            </Field>
          </div>

          <Field label="Fecha de emisión">
            <input
              type="date"
              className={inputCls}
              value={fechaEmision}
              onChange={(e) => setFechaEmision(e.target.value)}
              required
            />
          </Field>
          <Field label="Fecha de vencimiento">
            <input
              type="date"
              className={inputCls}
              value={fechaVencimiento}
              onChange={(e) => setFechaVencimiento(e.target.value)}
              required
            />
          </Field>
          <Field label="Monto Total Bruto ($ CLP)">
            <input
              type="number"
              min={1}
              className={inputCls}
              value={montoTotal}
              onChange={(e) => setMontoTotal(Number(e.target.value))}
              required
            />
          </Field>

          {esCobro && (
            <div className="sm:col-span-3 rounded-2xl border-2 border-orange-300 bg-gradient-to-r from-orange-50/90 via-amber-50/50 to-white p-3.5 shadow-2xs space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-orange-200/80 pb-2">
                <div className="flex items-center gap-2">
                  <span className="text-xl">⛽</span>
                  <div>
                    <div className="text-xs font-black uppercase tracking-wider text-orange-950">
                      Campo Especial: Combustible / Viático de Traslado
                    </div>
                    <div className="text-[11px] text-orange-800">
                      Monto cobrado al cliente por concepto de bencina, movilización o viático de terreno
                    </div>
                  </div>
                </div>
                <span className="text-[10px] font-extrabold text-orange-900 bg-orange-100 border border-orange-300 rounded-full px-2.5 py-0.5">
                  Fondo de Combustible PCG
                </span>
              </div>

              <div className="grid gap-3 sm:grid-cols-2 items-center">
                <Field label="⛽ Monto de Combustible cobrado en esta factura ($ CLP)">
                  <input
                    type="number"
                    min={0}
                    step={1000}
                    className={inputCls}
                    value={montoCombustible}
                    onChange={(e) => setMontoCombustible(Math.max(0, Number(e.target.value)))}
                    placeholder="0"
                  />
                </Field>

                <div className="space-y-1">
                  <div className="text-[11px] font-bold text-orange-950">Atajos rápidos:</div>
                  <div className="flex flex-wrap gap-1">
                    {[0, 10000, 15000, 20000, 25000, 35000, 50000].map((v) => (
                      <button
                        key={v}
                        type="button"
                        onClick={() => setMontoCombustible(v)}
                        className={cx(
                          'rounded-md px-2 py-0.5 text-[11px] font-extrabold transition',
                          montoCombustible === v
                            ? 'bg-orange-600 text-white shadow-2xs'
                            : 'bg-white border border-orange-300 text-orange-900 hover:bg-orange-100',
                        )}
                      >
                        {v === 0 ? '$0 (Sin bencina)' : fmtCLP(v)}
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 pt-1 text-[11px]">
                <div className="text-slate-600">
                  {montoCombustible > 0 ? (
                    <span>
                      ⛽ De los <strong>{fmtCLP(montoTotal)}</strong> de esta factura,{' '}
                      <strong className="text-orange-900">{fmtCLP(montoCombustible)}</strong> quedan asignados para
                      reponer/gastar en combustible una vez que el cliente pague.
                    </span>
                  ) : (
                    <span className="text-slate-500 italic">
                      Actualmente en $0. Si este trabajo incluyó viaje o traslado a terreno, ingresa el valor cobrado
                      para que pase a tu saldo de bencina.
                    </span>
                  )}
                </div>
                {montoCombustible > 0 && (
                  <button
                    type="button"
                    onClick={() => {
                      if (!montoTotal || montoTotal === 0) {
                        setMontoTotal(montoCombustible)
                      } else {
                        setMontoTotal((prev) => prev + montoCombustible)
                      }
                    }}
                    className="inline-flex items-center gap-1 rounded-lg border border-orange-300 bg-white px-2 py-1 text-[10px] font-bold text-orange-900 hover:bg-orange-100 shadow-2xs"
                    title="Si el combustible no estaba sumado en el total bruto, haz clic para añadirlo"
                  >
                    <span>➕ Sumar {fmtCLP(montoCombustible)} al Total Bruto</span>
                  </button>
                )}
              </div>
            </div>
          )}

          <Field label={esCobro ? 'Abono recibido hoy ($ CLP)' : 'Monto pagado hoy ($ CLP)'}>
            <input
              type="number"
              min={0}
              max={montoTotal}
              className={inputCls}
              value={montoPagadoInicial}
              onChange={(e) => setMontoPagadoInicial(Number(e.target.value))}
            />
          </Field>
          <Field label="Método de pago (si hubo abono)">
            <select className={inputCls} value={metodo} onChange={(e) => setMetodo(e.target.value as MetodoPago)}>
              <option value="TRANSFERENCIA">Transferencia</option>
              <option value="EFECTIVO">Efectivo</option>
              <option value="TARJETA">Tarjeta</option>
              <option value="CHEQUE">Cheque</option>
            </select>
          </Field>
          <div className="flex flex-col justify-center rounded-xl bg-slate-50 px-3 py-2 text-xs">
            <div className="text-slate-500">
              Neto: <strong>{fmtCLP(neto)}</strong> · IVA: <strong>{fmtCLP(iva)}</strong>
            </div>
            <div className="font-extrabold text-slate-900">
              Saldo pendiente: {fmtCLP(Math.max(0, montoTotal - montoPagadoInicial))}
            </div>
          </div>

          <div className="sm:col-span-3">
            <Field label="Notas / Observaciones">
              <input className={inputCls} value={notas} onChange={(e) => setNotas(e.target.value)} />
            </Field>
          </div>
        </div>

        <div className="flex justify-end gap-2 pt-2">
          <Btn type="button" variant="secondary" onClick={onClose}>
            Cancelar
          </Btn>
          <Btn type="submit" variant={esCobro ? 'primary' : 'danger'}>
            {esCobro ? 'Guardar Factura por Cobrar' : 'Guardar Factura por Pagar'}
          </Btn>
        </div>
      </form>
    </Modal>
  )
}

type ItemCompraForm = {
  nombre: string
  cantidad: number
  precioUnitario: number
}

const INSUMOS_RAPIDOS_TALLER = [
  'Alcohol Isopropílico 1L',
  'Paños con Alcohol',
  'Pasta Térmica 12 W/mK',
  'Limpiador de Contactos',
  'Aire Comprimido',
] as const

const SUGERENCIAS_POR_RUBRO: Record<string, string[]> = {
  EQUIPOS: [
    'Servidor Rack 1U / 2U',
    'Servidor Torre (PowerEdge / ProLiant)',
    'PC / Estación de Trabajo',
    'Notebook Corporativo',
    'Switch Administrable Rack',
    'Gabinete Rack Servidor',
  ],
  REPUESTOS: [
    'Disco Servidor SAS Enterprise',
    'Memoria RAM ECC Servidor',
    'Fuente Redundante Servidor',
    'Tarjeta Red 10GbE / HBA RAID',
    'Disco SSD NVMe PCIe',
    'Memoria RAM DDR4 / DDR5',
    'Fuente de Poder ATX',
  ],
  INSUMOS: [
    'Alcohol Isopropílico 1L',
    'Paños con Alcohol',
    'Pasta Térmica 12 W/mK',
    'Limpiador de Contactos',
    'Aire Comprimido',
  ],
  HERRAMIENTAS: [
    'Kit Destornilladores Precisión',
    'Multímetro Digital',
    'Crimpadora RJ45 / Punch Down',
    'Estación de Soldar / Cautín',
    'Pulsera Antiestática',
  ],
  SOFTWARE: [
    'Licencia Windows Server 2022 / 2025',
    'Licencia Windows 11 Pro OEM',
    'Suscripción Microsoft 365 Business',
    'Licencia Antivirus ESET / Avast',
  ],
  OPERACION: [
    'Internet Fibra Óptica Taller',
    'Arriendo Local / Taller',
    'Envío Encomienda Chilexpress',
    'Insumos Cafetería',
  ],
  COMBUSTIBLE: [
    'Bencina 93',
    'Bencina 95',
    'Diésel',
    'Peaje / TAG',
  ],
}

/* ===================== LECTURA IMAP BANCO DE CHILE ===================== */

function BancoImapSyncCard({ onSynced }: { onSynced: () => void }) {
  const { pushLiveNotice } = useStore()
  const [loadingCfg, setLoadingCfg] = useState(true)
  const [imapExtEnabled, setImapExtEnabled] = useState<boolean>(true)
  const [activo, setActivo] = useState(false)
  const [imapHost, setImapHost] = useState('imap.gmail.com')
  const [imapPort, setImapPort] = useState(993)
  const [imapSsl, setImapSsl] = useState(true)
  const [imapEmail, setImapEmail] = useState('')
  const [imapPass, setImapPass] = useState('')
  const [imapPassSet, setImapPassSet] = useState(false)
  const [diasAtras, setDiasAtras] = useState(7)
  const [ultimaSync, setUltimaSync] = useState<string | null>(null)
  const [ultimoRes, setUltimoRes] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)
  const [syncingNow, setSyncingNow] = useState(false)
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null)

  useEffect(() => {
    let cancelled = false
    fetch(`${API_URL}/bank_imap_sync.php`)
      .then((r) => r.json())
      .then((data) => {
        if (cancelled || !data?.ok) return
        setImapExtEnabled(Boolean(data.imapExtensionEnabled))
        const c = data.config ?? {}
        setActivo(Boolean(c.activo))
        setImapHost(c.imapHost || 'imap.gmail.com')
        setImapPort(Number(c.imapPort) || 993)
        setImapSsl(c.imapSsl !== false)
        setImapEmail(c.imapEmail || '')
        setImapPassSet(Boolean(c.imapPassSet))
        setDiasAtras(Number(c.diasAtras) || 7)
        setUltimaSync(c.ultimaSincronizacion || null)
        setUltimoRes(c.ultimoResultado || null)
      })
      .catch(() => {
        if (!cancelled) setMsg({ ok: false, text: 'No se pudo consultar bank_imap_sync.php en el servidor.' })
      })
      .finally(() => {
        if (!cancelled) setLoadingCfg(false)
      })
    return () => {
      cancelled = true
    }
  }, [])

  const handleSave = async () => {
    setSaving(true)
    setMsg(null)
    try {
      const res = await fetch(`${API_URL}/bank_imap_sync.php`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          activo,
          banco: 'Banco de Chile',
          imapHost: imapHost.trim(),
          imapPort: Number(imapPort) || 993,
          imapSsl,
          imapEmail: imapEmail.trim(),
          imapPass,
          diasAtras: Math.max(1, Number(diasAtras) || 7),
        }),
      })
      const data = await res.json()
      if (data?.ok) {
        setImapPass('')
        setImapPassSet(Boolean(data.config?.imapPassSet))
        setMsg({ ok: true, text: 'Configuración IMAP de Banco de Chile guardada correctamente.' })
      } else {
        setMsg({ ok: false, text: data?.error || 'Error guardando configuración IMAP.' })
      }
    } catch {
      setMsg({ ok: false, text: 'Error de red guardando configuración IMAP.' })
    } finally {
      setSaving(false)
    }
  }

  const handleSyncNow = async () => {
    setSyncingNow(true)
    setMsg(null)
    try {
      const res = await fetch(`${API_URL}/bank_imap_sync.php`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'sync' }),
      })
      const data = await res.json()
      if (data?.ok) {
        setUltimaSync(data.ultimaSincronizacion || new Date().toISOString())
        setUltimoRes(`Importados: ${data.imported ?? 0} · Ya existentes: ${data.skipped ?? 0}`)
        setMsg({
          ok: true,
          text:
            (data.imported ?? 0) > 0
              ? `✅ Se importaron ${data.imported} movimiento(s) nuevo(s) desde Banco de Chile. Ya puedes editarlos en Caja para ponerles nombre o cargarlos a un trabajador.`
              : `✅ Bandeja revisada (${data.skipped ?? 0} ya registrados, 0 nuevos).`,
        })
        if ((data.imported ?? 0) > 0 && Array.isArray(data.details) && data.details.length > 0) {
          const d0 = data.details[0]
          const montoFmt = fmtCLP(Number(d0.monto) || 0)
          const extra = data.details.length > 1 ? ` (+${data.details.length - 1} más)` : ''
          if (d0.tipo === 'EGRESO') {
            pushLiveNotice({
              title: `💳 Se compró / cargó ${montoFmt} (${d0.concepto})${extra}`,
              subtitle: 'Leído desde correo Banco de Chile · Edítalo en Caja para etiquetarlo o cargarlo al personal.',
              to: '/app/finanzas',
              tone: 'amber',
            })
          } else {
            pushLiveNotice({
              title: `🏦 Ingreso / Abono recibido: +${montoFmt} (${d0.concepto})${extra}`,
              subtitle: 'Leído desde correo Banco de Chile · Caja actualizada.',
              to: '/app/finanzas',
              tone: 'emerald',
            })
          }
        }
        onSynced()
      } else {
        setMsg({ ok: false, text: data?.error || data?.message || 'No se pudo sincronizar IMAP.' })
      }
    } catch {
      setMsg({ ok: false, text: 'Error conectando con bank_imap_sync.php.' })
    } finally {
      setSyncingNow(false)
    }
  }

  return (
    <div className="mt-5 rounded-2xl border-2 border-indigo-200 bg-gradient-to-br from-indigo-50/80 via-white to-sky-50/70 p-4 space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <div className="text-sm font-black text-indigo-950">
            📩 Lector Automático de Correos Banco de Chile (IMAP)
          </div>
          <div className="text-[11px] text-slate-600">
            Lee los avisos de compra, giro o transferencia recibida de Banco de Chile y los agrega al Libro de Caja sin duplicarlos.
          </div>
        </div>
        <label className="inline-flex cursor-pointer items-center gap-2 rounded-xl border border-indigo-200 bg-white px-3 py-1.5 text-xs font-extrabold text-indigo-900">
          <input
            type="checkbox"
            checked={activo}
            onChange={(e) => setActivo(e.target.checked)}
            className="h-4 w-4 rounded accent-indigo-600"
          />
          <span>{activo ? 'Sincronización Activa' : 'Desactivada'}</span>
        </label>
      </div>

      {!loadingCfg && !imapExtEnabled && (
        <div className="rounded-xl border border-amber-300 bg-amber-50 px-3 py-2 text-xs font-semibold text-amber-900">
          ⚠️ La extensión PHP <code>imap</code> aparece desactivada en este servidor. En cPanel entra a{' '}
          <strong>Select PHP Version → Extensions → activar imap</strong> para que el hosting pueda leer correos.
        </div>
      )}

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Field label="Servidor IMAP">
          <input
            className={inputCls}
            value={imapHost}
            onChange={(e) => setImapHost(e.target.value)}
            placeholder="imap.gmail.com o mail.pcginformatica.cl"
          />
        </Field>
        <Field label="Puerto / SSL">
          <div className="flex gap-2">
            <input
              type="number"
              className={inputCls}
              value={imapPort}
              onChange={(e) => setImapPort(Number(e.target.value) || 993)}
            />
            <label className="inline-flex items-center gap-1 text-xs font-bold text-slate-700 whitespace-nowrap">
              <input type="checkbox" checked={imapSsl} onChange={(e) => setImapSsl(e.target.checked)} />
              SSL
            </label>
          </div>
        </Field>
        <Field label="Correo Receptor (Banco de Chile)">
          <input
            type="email"
            className={inputCls}
            value={imapEmail}
            onChange={(e) => setImapEmail(e.target.value)}
            placeholder="serviciotecnicopcg@gmail.com"
          />
        </Field>
        <Field label={imapPassSet ? 'Contraseña / App Password (Guardada ✓)' : 'Contraseña / App Password'}>
          <input
            type="password"
            className={inputCls}
            value={imapPass}
            onChange={(e) => setImapPass(e.target.value)}
            placeholder={imapPassSet ? 'Dejar vacío para mantener actual' : 'Clave de aplicación Gmail (16 letras)'}
          />
        </Field>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
        <div className="flex flex-wrap items-center gap-3 text-[11px] text-slate-600">
          <label className="inline-flex items-center gap-1.5 font-bold">
            <span>Días atrás:</span>
            <input
              type="number"
              min={1}
              max={60}
              className="w-16 rounded-lg border border-slate-300 bg-white px-2 py-1 text-xs font-bold"
              value={diasAtras}
              onChange={(e) => setDiasAtras(Number(e.target.value) || 7)}
            />
          </label>
          {ultimaSync && (
            <span>
              Última lectura: <strong>{new Date(ultimaSync).toLocaleString('es-CL')}</strong>
              {ultimoRes ? ` (${ultimoRes})` : ''}
            </span>
          )}
        </div>

        <div className="flex flex-wrap gap-2">
          <Btn variant="secondary" onClick={handleSave} disabled={saving || loadingCfg}>
            {saving ? 'Guardando...' : '💾 Guardar Config IMAP'}
          </Btn>
          <Btn variant="primary" onClick={handleSyncNow} disabled={syncingNow || loadingCfg || !imapEmail}>
            {syncingNow ? 'Leyendo correos...' : '🔄 Leer Correos Banco de Chile ahora'}
          </Btn>
        </div>
      </div>

      <div className="rounded-xl border border-slate-200 bg-white/80 px-3 py-2 text-[11px] text-slate-600">
        <strong>Cron automático en cPanel (cada 2 o 5 min):</strong>{' '}
        <code className="select-all rounded bg-slate-100 px-1.5 py-0.5 text-indigo-800">
          curl -s &quot;https://pcginformatica.cl/backend/api/bank_imap_sync.php?cron=1&quot; &gt;/dev/null 2&gt;&amp;1
        </code>
      </div>

      {msg && (
        <div
          className={cx(
            'rounded-xl border px-3 py-2 text-xs font-bold',
            msg.ok
              ? 'border-emerald-300 bg-emerald-50 text-emerald-900'
              : 'border-rose-300 bg-rose-50 text-rose-900',
          )}
        >
          {msg.text}
        </div>
      )}
    </div>
  )
}

function ModalNuevoMovimiento({
  tipoInicial = 'EGRESO',
  rubroInicial = 'INSUMOS',
  editando,
  inventario = [],
  onClose,
  onSuccess,
}: {
  tipoInicial?: 'INGRESO' | 'EGRESO'
  rubroInicial?: RubroMovimiento
  editando?: MovimientoCaja
  inventario?: ItemInventario[]
  onClose: () => void
  onSuccess?: (alerta: AlertaFinanzas) => void
}) {
  const { db, mutate } = useStore()
  const esEdicion = Boolean(editando)
  const itemsIniciales: ItemCompraForm[] = editando
    ? (() => {
      const det = resolveItemsDetalle(editando, inventario)
      return det.length > 0
        ? det.map((d) => ({ nombre: d.nombre, cantidad: d.cantidad, precioUnitario: d.precioUnitario }))
        : [{ nombre: '', cantidad: 1, precioUnitario: 0 }]
    })()
    : [{ nombre: '', cantidad: 1, precioUnitario: 0 }]

  const [tipo, setTipo] = useState<'INGRESO' | 'EGRESO'>(editando ? editando.tipo : tipoInicial)
  const [rubro, setRubro] = useState<RubroMovimiento>(editando ? resolveRubro(editando) : rubroInicial)
  const [fecha, setFecha] = useState(editando ? editando.fecha : today())
  const [itemsCompra, setItemsCompra] = useState<ItemCompraForm[]>(itemsIniciales)
  const [concepto, setConcepto] = useState(editando ? editando.concepto : '')
  const [contraparte, setContraparte] = useState(editando ? editando.contraparte : '')
  const [nroDocumento, setNroDocumento] = useState(editando?.nroDocumento ?? '')
  const [monto, setMonto] = useState<number>(editando ? editando.monto : 0)
  const [metodo, setMetodo] = useState<MetodoPago>(editando ? editando.metodo : 'TRANSFERENCIA')
  const [sumarAInventario, setSumarAInventario] = useState(true)
  const [claveLicenciaCompra, setClaveLicenciaCompra] = useState('')
  const [ubicacionCompra, setUbicacionCompra] = useState('Taller / Bodega PCG')
  const [cargarAPersonal, setCargarAPersonal] = useState<boolean>(Boolean(editando?.esPrestamoPersonal))
  const [personalCargoId, setPersonalCargoId] = useState<number>(
    editando?.tecnicoId ?? db.usuarios[0]?.id ?? 1,
  )
  const [errorForm, setErrorForm] = useState<string | null>(null)

  const rubrosEgreso: RubroMovimiento[] = ['INSUMOS', 'HERRAMIENTAS', 'REPUESTOS', 'EQUIPOS', 'SOFTWARE', 'OPERACION', 'COMBUSTIBLE']
  const rubrosIngreso: RubroMovimiento[] = ['INGRESO_OT', 'INGRESO_CONVENIO', 'CAPITAL']

  const itemsValidos = itemsCompra.filter((it) => it.nombre.trim() !== '')
  const totalUnidades = itemsCompra.reduce((acc, it) => acc + Math.max(1, Number(it.cantidad) || 1), 0)

  const calcTotalItems = (items: ItemCompraForm[]) =>
    items.reduce((acc, it) => acc + Math.max(1, Number(it.cantidad) || 1) * (Number(it.precioUnitario) || 0), 0)

  const updateItem = (idx: number, patch: Partial<ItemCompraForm>) => {
    setItemsCompra((prev) => {
      const next = prev.map((it, i) => (i === idx ? { ...it, ...patch } : it))
      if ('precioUnitario' in patch || 'cantidad' in patch) {
        const sumUnit = calcTotalItems(next)
        const hadUnitPrev = prev.some((it) => (Number(it.precioUnitario) || 0) > 0)
        if (sumUnit > 0 || ('precioUnitario' in patch && hadUnitPrev)) {
          setMonto(sumUnit)
        }
      }
      return next
    })
  }

  const addEmptyItem = () => {
    setItemsCompra((prev) => [...prev, { nombre: '', cantidad: 1, precioUnitario: 0 }])
  }

  const quickAddItem = (nombreSugerido: string) => {
    setItemsCompra((prev) => {
      const emptyIdx = prev.findIndex((it) => it.nombre.trim() === '')
      if (emptyIdx !== -1) {
        return prev.map((it, i) => (i === emptyIdx ? { ...it, nombre: nombreSugerido } : it))
      }
      return [...prev, { nombre: nombreSugerido, cantidad: 1, precioUnitario: 0 }]
    })
  }

  const removeItem = (idx: number) => {
    setItemsCompra((prev) => {
      if (prev.length <= 1) return prev
      const next = prev.filter((_, i) => i !== idx)
      const hadUnitPrev = prev.some((it) => (Number(it.precioUnitario) || 0) > 0)
      const sumUnit = calcTotalItems(next)
      if (sumUnit > 0 || hadUnitPrev) setMonto(sumUnit)
      return next
    })
  }

  const cargarEjemploTest52 = () => {
    setTipo('EGRESO')
    setRubro('INSUMOS')
    setItemsCompra([
      { nombre: 'Alcohol Isopropílico 1L', cantidad: 5, precioUnitario: 12000 },
      { nombre: 'Pasta térmica 12 W/mK', cantidad: 2, precioUnitario: 15000 },
    ])
    setConcepto('Insumos para mantención')
    setContraparte('Distribuidora Química Chile')
    setMonto(90000)
    setMetodo('TRANSFERENCIA')
    setFecha(today())
    setErrorForm(null)
  }

  return (
    <Modal
      open
      onClose={onClose}
      title={
        esEdicion
          ? `✏️ Editar Movimiento #${editando!.id} — ${tipo === 'EGRESO' ? 'Gasto / Compra de Taller' : 'Ingreso de Caja'}`
          : '🛠️ Registrar Movimiento de Caja — Gasto de Taller (Egreso) o Ingreso'
      }
      wide
    >
      <form
        className="space-y-4"
        onSubmit={(e) => {
          e.preventDefault()
          setErrorForm(null)
          const meta = RUBRO_META[rubro]
          const totalMonto = Number(monto) || 0
          if (totalMonto <= 0) {
            setErrorForm('⚠️ El Monto ($ CLP) está en 0. Ingresa el valor total del gasto o ingreso antes de guardar.')
            return
          }

          const nombresValidos = itemsCompra
            .map((it) => ({
              nombre: it.nombre.trim(),
              cantidad: Math.max(1, Number(it.cantidad) || 1),
              precioUnitario: Number(it.precioUnitario) || 0,
            }))
            .filter((it) => it.nombre !== '')

          const resumenLista = nombresValidos.map((it) => `${it.cantidad}x ${it.nombre}`).join(' + ')
          const conceptoFinal = concepto.trim() || resumenLista || meta.label
          const itemResumen =
            nombresValidos.length === 1
              ? nombresValidos[0].nombre
              : nombresValidos.length > 1
                ? resumenLista
                : tipo === 'EGRESO'
                  ? conceptoFinal
                  : undefined
          const cantidadResumen = nombresValidos.length === 1 ? nombresValidos[0].cantidad : 1
          const proveedorFinal = contraparte.trim() || (tipo === 'EGRESO' ? 'Proveedor Taller' : 'Cliente')

          mutate((d) => {
            const totalUnidMov = nombresValidos.reduce((acc, it) => acc + it.cantidad, 0)
            const detallePersistido: DetalleItemMovimiento[] | undefined =
              nombresValidos.length > 0
                ? nombresValidos.map((it) => {
                  const pu =
                    it.precioUnitario > 0
                      ? Math.round(it.precioUnitario)
                      : Math.round(totalMonto / Math.max(1, totalUnidMov))
                  return {
                    nombre: it.nombre,
                    cantidad: it.cantidad,
                    precioUnitario: pu,
                    subtotal: it.precioUnitario > 0 ? Math.round(it.precioUnitario * it.cantidad) : pu * it.cantidad,
                  }
                })
                : undefined

            const movBase: Omit<MovimientoCaja, 'id'> = {
              fecha,
              tipo,
              rubro,
              categoria: rubro === 'INSUMOS' ? 'Insumos de Taller' : meta.label,
              itemComprado: itemResumen,
              cantidad: cantidadResumen,
              itemsDetalle: detallePersistido,
              concepto: conceptoFinal,
              contraparte: proveedorFinal,
              monto: totalMonto,
              metodo,
              nroDocumento: nroDocumento.trim() || undefined,
              conciliadoBanco: metodo !== 'EFECTIVO',
              tecnicoId: tipo === 'EGRESO' && cargarAPersonal ? personalCargoId : editando?.tecnicoId,
              esPrestamoPersonal: tipo === 'EGRESO' && cargarAPersonal,
              porEtiquetarBanco: false,
            }

            let targetMovId = editando?.id ?? 0

            if (esEdicion && editando) {
              const oldDet = resolveItemsDetalle(editando, d.inventario ?? [])
              const idxMov = d.movimientos.findIndex((x) => x.id === editando.id)
              if (idxMov !== -1) {
                d.movimientos[idxMov] = {
                  ...d.movimientos[idxMov],
                  ...movBase,
                  id: editando.id,
                }
              }
              targetMovId = editando.id

              if (tipo === 'EGRESO' && sumarAInventario && rubro !== 'OPERACION' && d.inventario) {
                const oldNames = new Set(oldDet.map((od) => od.nombre.trim().toLowerCase()))
                if (oldNames.size > 0) {
                  d.inventario = d.inventario.filter(
                    (inv) =>
                      !(
                        oldNames.has(inv.nombre.trim().toLowerCase()) &&
                        (inv.fechaUltimaCompra === editando.fecha ||
                          inv.proveedor.toLowerCase() === editando.contraparte.toLowerCase())
                      ),
                  )
                }
              }
            } else {
              targetMovId = nextId(d.movimientos)
              d.movimientos.push({
                id: targetMovId,
                ...movBase,
              })
            }

            const folioPrestamo = `PREST-MOV-${targetMovId}`
            if (tipo === 'EGRESO' && cargarAPersonal && personalCargoId > 0) {
              const uCargo = d.usuarios.find((u) => u.id === personalCargoId)
              const idxFac = d.facturas.findIndex((f) => f.folio === folioPrestamo)
              if (idxFac !== -1) {
                const prevFac = d.facturas[idxFac]
                const pagado = prevFac.montoPagado ?? 0
                d.facturas[idxFac] = {
                  ...prevFac,
                  usuarioId: personalCargoId,
                  contraparteNombre: uCargo?.nombre ?? prevFac.contraparteNombre,
                  contraparteRut: uCargo?.rut ?? prevFac.contraparteRut,
                  concepto: `Cargo tarjeta / Préstamo personal: ${conceptoFinal}`,
                  fechaEmision: fecha,
                  montoNeto: totalMonto,
                  montoIva: 0,
                  montoTotal: totalMonto,
                  estado: pagado >= totalMonto ? 'PAGADA' : pagado > 0 ? 'ABONADA' : 'PENDIENTE',
                }
              } else {
                d.facturas.push({
                  id: nextId(d.facturas),
                  folio: folioPrestamo,
                  direccion: 'POR_COBRAR',
                  tipoDoc: 'NOTA_COBRO',
                  usuarioId: personalCargoId,
                  contraparteNombre: uCargo?.nombre ?? 'Personal PCG',
                  contraparteRut: uCargo?.rut ?? '',
                  concepto: `Cargo tarjeta / Préstamo personal: ${conceptoFinal}`,
                  categoria: 'Préstamo / Cargo Personal',
                  fechaEmision: fecha,
                  fechaVencimiento: addDays(fecha, 15),
                  montoNeto: totalMonto,
                  montoIva: 0,
                  montoTotal: totalMonto,
                  montoPagado: 0,
                  estado: 'PENDIENTE',
                  notas: `Generado automáticamente desde movimiento #${targetMovId}`,
                })
              }
            } else {
              d.facturas = d.facturas.filter((f) => f.folio !== folioPrestamo)
            }

            const listaInv =
              nombresValidos.length > 0
                ? nombresValidos
                : concepto.trim()
                  ? [{ nombre: concepto.trim(), cantidad: 1, precioUnitario: totalMonto }]
                  : []

            if (tipo === 'EGRESO' && sumarAInventario && rubro !== 'OPERACION' && listaInv.length > 0) {
              if (!d.inventario) d.inventario = []
              const catMap = {
                HERRAMIENTAS: { cat: 'HERRAMIENTA', prefix: 'INV-HER', unidad: 'unidades' },
                SOFTWARE: { cat: 'LICENCIA_SOFTWARE', prefix: 'INV-LIC', unidad: 'activaciones' },
                REPUESTOS: { cat: 'REPUESTO', prefix: 'INV-REP', unidad: 'unidades' },
                INSUMOS: { cat: 'INSUMO', prefix: 'INV-INS', unidad: 'unidades' },
                EQUIPOS: { cat: 'EQUIPO_INTERNO', prefix: 'INV-EQP', unidad: 'unidades' },
              } as const
              const mapped = catMap[rubro as keyof typeof catMap]
              if (mapped) {
                const totalUnidInv = listaInv.reduce((acc, it) => acc + it.cantidad, 0)
                listaInv.forEach((it) => {
                  const costoUnit =
                    it.precioUnitario > 0
                      ? Math.round(it.precioUnitario)
                      : Math.round(totalMonto / Math.max(1, totalUnidInv))
                  d.inventario.unshift({
                    id: nextId(d.inventario),
                    codigo: `${mapped.prefix}-${String(d.inventario.length + 1).padStart(3, '0')}`,
                    categoria: mapped.cat,
                    nombre: it.nombre,
                    marcaModelo: proveedorFinal,
                    descripcion: conceptoFinal,
                    stockActual: it.cantidad,
                    enUso: 0,
                    stockMinimo: 1,
                    unidad: mapped.unidad,
                    costoUnitario: costoUnit,
                    proveedor: proveedorFinal,
                    fechaUltimaCompra: fecha,
                    nroFacturaCompra: nroDocumento.trim() || undefined,
                    ubicacion:
                      mapped.cat === 'LICENCIA_SOFTWARE'
                        ? 'Bóveda Digital PCG'
                        : ubicacionCompra.trim() || 'Taller / Bodega PCG',
                    estadoFisico: mapped.cat === 'LICENCIA_SOFTWARE' ? undefined : 'OPERATIVO',
                    tipoLicencia: mapped.cat === 'LICENCIA_SOFTWARE' ? 'VOLUMEN_CORPORATIVO' : undefined,
                    claveLicencia:
                      mapped.cat === 'LICENCIA_SOFTWARE' ? claveLicenciaCompra.trim() || undefined : undefined,
                    fechaVencimientoLicencia:
                      mapped.cat === 'LICENCIA_SOFTWARE' ? addDays(fecha, 365) : undefined,
                  })
                })
              }
            }
          })

          onSuccess?.({
            tone: esEdicion ? 'amber' : tipo === 'EGRESO' ? 'rose' : 'emerald',
            icono: esEdicion ? '✏️' : tipo === 'EGRESO' ? '🧾' : '💵',
            titulo: esEdicion
              ? `Movimiento #${editando!.id} actualizado (${tipo === 'EGRESO' ? '-' : '+'}${fmtCLP(totalMonto)})`
              : tipo === 'EGRESO'
                ? `Gasto de Taller / Egreso registrado (-${fmtCLP(totalMonto)})`
                : `Ingreso a Caja registrado (+${fmtCLP(totalMonto)})`,
            detalle: `${meta.icon} ${rubro === 'INSUMOS' ? 'Insumos de Taller' : meta.short} · "${conceptoFinal}" · ${proveedorFinal} (${metodo})${tipo === 'EGRESO' && sumarAInventario && rubro !== 'OPERACION' ? ` · ${nombresValidos.length || 1} ítem(s) sincronizados en Inventario` : ''}.`,
          })
          onClose()
        }}
      >
        <div className="grid grid-cols-2 gap-2.5">
          <button
            type="button"
            onClick={() => {
              setTipo('EGRESO')
              setRubro('INSUMOS')
            }}
            className={cx(
              'rounded-xl border-2 p-3 text-left text-xs font-extrabold transition',
              tipo === 'EGRESO'
                ? 'border-rose-600 bg-gradient-to-r from-rose-600 to-orange-500 text-white shadow-md shadow-rose-200'
                : 'border-rose-200 bg-rose-50/70 text-rose-800 hover:bg-rose-100',
            )}
          >
            <div>▼ EGRESO — Gasto de Taller / Compra (- Caja)</div>
            <div className={cx('mt-0.5 text-[11px] font-medium', tipo === 'EGRESO' ? 'text-rose-100' : 'text-rose-600')}>
              Descuenta saldo de Caja y registra uno o varios insumos
            </div>
          </button>
          <button
            type="button"
            onClick={() => {
              setTipo('INGRESO')
              setRubro('INGRESO_OT')
            }}
            className={cx(
              'rounded-xl border-2 p-3 text-left text-xs font-extrabold transition',
              tipo === 'INGRESO'
                ? 'border-emerald-600 bg-gradient-to-r from-emerald-600 to-teal-500 text-white shadow-md shadow-emerald-200'
                : 'border-emerald-200 bg-emerald-50/70 text-emerald-800 hover:bg-emerald-100',
            )}
          >
            <div>▲ INGRESO — Entrada de Dinero / Cobro (+ Caja)</div>
            <div className={cx('mt-0.5 text-[11px] font-medium', tipo === 'INGRESO' ? 'text-emerald-100' : 'text-emerald-600')}>
              Suma saldo positivo disponible a Caja PCG
            </div>
          </button>
        </div>

        {tipo === 'EGRESO' && (
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-amber-300 bg-gradient-to-r from-amber-50 via-orange-50 to-rose-50 px-3.5 py-2.5 text-xs">
            <span className="font-bold text-amber-950">
              ⚡ Carga rápida para pruebas (TEST 5.2):
            </span>
            <button
              type="button"
              onClick={cargarEjemploTest52}
              className="rounded-xl bg-gradient-to-r from-amber-500 to-orange-600 px-3 py-1.5 text-[11px] font-extrabold text-white shadow-xs transition hover:from-amber-400 hover:to-orange-500"
            >
              🧪 Autocompletar TEST 5.2 (5x Alcohol Isopropílico + 2x Pasta térmica 12 W/mK = $90.000)
            </button>
          </div>
        )}

        {/* Selector visual de Rubro / Categoría (coloreado por categoría) */}
        <div>
          <div className="mb-1.5 text-xs font-extrabold text-slate-700">
            Rubro / Categoría: <span className="text-slate-900">{RUBRO_META[rubro].label}</span>
          </div>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
            {(tipo === 'EGRESO' ? rubrosEgreso : rubrosIngreso).map((r) => {
              const m = RUBRO_META[r]
              const active = rubro === r
              const style = RUBRO_CHIP_STYLE[r]
              return (
                <button
                  key={r}
                  type="button"
                  onClick={() => setRubro(r)}
                  className={cx(
                    'flex items-center gap-2 rounded-xl border p-2.5 text-left text-xs font-extrabold transition',
                    active ? style.active : style.idle,
                  )}
                >
                  <span className="text-base">{m.icon}</span>
                  <span className="leading-tight">{m.short}</span>
                </button>
              )
            })}
          </div>
        </div>

        {tipo === 'EGRESO' && rubro === 'COMBUSTIBLE' && (
          <div className="space-y-3 rounded-2xl border-2 border-orange-300 bg-gradient-to-br from-orange-50/90 via-amber-50/50 to-white p-4 shadow-2xs">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-orange-200/80 pb-2">
              <div className="flex items-center gap-2">
                <span className="text-xl">⛽</span>
                <div>
                  <div className="text-xs font-black uppercase tracking-wider text-orange-950">
                    Carga de Combustible, Bencina y Peajes (Movilidad PCG)
                  </div>
                  <div className="text-[11px] text-orange-800">
                    Registra cargas de bencina (93, 95, diésel) o peajes. Se descontará de Caja y del Fondo de Combustible.
                  </div>
                </div>
              </div>
              <span className="text-[10px] font-extrabold text-orange-900 bg-orange-100 border border-orange-300 rounded-full px-2.5 py-0.5">
                ⛽ Fondo de Movilidad
              </span>
            </div>

            <div className="space-y-1.5">
              <div className="text-[11px] font-extrabold text-orange-950">
                Atajos rápidos para rellenar en 1 clic:
              </div>
              <div className="flex flex-wrap items-center gap-1.5">
                {[
                  { label: '⛽ Bencina 93 ($15.000)', concepto: 'Carga de Bencina 93 vehículo PCG', local: 'Copec Copiapó', monto: 15000 },
                  { label: '⛽ Bencina 95 ($20.000)', concepto: 'Carga de Bencina 95 traslado técnico', local: 'Shell Copiapó', monto: 20000 },
                  { label: '⛽ Bencina 95 ($30.000)', concepto: 'Carga Bencina 95 ronda de mantenciones y visitas', local: 'Copec Copiapó', monto: 30000 },
                  { label: '⛽ Diésel ($25.000)', concepto: 'Carga de Diésel movilización de terreno', local: 'Petrobras Copiapó', monto: 25000 },
                  { label: '⛽ Estanque Lleno ($45.000)', concepto: 'Carga estanque completo de combustible semana técnica', local: 'Copec', monto: 45000 },
                  { label: '🛣️ Peaje / TAG ($6.500)', concepto: 'Peaje / pase de autopista traslado técnico', local: 'Autopistas Chile', monto: 6500 },
                ].map((btn) => (
                  <button
                    key={btn.label}
                    type="button"
                    onClick={() => {
                      setConcepto(btn.concepto)
                      setContraparte(btn.local)
                      setMonto(btn.monto)
                      setMetodo('TRANSFERENCIA')
                      setItemsCompra([{ nombre: btn.concepto, cantidad: 1, precioUnitario: btn.monto }])
                    }}
                    className="rounded-lg border border-orange-300 bg-white px-2.5 py-1 text-[11px] font-bold text-orange-950 shadow-2xs transition hover:bg-orange-100"
                  >
                    {btn.label}
                  </button>
                ))}
              </div>
            </div>
          </div>
        )}

        {tipo === 'EGRESO' && (
          <div className="space-y-2.5 rounded-2xl border border-slate-200 bg-slate-50/70 p-3.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="text-xs font-extrabold text-slate-800">
                🛒 Productos / Insumos comprados ({itemsCompra.length} fila{itemsCompra.length > 1 ? 's' : ''})
              </div>
              <button
                type="button"
                onClick={addEmptyItem}
                className="inline-flex items-center gap-1 rounded-xl bg-gradient-to-r from-sky-600 to-indigo-600 px-3 py-1.5 text-[11px] font-extrabold text-white shadow-xs transition hover:from-sky-500 hover:to-indigo-500"
              >
                + Agregar otro producto / insumo
              </button>
            </div>

            {/* Banner explicativo especial para Equipos / Servidores y Repuestos / Componentes de Servidor */}
            {(rubro === 'EQUIPOS' || rubro === 'REPUESTOS') && (
              <div className="flex items-start gap-2.5 rounded-xl border border-sky-200 bg-sky-50/90 p-2.5 text-xs text-sky-950 shadow-2xs">
                <span className="text-lg">🖥️</span>
                <div>
                  <div className="font-bold">Equipos, Servidores y Componentes de Servidor</div>
                  <div className="text-[11px] text-sky-800">
                    Puedes registrar <strong>Servidores completos</strong> (Rack 1U/2U/4U, Servidor Torre), estaciones de trabajo, o <strong>Componentes para Servidor</strong> (Discos SAS Enterprise, Memoria RAM ECC, Fuentes de poder redundantes, Tarjetas RAID / Red 10GbE). Al mantener marcada la casilla inferior, se sincronizarán directamente con Inventario.
                  </div>
                </div>
              </div>
            )}

            {/* Accesos rápidos que agregan ítems manteniendo el Precio Unitario y Monto en 0 para rellenar manual */}
            <div className="space-y-1.5">
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="text-[11px] font-bold text-slate-500">Añadir rápido:</span>
                {(SUGERENCIAS_POR_RUBRO[rubro] || INSUMOS_RAPIDOS_TALLER).map((sug) => (
                  <button
                    key={sug}
                    type="button"
                    onClick={() => quickAddItem(sug)}
                    className={cx(
                      'rounded-lg border px-2.5 py-1 text-[11px] font-bold transition shadow-2xs',
                      rubro === 'EQUIPOS'
                        ? 'border-sky-300 bg-sky-50 text-sky-900 hover:bg-sky-100'
                        : rubro === 'REPUESTOS'
                          ? 'border-amber-300 bg-amber-50 text-amber-900 hover:bg-amber-100'
                          : 'border-teal-200 bg-teal-50 text-teal-900 hover:bg-teal-100'
                    )}
                  >
                    + {sug}
                  </button>
                ))}
              </div>

              {rubro !== 'EQUIPOS' && rubro !== 'REPUESTOS' && (
                <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
                  <span className="text-[10px] font-semibold text-slate-400">Atajos Servidores:</span>
                  <button
                    type="button"
                    onClick={() => setRubro('EQUIPOS')}
                    className="rounded-md border border-sky-200 bg-white px-2 py-0.5 text-[10px] font-bold text-sky-700 hover:bg-sky-50"
                  >
                    🖥️ Ver Servidores & PC
                  </button>
                  <button
                    type="button"
                    onClick={() => setRubro('REPUESTOS')}
                    className="rounded-md border border-amber-200 bg-white px-2 py-0.5 text-[10px] font-bold text-amber-700 hover:bg-amber-50"
                  >
                    🔩 Ver Componentes de Servidor
                  </button>
                </div>
              )}
            </div>

            <div className="space-y-2">
              {itemsCompra.map((item, idx) => {
                const subFila = Math.max(1, Number(item.cantidad) || 1) * (Number(item.precioUnitario) || 0)
                return (
                  <div key={idx} className="grid items-end gap-2 sm:grid-cols-12">
                    <div className="sm:col-span-6">
                      <Field label={idx === 0 ? 'Ítem / Producto comprado (Ej: Servidor, Disco SAS, RAM ECC, Insumo)' : `Producto #${idx + 1}`}>
                        <input
                          className={inputCls}
                          value={item.nombre}
                          onChange={(e) => updateItem(idx, { nombre: e.target.value })}
                          placeholder={
                            rubro === 'EQUIPOS'
                              ? 'Ej: Servidor Rack Dell PowerEdge 2U / Servidor Torre'
                              : rubro === 'REPUESTOS'
                                ? 'Ej: Disco Servidor SAS 4TB Enterprise / RAM ECC 32GB / Fuente Redundante'
                                : idx === 0
                                  ? 'Ej: Alcohol isopropílico'
                                  : idx === 1
                                    ? 'Ej: Paños con alcohol'
                                    : 'Ej: Pasta térmica / Otro producto'
                          }
                          required={idx === 0 && tipo === 'EGRESO' && !concepto.trim()}
                        />
                      </Field>
                    </div>
                    <div className="sm:col-span-2">
                      <Field label="Cant.">
                        <input
                          type="number"
                          min={1}
                          className={inputCls}
                          value={item.cantidad}
                          onFocus={(e) => e.target.select()}
                          onChange={(e) => updateItem(idx, { cantidad: Math.max(1, Number(e.target.value) || 1) })}
                          required
                        />
                      </Field>
                    </div>
                    <div className={itemsCompra.length > 1 ? 'sm:col-span-3' : 'sm:col-span-4'}>
                      <Field
                        label={
                          item.precioUnitario > 0
                            ? `Precio Unitario $ (= ${fmtCLP(subFila)})`
                            : 'Precio Unitario $ (opc.)'
                        }
                      >
                        <input
                          type="number"
                          min={0}
                          className={inputCls}
                          value={item.precioUnitario}
                          onFocus={(e) => e.target.select()}
                          onChange={(e) => updateItem(idx, { precioUnitario: Math.max(0, Number(e.target.value) || 0) })}
                        />
                      </Field>
                    </div>
                    {itemsCompra.length > 1 && (
                      <div className="sm:col-span-1">
                        <button
                          type="button"
                          onClick={() => removeItem(idx)}
                          title="Quitar ítem"
                          className="w-full rounded-xl border border-rose-200 bg-rose-100 py-2 text-xs font-extrabold text-rose-700 transition hover:bg-rose-200"
                        >
                          ✕
                        </button>
                      </div>
                    )}
                  </div>
                )
              })}
            </div>
          </div>
        )}

        <div className="grid gap-3 sm:grid-cols-3">
          <div className="sm:col-span-2">
            <Field label="Concepto / Descripción del Gasto o Movimiento (Opcional si llenas productos)">
              <input
                className={inputCls}
                value={concepto}
                onChange={(e) => setConcepto(e.target.value)}
                placeholder={
                  rubro === 'EQUIPOS'
                    ? 'Ej: Compra de Servidor Rack Dell / Torre o PC Workstation'
                    : rubro === 'REPUESTOS'
                      ? 'Ej: Compra de Discos SAS / RAM ECC / Componentes para servidor'
                      : 'Ej: Compra insumos de limpieza y alcohol para taller'
                }
                required={tipo === 'INGRESO' || itemsValidos.length === 0}
              />
            </Field>
          </div>
          <Field label="Nº Boleta / Factura / Op. Banco">
            <input
              className={inputCls}
              value={nroDocumento}
              onChange={(e) => setNroDocumento(e.target.value)}
              placeholder="Ej: FAC-99120 o BOL-4410"
            />
          </Field>
        </div>

        <div className="grid gap-3 sm:grid-cols-4">
          <Field label={tipo === 'INGRESO' ? 'Contraparte / Cliente' : 'Contraparte / Proveedor'}>
            <input
              className={inputCls}
              value={contraparte}
              onChange={(e) => setContraparte(e.target.value)}
              placeholder={tipo === 'EGRESO' ? 'Ej: Distribuidora Química Chile / Sodimac' : 'Ej: Mainsa SpA / Cliente'}
              required
            />
          </Field>
          <Field label="Monto Total ($ CLP)">
            <input
              type="number"
              min={0}
              className={cx(inputCls, monto <= 0 ? 'border-amber-400 bg-amber-50/40 font-bold' : 'font-bold')}
              value={monto}
              onFocus={(e) => e.target.select()}
              onChange={(e) => {
                setMonto(Math.max(0, Number(e.target.value) || 0))
                if (errorForm) setErrorForm(null)
              }}
              required
            />
          </Field>
          <Field label="Método de Pago">
            <select className={inputCls} value={metodo} onChange={(e) => setMetodo(e.target.value as MetodoPago)}>
              <option value="TRANSFERENCIA">TRANSFERENCIA — Transferencia Bancaria</option>
              <option value="TARJETA">TARJETA — Débito / Crédito</option>
              <option value="EFECTIVO">EFECTIVO — Caja Chica</option>
              <option value="CHEQUE">CHEQUE — Documento Bancario</option>
            </select>
          </Field>
          <Field label="Fecha">
            <input type="date" className={inputCls} value={fecha} onChange={(e) => setFecha(e.target.value)} required />
          </Field>
        </div>

        {tipo === 'EGRESO' && (
          <div className="rounded-2xl border border-violet-200 bg-violet-50/70 p-3.5 space-y-2.5">
            <label className="flex cursor-pointer items-center gap-2 text-xs font-extrabold text-violet-950">
              <input
                type="checkbox"
                checked={cargarAPersonal}
                onChange={(e) => setCargarAPersonal(e.target.checked)}
                className="h-4 w-4 rounded accent-violet-600"
              />
              <span>
                💳 ¿Alguien del personal usó la tarjeta o pidió este dinero prestado? (Se suma a &ldquo;Me Deben&rdquo;)
              </span>
            </label>
            {cargarAPersonal && (
              <div className="grid gap-3 sm:grid-cols-2 items-end">
                <Field label="¿A quién se le descuenta / carga?">
                  <select
                    className={inputCls}
                    value={personalCargoId}
                    onChange={(e) => setPersonalCargoId(Number(e.target.value))}
                  >
                    {db.usuarios.map((u) => (
                      <option key={u.id} value={u.id}>
                        {u.nombre} ({u.especialidad || u.rol})
                      </option>
                    ))}
                  </select>
                </Field>
                <div className="rounded-xl border border-violet-200 bg-white/80 px-3 py-2 text-[11px] text-violet-900">
                  Se creará un cobro automático en <strong>Me Deben (Por Cobrar)</strong> y{' '}
                  <strong>¿Quién me debe?</strong> vinculado a esta transacción.
                </div>
              </div>
            )}
          </div>
        )}

        {tipo === 'EGRESO' && rubro !== 'OPERACION' && (
          <div className="rounded-2xl border border-emerald-200 bg-emerald-50/70 p-3.5 space-y-2.5">
            <label className="flex cursor-pointer items-center gap-2 text-xs font-extrabold text-emerald-950">
              <input
                type="checkbox"
                checked={sumarAInventario}
                onChange={(e) => setSumarAInventario(e.target.checked)}
                className="h-4 w-4 rounded accent-emerald-600"
              />
              <span>
                {esEdicion
                  ? `📦 Actualizar / Sincronizar también en Inventario (/app/inventario) (${itemsValidos.length || 1} producto(s) · ${totalUnidades} unidad(es))`
                  : `📦 Agregar automáticamente al Control de Inventario (/app/inventario) (${itemsValidos.length || 1} producto(s) · ${totalUnidades} unidad(es))`}
              </span>
            </label>
            {sumarAInventario && (
              <div className="grid gap-3 sm:grid-cols-2">
                {rubro === 'SOFTWARE' ? (
                  <Field label="Clave de Licencia / Serial (Opcional para Bóveda)">
                    <input
                      className={cx(inputCls, 'font-mono text-xs')}
                      value={claveLicenciaCompra}
                      onChange={(e) => setClaveLicenciaCompra(e.target.value)}
                      placeholder="Ej: XXXX-XXXX-XXXX-XXXX"
                    />
                  </Field>
                ) : (
                  <Field label="Ubicación en Taller / Bodega">
                    <input
                      className={cx(inputCls, 'text-xs')}
                      value={ubicacionCompra}
                      onChange={(e) => setUbicacionCompra(e.target.value)}
                      placeholder="Ej: Banco de Trabajo 1 · Laboratorio PCG"
                    />
                  </Field>
                )}
              </div>
            )}
          </div>
        )}

        {errorForm && (
          <div className="rounded-2xl border-2 border-rose-500 bg-rose-100 px-3.5 py-2.5 text-xs font-extrabold text-rose-900">
            {errorForm}
          </div>
        )}

        <div
          className={cx(
            'rounded-2xl border px-3.5 py-2.5 text-xs font-bold',
            tipo === 'EGRESO'
              ? 'border-rose-300 bg-rose-50 text-rose-900'
              : 'border-emerald-300 bg-emerald-50 text-emerald-900',
          )}
        >
          {tipo === 'EGRESO'
            ? `🚨 Alerta de Egreso: Al guardar se descontará -${fmtCLP(Number(monto) || 0)} del Saldo Disponible en Caja bajo "${RUBRO_META[rubro].short}" (${metodo}).`
            : `✅ Alerta de Ingreso: Al guardar se abonará +${fmtCLP(Number(monto) || 0)} al Saldo Disponible en Caja bajo "${RUBRO_META[rubro].short}" (${metodo}).`}
        </div>

        <div className="flex justify-end gap-2 pt-2">
          <Btn type="button" variant="secondary" onClick={onClose}>
            Cancelar
          </Btn>
          <button
            type="submit"
            className={cx(
              'inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-extrabold text-white shadow-md transition hover:-translate-y-0.5',
              esEdicion
                ? 'bg-gradient-to-r from-amber-500 to-orange-600 shadow-amber-200 hover:from-amber-400 hover:to-orange-500'
                : tipo === 'EGRESO'
                  ? 'bg-gradient-to-r from-rose-600 via-red-600 to-orange-500 shadow-rose-200 hover:from-rose-500 hover:to-orange-400'
                  : 'bg-gradient-to-r from-emerald-600 to-teal-600 shadow-emerald-200 hover:from-emerald-500 hover:to-teal-500',
            )}
          >
            {esEdicion
              ? `✏️ Guardar Cambios (${tipo === 'EGRESO' ? '-' : '+'}${fmtCLP(Number(monto) || 0)})`
              : tipo === 'EGRESO'
                ? `💾 Guardar Movimiento (-${fmtCLP(Number(monto) || 0)})`
                : `💾 Guardar Movimiento (+${fmtCLP(Number(monto) || 0)})`}
          </button>
        </div>
      </form>
    </Modal>
  )
}

function ModalDetalleMovimiento({
  movimiento,
  inventario,
  onClose,
  onEdit,
  onDelete,
}: {
  movimiento: MovimientoCaja
  inventario: ItemInventario[]
  onClose: () => void
  onEdit?: (m: MovimientoCaja) => void
  onDelete?: (m: MovimientoCaja) => void
}) {
  const rubro = resolveRubro(movimiento)
  const meta = RUBRO_META[rubro]
  const detalles = resolveItemsDetalle(movimiento, inventario)
  const esEgreso = movimiento.tipo === 'EGRESO'

  const itemsInvVinculados = useMemo(() => {
    if (detalles.length === 0) return []
    const nombres = new Set(detalles.map((d) => d.nombre.trim().toLowerCase()))
    return inventario.filter((inv) => {
      const n = inv.nombre.trim().toLowerCase()
      return nombres.has(n) && (inv.fechaUltimaCompra === movimiento.fecha || inv.proveedor.toLowerCase() === movimiento.contraparte.toLowerCase())
    })
  }, [detalles, inventario, movimiento.contraparte, movimiento.fecha])

  return (
    <Modal
      open
      onClose={onClose}
      title={`${meta.icon} Detalle del Movimiento #${movimiento.id} — ${esEgreso ? 'Gasto / Compra' : 'Ingreso'}`}
      wide
    >
      <div className="space-y-4 text-xs">
        {/* Cabecera resumen colorida */}
        <div
          className={cx(
            'flex flex-wrap items-center justify-between gap-3 rounded-2xl border-2 p-4',
            esEgreso
              ? 'border-rose-300 bg-gradient-to-r from-rose-50 via-red-50 to-orange-50'
              : 'border-emerald-300 bg-gradient-to-r from-emerald-50 via-teal-50 to-green-50',
          )}
        >
          <div className="space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <Badge tone={esEgreso ? 'red' : 'green'}>
                {esEgreso ? '▼ EGRESO / COMPRA DE TALLER' : '▲ INGRESO DE CAJA'}
              </Badge>
              <Badge tone={meta.tone}>
                {meta.icon} {meta.short}
              </Badge>
              {movimiento.conciliadoBanco && (
                <span className="inline-flex items-center gap-1 rounded-lg bg-emerald-100 px-2 py-0.5 text-[11px] font-bold text-emerald-800">
                  🏦 Conciliado Banco
                </span>
              )}
            </div>
            <div className="text-sm font-black text-slate-900">
              {movimiento.concepto}
            </div>
            {movimiento.itemComprado &&
              movimiento.itemComprado.trim().toLowerCase() !== movimiento.concepto.trim().toLowerCase() && (
                <div className="text-slate-600">
                  {movimiento.cantidad && movimiento.cantidad > 1 ? `${movimiento.cantidad}x ` : ''}
                  {movimiento.itemComprado}
                </div>
              )}
          </div>
          <div className="text-right">
            <div className="text-[11px] font-bold uppercase text-slate-500">Monto Total</div>
            <div className={cx('text-2xl font-black', esEgreso ? 'text-rose-600' : 'text-emerald-700')}>
              {esEgreso ? `-${fmtCLP(movimiento.monto)}` : `+${fmtCLP(movimiento.monto)}`}
            </div>
          </div>
        </div>

        {/* Datos administrativos */}
        <div className="grid gap-3 rounded-2xl border border-slate-200 bg-slate-50/70 p-3.5 sm:grid-cols-4">
          <div>
            <div className="text-[11px] font-bold uppercase text-slate-400">Fecha</div>
            <div className="mt-0.5 font-extrabold text-slate-900">{fmtFecha(movimiento.fecha)}</div>
          </div>
          <div>
            <div className="text-[11px] font-bold uppercase text-slate-400">
              {esEgreso ? 'Proveedor / Tienda' : 'Cliente / Origen'}
            </div>
            <div className="mt-0.5 font-extrabold text-slate-900">{movimiento.contraparte || '—'}</div>
          </div>
          <div>
            <div className="text-[11px] font-bold uppercase text-slate-400">Método de Pago</div>
            <div className="mt-0.5 font-extrabold text-slate-900">{movimiento.metodo}</div>
          </div>
          <div>
            <div className="text-[11px] font-bold uppercase text-slate-400">Nº Boleta / Factura</div>
            <div className="mt-0.5 font-mono font-extrabold text-slate-900">
              {movimiento.nroDocumento || 'Sin documento'}
            </div>
          </div>
        </div>

        {/* Desglose por producto y precio unitario */}
        {detalles.length > 0 ? (
          <div className="overflow-hidden rounded-2xl border border-slate-200">
            <div className="flex items-center justify-between bg-slate-900 px-4 py-2.5 text-white">
              <span className="font-extrabold">🛒 Desglose de Productos / Insumos y Precios Unitarios</span>
              <span className="rounded-lg bg-white/15 px-2.5 py-0.5 text-[11px] font-bold">
                {detalles.length} producto(s) · {detalles.reduce((a, d) => a + d.cantidad, 0)} unidad(es)
              </span>
            </div>
            <table className="w-full border-collapse text-left text-xs">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-100 text-[11px] font-extrabold uppercase text-slate-600">
                  <th className="px-3.5 py-2.5">#</th>
                  <th className="px-3.5 py-2.5">Producto / Insumo</th>
                  <th className="px-3.5 py-2.5 text-center">Cant.</th>
                  <th className="px-3.5 py-2.5 text-right">Precio Unitario</th>
                  <th className="px-3.5 py-2.5 text-right">Subtotal</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 bg-white">
                {detalles.map((it, idx) => (
                  <tr key={idx} className="hover:bg-slate-50">
                    <td className="px-3.5 py-2.5 font-bold text-slate-400">{idx + 1}</td>
                    <td className="px-3.5 py-2.5 font-extrabold text-slate-900">{it.nombre}</td>
                    <td className="px-3.5 py-2.5 text-center font-bold text-slate-700">{it.cantidad}</td>
                    <td className="px-3.5 py-2.5 text-right font-semibold text-slate-700">
                      {it.precioUnitario > 0 ? fmtCLP(it.precioUnitario) : '—'}
                    </td>
                    <td className="px-3.5 py-2.5 text-right font-extrabold text-slate-900">
                      {it.subtotal > 0 ? fmtCLP(it.subtotal) : '—'}
                    </td>
                  </tr>
                ))}
              </tbody>
              <tfoot>
                <tr className="border-t-2 border-slate-200 bg-slate-50 font-black">
                  <td colSpan={4} className="px-3.5 py-3 text-right uppercase text-slate-600">
                    Total del Movimiento:
                  </td>
                  <td className={cx('px-3.5 py-3 text-right text-sm', esEgreso ? 'text-rose-600' : 'text-emerald-700')}>
                    {esEgreso ? `-${fmtCLP(movimiento.monto)}` : `+${fmtCLP(movimiento.monto)}`}
                  </td>
                </tr>
              </tfoot>
            </table>
          </div>
        ) : (
          <div className="rounded-2xl border border-slate-200 bg-slate-50 p-3.5 text-slate-600">
            Movimiento sin desglose por producto individual: <strong>{movimiento.concepto}</strong>.
          </div>
        )}

        {/* Ítems vinculados en Inventario */}
        {itemsInvVinculados.length > 0 && (
          <div className="rounded-2xl border border-emerald-200 bg-emerald-50/70 p-3.5">
            <div className="mb-2 flex items-center justify-between">
              <span className="font-extrabold text-emerald-950">
                📦 Registrado automáticamente en Inventario (/app/inventario)
              </span>
              <Link to="/app/inventario" className="font-bold text-emerald-700 hover:underline">
                Ir a Inventario →
              </Link>
            </div>
            <div className="flex flex-wrap gap-2">
              {itemsInvVinculados.map((inv) => (
                <div
                  key={inv.id}
                  className="rounded-xl border border-emerald-200 bg-white px-3 py-1.5 text-[11px] shadow-2xs"
                >
                  <span className="font-mono font-bold text-emerald-700">{inv.codigo}</span> ·{' '}
                  <strong className="text-slate-900">{inv.nombre}</strong> ({inv.stockActual} {inv.unidad} ·{' '}
                  {fmtCLP(inv.costoUnitario)} c/u · {inv.ubicacion})
                </div>
              ))}
            </div>
          </div>
        )}

        <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
          <div className="flex flex-wrap items-center gap-2">
            {onEdit && (
              <button
                type="button"
                onClick={() => onEdit(movimiento)}
                className="inline-flex items-center gap-1.5 rounded-xl bg-gradient-to-r from-amber-500 to-orange-500 px-3.5 py-2 text-xs font-extrabold text-white shadow-sm transition hover:from-amber-400 hover:to-orange-400"
              >
                ✏️ Editar Movimiento
              </button>
            )}
            {onDelete && (
              <button
                type="button"
                onClick={() => onDelete(movimiento)}
                className="inline-flex items-center gap-1.5 rounded-xl bg-gradient-to-r from-rose-600 to-red-600 px-3.5 py-2 text-xs font-extrabold text-white shadow-sm transition hover:from-rose-500 hover:to-red-500"
              >
                🗑️ Eliminar Movimiento
              </button>
            )}
          </div>
          <Btn variant="secondary" onClick={onClose}>
            Cerrar Detalle
          </Btn>
        </div>
      </div>
    </Modal>
  )
}

function ModalEliminarMovimiento({
  movimiento,
  inventario,
  onClose,
  onSuccess,
}: {
  movimiento: MovimientoCaja
  inventario: ItemInventario[]
  onClose: () => void
  onSuccess?: (alerta: AlertaFinanzas) => void
}) {
  const { mutate } = useStore()
  const detalles = resolveItemsDetalle(movimiento, inventario)
  const itemsInvVinculados = useMemo(() => {
    if (detalles.length === 0 || movimiento.tipo !== 'EGRESO') return []
    const nombres = new Set(detalles.map((d) => d.nombre.trim().toLowerCase()))
    return inventario.filter(
      (inv) =>
        nombres.has(inv.nombre.trim().toLowerCase()) &&
        (inv.fechaUltimaCompra === movimiento.fecha ||
          inv.proveedor.toLowerCase() === movimiento.contraparte.toLowerCase()),
    )
  }, [detalles, inventario, movimiento.contraparte, movimiento.fecha, movimiento.tipo])

  const [borrarInventario, setBorrarInventario] = useState(itemsInvVinculados.length > 0)

  const handleConfirmDelete = () => {
    const esEgreso = movimiento.tipo === 'EGRESO'
    const idsInvBorrar = new Set(itemsInvVinculados.map((i) => i.id))

    mutate((d) => {
      d.movimientos = d.movimientos.filter((x) => x.id !== movimiento.id)
      if (borrarInventario && idsInvBorrar.size > 0 && d.inventario) {
        d.inventario = d.inventario.filter((inv) => !idsInvBorrar.has(inv.id))
      }
    })

    onSuccess?.({
      tone: 'rose',
      icono: '🗑️',
      titulo: `Movimiento #${movimiento.id} eliminado (${esEgreso ? '-' : '+'}${fmtCLP(movimiento.monto)})`,
      detalle: `Se eliminó "${movimiento.itemComprado || movimiento.concepto}" (${movimiento.contraparte}) del Libro de Caja${borrarInventario && idsInvBorrar.size > 0 ? ` junto con ${idsInvBorrar.size} ítem(s) en Inventario` : ''}.`,
    })
    onClose()
  }

  return (
    <Modal open onClose={onClose} title={`🗑️ Confirmar Eliminación — Movimiento #${movimiento.id}`}>
      <div className="space-y-4 text-xs">
        <div className="rounded-2xl border-2 border-rose-300 bg-rose-50 p-4 text-rose-950">
          <div className="text-sm font-black">¿Seguro que deseas eliminar este movimiento de Caja?</div>
          <div className="mt-2 space-y-1 text-slate-700">
            <div>
              <strong>Fecha:</strong> {fmtFecha(movimiento.fecha)} · <strong>Método:</strong> {movimiento.metodo}
            </div>
            <div>
              <strong>Concepto:</strong> {movimiento.concepto}
            </div>
            {movimiento.itemComprado &&
              movimiento.itemComprado.trim().toLowerCase() !== movimiento.concepto.trim().toLowerCase() && (
                <div>
                  <strong>Productos:</strong>{' '}
                  {movimiento.cantidad && movimiento.cantidad > 1 ? `${movimiento.cantidad}x ` : ''}
                  {movimiento.itemComprado}
                </div>
              )}
            <div>
              <strong>Proveedor / Cliente:</strong> {movimiento.contraparte || '—'}
            </div>
            <div>
              <strong>Monto:</strong>{' '}
              <span className="font-black text-rose-700">
                {movimiento.tipo === 'EGRESO' ? `-${fmtCLP(movimiento.monto)}` : `+${fmtCLP(movimiento.monto)}`}
              </span>
            </div>
          </div>
        </div>

        {itemsInvVinculados.length > 0 && (
          <label className="flex cursor-pointer items-start gap-2.5 rounded-2xl border border-amber-300 bg-amber-50 p-3 font-bold text-amber-950">
            <input
              type="checkbox"
              checked={borrarInventario}
              onChange={(e) => setBorrarInventario(e.target.checked)}
              className="mt-0.5 h-4 w-4 rounded accent-rose-600"
            />
            <span>
              📦 Eliminar también los {itemsInvVinculados.length} ítem(s) asociados en Inventario (`/app/inventario`):{' '}
              <span className="font-normal">
                {itemsInvVinculados.map((i) => `${i.codigo} (${i.nombre})`).join(', ')}
              </span>
            </span>
          </label>
        )}

        <div className="flex justify-end gap-2 pt-1">
          <Btn type="button" variant="secondary" onClick={onClose}>
            Cancelar
          </Btn>
          <button
            type="button"
            onClick={handleConfirmDelete}
            className="inline-flex items-center gap-1.5 rounded-xl bg-gradient-to-r from-rose-600 to-red-600 px-4 py-2 text-xs font-extrabold text-white shadow-md shadow-rose-200 transition hover:from-rose-500 hover:to-red-500"
          >
            🗑️ Sí, Eliminar Definitivamente
          </button>
        </div>
      </div>
    </Modal>
  )
}

function ModalExportarExcel({
  movimientos,
  onClose,
  onExport,
}: {
  movimientos: MovimientoCaja[]
  onClose: () => void
  onExport: (params: { desde: string; hasta: string; lista: MovimientoCaja[] }) => Promise<void>
}) {
  const hoy = today()
  const [desde, setDesde] = useState(addDays(hoy, -30))
  const [hasta, setHasta] = useState(hoy)
  const [flujo, setFlujo] = useState<'TODOS' | 'INGRESO' | 'EGRESO'>('TODOS')
  const [exportando, setExportando] = useState(false)

  const minFechaHistorial = useMemo(() => {
    if (movimientos.length === 0) return addDays(hoy, -30)
    return movimientos.reduce((min, m) => (m.fecha < min ? m.fecha : min), movimientos[0].fecha)
  }, [hoy, movimientos])

  const listaFiltrada = useMemo(() => {
    return [...movimientos]
      .filter((m) => {
        if (desde && m.fecha < desde) return false
        if (hasta && m.fecha > hasta) return false
        if (flujo !== 'TODOS' && m.tipo !== flujo) return false
        return true
      })
      .sort((a, b) => b.fecha.localeCompare(a.fecha) || b.id - a.id)
  }, [desde, flujo, hasta, movimientos])

  const resumen = useMemo(() => {
    const ing = listaFiltrada.filter((m) => m.tipo === 'INGRESO').reduce((a, m) => a + m.monto, 0)
    const egr = listaFiltrada.filter((m) => m.tipo === 'EGRESO').reduce((a, m) => a + m.monto, 0)
    return { ing, egr, neto: ing - egr }
  }, [listaFiltrada])

  const rangoInvalido = Boolean(desde && hasta && desde > hasta)

  const handleDescargar = async (e: React.FormEvent) => {
    e.preventDefault()
    if (rangoInvalido) return
    setExportando(true)
    try {
      await onExport({ desde, hasta, lista: listaFiltrada })
    } finally {
      setExportando(false)
    }
  }

  return (
    <Modal open onClose={onClose} title="📊 Exportar Libro de Finanzas a Excel (.xlsx)" wide>
      <form className="space-y-4 text-xs" onSubmit={handleDescargar}>
        <div className="rounded-2xl border border-emerald-200 bg-gradient-to-r from-emerald-50 via-teal-50 to-green-50 p-3.5">
          <div className="font-extrabold text-emerald-950">
            Elige el rango de fechas que deseas exportar (por defecto: último mes / 30 días)
          </div>
          <div className="mt-1 text-[11px] font-semibold text-emerald-800">
            Incluye 2 hojas: <strong>📋 Libro de Caja PCG</strong> + <strong>📊 Dashboard Financiero</strong> (KPIs, tablas resumen y 3 gráficos de Ingresos, Egresos y Rubros).
          </div>
          <div className="mt-2 flex flex-wrap gap-1.5">
            <button
              type="button"
              onClick={() => {
                setDesde(addDays(hoy, -30))
                setHasta(hoy)
              }}
              className="rounded-xl border border-emerald-300 bg-emerald-600 px-3 py-1.5 text-[11px] font-extrabold text-white shadow-2xs transition hover:bg-emerald-500"
            >
              📅 Último Mes (30 días)
            </button>
            <button
              type="button"
              onClick={() => {
                setDesde(`${hoy.slice(0, 7)}-01`)
                setHasta(hoy)
              }}
              className="rounded-xl border border-teal-200 bg-white px-3 py-1.5 text-[11px] font-bold text-teal-900 transition hover:bg-teal-100"
            >
              📆 Este Mes (Día 1 a Hoy)
            </button>
            <button
              type="button"
              onClick={() => {
                setDesde(addDays(hoy, -15))
                setHasta(hoy)
              }}
              className="rounded-xl border border-sky-200 bg-white px-3 py-1.5 text-[11px] font-bold text-sky-900 transition hover:bg-sky-100"
            >
              ⏪ Últimos 15 días
            </button>
            <button
              type="button"
              onClick={() => {
                setDesde(addDays(hoy, -7))
                setHasta(hoy)
              }}
              className="rounded-xl border border-indigo-200 bg-white px-3 py-1.5 text-[11px] font-bold text-indigo-900 transition hover:bg-indigo-100"
            >
              ⚡ Últimos 7 días
            </button>
            <button
              type="button"
              onClick={() => {
                setDesde(minFechaHistorial)
                setHasta(hoy)
              }}
              className="rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-[11px] font-bold text-slate-800 transition hover:bg-slate-100"
            >
              🗂️ Todo el Historial
            </button>
          </div>
        </div>

        <div className="grid gap-3 sm:grid-cols-3">
          <Field label="Desde (Día X)">
            <input
              type="date"
              className={inputCls}
              value={desde}
              onChange={(e) => setDesde(e.target.value)}
              required
            />
          </Field>
          <Field label="Hasta (Día X)">
            <input
              type="date"
              className={inputCls}
              value={hasta}
              onChange={(e) => setHasta(e.target.value)}
              required
            />
          </Field>
          <Field label="Incluir Flujo">
            <select
              className={inputCls}
              value={flujo}
              onChange={(e) => setFlujo(e.target.value as 'TODOS' | 'INGRESO' | 'EGRESO')}
            >
              <option value="TODOS">Todos (Ingresos y Compras/Gastos)</option>
              <option value="EGRESO">▼ Solo Compras / Gastos (Egresos)</option>
              <option value="INGRESO">▲ Solo Ingresos</option>
            </select>
          </Field>
        </div>

        {rangoInvalido ? (
          <div className="rounded-2xl border-2 border-rose-400 bg-rose-50 px-3.5 py-2.5 font-extrabold text-rose-900">
            ⚠️ La fecha "Desde" no puede ser posterior a la fecha "Hasta".
          </div>
        ) : (
          <div className="grid gap-3 rounded-2xl border border-slate-200 bg-slate-900 p-4 text-white sm:grid-cols-4">
            <div>
              <div className="text-[11px] font-bold uppercase text-slate-400">Movimientos en rango</div>
              <div className="mt-0.5 text-lg font-black text-sky-300">{listaFiltrada.length}</div>
            </div>
            <div>
              <div className="text-[11px] font-bold uppercase text-slate-400">Ingresos Período</div>
              <div className="mt-0.5 text-lg font-black text-emerald-400">+{fmtCLP(resumen.ing)}</div>
            </div>
            <div>
              <div className="text-[11px] font-bold uppercase text-slate-400">Egresos / Gastos</div>
              <div className="mt-0.5 text-lg font-black text-rose-400">-{fmtCLP(resumen.egr)}</div>
            </div>
            <div>
              <div className="text-[11px] font-bold uppercase text-slate-400">Balance Neto</div>
              <div className="mt-0.5 text-lg font-black text-white">{fmtCLP(resumen.neto)}</div>
            </div>
          </div>
        )}

        <div className="flex justify-end gap-2 pt-1">
          <Btn type="button" variant="secondary" onClick={onClose}>
            Cancelar
          </Btn>
          <button
            type="submit"
            disabled={rangoInvalido || exportando}
            className="inline-flex items-center gap-1.5 rounded-xl bg-gradient-to-r from-emerald-600 to-green-600 px-4 py-2 text-xs font-extrabold text-white shadow-md shadow-emerald-200 transition hover:from-emerald-500 hover:to-green-500 disabled:cursor-not-allowed disabled:opacity-50"
          >
            {exportando ? 'Generando Excel...' : `📊 Descargar Excel (.xlsx) (${listaFiltrada.length} mov.)`}
          </button>
        </div>
      </form>
    </Modal>
  )
}

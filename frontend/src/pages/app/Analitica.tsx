import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import ExcelJS from 'exceljs'
import { useStore } from '@/lib/store'
import type { Empresa } from '@/lib/types'
import { addDays, diffDays, fmtCLP, fmtFecha, today } from '@/lib/util'
import { Card, Empty, cx, inputCls } from '@/components/kit'
import { BackgroundBeamsHeader, SpotlightCard } from '@/components/aceternity'

type RangoTemporal = 'SEMANA' | 'MES' | 'TRIMESTRE' | 'ANIO' | 'HISTORICO' | 'PERSONALIZADO'

export default function AnaliticaPage() {
  const { db } = useStore()

  // Fechas de referencia para el cálculo de semana actual (Lunes a Domingo)
  const hoyStr = today()
  const refDate = new Date(hoyStr + 'T12:00:00')
  const dayOfWeek = refDate.getDay() // 0 = Dom, 1 = Lun, ...
  const diffToMonday = dayOfWeek === 0 ? -6 : 1 - dayOfWeek
  const mondayDate = new Date(refDate)
  mondayDate.setDate(refDate.getDate() + diffToMonday)
  const sundayDate = new Date(mondayDate)
  sundayDate.setDate(mondayDate.getDate() + 6)

  const lunesSemana = mondayDate.toISOString().slice(0, 10)
  const domingoSemana = sundayDate.toISOString().slice(0, 10)

  // Mes actual (1 al 30/31)
  const primerDiaMes = hoyStr.slice(0, 7) + '-01'
  const ultimoDiaMes = addDays(primerDiaMes, 30) // Aprox / fin de mes

  // Rango activo
  const [rango, setRango] = useState<RangoTemporal>('SEMANA')
  const [fechaDesde, setFechaDesde] = useState<string>(lunesSemana)
  const [fechaHasta, setFechaHasta] = useState<string>(domingoSemana)
  const [filtroEspecialidad, setFiltroEspecialidad] = useState<string>('TODAS')
  const [exportando, setExportando] = useState(false)

  // Cambiar rango predeterminado
  const handleCambiarRango = (nuevoRango: RangoTemporal) => {
    setRango(nuevoRango)
    if (nuevoRango === 'SEMANA') {
      setFechaDesde(lunesSemana)
      setFechaHasta(domingoSemana)
    } else if (nuevoRango === 'MES') {
      setFechaDesde(primerDiaMes)
      setFechaHasta(ultimoDiaMes)
    } else if (nuevoRango === 'TRIMESTRE') {
      setFechaDesde(addDays(hoyStr, -90))
      setFechaHasta(hoyStr)
    } else if (nuevoRango === 'ANIO') {
      setFechaDesde('2026-01-01')
      setFechaHasta('2026-12-31')
    } else if (nuevoRango === 'HISTORICO') {
      setFechaDesde('2025-01-01')
      setFechaHasta('2030-12-31')
    }
  }

  // Comprobador de si una fecha cae en el rango activo
  const enRango = (fStr?: string) => {
    if (!fStr) return true
    const fecha = fStr.slice(0, 10)
    return fecha >= fechaDesde && fecha <= fechaHasta
  }

  // ==========================================
  // 1. ANÁLISIS DE ÓRDENES DE TRABAJO
  // ==========================================
  const otsEnPeriodo = useMemo(() => {
    return (db.ots ?? []).filter((o) => {
      const f = o.fin || o.inicio || (o.creado ? o.creado.slice(0, 10) : '')
      const matchFecha = enRango(f)
      if (!matchFecha) return false

      if (filtroEspecialidad === 'HARDWARE') {
        return o.tipo === 'MANTENIMIENTO' || o.tipo === 'UPGRADE' || o.tipo === 'CONSULTORIA'
      }
      if (filtroEspecialidad === 'SOFTWARE') {
        return o.tipo === 'WEB_SOFTWARE' || o.tipo === 'DESARROLLO' || Boolean(o.proyectoId)
      }
      if (filtroEspecialidad === 'BRANDING') {
        return o.tipo === 'DISENO_BRANDING'
      }
      return true
    })
  }, [db.ots, fechaDesde, fechaHasta, filtroEspecialidad])

  const otsTerminadas = otsEnPeriodo.filter((o) => o.estado === 'ENTREGADO' || o.estado === 'LISTO')
  const otsEnProceso = otsEnPeriodo.filter((o) => o.estado === 'EN_REVISION' || o.estado === 'EN_DESARROLLO' || o.estado === 'EN_QA')
  const totalGeneradoOTs = otsEnPeriodo.reduce((acc, o) => acc + (o.total || o.costoTotal || 0), 0)
  const ticketPromedioOT = otsEnPeriodo.length > 0 ? Math.round(totalGeneradoOTs / otsEnPeriodo.length) : 0
  const tasaExitoOT = otsEnPeriodo.length > 0 ? Math.round((otsTerminadas.length / otsEnPeriodo.length) * 100) : 100

  // ==========================================
  // 2. ANÁLISIS FINANCIERO Y COBRANZAS
  // ==========================================
  const facturasEnPeriodo = useMemo(() => {
    return (db.facturas ?? []).filter((f) => enRango(f.fechaEmision) && f.direccion === 'POR_COBRAR')
  }, [db.facturas, fechaDesde, fechaHasta])

  const facturadoTotal = facturasEnPeriodo.reduce((acc, f) => acc + f.montoTotal, 0)
  const cobradoTotal = facturasEnPeriodo.reduce((acc, f) => acc + f.montoPagado, 0)
  const saldoPorCobrar = Math.max(0, facturadoTotal - cobradoTotal)
  const tasaCobranza = facturadoTotal > 0 ? Math.round((cobradoTotal / facturadoTotal) * 100) : 100

  // Movimientos de Caja en período
  const movsEnPeriodo = useMemo(() => {
    return (db.movimientos ?? []).filter((m) => enRango(m.fecha))
  }, [db.movimientos, fechaDesde, fechaHasta])

  const ingresosCaja = movsEnPeriodo.filter((m) => m.tipo === 'INGRESO').reduce((acc, m) => acc + m.monto, 0)
  const egresosCaja = movsEnPeriodo.filter((m) => m.tipo === 'EGRESO').reduce((acc, m) => acc + m.monto, 0)
  const flujoNetoCaja = ingresosCaja - egresosCaja

  // ==========================================
  // 3. RENDIMIENTO Y PRODUCTIVIDAD POR TÉCNICO
  // ==========================================
  const tecnicosStaff = useMemo(() => {
    return (db.usuarios ?? []).filter(
      (u) => (u.rol === 'WORKER' || u.rol === 'ADMIN' || u.rol === 'DOC_PROCESS') && u.activo !== false,
    )
  }, [db.usuarios])

  const analyticsTecnicos = useMemo(() => {
    return tecnicosStaff.map((tec) => {
      const otsLider = otsEnPeriodo.filter((o) => o.tecnicoId === tec.id)
      const otsColab = otsEnPeriodo.filter((o) => o.colaboradorId === tec.id && o.tecnicoId !== tec.id)
      const otsTotales = otsLider.length + otsColab.length

      let facturacionGenerada = 0
      let comisionEstimada = 0
      let margenPCGEstimado = 0

      // Calcular montos
      otsLider.forEach((o) => {
        const divisor = o.colaboradorId && o.colaboradorId !== o.tecnicoId ? 2 : 1
        const val = Math.round((o.total || 0) / divisor)
        facturacionGenerada += val
        // 70% Mano de Obra estimada / 30% PCG
        comisionEstimada += Math.round(val * 0.7)
        margenPCGEstimado += Math.round(val * 0.3)
      })

      otsColab.forEach((o) => {
        const val = Math.round((o.total || 0) / 2)
        facturacionGenerada += val
        comisionEstimada += Math.round(val * 0.7)
        margenPCGEstimado += Math.round(val * 0.3)
      })

      const terminadasCount = otsLider.filter((o) => o.estado === 'ENTREGADO' || o.estado === 'LISTO').length

      return {
        tecnico: tec,
        otsTotales,
        otsLider: otsLider.length,
        otsColab: otsColab.length,
        terminadasCount,
        facturacionGenerada,
        comisionEstimada,
        margenPCGEstimado,
        participacionPct: totalGeneradoOTs > 0 ? Math.round((facturacionGenerada / totalGeneradoOTs) * 100) : 0,
      }
    }).sort((a, b) => b.facturacionGenerada - a.facturacionGenerada)
  }, [tecnicosStaff, otsEnPeriodo, totalGeneradoOTs])

  // ==========================================
  // 4. TOP CLIENTES POR FACTURACIÓN
  // ==========================================
  const analyticsClientes = useMemo(() => {
    const mapa = new Map<number, { empresa: Empresa; total: number; pagado: number; ots: number }>()

    ;(db.empresas ?? []).forEach((em) => {
      mapa.set(em.id, { empresa: em, total: 0, pagado: 0, ots: 0 })
    })

    facturasEnPeriodo.forEach((f) => {
      if (f.empresaId && mapa.has(f.empresaId)) {
        const item = mapa.get(f.empresaId)!
        item.total += f.montoTotal
        item.pagado += f.montoPagado
      }
    })

    otsEnPeriodo.forEach((o) => {
      if (o.empresaId && mapa.has(o.empresaId)) {
        const item = mapa.get(o.empresaId)!
        item.ots += 1
      }
    })

    return Array.from(mapa.values())
      .filter((x) => x.total > 0 || x.ots > 0)
      .sort((a, b) => b.total - a.total)
  }, [db.empresas, facturasEnPeriodo, otsEnPeriodo])

  // ==========================================
  // 5. EXPORTAR A EXCEL PROFESIONAL
  // ==========================================
  const handleExportarExcel = async () => {
    setExportando(true)
    try {
      const wb = new ExcelJS.Workbook()
      wb.creator = 'PCG SPA - Business Intelligence'
      wb.created = new Date()

      // Hoja 1: Resumen General
      const ws1 = wb.addWorksheet('Resumen Ejecutivo')
      ws1.columns = [
        { header: 'Métrica Ejecutiva', key: 'metrica', width: 35 },
        { header: 'Valor', key: 'valor', width: 25 },
        { header: 'Detalle / Período', key: 'detalle', width: 35 },
      ]

      ws1.addRows([
        { metrica: 'Período Analizado', valor: `${fmtFecha(fechaDesde)} al ${fmtFecha(fechaHasta)}`, detalle: rango },
        { metrica: 'Facturación Total Emitida', valor: fmtCLP(facturadoTotal), detalle: `${facturasEnPeriodo.length} facturas emitidas` },
        { metrica: 'Total Cobrado / Pagado', valor: fmtCLP(cobradoTotal), detalle: `${tasaCobranza}% efectividad de cobro` },
        { metrica: 'Saldo Pendiente por Cobrar', valor: fmtCLP(saldoPorCobrar), detalle: 'Cuentas por cobrar activas' },
        { metrica: 'Ingresos Netos en Caja', valor: fmtCLP(ingresosCaja), detalle: 'Libro de Caja real' },
        { metrica: 'Egresos / Gastos en Caja', valor: fmtCLP(egresosCaja), detalle: 'Insumos, sueldos e impuestos' },
        { metrica: 'Flujo Neto de Caja', valor: fmtCLP(flujoNetoCaja), detalle: 'Superávit / Déficit' },
        { metrica: 'Total Órdenes de Trabajo (OT)', valor: otsEnPeriodo.length, detalle: `${otsTerminadas.length} finalizadas (${tasaExitoOT}%)` },
        { metrica: 'Ticket Promedio por OT', valor: fmtCLP(ticketPromedioOT), detalle: 'Ingreso promedio por trabajo' },
      ])

      // Hoja 2: Rendimiento por Técnico
      const ws2 = wb.addWorksheet('Rendimiento por Técnico')
      ws2.columns = [
        { header: 'Técnico / Colaborador', key: 'nombre', width: 28 },
        { header: 'Cargo / Rol', key: 'cargo', width: 25 },
        { header: 'OTs Asignadas', key: 'ots', width: 15 },
        { header: 'OTs Terminadas', key: 'terminadas', width: 16 },
        { header: 'Facturación Generada', key: 'facturado', width: 22 },
        { header: 'Comisión Técnico (70%)', key: 'comision', width: 22 },
        { header: 'Margen PCG (30%)', key: 'margen', width: 20 },
      ]

      analyticsTecnicos.forEach((t) => {
        ws2.addRow({
          nombre: t.tecnico.nombre,
          cargo: t.tecnico.rolEtiqueta || t.tecnico.cargo || t.tecnico.rol,
          ots: t.otsTotales,
          terminadas: t.terminadasCount,
          facturado: fmtCLP(t.facturacionGenerada),
          comision: fmtCLP(t.comisionEstimada),
          margen: fmtCLP(t.margenPCGEstimado),
        })
      })

      // Hoja 3: Detalle de Órdenes de Trabajo
      const ws3 = wb.addWorksheet('Órdenes de Trabajo')
      ws3.columns = [
        { header: 'Código', key: 'codigo', width: 16 },
        { header: 'Título de OT', key: 'titulo', width: 35 },
        { header: 'Cliente / Empresa', key: 'cliente', width: 28 },
        { header: 'Técnico', key: 'tecnico', width: 22 },
        { header: 'Estado', key: 'estado', width: 18 },
        { header: 'Total ($ CLP)', key: 'total', width: 16 },
        { header: 'Fecha', key: 'fecha', width: 14 },
      ]

      otsEnPeriodo.forEach((o) => {
        const emp = db.empresas.find((e) => e.id === o.empresaId)
        const cli = db.usuarios.find((u) => u.id === o.usuarioId)
        const tec = db.usuarios.find((u) => u.id === o.tecnicoId)
        ws3.addRow({
          codigo: o.codigo,
          titulo: o.titulo,
          cliente: emp?.razonSocial || cli?.nombre || 'Particular',
          tecnico: tec?.nombre || 'Sin asignar',
          estado: o.estado,
          total: fmtCLP(o.total || 0),
          fecha: fmtFecha(o.fin || o.inicio),
        })
      })

      // Descargar archivo
      const buf = await wb.xlsx.writeBuffer()
      const blob = new Blob([buf], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' })
      const url = URL.createObjectURL(blob)
      const a = document.createElement('a')
      a.href = url
      a.download = `Analitica_PCG_SPA_${fechaDesde}_al_${fechaHasta}.xlsx`
      a.click()
      URL.revokeObjectURL(url)
    } finally {
      setExportando(false)
    }
  }

  return (
    <div className="space-y-6">
      {/* Cabecera Futurista con Beams */}
      <BackgroundBeamsHeader
        badge="📊 Business Intelligence & Analytics 360°"
        title="Panel de Analítica y Rendimiento Operativo"
        subtitle="Analiza en tiempo real la facturación, margen neto de PCG, rentabilidad por técnico, volumen de órdenes de trabajo y concentración de clientes."
      />

      {/* Barra de Filtros Temporales Dinámicos */}
      <Card className="border-2 border-emerald-300/80 bg-gradient-to-r from-emerald-50/70 via-white to-sky-50/60 p-4 shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="mr-1 text-xs font-black uppercase tracking-wider text-emerald-950 flex items-center gap-1">
              <span>📅</span> Período de Análisis:
            </span>

            <button
              type="button"
              onClick={() => handleCambiarRango('SEMANA')}
              className={cx(
                'rounded-xl px-3 py-1.5 text-xs font-extrabold transition shadow-2xs',
                rango === 'SEMANA'
                  ? 'bg-emerald-600 text-white shadow-xs'
                  : 'border border-slate-200 bg-white text-slate-700 hover:bg-slate-100',
              )}
            >
              ⚡ Esta Semana ({fmtFecha(lunesSemana)} – {fmtFecha(domingoSemana)})
            </button>

            <button
              type="button"
              onClick={() => handleCambiarRango('MES')}
              className={cx(
                'rounded-xl px-3 py-1.5 text-xs font-extrabold transition shadow-2xs',
                rango === 'MES'
                  ? 'bg-emerald-600 text-white shadow-xs'
                  : 'border border-slate-200 bg-white text-slate-700 hover:bg-slate-100',
              )}
            >
              🗓️ Este Mes (Noviembre)
            </button>

            <button
              type="button"
              onClick={() => handleCambiarRango('TRIMESTRE')}
              className={cx(
                'rounded-xl px-3 py-1.5 text-xs font-extrabold transition shadow-2xs',
                rango === 'TRIMESTRE'
                  ? 'bg-emerald-600 text-white shadow-xs'
                  : 'border border-slate-200 bg-white text-slate-700 hover:bg-slate-100',
              )}
            >
              📊 Trimestre (90d)
            </button>

            <button
              type="button"
              onClick={() => handleCambiarRango('ANIO')}
              className={cx(
                'rounded-xl px-3 py-1.5 text-xs font-extrabold transition shadow-2xs',
                rango === 'ANIO'
                  ? 'bg-emerald-600 text-white shadow-xs'
                  : 'border border-slate-200 bg-white text-slate-700 hover:bg-slate-100',
              )}
            >
              📅 Año 2026
            </button>

            <button
              type="button"
              onClick={() => handleCambiarRango('HISTORICO')}
              className={cx(
                'rounded-xl px-3 py-1.5 text-xs font-extrabold transition shadow-2xs',
                rango === 'HISTORICO'
                  ? 'bg-emerald-600 text-white shadow-xs'
                  : 'border border-slate-200 bg-white text-slate-700 hover:bg-slate-100',
              )}
            >
              🌐 Todo el Historial
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handleExportarExcel}
              disabled={exportando}
              className="inline-flex items-center gap-1.5 rounded-xl bg-gradient-to-r from-emerald-600 to-teal-600 px-3.5 py-1.5 text-xs font-extrabold text-white shadow-sm transition hover:from-emerald-500 hover:to-teal-500 disabled:opacity-50"
            >
              <span>📊</span> {exportando ? 'Generando Excel...' : 'Exportar Informe Excel'}
            </button>
            <button
              type="button"
              onClick={() => window.print()}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-bold text-slate-700 hover:bg-slate-100 transition shadow-2xs"
            >
              <span>🖨️</span> Imprimir
            </button>
          </div>
        </div>

        {/* Rango de fechas manual si se desea afinar */}
        <div className="mt-3 flex flex-wrap items-center justify-between gap-3 border-t border-emerald-200/60 pt-3 text-xs">
          <div className="flex items-center gap-2">
            <span className="font-bold text-slate-600">Intervalo activo:</span>
            <input
              type="date"
              className={`${inputCls} !w-36 !py-1 text-xs font-bold text-slate-800`}
              value={fechaDesde}
              onChange={(e) => {
                setFechaDesde(e.target.value)
                setRango('PERSONALIZADO')
              }}
            />
            <span className="font-bold text-slate-400">hasta</span>
            <input
              type="date"
              className={`${inputCls} !w-36 !py-1 text-xs font-bold text-slate-800`}
              value={fechaHasta}
              onChange={(e) => {
                setFechaHasta(e.target.value)
                setRango('PERSONALIZADO')
              }}
            />
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            <span className="text-[11px] font-bold text-slate-500">Filtrar:</span>
            {(['TODAS', 'HARDWARE', 'SOFTWARE', 'BRANDING'] as const).map((esp) => (
              <button
                key={esp}
                type="button"
                onClick={() => setFiltroEspecialidad(esp)}
                className={cx(
                  'rounded-lg px-2 py-0.5 text-[11px] font-bold transition',
                  filtroEspecialidad === esp
                    ? 'bg-slate-800 text-white shadow-2xs'
                    : 'bg-white text-slate-600 hover:bg-slate-100 border border-slate-200',
                )}
              >
                {esp === 'TODAS' ? 'Todas las Áreas' : esp === 'HARDWARE' ? '🛠️ Hardware' : esp === 'SOFTWARE' ? '💻 Software' : '🎨 Branding'}
              </button>
            ))}
          </div>

          <div className="flex items-center gap-1 text-[11px] font-bold text-emerald-900 bg-emerald-100/80 px-2.5 py-1 rounded-lg">
            <span>⚡ Datos recalculados en vivo para {diffDays(fechaHasta, fechaDesde) + 1} día(s)</span>
          </div>
        </div>
      </Card>

      {/* Grid de KPIs Ejecutivos */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <SpotlightCard className="p-4 bg-white border border-slate-200/80 shadow-xs">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-black uppercase tracking-wider text-slate-500">
              Facturación Emitida
            </span>
            <span className="text-xl">💰</span>
          </div>
          <div className="mt-2 text-2xl font-black text-slate-900">
            {fmtCLP(facturadoTotal)}
          </div>
          <div className="mt-1 flex items-center justify-between text-xs text-slate-500">
            <span>{facturasEnPeriodo.length} factura(s) de cliente</span>
            <span className="font-bold text-emerald-600">100% activa</span>
          </div>
        </SpotlightCard>

        <SpotlightCard className="p-4 bg-white border border-slate-200/80 shadow-xs">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-black uppercase tracking-wider text-slate-500">
              Cobrado / Efectivo
            </span>
            <span className="text-xl">💵</span>
          </div>
          <div className="mt-2 text-2xl font-black text-emerald-600">
            {fmtCLP(cobradoTotal)}
          </div>
          <div className="mt-1 flex items-center justify-between text-xs text-slate-500">
            <span>Efectividad de cobranza</span>
            <span className="font-bold text-emerald-700">{tasaCobranza}%</span>
          </div>
        </SpotlightCard>

        <SpotlightCard className="p-4 bg-white border border-slate-200/80 shadow-xs">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-black uppercase tracking-wider text-slate-500">
              Saldo que nos deben
            </span>
            <span className="text-xl">⏳</span>
          </div>
          <div className="mt-2 text-2xl font-black text-rose-600">
            {fmtCLP(saldoPorCobrar)}
          </div>
          <div className="mt-1 flex items-center justify-between text-xs text-slate-500">
            <span>Cuentas por cobrar</span>
            <span className="font-bold text-rose-700">
              {saldoPorCobrar > 0 ? 'Pendiente' : 'Al día'}
            </span>
          </div>
        </SpotlightCard>

        <SpotlightCard className="p-4 bg-white border border-slate-200/80 shadow-xs">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-black uppercase tracking-wider text-slate-500">
              Órdenes de Trabajo (OT)
            </span>
            <span className="text-xl">🛠️</span>
          </div>
          <div className="mt-2 text-2xl font-black text-indigo-700">
            {otsEnPeriodo.length}
          </div>
          <div className="mt-1 flex items-center justify-between text-xs text-slate-500">
            <span>{otsTerminadas.length} finalizadas</span>
            <span className="font-bold text-indigo-600">{tasaExitoOT}% tasa entrega</span>
          </div>
        </SpotlightCard>
      </div>

      {/* Grid Principal: 2 Columnas Grandes */}
      <div className="grid gap-6 lg:grid-cols-12">
        {/* Columna Izquierda: Rendimiento y Productividad de Técnicos (7 Cols) */}
        <div className="lg:col-span-7 space-y-6">
          <Card
            title="👨‍🔧 Rendimiento, Facturación y Comisiones por Técnico"
            accent="violet"
            action={
              <Link to="/app/ot" className="text-xs font-bold text-indigo-600 hover:underline">
                Ir al Planner de OT →
              </Link>
            }
          >
            <div className="space-y-4">
              <div className="text-xs text-slate-600">
                Métricas calculadas bajo el modelo comercial PCG: <strong>70% Mano de Obra</strong> para el técnico / <strong>30% Margen PCG</strong>.
              </div>

              <div className="overflow-x-auto rounded-2xl border border-slate-200 bg-white">
                <table className="w-full text-left text-xs">
                  <thead className="bg-slate-900 text-white uppercase text-[10px] tracking-wider font-semibold">
                    <tr>
                      <th className="px-3 py-2.5">Colaborador / Rol</th>
                      <th className="px-3 py-2.5 text-center">OTs</th>
                      <th className="px-3 py-2.5 text-right">Facturado</th>
                      <th className="px-3 py-2.5 text-right">Comisión Técnico (70%)</th>
                      <th className="px-3 py-2.5 text-right">Margen PCG (30%)</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {analyticsTecnicos.map((item) => (
                      <tr key={item.tecnico.id} className="hover:bg-slate-50/70 transition">
                        <td className="px-3 py-3">
                          <div className="font-extrabold text-slate-900">{item.tecnico.nombre}</div>
                          <div className="text-[10px] text-slate-500">
                            {item.tecnico.rolEtiqueta || item.tecnico.cargo || item.tecnico.rol}
                          </div>
                        </td>
                        <td className="px-3 py-3 text-center">
                          <span className="inline-flex items-center rounded-lg bg-indigo-50 px-2 py-0.5 font-bold text-indigo-700">
                            {item.otsTotales} OT
                          </span>
                        </td>
                        <td className="px-3 py-3 text-right font-black text-slate-900">
                          {fmtCLP(item.facturacionGenerada)}
                        </td>
                        <td className="px-3 py-3 text-right font-extrabold text-emerald-700">
                          {fmtCLP(item.comisionEstimada)}
                        </td>
                        <td className="px-3 py-3 text-right font-extrabold text-indigo-700">
                          {fmtCLP(item.margenPCGEstimado)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              {/* Barras de Contribución Relativa */}
              <div className="space-y-2 pt-2">
                <div className="text-[11px] font-black uppercase text-slate-500">
                  Participación en la Facturación Total del Período
                </div>
                {analyticsTecnicos.filter((t) => t.facturacionGenerada > 0).map((t) => (
                  <div key={t.tecnico.id} className="space-y-1">
                    <div className="flex justify-between text-xs">
                      <span className="font-bold text-slate-800">{t.tecnico.nombre}</span>
                      <span className="font-mono font-bold text-slate-600">
                        {fmtCLP(t.facturacionGenerada)} ({t.participacionPct}%)
                      </span>
                    </div>
                    <div className="h-2 w-full overflow-hidden rounded-full bg-slate-100">
                      <div
                        className="h-full rounded-full bg-gradient-to-r from-emerald-500 to-indigo-600 transition-all duration-500"
                        style={{ width: `${Math.max(5, t.participacionPct)}%` }}
                      />
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </Card>

          {/* Estado de Órdenes de Trabajo en el Período */}
          <Card title="🛠️ Desglose de Operaciones y Flujo de Trabajo" accent="emerald">
            <div className="grid gap-3 sm:grid-cols-3 text-center">
              <div className="rounded-2xl border border-emerald-200 bg-emerald-50/60 p-3">
                <div className="text-xl font-black text-emerald-700">{otsTerminadas.length}</div>
                <div className="text-xs font-bold text-emerald-900">Finalizadas y Entregadas</div>
              </div>
              <div className="rounded-2xl border border-amber-200 bg-amber-50/60 p-3">
                <div className="text-xl font-black text-amber-700">{otsEnProceso.length}</div>
                <div className="text-xs font-bold text-amber-900">En Taller / Diagnóstico</div>
              </div>
              <div className="rounded-2xl border border-indigo-200 bg-indigo-50/60 p-3">
                <div className="text-xl font-black text-indigo-700">{fmtCLP(ticketPromedioOT)}</div>
                <div className="text-xs font-bold text-indigo-900">Ticket Promedio por OT</div>
              </div>
            </div>

            {/* Listado de OTs en este período */}
            <div className="mt-4 space-y-2">
              <div className="text-[11px] font-black uppercase text-slate-500">
                Trabajos Registrados en este Intervalo ({otsEnPeriodo.length})
              </div>
              {otsEnPeriodo.length === 0 ? (
                <Empty>No hay órdenes de trabajo en el rango de fechas seleccionado.</Empty>
              ) : (
                otsEnPeriodo.map((o) => {
                  const emp = db.empresas.find((e) => e.id === o.empresaId)
                  const tec = db.usuarios.find((u) => u.id === o.tecnicoId)
                  return (
                    <div
                      key={o.id}
                      className="flex items-center justify-between rounded-xl border border-slate-200 bg-white p-3 shadow-2xs hover:border-slate-300 transition"
                    >
                      <div className="min-w-0 pr-3">
                        <div className="flex items-center gap-2">
                          <span className="font-mono text-xs font-black text-indigo-700">{o.codigo}</span>
                          <span className="rounded bg-emerald-100 px-1.5 py-0.5 text-[10px] font-bold text-emerald-800">
                            {o.estado}
                          </span>
                        </div>
                        <div className="truncate font-extrabold text-slate-900 text-xs mt-0.5">
                          {o.titulo}
                        </div>
                        <div className="text-[10px] text-slate-500">
                          {emp ? `🏢 ${emp.razonSocial}` : 'Particular'} · Técnico: {tec?.nombre || 'Sin asignar'} · Fecha: {fmtFecha(o.fin || o.inicio)}
                        </div>
                      </div>
                      <div className="text-right shrink-0">
                        <div className="text-xs font-black text-emerald-700">{fmtCLP(o.total || 0)}</div>
                        <Link
                          to={`/app/ot?otId=${o.id}`}
                          className="text-[10px] font-bold text-indigo-600 hover:underline"
                        >
                          Ver en Planner →
                        </Link>
                      </div>
                    </div>
                  )
                })
              )}
            </div>
          </Card>
        </div>

        {/* Columna Derecha: Clientes Top y Libro de Caja (5 Cols) */}
        <div className="lg:col-span-5 space-y-6">
          {/* Top Clientes B2B */}
          <Card
            title="🏢 Concentración de Clientes & Facturación B2B"
            accent="blue"
            action={
              <Link to="/app/empresas" className="text-xs font-bold text-sky-700 hover:underline">
                Ver Cartera →
              </Link>
            }
          >
            <div className="space-y-3">
              <div className="text-xs text-slate-600">
                Empresas que concentran mayor volumen facturado y órdenes en el período:
              </div>

              {analyticsClientes.length === 0 ? (
                <Empty>No hay movimientos comerciales de clientes en este período.</Empty>
              ) : (
                analyticsClientes.map((c) => {
                  const saldoCliente = Math.max(0, c.total - c.pagado)
                  return (
                    <div
                      key={c.empresa.id}
                      className="rounded-2xl border border-slate-200 bg-white p-3.5 shadow-2xs space-y-2"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <div className="font-extrabold text-slate-900 text-xs">{c.empresa.razonSocial}</div>
                          <div className="text-[10px] text-slate-500">
                            RUT {c.empresa.rut} · {c.ots} trabajo(s) OT
                          </div>
                        </div>
                        <div className="text-right">
                          <div className="font-black text-xs text-slate-900">{fmtCLP(c.total)}</div>
                          <div className="text-[10px]">
                            {saldoCliente > 0 ? (
                              <span className="font-bold text-rose-600">Debe: {fmtCLP(saldoCliente)}</span>
                            ) : (
                              <span className="font-bold text-emerald-700">✓ Al día</span>
                            )}
                          </div>
                        </div>
                      </div>

                      {/* Barra de pago */}
                      {c.total > 0 && (
                        <div className="space-y-1">
                          <div className="h-1.5 w-full overflow-hidden rounded-full bg-slate-100">
                            <div
                              className="h-full rounded-full bg-emerald-500"
                              style={{ width: `${Math.min(100, Math.round((c.pagado / c.total) * 100))}%` }}
                            />
                          </div>
                          <div className="flex justify-between text-[10px] text-slate-500">
                            <span>Pagado: {fmtCLP(c.pagado)}</span>
                            <span>{Math.round((c.pagado / c.total) * 100)}%</span>
                          </div>
                        </div>
                      )}
                    </div>
                  )
                })
              )}
            </div>
          </Card>

          {/* Flujo de Caja en el Período */}
          <Card title="💵 Movimientos y Liquidez de Caja" accent="emerald">
            <div className="space-y-3">
              <div className="grid grid-cols-2 gap-2 text-xs">
                <div className="rounded-xl border border-emerald-200 bg-emerald-50/80 p-2.5">
                  <div className="text-[10px] font-bold text-emerald-800 uppercase">Ingresos de Caja</div>
                  <div className="text-base font-black text-emerald-700 mt-0.5">{fmtCLP(ingresosCaja)}</div>
                </div>
                <div className="rounded-xl border border-rose-200 bg-rose-50/80 p-2.5">
                  <div className="text-[10px] font-bold text-rose-800 uppercase">Egresos de Caja</div>
                  <div className="text-base font-black text-rose-700 mt-0.5">{fmtCLP(egresosCaja)}</div>
                </div>
              </div>

              <div className="flex items-center justify-between rounded-xl border border-slate-200 bg-slate-50 p-3 text-xs">
                <span className="font-bold text-slate-700">Flujo Neto en Período:</span>
                <span
                  className={cx(
                    'font-black text-sm',
                    flujoNetoCaja >= 0 ? 'text-emerald-700' : 'text-rose-600',
                  )}
                >
                  {flujoNetoCaja >= 0 ? '+' : ''}
                  {fmtCLP(flujoNetoCaja)}
                </span>
              </div>

              <div className="pt-2">
                <Link
                  to="/app/finanzas"
                  className="inline-flex w-full items-center justify-center gap-1 rounded-xl border border-emerald-300 bg-emerald-50 py-2 text-xs font-extrabold text-emerald-800 hover:bg-emerald-100 transition shadow-2xs"
                >
                  Ir al Libro de Finanzas & Caja Completo →
                </Link>
              </div>
            </div>
          </Card>
        </div>
      </div>
    </div>
  )
}

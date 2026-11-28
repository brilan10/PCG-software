import { useState } from 'react'
import { useStore } from '@/lib/store'
import type { MetodoPago, ProyectoWebSoftware } from '@/lib/types'
import { addDays, fmtCLP, fmtFecha, nextId, today } from '@/lib/util'
import { Btn, Field, Modal, inputCls } from '@/components/kit'

export default function ModalCobrarMensualidad({
  proyecto,
  onClose,
  onSuccess,
}: {
  proyecto: ProyectoWebSoftware
  onClose: () => void
  onSuccess?: (msg: string) => void
}) {
  const { mutate } = useStore()
  const [monto, setMonto] = useState<number>(proyecto.valorMantencion || 30000)
  const [metodo, setMetodo] = useState<MetodoPago>('TRANSFERENCIA')
  const [fecha, setFecha] = useState<string>(today())
  const [nroDocumento, setNroDocumento] = useState<string>(`MEN-${Date.now().toString().slice(-6)}`)
  const [glosa, setGlosa] = useState<string>(
    `Cobro mensualidad mantención web y hosting: ${proyecto.nombreProyecto} (${proyecto.clienteNombre})`,
  )
  const [avanzarCiclo, setAvanzarCiclo] = useState<boolean>(true)

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault()
    if (monto <= 0) return

    mutate((d) => {
      // 1. Registrar movimiento de ingreso en Caja PCG
      const movId = nextId(d.movimientos ?? [])
      d.movimientos.push({
        id: movId,
        fecha,
        tipo: 'INGRESO',
        rubro: 'INGRESO_CONVENIO',
        categoria: 'Convenio B2B / Mantención Web',
        concepto: glosa.trim() || `Cobro mensualidad mantención web: ${proyecto.nombreProyecto}`,
        contraparte: proyecto.clienteNombre,
        monto: Number(monto),
        metodo,
        nroDocumento: nroDocumento.trim() || `MEN-${Date.now().toString().slice(-6)}`,
      })

      // 2. Actualizar el proyecto web: programar siguiente ciclo y limpiar deuda
      const target = d.proyectosWeb?.find((x) => x.id === proyecto.id)
      if (target) {
        if (avanzarCiclo) {
          const stepDays =
            target.planMantencion === 'TRIMESTRAL'
              ? 90
              : target.planMantencion === 'SEMESTRAL'
                ? 180
                : target.planMantencion === 'ANUAL'
                  ? 365
                  : 30
          target.proximaMantencionWeb = addDays(fecha, stepDays)
        }
        target.estado = 'MANTENCION_ACTIVA'
        target.montoCobrado = (target.montoCobrado || 0) + Number(monto)
        target.debeMensualidad = false
      }

      // 3. Si existía una factura pendiente en 'Me deben' (POR_COBRAR), marcarla PAGADA
      if (d.facturas) {
        const facPendiente = d.facturas.find(
          (f) =>
            f.direccion === 'POR_COBRAR' &&
            f.estado !== 'PAGADA' &&
            f.estado !== 'ANULADA' &&
            ((f.concepto && f.concepto.toLowerCase().includes(proyecto.nombreProyecto.toLowerCase().slice(0, 15))) ||
              (proyecto.clienteNombre && f.contraparteNombre?.toLowerCase().includes(proyecto.clienteNombre.toLowerCase().slice(0, 10)))) &&
            (f.concepto?.toLowerCase().includes('mantenci') || f.concepto?.toLowerCase().includes('mensual')),
        )
        if (facPendiente) {
          facPendiente.montoPagado = facPendiente.montoTotal
          facPendiente.estado = 'PAGADA'
          facPendiente.fechaUltimoPago = fecha
          facPendiente.metodoPago = metodo
          facPendiente.notas = `${facPendiente.notas ?? ''}\nCobrado y pagado el ${fecha} vía ${metodo}`.trim()
        }
      }
    })

    if (onSuccess) {
      onSuccess(`¡Cobro de mensualidad por ${fmtCLP(monto)} registrado con éxito en el Libro de Caja!`)
    }
    onClose()
  }

  return (
    <Modal open onClose={onClose} title={`💳 Cobrar Mensualidad · ${proyecto.clienteNombre}`}>
      <form onSubmit={handleSubmit} className="space-y-4">
        {/* Banner resumen del servicio */}
        <div className="rounded-2xl border-2 border-emerald-300 bg-gradient-to-br from-emerald-50 via-teal-50/50 to-white p-4 shadow-xs">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <div className="text-[10px] font-black uppercase tracking-wider text-emerald-800 flex items-center gap-1">
                <span>🌐</span> Proyecto Web / Software con PCG
              </div>
              <div className="text-sm font-black text-slate-900">{proyecto.nombreProyecto}</div>
              <div className="text-xs font-bold text-slate-600">
                {proyecto.clienteNombre} {proyecto.urlDominio ? `· ${proyecto.urlDominio}` : ''}
              </div>
            </div>
            <div className="text-right">
              <div className="text-[10px] font-bold text-slate-500 uppercase">Mensualidad Pactada</div>
              <div className="text-base font-black text-emerald-700">
                {fmtCLP(proyecto.valorMantencion || 30000)} / ciclo
              </div>
            </div>
          </div>
        </div>

        {/* Campos del Cobro */}
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Monto a Cobrar ($ CLP)">
            <input
              type="number"
              min={1}
              required
              className={`${inputCls} font-mono text-base font-extrabold text-emerald-900 border-emerald-300`}
              value={monto}
              onChange={(e) => setMonto(Number(e.target.value))}
            />
          </Field>

          <Field label="Método de Pago">
            <select
              className={`${inputCls} font-bold text-slate-900 border-emerald-300`}
              value={metodo}
              onChange={(e) => setMetodo(e.target.value as MetodoPago)}
            >
              <option value="TRANSFERENCIA">🏦 Transferencia Bancaria</option>
              <option value="EFECTIVO">💵 Efectivo</option>
              <option value="DEBITO">💳 Tarjeta de Débito</option>
              <option value="CREDITO">💳 Tarjeta de Crédito</option>
            </select>
          </Field>
        </div>

        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Fecha de Pago / Recaudación">
            <input
              type="date"
              required
              className={`${inputCls} font-bold text-slate-800`}
              value={fecha}
              onChange={(e) => setFecha(e.target.value)}
            />
          </Field>

          <Field label="N° Comprobante / Factura / Op. Banco">
            <input
              type="text"
              placeholder="Ej: FAC-1045 o N° Transferencia"
              className={inputCls}
              value={nroDocumento}
              onChange={(e) => setNroDocumento(e.target.value)}
            />
          </Field>
        </div>

        <Field label="Glosa / Detalle para el Libro de Caja">
          <input
            type="text"
            required
            className={inputCls}
            value={glosa}
            onChange={(e) => setGlosa(e.target.value)}
          />
        </Field>

        <label className="flex items-center gap-2.5 rounded-xl border border-emerald-200 bg-emerald-50/70 p-3 text-xs font-bold text-emerald-950 cursor-pointer">
          <input
            type="checkbox"
            checked={avanzarCiclo}
            onChange={(e) => setAvanzarCiclo(e.target.checked)}
            className="h-4 w-4 rounded border-emerald-400 text-emerald-600 focus:ring-emerald-500"
          />
          <span>
            🗓️ Programar automáticamente siguiente cobro a 30 días ({fmtFecha(addDays(fecha, 30))}) y mantener estado al día
          </span>
        </label>

        {/* Alerta de Impacto en Caja */}
        <div className="rounded-xl border border-emerald-200 bg-emerald-50/90 p-3 text-xs text-emerald-950 font-medium flex items-center gap-2">
          <span className="text-base shrink-0">💰</span>
          <span>
            Al confirmar, se registrará un <strong>INGRESO de +{fmtCLP(monto)}</strong> disponible de inmediato en el Saldo de Caja PCG y quedará registrado bajo <em>"Convenio B2B / Mantención Web"</em>.
          </span>
        </div>

        <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100">
          <Btn variant="secondary" onClick={onClose} type="button">
            Cancelar
          </Btn>
          <button
            type="submit"
            className="inline-flex items-center gap-1.5 rounded-xl bg-gradient-to-r from-emerald-600 via-teal-600 to-emerald-700 px-4 py-2 text-xs font-black text-white shadow-sm transition hover:from-emerald-500 hover:to-teal-500"
          >
            💳 Confirmar Cobro (+{fmtCLP(monto)})
          </button>
        </div>
      </form>
    </Modal>
  )
}

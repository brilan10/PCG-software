import { motion } from 'framer-motion'
import { Link } from 'react-router-dom'
import { Button } from '@/components/ui/button'

/**
 * Sección Cloud Hero con vista previa enmarcada del Dashboard y Planner de PCG SPA
 * (inspirada en @aceternity/cloud-shader-hero-demo y la imagen de referencia).
 */
export default function Hero() {
  return (
    <section
      id="plataforma"
      className="relative overflow-hidden bg-[#131217] py-20"
    >
      <img
        src="/img/bg-principal.jpg"
        alt=""
        aria-hidden
        className="pointer-events-none absolute inset-0 h-full w-full scale-105 object-cover opacity-30 blur-lg"
      />
      <div
        aria-hidden
        className="pointer-events-none absolute inset-0 bg-gradient-to-b from-[#131217]/80 via-[#2a123f]/65 to-[#131217]"
      />

      <div className="relative z-10 mx-auto max-w-6xl px-4">
        <div className="mx-auto max-w-3xl text-center">
          <span className="inline-block rounded-full border border-purple-400/35 bg-[#7b2cbf]/20 px-4 py-1 text-xs font-semibold tracking-wide text-purple-100 backdrop-blur">
            PCG SPA · Plataforma de Ingeniería, Mantención y Trazabilidad TI
          </span>
          <h2 className="mt-4 text-3xl font-bold tracking-tight text-white sm:text-5xl">
            Control total del parque informático, cotizaciones y órdenes de trabajo
          </h2>
          <p className="mx-auto mt-3 max-w-2xl text-sm text-slate-300 sm:text-base">
            Historial térmico y técnico por PC, alertas preventivas automáticas 1 semana antes, generador de informes y Planner de OT en un solo lugar.
          </p>
          <div className="mt-6 flex flex-wrap justify-center gap-3">
            <Button
              size="lg"
              className="bg-gradient-to-r from-[#7b2cbf] to-[#d0143c] text-white shadow-lg shadow-purple-900/40 transition duration-150 hover:brightness-110 active:scale-[0.97]"
              render={<Link to="/app/tickets?nuevo=1" />}
            >
              Solicitar ticket / cotización
            </Button>
            <Button
              size="lg"
              variant="outline"
              className="border-white/25 bg-white/10 text-white backdrop-blur hover:bg-white/20"
              render={<Link to="/login" />}
            >
              Entrar al Portal Corporativo
            </Button>
          </div>
        </div>

        {/* Ventana con vista previa de la plataforma */}
        <motion.div
          initial={{ opacity: 0, y: 16 }}
          whileInView={{ opacity: 1, y: 0 }}
          viewport={{ once: true }}
          transition={{ duration: 0.24, ease: [0.23, 1, 0.32, 1] }}
          className="mt-10 rounded-3xl border border-white/15 bg-white/10 p-3 shadow-2xl backdrop-blur-xl sm:p-5"
        >
          <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white text-slate-900 shadow-lg">
            <div className="flex items-center justify-between border-b border-slate-100 px-5 py-3">
              <div className="flex items-center gap-3">
                <img src="/img/logo-pcg.png?v=3" alt="PC-G" className="h-8 w-8 rounded-full object-cover ring-1 ring-[#7b2cbf]/40" />
                <span className="text-xs font-semibold text-slate-500">Analytics / Pipeline & Planner OT</span>
              </div>
              <Link to="/login" className="rounded-lg bg-purple-50 px-3 py-1 text-xs font-semibold text-[#7b2cbf] transition hover:bg-purple-100">
                Probar interactivo →
              </Link>
            </div>
            <div className="grid gap-3 p-5 sm:grid-cols-4">
              {[
                ['Equipos en parque B2B', '13 PCs', 'Trazabilidad e historial activo', 'bg-blue-500'],
                ['Reducción térmica media', '-37 °C', '85 °C → 48 °C con pasta premium', 'bg-emerald-500'],
                ['Aviso preventivo', '7 días antes', 'Correo automático por empresa', 'bg-amber-500'],
                ['Ahorro Convenio 9 Eq.', '-34.6%', 'Plantillas Excel + PDF directo', 'bg-violet-500'],
              ].map(([label, val, hint, dot]) => (
                <div key={label} className="rounded-xl border border-slate-200 p-3.5">
                  <div className="flex items-center gap-1.5 text-xs text-slate-500">
                    <span className={`h-2 w-2 rounded-full ${dot}`} />
                    {label}
                  </div>
                  <div className="mt-1 text-xl font-bold text-slate-900">{val}</div>
                  <div className="text-[11px] text-slate-400">{hint}</div>
                </div>
              ))}
            </div>
          </div>
        </motion.div>
      </div>
    </section>
  )
}

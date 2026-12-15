import { motion } from 'framer-motion'

const steps = [
  ['1. Diagnóstico', 'Revisamos tu equipo o requerimiento técnico/web, registramos estado inicial y evaluamos temperaturas o alcance real.'],
  ['2. Presupuesto claro', 'Te enviamos la cotización detallada por WhatsApp o correo antes de realizar cualquier intervención.'],
  ['3. Reparación / Desarrollo', 'Ejecutamos microsoldadura, mantención o desarrollo con avance visible en tiempo real mediante tu código de OT.'],
  ['4. Entrega con Garantía', 'Entregamos informe técnico de pruebas finales y 30 días de garantía escrita sobre los trabajos realizados.'],
]

export default function Timeline() {
  return (
    <section id="proceso" className="bg-slate-900 px-4 py-16 sm:py-20">
      <div className="mx-auto max-w-5xl">
        <div className="text-center">
          <span className="inline-block rounded-full bg-emerald-500/15 px-3 py-1 text-xs font-bold uppercase tracking-wider text-emerald-300 ring-1 ring-emerald-400/30">
            Proceso transparente en 4 pasos
          </span>
          <h2 className="mt-3 text-3xl font-extrabold text-white sm:text-4xl">Cómo trabajamos en PCG SPA</h2>
          <p className="mt-2 text-base text-slate-300">
            Sin sorpresas en el cobro ni tiempos inciertos: sabes en todo momento en qué etapa está tu equipo o proyecto.
          </p>
        </div>

        <ol className="mt-10 grid gap-5 sm:grid-cols-2">
          {steps.map(([title, text], i) => (
            <motion.li
              key={title}
              initial={{ opacity: 0, y: 16 }}
              whileInView={{ opacity: 1, y: 0 }}
              viewport={{ once: true }}
              transition={{ delay: i * 0.08 }}
              className="rounded-2xl border border-white/10 bg-slate-950/70 p-5 shadow-md"
            >
              <div className="flex items-center gap-3">
                <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-pcg-green text-sm font-black text-white">
                  {i + 1}
                </span>
                <h3 className="text-lg font-extrabold text-white">{title}</h3>
              </div>
              <p className="mt-2.5 text-sm leading-relaxed text-slate-300">{text}</p>
            </motion.li>
          ))}
        </ol>
      </div>
    </section>
  )
}

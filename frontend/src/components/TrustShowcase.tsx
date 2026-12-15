import { motion } from 'framer-motion'

const TRABAJOS = [
  {
    titulo: 'Microsoldadura & Diagnóstico en Placa',
    categoria: 'Servicio Técnico Especializado',
    icon: '🔬',
    detalle:
      'Reparación electrónica a nivel de componente SMD, reemplazo de conectores, limpieza ultrasónica y optimización térmica (reducción de hasta -37 °C en carga).',
    metrica: 'Antes / Después con informe térmico',
  },
  {
    titulo: 'Armado PC Gamer & Estaciones de Trabajo',
    categoria: 'Hardware de Alto Rendimiento',
    icon: '🖥️',
    detalle:
      'Ensamblaje profesional, gestión limpia de cables, actualización SSD NVMe / RAM y pruebas de estrés certificadas antes de entregar.',
    metrica: 'Flujo de aire y cableado profesional',
  },
  {
    titulo: 'Sistemas Web, E-Commerce & Software a Medida',
    categoria: 'Desarrollo PCG SPA',
    icon: '💻',
    detalle:
      'Plataformas rápidas en React, TypeScript y PHP/MySQL con seguimiento de órdenes, facturación y automatización por WhatsApp y correo.',
    metrica: 'En producción: Mainsa, La Romana, Ronnin',
  },
]

export default function TrustShowcase() {
  return (
    <section id="trabajos" className="bg-slate-950 px-4 py-16 sm:py-20">
      <div className="mx-auto max-w-7xl">
        <div className="mx-auto max-w-3xl text-center">
          <motion.span
            initial={{ opacity: 0, y: 10 }}
            whileInView={{ opacity: 1, y: 0 }}
            viewport={{ once: true }}
            transition={{ duration: 0.45 }}
            className="inline-block rounded-full border border-emerald-400/30 bg-emerald-500/10 px-3.5 py-1 text-xs font-bold uppercase tracking-wider text-emerald-300"
          >
            Laboratorio Técnico &amp; Ingeniería TI
          </motion.span>
          <motion.h2
            initial={{ opacity: 0, y: 14, filter: 'blur(6px)' }}
            whileInView={{ opacity: 1, y: 0, filter: 'blur(0px)' }}
            viewport={{ once: true }}
            transition={{ duration: 0.55, delay: 0.05 }}
            className="mt-3 text-3xl font-extrabold text-white sm:text-4xl"
          >
            Especialidades en Copiapó: Microsoldadura, Armados y Software
          </motion.h2>
          <motion.p
            initial={{ opacity: 0, y: 12 }}
            whileInView={{ opacity: 1, y: 0 }}
            viewport={{ once: true }}
            transition={{ duration: 0.55, delay: 0.1 }}
            className="mt-2 text-base text-slate-300"
          >
            Laboratorio técnico especializado y desarrollo de sistemas que operan hoy para empresas locales de Atacama.
          </motion.p>
        </div>

        <div className="mt-10 grid gap-6 md:grid-cols-3">
          {TRABAJOS.map((t, i) => (
            <motion.article
              key={t.titulo}
              initial={{ opacity: 0, y: 26, scale: 0.97, filter: 'blur(6px)' }}
              whileInView={{ opacity: 1, y: 0, scale: 1, filter: 'blur(0px)' }}
              viewport={{ once: true, amount: 0.15 }}
              transition={{ duration: 0.55, delay: i * 0.1, ease: [0.22, 1, 0.36, 1] }}
              whileHover={{ y: -4 }}
              className="group relative flex flex-col justify-between overflow-hidden rounded-3xl border border-white/10 bg-gradient-to-b from-slate-900 to-slate-950 p-5 shadow-xl transition-colors hover:border-emerald-400/40 sm:p-6"
            >
              <div className="pointer-events-none absolute -right-12 -top-12 h-32 w-32 rounded-full bg-emerald-500/10 blur-2xl transition-opacity duration-300 group-hover:opacity-100 opacity-0" />
              <div>
                <div className="flex items-center gap-3">
                  <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-emerald-500/15 text-xl ring-1 ring-emerald-400/30 transition-transform duration-300 group-hover:scale-110">
                    {t.icon}
                  </span>
                  <span className="text-xs font-extrabold uppercase tracking-wider text-emerald-400">
                    {t.categoria}
                  </span>
                </div>
                <h3 className="mt-3 text-lg font-extrabold text-white">{t.titulo}</h3>
                <p className="mt-2 text-sm leading-relaxed text-slate-300">{t.detalle}</p>
              </div>
              <div className="mt-4 border-t border-white/10 pt-3 text-xs font-semibold text-sky-300">
                ✓ {t.metrica}
              </div>
            </motion.article>
          ))}
        </div>

        <div className="mt-8 flex justify-center">
          <a
            href="https://instagram.com/pcg_servicio_tecnico"
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex min-h-[44px] items-center gap-2 rounded-2xl border border-pink-400/30 bg-pink-500/10 px-5 py-2.5 text-sm font-bold text-pink-200 transition hover:bg-pink-500/20"
          >
            <span>📸</span> Síguenos en Instagram @pcg_servicio_tecnico
          </a>
        </div>
      </div>
    </section>
  )
}

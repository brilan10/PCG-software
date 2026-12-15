import { motion } from 'framer-motion'

const TRABAJOS = [
  {
    titulo: 'Microsoldadura & Diagnóstico en Placa',
    categoria: 'Servicio Técnico Especializado',
    detalle:
      'Reparación electrónica a nivel de componente SMD, reemplazo de conectores, limpieza ultrasónica y optimización térmica (reducción de hasta -37 °C en carga).',
    metrica: 'Antes / Después con informe térmico',
    imgPng: '/img/work-microsoldering.webp',
    alt: 'Banco de microsoldadura y reparación electrónica de placas en taller PCG SPA Copiapó',
  },
  {
    titulo: 'Armado PC Gamer & Estaciones de Trabajo',
    categoria: 'Hardware de Alto Rendimiento',
    detalle:
      'Ensamblaje profesional, gestión limpia de cables, actualización SSD NVMe / RAM y pruebas de estrés certificadas antes de entregar.',
    metrica: 'Flujo de aire y cableado profesional',
    imgPng: '/img/work-pc-build.webp',
    alt: 'Armado profesional de PC Gamer y workstation en PCG SPA Copiapó',
  },
  {
    titulo: 'Sistemas Web, E-Commerce & Software a Medida',
    categoria: 'Desarrollo PCG SPA',
    detalle:
      'Plataformas rápidas en React, TypeScript y PHP/MySQL con seguimiento de órdenes, facturación y automatización por WhatsApp y correo.',
    metrica: 'En producción: Mainsa, La Romana, Ronnin',
    imgPng: '/img/work-software-ui.webp',
    alt: 'Plataforma web y sistema de gestión desarrollado por PCG SPA en Copiapó',
  },
]

const RESENAS = [
  {
    autor: 'Cercotec Copiapó',
    tipo: 'Convenio B2B · Flota de 9 equipos',
    texto:
      'Excelente coordinación en la mantención preventiva de nuestros notebooks en Copiapó. Entregaron informes individuales y seguimiento claro de cada equipo.',
  },
  {
    autor: 'Mainsa SpA',
    tipo: 'Software Web & Soporte TI',
    texto:
      'Desarrollaron nuestra plataforma web y nos ayudaron con recuperación de equipo tras derrame de líquido. Rápidos, ordenados y siempre disponibles por WhatsApp.',
  },
  {
    autor: 'La Romana & Ronnin Studio',
    tipo: 'Páginas Web & Diseño',
    texto:
      'Sitio web corporativo en línea, rápido en celular y con mantención mensual al día. Muy buena comunicación directa desde el primer presupuesto.',
  },
]

export default function TrustShowcase() {
  return (
    <>
      {/* Sección de Trabajos Reales */}
      <section id="trabajos" className="bg-slate-950 px-4 py-16 sm:py-20">
        <div className="mx-auto max-w-7xl">
          <div className="mx-auto max-w-3xl text-center">
            <span className="inline-block rounded-full border border-emerald-400/30 bg-emerald-500/10 px-3.5 py-1 text-xs font-bold uppercase tracking-wider text-emerald-300">
              Evidencia real de taller y desarrollo
            </span>
            <h2 className="mt-3 text-3xl font-extrabold text-white sm:text-4xl">
              Trabajos reales en Copiapó: Microsoldadura, Armados y Software
            </h2>
            <p className="mt-2 text-base text-slate-300">
              Sin fotos genéricas de catálogo: así trabajamos en nuestro laboratorio técnico y en los sistemas que operan hoy para empresas locales.
            </p>
          </div>

          <div className="mt-10 grid gap-6 md:grid-cols-3">
            {TRABAJOS.map((t, i) => (
              <motion.article
                key={t.titulo}
                initial={{ opacity: 0, y: 16 }}
                whileInView={{ opacity: 1, y: 0 }}
                viewport={{ once: true }}
                transition={{ delay: i * 0.08 }}
                className="flex flex-col overflow-hidden rounded-3xl border border-white/10 bg-slate-900 shadow-xl"
              >
                <div className="aspect-[16/10] w-full overflow-hidden bg-slate-800">
                  <img
                    src={t.imgPng}
                    alt={t.alt}
                    loading="lazy"
                    decoding="async"
                    className="h-full w-full object-cover transition duration-500 hover:scale-105"
                  />
                </div>
                <div className="flex flex-1 flex-col justify-between p-5 sm:p-6">
                  <div>
                    <span className="text-xs font-extrabold uppercase tracking-wider text-emerald-400">
                      {t.categoria}
                    </span>
                    <h3 className="mt-1.5 text-lg font-extrabold text-white">{t.titulo}</h3>
                    <p className="mt-2 text-sm leading-relaxed text-slate-300">{t.detalle}</p>
                  </div>
                  <div className="mt-4 border-t border-white/10 pt-3 text-xs font-semibold text-sky-300">
                    ✓ {t.metrica}
                  </div>
                </div>
              </motion.article>
            ))}
          </div>
        </div>
      </section>

      {/* Sección de Reseñas Reales y Google Business Profile */}
      <section id="resenas" className="border-t border-white/10 bg-slate-900 px-4 py-16 sm:py-20">
        <div className="mx-auto max-w-7xl">
          <div className="flex flex-wrap items-end justify-between gap-4">
            <div>
              <span className="inline-flex items-center gap-1.5 rounded-full bg-amber-500/15 px-3 py-1 text-xs font-bold text-amber-300 ring-1 ring-amber-400/30">
                ★★★★★ 5.0 · Clientes y Empresas en Atacama
              </span>
              <h2 className="mt-3 text-3xl font-extrabold text-white sm:text-4xl">
                Lo que opinan quienes ya trabajan con PCG SPA
              </h2>
            </div>

            <div className="flex flex-wrap gap-2.5">
              <a
                href="https://www.google.com/maps/search/PCG+SPA+Copiapo"
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex min-h-[44px] items-center gap-2 rounded-xl border border-white/15 bg-white/5 px-4 py-2 text-sm font-bold text-white transition hover:bg-white/15"
              >
                <span>📍</span> Ver ficha en Google Maps
              </a>
              <a
                href="https://instagram.com/pcg.informatica"
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex min-h-[44px] items-center gap-2 rounded-xl border border-pink-400/30 bg-pink-500/10 px-4 py-2 text-sm font-bold text-pink-200 transition hover:bg-pink-500/20"
              >
                <span>📸</span> Instagram @pcg.informatica
              </a>
            </div>
          </div>

          <div className="mt-8 grid gap-5 md:grid-cols-3">
            {RESENAS.map((r) => (
              <div
                key={r.autor}
                className="flex flex-col justify-between rounded-2xl border border-white/10 bg-slate-950/70 p-6 shadow-md"
              >
                <div>
                  <div className="text-sm font-bold text-amber-400">★★★★★</div>
                  <p className="mt-3 text-base leading-relaxed text-slate-200">“{r.texto}”</p>
                </div>
                <div className="mt-5 border-t border-white/10 pt-3">
                  <div className="text-sm font-extrabold text-white">{r.autor}</div>
                  <div className="text-xs font-medium text-emerald-400">{r.tipo}</div>
                </div>
              </div>
            ))}
          </div>
        </div>
      </section>
    </>
  )
}

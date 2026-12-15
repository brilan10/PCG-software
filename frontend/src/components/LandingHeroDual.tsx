import { useRef } from 'react'
import { Link } from 'react-router-dom'
import { motion, useScroll, useTransform } from 'framer-motion'

const WA_BASE = 'https://wa.me/56972173317'

export default function LandingHeroDual() {
  const sectionRef = useRef<HTMLElement | null>(null)
  const { scrollYProgress } = useScroll({
    target: sectionRef,
    offset: ['start start', 'end start'],
  })
  const heroOpacity = useTransform(scrollYProgress, [0, 0.75, 1], [1, 0.75, 0.25])
  const heroY = useTransform(scrollYProgress, [0, 1], [0, 48])
  const heroScale = useTransform(scrollYProgress, [0, 1], [1, 0.97])

  const waGeneral = `${WA_BASE}?text=${encodeURIComponent(
    'Hola, necesito cotizar un servicio técnico / proyecto web con PCG SPA.',
  )}`
  const waSoporte = `${WA_BASE}?text=${encodeURIComponent(
    'Hola PCG SPA, necesito cotizar un servicio técnico / microsoldadura en Copiapó.',
  )}`
  const waEmpresas = `${WA_BASE}?text=${encodeURIComponent(
    'Hola PCG SPA, necesito cotizar un proyecto web, software a medida o plan preventivo B2B.',
  )}`

  return (
    <section
      ref={sectionRef}
      id="rutas"
      className="relative overflow-hidden bg-gradient-to-b from-slate-950 via-slate-900 to-slate-950 px-4 pb-16 pt-10 text-white sm:pb-20 sm:pt-14"
    >
      {/* Luces ambientales suaves */}
      <div className="pointer-events-none absolute -left-24 top-0 h-72 w-72 rounded-full bg-emerald-500/15 blur-3xl" />
      <div className="pointer-events-none absolute -right-24 top-10 h-72 w-72 rounded-full bg-sky-500/15 blur-3xl" />

      <motion.div
        style={{ opacity: heroOpacity, y: heroY, scale: heroScale }}
        className="relative z-10 mx-auto max-w-7xl will-change-transform"
      >
        {/* Encabezado SEO Local + CTA WhatsApp inmediato */}
        <div className="mx-auto max-w-4xl text-center">
          <div className="inline-flex flex-wrap items-center justify-center gap-2 rounded-full border border-emerald-400/30 bg-emerald-500/10 px-3.5 py-1.5 text-xs font-bold text-emerald-300">
            <span className="h-2 w-2 animate-pulse rounded-full bg-emerald-400" />
            <span>Copiapó · Región de Atacama · Atención Presencial y Remota</span>
          </div>

          <h1 className="mt-4 text-3xl font-extrabold tracking-tight text-white sm:text-5xl sm:leading-tight">
            Servicio Técnico Computacional, Microsoldadura y Desarrollo de Software en{' '}
            <span className="bg-gradient-to-r from-emerald-400 via-teal-300 to-sky-400 bg-clip-text text-transparent">
              Copiapó
            </span>
          </h1>

          <p className="mx-auto mt-4 max-w-2xl text-base leading-relaxed text-slate-300 sm:text-lg">
            Reparamos notebooks, placas madre y PC Gamer con diagnóstico transparente, y creamos páginas web, software a medida y planes preventivos para empresas de Atacama.
          </p>

          {/* CTA inmediato en primer pantallazo */}
          <div className="mt-6 flex flex-col items-stretch justify-center gap-3 sm:flex-row sm:items-center">
            <a
              href={waGeneral}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex min-h-[48px] items-center justify-center gap-2.5 rounded-2xl bg-emerald-500 px-6 py-3 text-base font-extrabold text-slate-950 shadow-lg shadow-emerald-500/25 transition hover:bg-emerald-400 active:scale-[0.99]"
            >
              <span>💬</span>
              <span>Hablar por WhatsApp ahora</span>
            </a>
            <Link
              to="/estado"
              className="inline-flex min-h-[48px] items-center justify-center gap-2 rounded-2xl border border-white/20 bg-white/5 px-6 py-3 text-base font-bold text-white transition hover:bg-white/15"
            >
              <span>🔍</span>
              <span>Seguir mi Orden de Trabajo (OT)</span>
            </Link>
          </div>
        </div>

        {/* Dos rutas claras desde el inicio (< 3 segundos) */}
        <div className="mt-10 grid gap-5 lg:grid-cols-2">
          {/* Ruta 1: Servicio Técnico & Microsoldadura */}
          <motion.div
            initial={{ opacity: 0, y: 14 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.3 }}
            className="flex flex-col justify-between rounded-3xl border border-emerald-400/25 bg-gradient-to-br from-slate-900 via-slate-900 to-emerald-950/50 p-6 shadow-xl sm:p-7"
          >
            <div>
              <div className="flex items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-500/15 px-3 py-1 text-xs font-extrabold uppercase tracking-wider text-emerald-300 ring-1 ring-emerald-400/30">
                  🛠️ Ruta 1 · Personas &amp; Gamers
                </span>
                <span className="text-xs font-semibold text-emerald-300">Garantía 30 días</span>
              </div>

              <h2 className="mt-4 text-2xl font-extrabold text-white">
                ¿Necesitas reparar tu equipo o armar un PC?
              </h2>
              <p className="mt-2 text-base leading-relaxed text-slate-300">
                Microsoldadura de placas, cambio de pantallas, mantención térmica avanzada, reparación de consolas y armado de PC Gamer / Workstation en Copiapó.
              </p>

              <ul className="mt-4 grid gap-2 text-sm text-slate-200 sm:grid-cols-2">
                <li className="flex items-center gap-2">
                  <span className="text-emerald-400">✓</span> Diagnóstico térmico y físico real
                </li>
                <li className="flex items-center gap-2">
                  <span className="text-emerald-400">✓</span> Seguimiento por código / QR
                </li>
                <li className="flex items-center gap-2">
                  <span className="text-emerald-400">✓</span> Atención taller o domicilio
                </li>
                <li className="flex items-center gap-2">
                  <span className="text-emerald-400">✓</span> Presupuesto antes de reparar
                </li>
              </ul>
            </div>

            <div className="mt-6 flex flex-col gap-2.5 sm:flex-row">
              <a
                href={waSoporte}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex min-h-[46px] flex-1 items-center justify-center gap-2 rounded-xl bg-emerald-500 px-4 py-2.5 text-sm font-extrabold text-slate-950 transition hover:bg-emerald-400"
              >
                <span>💬</span> Cotizar Reparación por WhatsApp
              </a>
              <a
                href="#accesos"
                className="inline-flex min-h-[46px] items-center justify-center rounded-xl border border-white/15 bg-white/5 px-4 py-2.5 text-sm font-bold text-white transition hover:bg-white/10"
              >
                Agendar Hora / Ticket →
              </a>
            </div>
          </motion.div>

          {/* Ruta 2: Software a Medida, Web & Empresas B2B */}
          <motion.div
            initial={{ opacity: 0, y: 14 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.3, delay: 0.08 }}
            className="flex flex-col justify-between rounded-3xl border border-sky-400/25 bg-gradient-to-br from-slate-900 via-slate-900 to-sky-950/50 p-6 shadow-xl sm:p-7"
          >
            <div>
              <div className="flex items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1.5 rounded-xl bg-sky-500/15 px-3 py-1 text-xs font-extrabold uppercase tracking-wider text-sky-300 ring-1 ring-sky-400/30">
                  💻 Ruta 2 · Empresas &amp; Proyectos
                </span>
                <span className="text-xs font-semibold text-sky-300">Factura / Convenio B2B</span>
              </div>

              <h2 className="mt-4 text-2xl font-extrabold text-white">
                ¿Buscas software a medida, web o soporte B2B?
              </h2>
              <p className="mt-2 text-base leading-relaxed text-slate-300">
                Desarrollamos páginas web rápidas, sistemas internos a medida, diseño de marca e identidad, y planes preventivos mensuales para flotas de equipos.
              </p>

              <ul className="mt-4 grid gap-2 text-sm text-slate-200 sm:grid-cols-2">
                <li className="flex items-center gap-2">
                  <span className="text-sky-400">✓</span> Páginas Web y E-Commerce
                </li>
                <li className="flex items-center gap-2">
                  <span className="text-sky-400">✓</span> Software y automatización TI
                </li>
                <li className="flex items-center gap-2">
                  <span className="text-sky-400">✓</span> Planes preventivos de flota
                </li>
                <li className="flex items-center gap-2">
                  <span className="text-sky-400">✓</span> Diseño gráfico y branding
                </li>
              </ul>
            </div>

            <div className="mt-6 flex flex-col gap-2.5 sm:flex-row">
              <a
                href={waEmpresas}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex min-h-[46px] flex-1 items-center justify-center gap-2 rounded-xl bg-sky-400 px-4 py-2.5 text-sm font-extrabold text-slate-950 transition hover:bg-sky-300"
              >
                <span>💬</span> Cotizar Proyecto / Plan B2B
              </a>
              <a
                href="#plataforma"
                className="inline-flex min-h-[46px] items-center justify-center rounded-xl border border-white/15 bg-white/5 px-4 py-2.5 text-sm font-bold text-white transition hover:bg-white/10"
              >
                Ver Plataforma B2B →
              </a>
            </div>
          </motion.div>
        </div>
      </motion.div>
    </section>
  )
}

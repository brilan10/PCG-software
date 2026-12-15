import type { ReactNode } from 'react'
import { motion, useScroll, useSpring } from 'framer-motion'
import Navbar from '@/components/Navbar'
import LandingHeroDual from '@/components/LandingHeroDual'
import TrustShowcase from '@/components/TrustShowcase'
import QuickAccess from '@/components/QuickAccess'
import Timeline from '@/components/Timeline'
import TeamCards from '@/components/TeamCards'
import Hero from '@/components/Hero'
import Footer from '@/components/Footer'
import WhatsAppFloat from '@/components/WhatsAppFloat'

function ScrollReveal({ children }: { children: ReactNode }) {
  return (
    <motion.div
      initial={{ opacity: 0, y: 36, scale: 0.985, filter: 'blur(8px)' }}
      whileInView={{ opacity: 1, y: 0, scale: 1, filter: 'blur(0px)' }}
      viewport={{ once: true, amount: 0.08 }}
      transition={{ duration: 0.65, ease: [0.22, 1, 0.36, 1] }}
      className="will-change-transform"
    >
      {children}
    </motion.div>
  )
}

export default function Landing() {
  const { scrollYProgress } = useScroll()
  const scaleX = useSpring(scrollYProgress, { stiffness: 180, damping: 28, restDelta: 0.001 })

  return (
    <div id="top" className="min-h-dvh overflow-x-hidden bg-slate-950">
      <Navbar />
      {/* Barra superior fina de progreso al scrollear */}
      <motion.div
        style={{ scaleX }}
        className="fixed left-0 right-0 top-16 z-40 h-[2px] origin-left bg-gradient-to-r from-emerald-400 via-cyan-400 to-sky-400"
      />
      <main className="pt-16">
        {/* 1. Primer pantallazo con parallax y difuminado suave al hacer scroll */}
        <LandingHeroDual />
        {/* 2. Confianza y prueba social */}
        <ScrollReveal>
          <TrustShowcase />
        </ScrollReveal>
        {/* 3. Cómo trabajamos en 4 pasos con garantía */}
        <ScrollReveal>
          <Timeline />
        </ScrollReveal>
        {/* 4. Accesos directos interactivos (Agendar hora, Crear ticket, Estado OT) */}
        <ScrollReveal>
          <QuickAccess />
        </ScrollReveal>
        {/* 5. Presentación del equipo PCG SPA */}
        <ScrollReveal>
          <TeamCards />
        </ScrollReveal>
        {/* 6. Vista previa de la Plataforma Cloud B2B */}
        <ScrollReveal>
          <Hero />
        </ScrollReveal>
      </main>
      <Footer />
      <WhatsAppFloat />
    </div>
  )
}

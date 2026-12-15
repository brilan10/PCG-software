import Navbar from '@/components/Navbar'
import LandingHeroDual from '@/components/LandingHeroDual'
import TrustShowcase from '@/components/TrustShowcase'
import QuickAccess from '@/components/QuickAccess'
import Timeline from '@/components/Timeline'
import TeamCards from '@/components/TeamCards'
import Hero from '@/components/Hero'
import Footer from '@/components/Footer'
import WhatsAppFloat from '@/components/WhatsAppFloat'

export default function Landing() {
  return (
    <div id="top" className="min-h-dvh overflow-x-hidden bg-slate-950">
      <Navbar />
      <main className="pt-16">
        {/* 1. Primer pantallazo: Dos rutas claras (Servicio Técnico vs Software B2B) + WhatsApp directo */}
        <LandingHeroDual />
        {/* 2. Confianza y prueba social: Trabajos reales + Reseñas y Google Maps */}
        <TrustShowcase />
        {/* 3. Cómo trabajamos en 4 pasos con garantía */}
        <Timeline />
        {/* 4. Accesos directos interactivos (Agendar hora, Crear ticket, Estado OT) */}
        <QuickAccess />
        {/* 5. Presentación del equipo PCG SPA */}
        <TeamCards />
        {/* 6. Vista previa de la Plataforma Cloud B2B */}
        <Hero />
      </main>
      <Footer />
      <WhatsAppFloat />
    </div>
  )
}

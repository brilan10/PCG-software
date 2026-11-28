export interface TeamMember {
  id: string
  name: string
  titles: string[]
  /** Ruta en /public. Si falta, la tarjeta muestra iniciales. */
  photo?: string
  initials: string
  rotate: number
  x: number
  y: number
}

// Fuente de verdad futura: tabla equipo_miembros (backend/schema.sql).
export const team: TeamMember[] = [
  {
    id: 'brilan',
    name: 'Brilan Bugueño',
    titles: [
      'CEO / Fundador · Especialista de Hardware en Taller & Dirección TI',
      'Especialista en Hardware de Taller, Microelectrónica y Diagnóstico Avanzado',
      'Ingeniero Informático · Licenciado en Ciencias de la Ingeniería Informática',
      'Infraestructura TI, Servidores, Plataformas Web y Asesoría Empresarial',
    ],
    initials: 'BB',
    rotate: -4,
    x: 0,
    y: 10,
  },
  {
    id: 'yovylin',
    name: 'Yovylin Bugueño',
    titles: [
      'Jefa de Sucursal & Encargada de Finanzas',
      'Ingeniera Civil Industrial · Licenciatura',
      'Control de Caja, Facturación, Cotizaciones y Gestión Comercial',
      'Información Empresarial y Procesos Corporativos',
    ],
    photo: '/img/yovylin.jpeg',
    initials: 'YB',
    rotate: -1,
    x: 0,
    y: 0,
  },
  {
    id: 'javier',
    name: 'Javier Vergara',
    titles: [
      'Diseñador Gráfico, Branding, Redes Sociales & Audiovisual',
      'Diseño de Logos Corporativos, Tarjetas de Presentación y Manual de Marca',
      'Edición Profesional de Fotos, Videos para Reels/TikTok y Spots Promocionales',
      'Staff Técnico en Laboratorio y Mantención de Equipos',
    ],
    photo: '/img/javier.jpeg',
    initials: 'JV',
    rotate: 4,
    x: 0,
    y: 15,
  },
]

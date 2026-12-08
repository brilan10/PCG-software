import { useMemo } from 'react'
import { useStore } from './store'
import type { Equipo, Informe } from './types'

/** Datos visibles según el rol de la sesión. */
export function useScope() {
  const { db, user } = useStore()
  return useMemo(() => {
    const u = user!
    const staff = u.rol === 'ADMIN' || u.rol === 'DOC_PROCESS' || u.rol === 'WORKER'
    const empresaAsociada = u.empresaId ? db.empresas.find((e) => e.id === u.empresaId) : undefined
    const trabajadoresEmpresa = u.empresaId ? db.usuarios.filter((x) => x.empresaId === u.empresaId) : []

    const mine = <T extends { empresaId?: number; usuarioId: number }>(x: T) => {
      if (u.empresaId && x.empresaId === u.empresaId) return true
      return x.usuarioId === u.id
    }

    const equipos: Equipo[] = staff
      ? db.equipos
      : db.equipos.filter((e) => (u.empresaId && e.empresaId === u.empresaId) || e.usuarioId === u.id)
    const equipoIds = new Set(equipos.map((e) => e.id))
    const isManager = u.rol === 'ADMIN' || u.rol === 'DOC_PROCESS'
    const ots = isManager
      ? db.ots
      : u.rol === 'WORKER'
        ? db.ots.filter((o) => {
            if (o.tecnicoId === u.id || o.colaboradorId === u.id) return true
            if (db.tareas.some((t) => t.otId === o.id && t.asignadoId === u.id)) return true
            if (o.proyectoId) {
              const proy = db.proyectosWeb?.find((p) => p.id === o.proyectoId)
              if (proy && (proy.responsableId === u.id || proy.participantesIds?.includes(u.id))) return true
            }
            return false
          })
        : db.ots.filter((o) => {
          const otUser = db.usuarios.find((x) => x.id === o.usuarioId)
          const matchesEmail = Boolean(otUser && otUser.email && u.email && otUser.email.toLowerCase() === u.email.toLowerCase())
          if (u.empresaId && o.empresaId === u.empresaId) return true
          if (o.usuarioId === u.id || matchesEmail) return true
          if (o.cotizacionId) {
            const cot = db.cotizaciones.find((c) => c.id === o.cotizacionId)
            if (cot && (cot.usuarioId === u.id || (u.empresaId && cot.empresaId === u.empresaId) || (cot.emailDestino && u.email && cot.emailDestino.toLowerCase() === u.email.toLowerCase()))) return true
          }
          if (o.ticketId) {
            const tk = db.tickets.find((t) => t.id === o.ticketId)
            if (tk && (tk.usuarioId === u.id || (u.empresaId && tk.empresaId === u.empresaId))) return true
          }
          if (o.equipoIds?.some((eqId) => db.equipos.some((e) => e.id === eqId && (e.usuarioId === u.id || (u.empresaId && e.empresaId === u.empresaId) || equipos.some((m) => m.id === eqId))))) return true
          if (o.proyectoId) {
            const proy = db.proyectosWeb?.find((p) => p.id === o.proyectoId)
            if (proy && (proy.usuarioId === u.id || (u.empresaId && proy.empresaId === u.empresaId))) return true
          }
          return false
        })
    const informes: Informe[] = staff
      ? db.informes
      : db.informes.filter(
          (i) =>
            i.visibleCliente &&
            ((i.equipoId && equipoIds.has(i.equipoId)) ||
              (i.otId && ots.some((o) => o.id === i.otId)) ||
              (i.empresaId && i.empresaId === u.empresaId)),
        )
    return {
      staff,
      isClient: !staff,
      empresaAsociada,
      tieneEmpresa: Boolean(u.empresaId),
      trabajadoresEmpresa,
      esEmpresa: u.rol === 'CLIENTE_EMPRESA',
      esPersona: u.rol === 'CLIENTE_PERSONA',
      equipos,
      ots,
      tickets: staff ? db.tickets : db.tickets.filter(mine),
      cotizaciones: staff ? db.cotizaciones : db.cotizaciones.filter(mine).filter((c) => c.estado !== 'BORRADOR'),
      informes,
      intervenciones: db.intervenciones.filter((i) => equipoIds.has(i.equipoId) && (staff || i.visibleCliente)),
    }
  }, [db, user])
}

export const userName = (db: { usuarios: { id: number; nombre: string }[] }, id?: number) =>
  db.usuarios.find((u) => u.id === id)?.nombre ?? '—'


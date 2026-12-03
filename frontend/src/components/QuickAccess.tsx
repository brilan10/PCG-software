import { useMemo, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { motion, useMotionTemplate, useMotionValue, useSpring, useTransform } from 'framer-motion'
import { useStore } from '@/lib/store'
import { agendarHoraMantencion, crearTicket, enviarCorreo, registrarEquiposCliente, resolverORegistrarCliente } from '@/lib/actions'
import { TIPO_HW_META } from '@/lib/types'
import type { TipoHw } from '@/lib/types'
import { addDays, fmtCLP, fmtFecha, today } from '@/lib/util'
import { cx } from '@/components/kit'

const BLOQUES_HORARIOS = ['09:00', '10:30', '12:00', '15:00', '16:30', '18:00']

export default function QuickAccess() {
  const { db, user, loginAs, login, mutate } = useStore()
  const nav = useNavigate()
  const [modalMode, setModalMode] = useState<null | 'HORA_NATURAL' | 'TICKET_PUBLICO'>(null)

  // Datos del cliente (Persona Natural o Empresa)
  const [tipoCliente, setTipoCliente] = useState<'PERSONA' | 'EMPRESA'>('PERSONA')
  const [nombre, setNombre] = useState('')
  const [rut, setRut] = useState('')
  const [email, setEmail] = useState('')
  const [telefono, setTelefono] = useState('+56 9 ')
  const [password, setPassword] = useState('')
  const [passwordConfirm, setPasswordConfirm] = useState('')
  const [errorAuth, setErrorAuth] = useState('')
  const [showClaveAyuda, setShowClaveAyuda] = useState(false)
  const [pasoConfirmacion, setPasoConfirmacion] = useState(false)
  const [showPass, setShowPass] = useState(false)
  const [razonSocial, setRazonSocial] = useState('')
  const [direccion, setDireccion] = useState('')
  const [comuna, setComuna] = useState('Santiago')
  const [referenciaDomicilio, setReferenciaDomicilio] = useState('')
  const ciudad = 'Santiago'

  // Autocompletado inteligente de clientes registrados (Persona / Empresa)
  const [focusCampo, setFocusCampo] = useState<'NOMBRE' | 'RAZON' | null>(null)
  const [clienteAutoCompletado, setClienteAutoCompletado] = useState<string | null>(null)

  // Sugerencias para Persona Natural
  const sugerenciasPersona = useMemo(() => {
    if (tipoCliente !== 'PERSONA') return []
    const q = nombre.trim().toLowerCase()
    if (!q || q.length < 1) return []
    return db.usuarios
      .filter((u) => {
        if (!u.activo) return false
        const matchNombre = u.nombre.toLowerCase().includes(q)
        const matchRut = u.rut && u.rut.toLowerCase().includes(q)
        const matchEmail = u.email && u.email.toLowerCase().includes(q)
        return matchNombre || matchRut || matchEmail
      })
      .slice(0, 6)
  }, [db.usuarios, nombre, tipoCliente])

  // Sugerencias para Empresa (Buscador por Nombre de contacto, Razón Social o RUT)
  const sugerenciasEmpresa = useMemo(() => {
    if (tipoCliente !== 'EMPRESA') return []
    const qNom = nombre.trim().toLowerCase()
    const qRazon = razonSocial.trim().toLowerCase()
    const q = focusCampo === 'RAZON' ? (qRazon || qNom) : (qNom || qRazon)
    if (!q || q.length < 1) return []

    const resultados: {
      empresa: typeof db.empresas[0]
      contacto?: typeof db.usuarios[0]
    }[] = []

    db.empresas.forEach((emp) => {
      const contacto =
        db.usuarios.find((u) => u.id === emp.contactoId) ||
        db.usuarios.find((u) => u.empresaId === emp.id)
      const matchEmp =
        emp.razonSocial.toLowerCase().includes(q) ||
        (emp.giro && emp.giro.toLowerCase().includes(q)) ||
        (emp.rut && emp.rut.toLowerCase().includes(q))
      const matchCont =
        contacto &&
        (contacto.nombre.toLowerCase().includes(q) ||
          contacto.email.toLowerCase().includes(q) ||
          (contacto.rut && contacto.rut.toLowerCase().includes(q)))

      if (matchEmp || matchCont) {
        resultados.push({ empresa: emp, contacto })
      }
    })

    db.usuarios.forEach((u) => {
      if (u.empresaId && !resultados.some((r) => r.empresa.id === u.empresaId)) {
        const emp = db.empresas.find((e) => e.id === u.empresaId)
        if (emp && (u.nombre.toLowerCase().includes(q) || u.email.toLowerCase().includes(q))) {
          resultados.push({ empresa: emp, contacto: u })
        }
      }
    })

    return resultados.slice(0, 6)
  }, [db.empresas, db.usuarios, nombre, razonSocial, tipoCliente, focusCampo])

  const seleccionarPersona = (u: typeof db.usuarios[0]) => {
    setNombre(u.nombre)
    if (u.rut) setRut(u.rut)
    if (u.email) setEmail(u.email)
    if (u.telefono) setTelefono(u.telefono)
    if (u.direccion) setDireccion(u.direccion)
    setClienteAutoCompletado(u.nombre)
    setFocusCampo(null)
  }

  const seleccionarEmpresa = (emp: typeof db.empresas[0], contacto?: typeof db.usuarios[0]) => {
    setRazonSocial(emp.razonSocial)
    if (emp.rut) setRut(emp.rut)
    if (contacto?.nombre) {
      setNombre(contacto.nombre)
    } else if (!nombre.trim() || emp.razonSocial.toLowerCase().includes(nombre.toLowerCase())) {
      setNombre(emp.razonSocial)
    }
    const correoFinal = contacto?.email
    if (correoFinal) setEmail(correoFinal)
    const telFinal = contacto?.telefono
    if (telFinal) setTelefono(telFinal)
    if (emp.direccion) setDireccion(emp.direccion)
    setClienteAutoCompletado(`${emp.razonSocial} (${contacto?.nombre || 'Contacto'})`)
    setFocusCampo(null)
  }

  // Datos de la mantención / equipo
  const [planSel, setPlanSel] = useState('MANT-LAPTOP')
  const [fechaCita, setFechaCita] = useState(addDays(today(), 1))
  const [horaCita, setHoraCita] = useState('10:30')
  const [modalidad, setModalidad] = useState<'LABORATORIO' | 'DOMICILIO'>('LABORATORIO')
  const [comentarios, setComentarios] = useState('')

  // Ticket público: múltiples servicios (con buscador) y múltiples equipos
  const [serviciosSel, setServiciosSel] = useState<string[]>(['DIAG-REVISION'])
  const [busquedaSrv, setBusquedaSrv] = useState('')
  const [catSrv, setCatSrv] = useState<'TODOS' | 'DIAG' | 'LEGAL' | 'DIS' | 'MANT' | 'SW' | 'AV' | 'HW' | 'REP' | 'OTROS'>('TODOS')
  const [equiposForm, setEquiposForm] = useState<{ tipo: TipoHw; marca: string; modelo: string }[]>([
    { tipo: 'LAPTOP', marca: '', modelo: '' },
  ])
  const [avisoExito, setAvisoExito] = useState<null | { codigo: string; cliente: string; staff: boolean }>(null)
  const [modalBienvenida, setModalBienvenida] = useState<null | {
    nombre: string
    email: string
    password: string
    codigo: string
    esNuevo: boolean
    targetUid: number
    otId?: number
    ticketId?: number
  }>(null)
  const [copiado, setCopiado] = useState(false)

  const esStaff = Boolean(user && ['ADMIN', 'DOC_PROCESS', 'WORKER'].includes(user.rol))

  const abrirModal = (mode: 'HORA_NATURAL' | 'TICKET_PUBLICO') => {
    setModalMode(mode)
    setPasoConfirmacion(false)
    setErrorAuth('')
    setAvisoExito(null)
    if (mode === 'TICKET_PUBLICO') {
      setServiciosSel(['DIAG-REVISION'])
      setBusquedaSrv('')
      setCatSrv('TODOS')
      setEquiposForm([{ tipo: 'LAPTOP', marca: '', modelo: '' }])
    }
  }

  const cleanEmail = email.trim().toLowerCase()
  const cleanRut = rut.replace(/[^0-9kK]/g, '').toLowerCase()

  // Detectar en tiempo real si el cliente ya está registrado en la base de datos
  const clienteExistente = useMemo(() => {
    if (!cleanEmail && !cleanRut) return null
    return (
      db.usuarios.find(
        (u) =>
          u.activo &&
          ((cleanEmail && u.email.trim().toLowerCase() === cleanEmail) ||
            (cleanRut && u.rut && u.rut.replace(/[^0-9kK]/g, '').toLowerCase() === cleanRut)),
      ) ?? null
    )
  }, [db.usuarios, cleanEmail, cleanRut])

  const isEmpresaCliente = tipoCliente === 'EMPRESA'
  const getPrecio = (codigo: string, defCli: number, defEmp: number) => {
    const srv = db.servicios.find((s) => s.codigo === codigo)
    return isEmpresaCliente ? (srv?.tarifaEmpresa ?? srv?.normal ?? defEmp) : (srv?.tarifaCliente ?? defCli)
  }

  const planes = [
    { id: 'MANT-LAPTOP', titulo: 'Mantención Laptop Estándar', precio: getPrecio('MANT-LAPTOP', 24990, 34990) },
    { id: 'MANT-PC', titulo: 'Mantención PC Estándar', precio: getPrecio('MANT-PC', 24990, 39990) },
    { id: 'MANT-LAP-GAMER', titulo: 'Mantención Laptop Gamer', precio: getPrecio('MANT-LAP-GAMER', 29990, 39990) },
    { id: 'MANT-PC-GAMER', titulo: 'Mantención PC Gamer (Desarme GPU y cables)', precio: getPrecio('MANT-PC-GAMER', 34990, 44990) },
    { id: 'MANT-WORKSTATION', titulo: 'Mantención Laptops Alta Gama / Workstation', precio: getPrecio('MANT-WORKSTATION', 49990, 79990) },
    { id: 'MANT-APPLE', titulo: 'Optimización de equipo Apple', precio: getPrecio('MANT-APPLE', 24990, 24990) },
    { id: 'SO-OFFICE', titulo: 'Instalación de Windows + Office + Optimización', precio: getPrecio('SO-OFFICE', 29990, 39990) },
    { id: 'CON-MANT-CONSOLA', titulo: 'Mantención de Consola', precio: getPrecio('CON-MANT-CONSOLA', 24990, 39990) },
    { id: 'DIAG-INFORME', titulo: 'Diagnóstico Técnico con Informe / Revisión', precio: getPrecio('DIAG-INFORME', 14990, 44990) },
  ]
  const planActual = planes.find((p) => p.id === planSel) ?? planes[0]
  const proximosDias = Array.from({ length: 7 }, (_, i) => addDays(today(), i + 1))

  // ===== Catálogo completo para Ticket público =====
  const precioServicio = (s: (typeof db.servicios)[number]) => {
    if (s.codigo === 'DIAG-REVISION') return 7990
    return isEmpresaCliente ? (s.tarifaEmpresa ?? s.normal) : (s.tarifaCliente ?? s.normal)
  }
  const catDeServicio = (s: (typeof db.servicios)[number]): typeof catSrv => {
    const c = s.codigo
    if (c.startsWith('ASES-') || c === 'B2B-CONTRATO' || c === 'B2B-PACK-EQ' || c === 'B2B-CIBERSEG' || c === 'B2B-POLITICAS' || c.startsWith('B2B-')) return 'LEGAL'
    if (c.startsWith('DIS-') || c.startsWith('AV-') || c.startsWith('WEB-') || c.startsWith('SOFT-')) return 'DIS'
    if (c.startsWith('DIAG-') || c.startsWith('TRAS-')) return 'DIAG'
    if (c.startsWith('MANT-') || c === 'CON-MANT-CONSOLA' || c === 'IMP-MANT') return 'MANT'
    if (c.startsWith('AVAST-')) return 'AV'
    if (c.startsWith('SO-') || c.startsWith('SW-') || c.startsWith('LIC-')) return 'SW'
    if (c.startsWith('HW-')) return 'HW'
    if (c.startsWith('REP-')) return 'REP'
    return 'OTROS'
  }
  const normTxt = (t: string) => t.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
  const catalogoTicket = useMemo(() => {
    const q = normTxt(busquedaSrv.trim())
    const terms = q.split(/\s+/).filter(Boolean)
    const list = db.servicios
      .filter((s) => s.activo !== false)
      .filter((s) => catSrv === 'TODOS' || catDeServicio(s) === catSrv)
      .filter((s) => {
        if (!terms.length) return true
        const txt = normTxt(`${s.codigo} ${s.nombre} ${s.categoria ?? ''} ${s.descripcion ?? ''}`)
        return terms.every((t) => txt.includes(t))
      })
    // Revisión siempre primero
    return list.sort((a, b) => (a.codigo === 'DIAG-REVISION' ? -1 : b.codigo === 'DIAG-REVISION' ? 1 : 0))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [db.servicios, busquedaSrv, catSrv])
  const serviciosElegidos = serviciosSel
    .map((c) => db.servicios.find((s) => s.codigo === c))
    .filter((s): s is (typeof db.servicios)[number] => Boolean(s))
  const cantEquiposValidos = Math.max(1, equiposForm.filter((e) => e.marca.trim() || e.modelo.trim()).length)
  const totalEstimadoTicket = serviciosElegidos.reduce((a, s) => a + precioServicio(s) * cantEquiposValidos, 0)
  const toggleServicio = (cod: string) =>
    setServiciosSel((prev) => (prev.includes(cod) ? prev.filter((x) => x !== cod) : [...prev, cod]))

  /**
   * Ejecuta el registro del cliente (o lo valida) + crea la OT / Ticket.
   * Se pre-calcula sobre una copia para conocer los IDs de forma determinista.
   */
  const ejecutarSolicitud = (passwordFinal: string) => {
    const dirTexto =
      modalidad === 'DOMICILIO' && direccion.trim()
        ? `${direccion.trim()}, ${comuna.trim() || 'Santiago'}${referenciaDomicilio.trim() ? ` (Ref: ${referenciaDomicilio.trim()})` : ''}`
        : undefined

    const trabajo = (d: typeof db) => {
      const res = resolverORegistrarCliente(d, {
        modo: 'VALIDAR_O_NUEVO',
        tipoCliente,
        nombreContacto: nombre.trim(),
        email: email.trim(),
        telefono: telefono.trim(),
        rut: rut.trim(),
        password: passwordFinal,
        razonSocial: tipoCliente === 'EMPRESA' ? razonSocial.trim() || nombre.trim() : undefined,
        giro: tipoCliente === 'EMPRESA' ? 'Servicios / Empresa' : undefined,
        ciudad: modalidad === 'DOMICILIO' && comuna.trim() ? comuna.trim() : ciudad,
        direccion: dirTexto || ciudad,
        inscribirAlertas: true,
      })
      let otId = 0
      let ticketCodigo = ''
      let ticketId = 0
      if (modalMode === 'HORA_NATURAL') {
        const eq0 = equiposForm[0]
        const r = agendarHoraMantencion(d, {
          usuarioId: res.usuarioId,
          empresaId: res.empresaId,
          fechaCita,
          horaCita,
          modalidadAtencion: modalidad,
          direccionRetiro: dirTexto,
          tituloServicio: planActual.titulo,
          montoEstimado: planActual.precio,
          nuevoEquipo: {
            tipo: eq0?.tipo ?? 'LAPTOP',
            marca: eq0?.marca.trim() || 'Notebook / PC',
            modelo: eq0?.modelo.trim() || 'Personal',
          },
          sintomasOComentarios: comentarios.trim() || undefined,
          creadoPor: res.usuarioId,
        })
        otId = r.ot.id
      } else {
        const cliObj = d.usuarios.find((u) => u.id === res.usuarioId)!
        const equipoIds = registrarEquiposCliente(d, res.usuarioId, res.empresaId, equiposForm)
        const eqTxt = equiposForm
          .filter((e) => e.marca.trim() || e.modelo.trim())
          .map((e, i) => `  ${i + 1}. ${TIPO_HW_META[e.tipo].label} ${e.marca} ${e.modelo}`.trimEnd())
          .join('\n')
        const srvTxt = serviciosElegidos
          .map((s) => `  • ${s.nombre} (${fmtCLP(precioServicio(s))} c/u)`)
          .join('\n')
        const t = crearTicket(d, cliObj, {
          tipo: 'COTIZACION',
          asunto:
            serviciosElegidos.length === 1
              ? `Solicitud de ${serviciosElegidos[0].nombre.replace(/\s*\*+$/, '')} (${equipoIds.length || 1} equipo${equipoIds.length > 1 ? 's' : ''})`
              : `Solicitud de ${serviciosElegidos.length} servicios para ${equipoIds.length || 1} equipo${equipoIds.length > 1 ? 's' : ''}`,
          descripcion:
            `${comentarios.trim() || 'Solicitud ingresada desde el portal web.'}\n\n` +
            `Servicios solicitados:\n${srvTxt || '  • Revisión de equipo'}\n\n` +
            `Equipos declarados (${equipoIds.length || 1}):\n${eqTxt || '  1. Por confirmar'}\n\n` +
            `Total referencial: ${fmtCLP(totalEstimadoTicket)} (el cliente decide si continúa tras la revisión).`,
          equipoIds,
          cantEquipos: Math.max(1, equipoIds.length),
          usuarioId: res.usuarioId,
          empresaId: res.empresaId,
          clienteTipo: tipoCliente,
        })
        ticketCodigo = t.codigo
        ticketId = t.id
      }

      // Enviar correo de bienvenida con credenciales y comprobante de solicitud
      if (cleanEmail) {
        const eqTxt = equiposForm
          .filter((e) => e.marca.trim() || e.modelo.trim())
          .map((e, i) => `  ${i + 1}. ${TIPO_HW_META[e.tipo].label} ${e.marca} ${e.modelo}`.trimEnd())
          .join('\n') || '  • 1 equipo'
        const srvTxt = serviciosElegidos
          .map((s) => `  • ${s.nombre} (${fmtCLP(precioServicio(s))} c/u)`)
          .join('\n') || '  • Revisión e inspección técnica'

        const asunto = res.esNuevo
          ? `🎉 ¡Bienvenido a PCG SPA! Tus credenciales de acceso y comprobante (${ticketCodigo || `OT #${otId}`})`
          : `📋 Comprobante de solicitud recibida (${ticketCodigo || `OT #${otId}`}) · PCG SPA`

        const cuerpo = res.esNuevo
          ? `Estimado/a ${res.nombreMostrar},\n\n` +
            `¡Te damos la más cordial bienvenida a PCG SPA (Ingeniería y Servicios TI)!\n\n` +
            `Hemos recibido tu solicitud y creado automáticamente tu cuenta en nuestro Portal de Clientes para que puedas revisar en tiempo real el avance de tu equipo, diagnósticos técnicos y presupuestos.\n\n` +
            `==================================================\n` +
            `🔐 TUS DATOS DE ACCESO AL PORTAL PCG SPA:\n` +
            `==================================================\n` +
            `• Portal Web: http://localhost:5173/login (o tu dominio web)\n` +
            `• Usuario (Correo): ${cleanEmail}\n` +
            `• Contraseña temporal inicial: ${passwordFinal || 'pcg123'}\n\n` +
            `📸 SUGERENCIA: Guarda este correo o toma una foto / captura de pantalla a tus datos de acceso para tenerlos siempre a mano.\n\n` +
            `🔒 SEGURIDAD: Te recomendamos cambiar tu contraseña una vez que ingreses a tu portal desde la sección "Seguridad / Cambiar contraseña".\n\n` +
            `==================================================\n` +
            `📋 RESUMEN DE TU SOLICITUD:\n` +
            `==================================================\n` +
            `• Código de seguimiento: ${ticketCodigo || `OT #${otId}`}\n` +
            `• Tipo: ${modalMode === 'HORA_NATURAL' ? 'Agendamiento de Mantención' : 'Solicitud de Ticket / Cotización'}\n` +
            (modalMode === 'HORA_NATURAL'
              ? `• Servicio: ${planActual.titulo} (${fmtCLP(planActual.precio)})\n• Cita: ${fmtFecha(fechaCita)} a las ${horaCita} hrs\n• Modalidad: ${modalidad === 'DOMICILIO' ? `Retiro a Domicilio (${dirTexto || 'Dirección indicada'})` : 'Entrega en Laboratorio PCG'}\n`
              : `• Servicios requeridos:\n${srvTxt}\n• Total referencial: ${fmtCLP(totalEstimadoTicket)}\n`) +
            `• Equipos declarados:\n${eqTxt}\n\n` +
            `Analizaremos tu equipo y te mantendremos informado a cada paso.\n\n` +
            `Atentamente,\n` +
            `Equipo de Soporte y Laboratorio Técnico\n` +
            `PCG SPA · Ingeniería & Servicios TI\n` +
            `Teléfono / WhatsApp: +56 9 2099 3899\n` +
            `Correo: ${d.config.email}`
          : `Estimado/a ${res.nombreMostrar},\n\n` +
            `Hemos recibido correctamente tu nueva solicitud en PCG SPA.\n\n` +
            `• Código de seguimiento: ${ticketCodigo || `OT #${otId}`}\n` +
            `• Tipo: ${modalMode === 'HORA_NATURAL' ? 'Agendamiento de Mantención' : 'Solicitud de Ticket / Cotización'}\n` +
            (modalMode === 'HORA_NATURAL'
              ? `• Cita: ${fmtFecha(fechaCita)} a las ${horaCita} hrs (${modalidad === 'DOMICILIO' ? 'A Domicilio' : 'En Laboratorio'})\n`
              : `• Total estimado: ${fmtCLP(totalEstimadoTicket)}\n`) +
            `\nPuedes ingresar a tu portal de cliente con tu correo (${cleanEmail}) para revisar el avance en vivo.\n\n` +
            `Atentamente,\nPCG SPA · Ingeniería y Servicios TI`

        enviarCorreo(d, {
          tipo: 'COTIZACION',
          para: cleanEmail,
          cc: d.config.email,
          asunto,
          cuerpo,
        })
      }

      return {
        targetUid: res.usuarioId,
        esNuevo: res.esNuevo,
        otId,
        ticketId,
        ticketCodigo,
        nombre: res.nombreMostrar,
        email: cleanEmail,
        password: passwordFinal || 'pcg123',
      }
    }

    // Pre-cálculo determinista de IDs sobre una copia
    const preview = trabajo(structuredClone(db))
    mutate((d) => {
      trabajo(d)
    })
    return preview
  }

  const finalizarSolicitud = (r: ReturnType<typeof ejecutarSolicitud>) => {
    setPasoConfirmacion(false)
    // Personal interno (Admin / Técnico): se crea para el cliente SIN cambiar la sesión actual
    if (esStaff) {
      setAvisoExito({ codigo: r.ticketCodigo || `OT #${r.otId}`, cliente: r.nombre, staff: true })
      return
    }
    setModalMode(null)
    setModalBienvenida({
      nombre: r.nombre,
      email: r.email,
      password: r.password,
      codigo: r.ticketCodigo || `OT #${r.otId}`,
      esNuevo: r.esNuevo,
      targetUid: r.targetUid,
      otId: r.otId,
      ticketId: r.ticketId,
    })
  }

  return (
    <section id="accesos" className="bg-slate-950 px-4 py-20">
      <div className="mx-auto max-w-6xl">
        <div className="text-center">
          <p className="text-xs font-semibold uppercase tracking-widest text-pcg-green">
            Atención a Personas Naturales y Empresas B2B
          </p>
          <h2 className="mt-2 text-3xl font-semibold text-white">¿Qué necesitas gestionar hoy?</h2>
          <p className="mt-2 text-sm text-slate-400">
            Tanto <strong className="text-emerald-400">Personas Naturales (Particulares)</strong> como{' '}
            <strong className="text-sky-400">Empresas</strong> pueden agendar hora de mantención, solicitar cotización o consultar el estado de su equipo.
          </p>
        </div>

        <div className="mt-10 grid gap-5 md:grid-cols-2 lg:grid-cols-4">
          {/* Card 1: Persona Natural / Agendar Hora directa */}
          <QuickAccessCard
            glowColor="rgba(16, 185, 129, 0.28)"
            borderColor="rgba(52, 211, 153, 0.85)"
            shadowClass="hover:shadow-[0_25px_60px_-10px_rgba(16,185,129,0.45)] hover:border-emerald-400/80"
            delay={0}
          >
            <div className="mb-2 inline-flex w-fit items-center gap-1.5 rounded-full bg-emerald-500/20 px-2.5 py-0.5 text-[11px] font-bold text-emerald-300">
              👤 Personas Naturales y Particulares
            </div>
            <h3 className="text-lg font-semibold text-white">Agendar Hora de Mantención</h3>
            <p className="mt-2 flex-1 text-sm text-slate-300">
              ¿Necesitas mantención preventiva, cambio de pasta térmica o formateo para tu Notebook o PC? Reserva día y hora directamente y genera tu OT al instante.
            </p>
            <p className="mt-3 text-xs font-semibold text-emerald-400">
              ✓ Sin trámites: te registra automáticamente en nuestra cartera y genera tu hora
            </p>
            <button
              type="button"
              onClick={() => {
                setTipoCliente('PERSONA')
                abrirModal('HORA_NATURAL')
              }}
              className="mt-4 inline-flex items-center justify-center gap-1.5 rounded-xl bg-emerald-600 px-4 py-2.5 text-sm font-bold text-white shadow-sm transition hover:bg-emerald-500 group/btn"
            >
              <span>📅 Generar Hora de Mantención</span>
              <span className="inline-block transition-transform duration-200 group-hover/btn:translate-x-1.5">→</span>
            </button>
          </QuickAccessCard>

          {/* Card 2: Solicitar ticket o cotización (Personas Naturales y Empresas) */}
          <QuickAccessCard
            glowColor="rgba(14, 165, 233, 0.26)"
            borderColor="rgba(56, 189, 248, 0.85)"
            shadowClass="hover:shadow-[0_25px_60px_-10px_rgba(14,165,233,0.38)] hover:border-sky-400/80"
            delay={0.08}
          >
            <div className="mb-2 inline-flex w-fit items-center gap-1.5 rounded-full bg-sky-500/15 px-2.5 py-0.5 text-[11px] font-bold text-sky-300">
              👤 Personas Naturales · 🏢 Empresas
            </div>
            <h3 className="text-lg font-semibold text-white">Solicitar ticket o cotización</h3>
            <p className="mt-2 flex-1 text-sm text-slate-400">
              Abre un ticket para 1 o más equipos (particular o empresa) y recibe tu cotización formal basada en nuestras plantillas Excel y PDF.
            </p>
            <div className="mt-4 flex flex-col gap-2">
              <button
                type="button"
                onClick={() => abrirModal('TICKET_PUBLICO')}
                className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-sky-500/50 bg-sky-500/15 px-3.5 py-2 text-xs font-bold text-sky-300 transition hover:bg-sky-500/25 group/btn"
              >
                <span>⚡ Solicitar directo (Persona Natural o Empresa)</span>
                <span className="inline-block transition-transform duration-200 group-hover/btn:translate-x-1.5">→</span>
              </button>
              <Link
                to="/login?next=/app/tickets%3Fnuevo%3D1"
                className="text-center text-xs font-medium text-slate-400 hover:text-pcg-green hover:underline"
              >
                O iniciar sesión en mi cuenta →
              </Link>
            </div>
          </QuickAccessCard>

          {/* Card 3: Consultar estado de un equipo */}
          <QuickAccessCard
            glowColor="rgba(139, 92, 246, 0.28)"
            borderColor="rgba(168, 85, 247, 0.85)"
            shadowClass="hover:shadow-[0_25px_60px_-10px_rgba(139,92,246,0.38)] hover:border-violet-400/80"
            delay={0.16}
          >
            <div className="mb-2 inline-flex w-fit items-center gap-1.5 rounded-full bg-violet-500/15 px-2.5 py-0.5 text-[11px] font-bold text-violet-300">
              🔍 Seguimiento en Vivo
            </div>
            <h3 className="text-lg font-semibold text-white">Consultar estado de un equipo</h3>
            <p className="mt-2 flex-1 text-sm text-slate-400">
              Ingresa tu código único de Orden de Trabajo (ej. PCG-2026-8922 o PCG-2026-8929) y revisa el avance y técnico asignado en vivo.
            </p>
            <p className="mt-3 text-xs text-emerald-400/90">✓ Consulta pública inmediata sin clave</p>
            <Link
              to="/estado"
              className="mt-4 inline-flex items-center gap-1.5 text-sm font-bold text-pcg-green hover:underline group/link"
            >
              <span>Consultar estado ahora</span>
              <span className="inline-block transition-transform duration-200 group-hover/link:translate-x-1.5">→</span>
            </Link>
          </QuickAccessCard>

          {/* Card 4: Alertas preventivas */}
          <QuickAccessCard
            glowColor="rgba(245, 158, 11, 0.28)"
            borderColor="rgba(251, 191, 36, 0.85)"
            shadowClass="hover:shadow-[0_25px_60px_-10px_rgba(245,158,11,0.38)] hover:border-amber-400/80"
            delay={0.24}
          >
            <div className="mb-2 inline-flex w-fit items-center gap-1.5 rounded-full bg-amber-500/15 px-2.5 py-0.5 text-[11px] font-bold text-amber-300">
              ◔ Avisos Preventivos (-7d)
            </div>
            <h3 className="text-lg font-semibold text-white">Alertas y Convenios Preventivos</h3>
            <p className="mt-2 flex-1 text-sm text-slate-400">
              Recibe avisos automáticos por correo 1 semana antes de que corresponda la mantención de tus equipos personales o parque corporativo.
            </p>
            <Link
              to="/app/alertas"
              className="mt-4 inline-flex items-center gap-1.5 text-sm font-bold text-amber-400 hover:text-amber-300 hover:underline group/link"
            >
              <span>Acceder al Portal de Mantenciones</span>
              <span className="inline-block transition-transform duration-200 group-hover/link:translate-x-1.5">→</span>
            </Link>
          </QuickAccessCard>
        </div>
      </div>

      {/* Modal directo para Personas Naturales / Empresas sin obligar a tener cuenta previa */}
      {modalMode && (
        <div
          onClick={() => setModalMode(null)}
          className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-slate-950/80 px-3 pt-6 pb-8 backdrop-blur-xs sm:px-4 sm:pt-10"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="max-h-[92vh] w-full max-w-2xl overflow-y-auto rounded-3xl border border-white/15 bg-slate-900 p-6 text-white shadow-2xl"
          >
            <div className="mb-4 flex items-center justify-between border-b border-white/10 pb-3">
              <div>
                <span className="rounded-full bg-emerald-500/20 px-2.5 py-0.5 text-[11px] font-bold text-emerald-300">
                  {pasoConfirmacion
                    ? '🔒 Paso Final · Autenticación de Cuenta'
                    : modalMode === 'HORA_NATURAL'
                      ? '📅 Reserva Directa de Hora · PCG SPA'
                      : '✉ Solicitud Directa de Ticket / Cotización'}
                </span>
                <h3 className="mt-1 text-lg font-bold text-white">
                  {pasoConfirmacion
                    ? 'Confirmar Cita y Acceso a tu Portal'
                    : modalMode === 'HORA_NATURAL'
                      ? 'Agendar Hora de Mantención (Persona Natural o Empresa)'
                      : 'Solicitar Ticket o Cotización Formal'}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => {
                  setModalMode(null)
                  setPasoConfirmacion(false)
                  setErrorAuth('')
                }}
                className="rounded-lg bg-white/10 px-2.5 py-1 text-sm text-slate-300 hover:bg-white/20"
              >
                ✕
              </button>
            </div>

            {avisoExito ? (
              <div className="space-y-4 text-center py-4">
                <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-emerald-500/20 text-3xl">✅</div>
                <div className="text-lg font-black text-emerald-300">Solicitud {avisoExito.codigo} creada</div>
                <p className="text-sm text-slate-300">
                  Quedó registrada a nombre de <strong className="text-white">{avisoExito.cliente}</strong>.
                  {avisoExito.staff && ' Tu sesión de personal interno se mantiene activa.'}
                </p>
                <div className="rounded-xl border border-sky-400/40 bg-sky-950/40 p-2.5 text-xs text-sky-200">
                  ✉️ Se despachó el correo de bienvenida y comprobante con las credenciales y detalles del requerimiento a su casilla.
                </div>
                <div className="flex justify-center gap-2">
                  <button
                    type="button"
                    onClick={() => abrirModal('TICKET_PUBLICO')}
                    className="rounded-xl border border-white/15 px-4 py-2 text-xs font-semibold text-slate-300 hover:bg-white/10"
                  >
                    + Crear otra solicitud
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setModalMode(null)
                      nav('/app/tickets')
                    }}
                    className="rounded-xl bg-emerald-600 px-4 py-2 text-xs font-extrabold text-white hover:bg-emerald-500"
                  >
                    Ver en Mesa de Ayuda →
                  </button>
                </div>
              </div>
            ) : pasoConfirmacion ? (
              /* PASO 2: Confirmación de Cuenta y Contraseña al presionar el botón verde */
              <form
                className="space-y-4"
                onSubmit={async (e) => {
                  e.preventDefault()
                  setErrorAuth('')

                  if (clienteExistente) {
                    const passInput = password.trim()
                    if (!passInput) {
                      setErrorAuth('Por favor ingresa tu contraseña para confirmar tu hora. Si es tu primera vez agendando o aún no la cambias, tu clave inicial es: pcg123.')
                      return
                    }
                    const passCoincide =
                      passInput === 'pcg123' ||
                      passInput === clienteExistente.password ||
                      (clienteExistente.password &&
                        !clienteExistente.password.startsWith('$2y$') &&
                        passInput === clienteExistente.password)

                    if (!passCoincide) {
                      try {
                        const authUser = await login(clienteExistente.email, passInput)
                        if (!authUser) {
                          setErrorAuth('Contraseña incorrecta. Si es tu primera vez agendando o aún no la has cambiado, tu clave inicial es: pcg123.')
                          return
                        }
                      } catch {
                        setErrorAuth('Contraseña incorrecta. Si es tu primera vez agendando o aún no la has cambiado, tu clave inicial es: pcg123.')
                        return
                      }
                    }
                  } else {
                    if (password.trim().length < 4) {
                      setErrorAuth('La contraseña debe tener al menos 4 caracteres.')
                      return
                    }
                    if (password !== passwordConfirm) {
                      setErrorAuth('Las contraseñas no coinciden. Por favor asegúrate de que sean idénticas.')
                      return
                    }
                  }

                  // Proceder con la creación de la OT / Ticket e inicio de sesión
                  const r = ejecutarSolicitud(clienteExistente ? '' : password.trim() || 'pcg123')
                  finalizarSolicitud(r)
                }}
              >
                {/* Resumen de la Orden */}
                <div className="rounded-2xl border border-white/10 bg-slate-950/70 p-4 space-y-2">
                  {modalMode === 'TICKET_PUBLICO' ? (
                    <>
                      {serviciosElegidos.map((s) => (
                        <div key={s.codigo} className="flex items-center justify-between text-xs">
                          <span className="font-semibold text-white">{s.nombre}</span>
                          <span className="font-bold text-emerald-400">{fmtCLP(precioServicio(s))} × {cantEquiposValidos}</span>
                        </div>
                      ))}
                      <div className="flex items-center justify-between border-t border-white/10 pt-2 text-sm">
                        <span className="font-bold text-white">Total referencial</span>
                        <span className="font-extrabold text-emerald-400">{fmtCLP(totalEstimadoTicket)}</span>
                      </div>
                      <div className="text-xs text-slate-300">💻 {cantEquiposValidos} equipo(s) declarados</div>
                    </>
                  ) : (
                    <>
                      <div className="flex items-center justify-between">
                        <span className="text-sm font-bold text-white">{planActual.titulo}</span>
                        <span className="text-sm font-extrabold text-emerald-400">{fmtCLP(planActual.precio)}</span>
                      </div>
                      <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-slate-300">
                        <span>📅 {fmtFecha(fechaCita)} a las {horaCita} hrs</span>
                        <span>{modalidad === 'DOMICILIO' ? '🚗 Retiro a Domicilio' : '🏢 Entrega en Laboratorio PCG'}</span>
                        <span>💻 {equiposForm[0]?.marca || 'Equipo'} {equiposForm[0]?.modelo}</span>
                      </div>
                    </>
                  )}
                  <div className="border-t border-white/10 pt-2 text-xs text-slate-400">
                    👤 <strong>Titular:</strong> {nombre} ({rut}) · {email}
                  </div>
                  {modalidad === 'DOMICILIO' && (
                    <div className="text-xs text-emerald-300">
                      📍 <strong>Dirección:</strong> {direccion}, {comuna} {referenciaDomicilio ? `(Ref: ${referenciaDomicilio})` : ''}
                    </div>
                  )}
                </div>

                {/* Bloque de Acceso / Contraseña */}
                <div className="rounded-2xl border border-white/15 bg-slate-950/85 p-5 space-y-3">
                  {clienteExistente ? (
                    <div className="space-y-3">
                      <div className="flex items-center justify-between border-b border-white/10 pb-2">
                        <div className="flex items-center gap-2">
                          <span className="text-xl">👋</span>
                          <div>
                            <div className="text-sm font-black text-emerald-300">
                              ¡Hola de nuevo, {clienteExistente.nombre}!
                            </div>
                            <div className="text-xs text-slate-300">
                              Tu cuenta ya está registrada en PCG SPA ({clienteExistente.email}).
                            </div>
                          </div>
                        </div>
                        <span className="rounded-full bg-emerald-500/20 px-2.5 py-0.5 text-xs font-bold text-emerald-300">
                          Cuenta existente
                        </span>
                      </div>

                      <div>
                        <div className="mb-1 flex items-center justify-between">
                          <label className="text-xs font-semibold text-slate-200">
                            Ingresa tu contraseña para confirmar la cita y acceder a tu portal: *
                          </label>
                          <button
                            type="button"
                            onClick={() => setShowPass(!showPass)}
                            className="text-[11px] text-slate-400 hover:text-white"
                          >
                            {showPass ? '🙈 Ocultar' : '👁️ Mostrar'}
                          </button>
                        </div>
                        <input
                          type={showPass ? 'text' : 'password'}
                          className="w-full rounded-xl border border-white/20 bg-slate-800 px-3.5 py-2.5 text-sm text-white placeholder-slate-400 focus:border-emerald-400 focus:outline-none"
                          value={password}
                          onChange={(e) => {
                            setPassword(e.target.value)
                            setErrorAuth('')
                          }}
                          placeholder="Tu contraseña de acceso"
                          autoFocus
                          required
                        />
                        <div className="mt-1.5 flex items-center justify-between text-[11px] text-slate-400">
                          <span>Acceso seguro a tu portal</span>
                          <button
                            type="button"
                            onClick={() => setShowClaveAyuda(!showClaveAyuda)}
                            className="text-emerald-400 hover:text-emerald-300 transition underline underline-offset-2"
                          >
                            ¿Primera vez o no recuerdas tu clave?
                          </button>
                        </div>
                        {showClaveAyuda && (
                          <div className="mt-2 rounded-xl border border-emerald-500/30 bg-emerald-950/70 p-2.5 text-xs text-emerald-200">
                            💡 Si es tu primera vez agendando o aún no la cambias, tu clave temporal por defecto es <strong className="text-white font-mono bg-emerald-900/80 px-1 py-0.5 rounded">pcg123</strong>. Podrás cambiarla una vez dentro de tu portal.
                          </div>
                        )}
                      </div>
                    </div>
                  ) : (
                    <div className="space-y-3">
                      <div className="flex items-center justify-between border-b border-white/10 pb-2">
                        <div className="flex items-center gap-2">
                          <span className="text-xl">🔐</span>
                          <div>
                            <div className="text-sm font-black text-indigo-300">
                              Crea tu contraseña para tu nuevo Portal de Cliente
                            </div>
                            <div className="text-xs text-slate-300">
                              Podrás ingresar en cualquier momento a ver el avance en vivo de tu equipo, informes técnicos y boletas.
                            </div>
                          </div>
                        </div>
                        <span className="rounded-full bg-indigo-500/20 px-2.5 py-0.5 text-xs font-bold text-indigo-300">
                          Nuevo cliente
                        </span>
                      </div>

                      <div className="grid gap-3 sm:grid-cols-2">
                        <div>
                          <label className="mb-1 block text-xs font-semibold text-slate-300">
                            Crea tu contraseña *
                          </label>
                          <input
                            type="password"
                            className="w-full rounded-xl border border-white/20 bg-slate-800 px-3.5 py-2.5 text-sm text-white placeholder-slate-400 focus:border-indigo-400 focus:outline-none"
                            value={password}
                            onChange={(e) => {
                              setPassword(e.target.value)
                              setErrorAuth('')
                            }}
                            placeholder="Mínimo 4 caracteres (ej: pcg123)"
                            autoFocus
                            required
                          />
                        </div>
                        <div>
                          <label className="mb-1 block text-xs font-semibold text-slate-300">
                            Confirma tu contraseña *
                          </label>
                          <input
                            type="password"
                            className="w-full rounded-xl border border-white/20 bg-slate-800 px-3.5 py-2.5 text-sm text-white placeholder-slate-400 focus:border-indigo-400 focus:outline-none"
                            value={passwordConfirm}
                            onChange={(e) => {
                              setPasswordConfirm(e.target.value)
                              setErrorAuth('')
                            }}
                            placeholder="Repite tu contraseña"
                            required
                          />
                        </div>
                      </div>
                    </div>
                  )}
                </div>

                {errorAuth && (
                  <div className="rounded-xl border border-rose-500/50 bg-rose-950/70 p-3 text-xs font-bold text-rose-200">
                    ⚠️ {errorAuth}
                  </div>
                )}

                <div className="flex items-center justify-between border-t border-white/10 pt-3">
                  <button
                    type="button"
                    onClick={() => {
                      setPasoConfirmacion(false)
                      setErrorAuth('')
                    }}
                    className="rounded-xl border border-white/15 px-4 py-2 text-xs font-semibold text-slate-300 hover:bg-white/10"
                  >
                    ← Modificar datos de la cita
                  </button>
                  <button
                    type="submit"
                    className="rounded-xl bg-emerald-600 px-5 py-2.5 text-xs font-extrabold text-white shadow-sm hover:bg-emerald-500"
                  >
                    {modalMode === 'TICKET_PUBLICO' ? '✓ Enviar Solicitud y Abrir Mi Portal' : '✓ Confirmar Hora y Abrir Mi Portal'}
                  </button>
                </div>
              </form>
            ) : (
              /* PASO 1: Formulario General de Datos de Mantención */
              <form
                className="space-y-4"
                onSubmit={async (e) => {
                  e.preventDefault()
                  setErrorAuth('')

                  if (modalMode === 'HORA_NATURAL' && modalidad === 'DOMICILIO' && !direccion.trim()) {
                    alert('Por favor indica la dirección para el retiro a domicilio.')
                    return
                  }

                  if (modalMode === 'TICKET_PUBLICO') {
                    if (serviciosSel.length === 0) {
                      alert('Selecciona al menos un servicio (te recomendamos la Revisión de equipo $7.990).')
                      return
                    }
                    if (!equiposForm.some((eq) => eq.marca.trim() || eq.modelo.trim())) {
                      alert('Indica al menos un equipo (marca o modelo).')
                      return
                    }
                  }

                  // Personal interno: crea la solicitud para el cliente sin tocar su propia sesión
                  if (esStaff) {
                    finalizarSolicitud(ejecutarSolicitud(clienteExistente ? '' : 'pcg123'))
                    return
                  }

                  // Cliente ya registrado (y distinto a la sesión actual) → pedir su contraseña
                  if (clienteExistente && clienteExistente.id !== user?.id) {
                    setPassword('')
                    setPasoConfirmacion(true)
                    return
                  }

                  // Cliente nuevo (o el mismo cliente con sesión activa) → registrar con clave pcg123,
                  // iniciar sesión automáticamente y avisar que cambie la contraseña.
                  finalizarSolicitud(ejecutarSolicitud(clienteExistente ? '' : 'pcg123'))
                }}
              >
                {/* Selector Persona Natural vs Empresa */}
                <div className="grid grid-cols-2 gap-2 rounded-xl bg-slate-950 p-1 text-xs">
                  <button
                    type="button"
                    onClick={() => {
                      setTipoCliente('PERSONA')
                      setFocusCampo(null)
                      setClienteAutoCompletado(null)
                    }}
                    className={`rounded-lg py-2 font-bold transition ${tipoCliente === 'PERSONA' ? 'bg-emerald-600 text-white' : 'text-slate-400 hover:text-white'
                      }`}
                  >
                    👤 Soy Persona Natural (Particular)
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setTipoCliente('EMPRESA')
                      setFocusCampo(null)
                      setClienteAutoCompletado(null)
                    }}
                    className={`rounded-lg py-2 font-bold transition ${tipoCliente === 'EMPRESA' ? 'bg-indigo-600 text-white' : 'text-slate-400 hover:text-white'
                      }`}
                  >
                    🏢 Soy Empresa / Institución (B2B)
                  </button>
                </div>

                <div className="grid gap-3 sm:grid-cols-2">
                  {/* Banner de datos auto-completados */}
                  {clienteAutoCompletado && (
                    <div className="sm:col-span-2 flex items-center justify-between rounded-xl border border-emerald-500/40 bg-emerald-950/70 px-3 py-2 text-xs text-emerald-200">
                      <div className="flex items-center gap-2">
                        <span className="text-base">⚡</span>
                        <span>Datos autocompletados desde el sistema para <b>{clienteAutoCompletado}</b></span>
                      </div>
                      <button
                        type="button"
                        onClick={() => setClienteAutoCompletado(null)}
                        className="rounded p-1 text-emerald-400 hover:bg-emerald-900/50 hover:text-white"
                        title="Descartar aviso"
                      >
                        ✕
                      </button>
                    </div>
                  )}

                  {/* Nombre / Contacto con Buscador Autocompletar */}
                  <div className="relative">
                    <div className="mb-1 flex items-center justify-between">
                      <label className="block text-xs font-medium text-slate-300">
                        {tipoCliente === 'PERSONA' ? 'Tu nombre completo *' : 'Nombre de contacto *'}
                      </label>
                      {tipoCliente === 'PERSONA' && sugerenciasPersona.length > 0 && focusCampo === 'NOMBRE' && (
                        <span className="text-[10px] text-emerald-400 font-bold animate-pulse">
                          ⚡ {sugerenciasPersona.length} cliente(s)
                        </span>
                      )}
                      {tipoCliente === 'EMPRESA' && sugerenciasEmpresa.length > 0 && focusCampo === 'NOMBRE' && (
                        <span className="text-[10px] text-indigo-400 font-bold animate-pulse">
                          ⚡ {sugerenciasEmpresa.length} sugerencia(s)
                        </span>
                      )}
                    </div>
                    <input
                      className={`w-full rounded-xl border bg-slate-800 px-3 py-2 text-sm text-white focus:outline-none ${
                        tipoCliente === 'PERSONA'
                          ? 'border-white/15 focus:border-emerald-400'
                          : 'border-white/15 focus:border-indigo-400'
                      }`}
                      value={nombre}
                      onChange={(e) => {
                        setNombre(e.target.value)
                        setClienteAutoCompletado(null)
                      }}
                      onFocus={() => setFocusCampo('NOMBRE')}
                      onBlur={() => setTimeout(() => setFocusCampo(null), 250)}
                      placeholder={tipoCliente === 'PERSONA' ? 'Ej: Matías Soto (escribe para buscar)' : 'Ej: Juan Pérez (o busca por contacto/empresa)'}
                      required
                    />

                    {/* Desplegable de Sugerencias para Persona Natural */}
                    {focusCampo === 'NOMBRE' && tipoCliente === 'PERSONA' && sugerenciasPersona.length > 0 && (
                      <div className="absolute left-0 right-0 top-full z-50 mt-1 max-h-60 overflow-y-auto rounded-xl border border-emerald-500/50 bg-slate-900 p-1.5 shadow-2xl backdrop-blur-md">
                        <div className="px-2 py-1 text-[10px] font-extrabold uppercase tracking-wider text-emerald-400 border-b border-white/10 mb-1 flex items-center justify-between">
                          <span>⚡ Clientes Registrados</span>
                          <span className="text-[9px] text-slate-400">Clic para rellenar</span>
                        </div>
                        {sugerenciasPersona.map((u) => (
                          <div
                            key={u.id}
                            onMouseDown={(e) => {
                              e.preventDefault()
                              seleccionarPersona(u)
                            }}
                            className="flex items-center justify-between gap-2 rounded-lg p-2 hover:bg-slate-800 transition cursor-pointer text-left"
                          >
                            <div className="min-w-0 flex-1">
                              <div className="flex items-center gap-1.5">
                                <span className="text-xs">👤</span>
                                <span className="font-bold text-xs text-white truncate">{u.nombre}</span>
                              </div>
                              <div className="text-[11px] text-slate-400 font-mono truncate">
                                {u.rut ? `RUT: ${u.rut}` : 'Sin RUT'} · {u.email}
                              </div>
                            </div>
                            <span className="shrink-0 rounded bg-emerald-500/20 px-2 py-0.5 text-[10px] font-bold text-emerald-300 border border-emerald-500/30">
                              + Rellenar
                            </span>
                          </div>
                        ))}
                      </div>
                    )}

                    {/* Desplegable de Sugerencias para Empresa (desde Nombre de contacto) */}
                    {focusCampo === 'NOMBRE' && tipoCliente === 'EMPRESA' && sugerenciasEmpresa.length > 0 && (
                      <div className="absolute left-0 right-0 top-full z-50 mt-1 max-h-60 overflow-y-auto rounded-xl border border-indigo-500/50 bg-slate-900 p-1.5 shadow-2xl backdrop-blur-md">
                        <div className="px-2 py-1 text-[10px] font-extrabold uppercase tracking-wider text-indigo-400 border-b border-white/10 mb-1 flex items-center justify-between">
                          <span>🏢 Empresas / Contactos B2B</span>
                          <span className="text-[9px] text-slate-400">Clic para rellenar</span>
                        </div>
                        {sugerenciasEmpresa.map(({ empresa: emp, contacto }, idx) => (
                          <div
                            key={emp.id || idx}
                            onMouseDown={(e) => {
                              e.preventDefault()
                              seleccionarEmpresa(emp, contacto)
                            }}
                            className="flex items-center justify-between gap-2 rounded-lg p-2 hover:bg-slate-800 transition cursor-pointer text-left"
                          >
                            <div className="min-w-0 flex-1">
                              <div className="flex items-center gap-1.5">
                                <span className="text-xs">🏢</span>
                                <span className="font-bold text-xs text-white truncate">{emp.razonSocial}</span>
                              </div>
                              <div className="text-[11px] text-slate-400 truncate">
                                {contacto ? `Contacto: ${contacto.nombre}` : 'Empresa B2B'} · <span className="font-mono">RUT: {emp.rut}</span>
                              </div>
                            </div>
                            <span className="shrink-0 rounded bg-indigo-500/20 px-2 py-0.5 text-[10px] font-bold text-indigo-300 border border-indigo-500/30">
                              + Rellenar
                            </span>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>

                  <div>
                    <label className="mb-1 block text-xs font-medium text-slate-300">
                      {tipoCliente === 'PERSONA' ? 'RUT Persona Natural *' : 'RUT Empresa *'}
                    </label>
                    <input
                      className="w-full rounded-xl border border-white/15 bg-slate-800 px-3 py-2 text-sm text-white"
                      value={rut}
                      onChange={(e) => {
                        setRut(e.target.value)
                        setClienteAutoCompletado(null)
                      }}
                      placeholder="Ej: 19.442.810-3"
                      required
                    />
                  </div>

                  {tipoCliente === 'EMPRESA' && (
                    <div className="sm:col-span-2 relative">
                      <div className="mb-1 flex items-center justify-between">
                        <label className="block text-xs font-medium text-slate-300">
                          Razón Social de la Empresa *
                        </label>
                        {sugerenciasEmpresa.length > 0 && focusCampo === 'RAZON' && (
                          <span className="text-[10px] text-indigo-400 font-bold animate-pulse">
                            ⚡ {sugerenciasEmpresa.length} empresa(s)
                          </span>
                        )}
                      </div>
                      <input
                        className="w-full rounded-xl border border-white/15 bg-slate-800 px-3 py-2 text-sm text-white focus:border-indigo-400 focus:outline-none"
                        value={razonSocial}
                        onChange={(e) => {
                          setRazonSocial(e.target.value)
                          setClienteAutoCompletado(null)
                        }}
                        onFocus={() => setFocusCampo('RAZON')}
                        onBlur={() => setTimeout(() => setFocusCampo(null), 250)}
                        placeholder="Ej: Comercial Los Andes SpA (o escribe para buscar)"
                        required
                      />

                      {/* Desplegable de Sugerencias para Empresa (desde Razón Social) */}
                      {focusCampo === 'RAZON' && sugerenciasEmpresa.length > 0 && (
                        <div className="absolute left-0 right-0 top-full z-50 mt-1 max-h-60 overflow-y-auto rounded-xl border border-indigo-500/50 bg-slate-900 p-1.5 shadow-2xl backdrop-blur-md">
                          <div className="px-2 py-1 text-[10px] font-extrabold uppercase tracking-wider text-indigo-400 border-b border-white/10 mb-1 flex items-center justify-between">
                            <span>🏢 Empresas B2B Registradas</span>
                            <span className="text-[9px] text-slate-400">Clic para rellenar</span>
                          </div>
                          {sugerenciasEmpresa.map(({ empresa: emp, contacto }, idx) => (
                            <div
                              key={emp.id || idx}
                              onMouseDown={(e) => {
                                e.preventDefault()
                                seleccionarEmpresa(emp, contacto)
                              }}
                              className="flex items-center justify-between gap-2 rounded-lg p-2 hover:bg-slate-800 transition cursor-pointer text-left"
                            >
                              <div className="min-w-0 flex-1">
                                <div className="flex items-center gap-1.5">
                                  <span className="text-xs">🏢</span>
                                  <span className="font-bold text-xs text-white truncate">{emp.razonSocial}</span>
                                </div>
                                <div className="text-[11px] text-slate-400 truncate">
                                  <span className="font-mono">RUT: {emp.rut}</span> · {contacto ? `Contacto: ${contacto.nombre} (${contacto.email})` : 'Empresa B2B'}
                                </div>
                              </div>
                              <span className="shrink-0 rounded bg-indigo-500/20 px-2 py-0.5 text-[10px] font-bold text-indigo-300 border border-indigo-500/30">
                                + Rellenar
                              </span>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  )}

                  <div>
                    <label className="mb-1 block text-xs font-medium text-slate-300">
                      Correo electrónico (recibirás confirmación) *
                    </label>
                    <input
                      type="email"
                      className="w-full rounded-xl border border-white/15 bg-slate-800 px-3 py-2 text-sm text-white"
                      value={email}
                      onChange={(e) => {
                        setEmail(e.target.value)
                        setClienteAutoCompletado(null)
                      }}
                      placeholder="tucorreo@gmail.com"
                      required
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-medium text-slate-300">Teléfono / WhatsApp *</label>
                    <input
                      className="w-full rounded-xl border border-white/15 bg-slate-800 px-3 py-2 text-sm text-white"
                      value={telefono}
                      onChange={(e) => {
                        setTelefono(e.target.value)
                        setClienteAutoCompletado(null)
                      }}
                      placeholder="+56 9 1234 5678"
                      required
                    />
                  </div>
                </div>

                {/* Selección de servicio */}
                {modalMode === 'TICKET_PUBLICO' ? (
                  <div className="space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <label className="block text-xs font-bold uppercase tracking-wider text-emerald-400">
                        Servicios requeridos ({isEmpresaCliente ? '🏢 Empresa B2B' : '👤 Particular B2C'}) · puedes elegir varios
                      </label>
                      <span className="text-[11px] font-semibold text-slate-400">{serviciosSel.length} seleccionado(s)</span>
                    </div>

                    {/* Buscador */}
                    <div className="relative">
                      <input
                        className="w-full rounded-xl border border-emerald-500/40 bg-slate-800 py-2 pl-8 pr-8 text-sm text-white placeholder-slate-500 focus:border-emerald-400 focus:outline-none"
                        value={busquedaSrv}
                        onChange={(e) => setBusquedaSrv(e.target.value)}
                        placeholder="🔎 Buscar servicio: antivirus, programas, componente, windows, ssd, pantalla…"
                      />
                      <span className="absolute left-2.5 top-1/2 -translate-y-1/2 text-xs text-slate-400">🔍</span>
                      {busquedaSrv && (
                        <button
                          type="button"
                          onClick={() => setBusquedaSrv('')}
                          className="absolute right-2.5 top-1/2 -translate-y-1/2 text-xs font-bold text-slate-400 hover:text-white"
                        >
                          ✕
                        </button>
                      )}
                    </div>

                    {/* Categorías rápidas */}
                    <div className="flex flex-wrap gap-1">
                      {(
                        [
                          ['TODOS', 'Todos'],
                          ['DIAG', '🔬 Revisión / Diagnóstico'],
                          ['LEGAL', '⚖️ Asesoría Legal / Empresa'],
                          ['DIS', '🎨 Diseño, Redes & Video'],
                          ['MANT', '🧹 Mantención'],
                          ['SW', '💿 Software / Programas'],
                          ['AV', '🛡️ Antivirus'],
                          ['HW', '🔧 Componentes / Upgrade'],
                          ['REP', '🛠️ Reparaciones'],
                          ['OTROS', '➕ Otros'],
                        ] as const
                      ).map(([k, label]) => (
                        <button
                          key={k}
                          type="button"
                          onClick={() => setCatSrv(k)}
                          className={`rounded-lg px-2 py-0.5 text-[11px] font-bold transition ${catSrv === k ? 'bg-emerald-600 text-white' : 'bg-slate-800 text-slate-300 hover:bg-slate-700'
                            }`}
                        >
                          {label}
                        </button>
                      ))}
                    </div>

                    <div className="grid max-h-56 gap-2 overflow-y-auto pr-1 sm:grid-cols-2">
                      {catalogoTicket.length === 0 && (
                        <div className="col-span-2 rounded-xl border border-amber-500/30 bg-amber-950/40 p-3 text-xs text-amber-200">
                          No encontramos “{busquedaSrv}”. Descríbelo en comentarios y lo cotizamos igual.
                        </div>
                      )}
                      {catalogoTicket.map((s) => {
                        const sel = serviciosSel.includes(s.codigo)
                        return (
                          <button
                            key={s.codigo}
                            type="button"
                            onClick={() => toggleServicio(s.codigo)}
                            className={`flex items-center justify-between gap-2 rounded-xl border p-2.5 text-left text-xs transition ${sel
                                ? 'border-emerald-400 bg-emerald-500/20 text-white'
                                : 'border-white/10 bg-slate-800/70 text-slate-300 hover:border-white/25'
                              }`}
                          >
                            <span className="flex items-start gap-1.5 pr-1">
                              <span className={`mt-0.5 inline-flex h-3.5 w-3.5 shrink-0 items-center justify-center rounded border text-[9px] ${sel ? 'border-emerald-300 bg-emerald-500 text-white' : 'border-slate-500'}`}>
                                {sel ? '✓' : ''}
                              </span>
                              <span className="font-semibold">
                                {s.codigo === 'DIAG-REVISION' ? 'Revisión e inspección de equipo (recomendado)' : s.nombre}
                              </span>
                            </span>
                            <span className="shrink-0 rounded-md bg-emerald-600 px-2 py-0.5 font-extrabold text-white">
                              {fmtCLP(precioServicio(s))}
                            </span>
                          </button>
                        )
                      })}
                    </div>

                    {serviciosElegidos.length > 0 && (
                      <div className="rounded-xl border border-emerald-500/30 bg-emerald-950/30 p-2.5 text-xs">
                        <div className="mb-1 flex flex-wrap gap-1">
                          {serviciosElegidos.map((s) => (
                            <span key={s.codigo} className="inline-flex items-center gap-1 rounded-full bg-emerald-600/30 px-2 py-0.5 font-semibold text-emerald-100">
                              {s.codigo === 'DIAG-REVISION' ? 'Revisión e inspección' : s.nombre}
                              <button type="button" onClick={() => toggleServicio(s.codigo)} className="text-emerald-300 hover:text-white">✕</button>
                            </span>
                          ))}
                        </div>
                        <div className="flex justify-between text-emerald-200">
                          <span>Total referencial ({cantEquiposValidos} equipo{cantEquiposValidos > 1 ? 's' : ''})</span>
                          <strong className="text-white">{fmtCLP(totalEstimadoTicket)}</strong>
                        </div>
                        <div className="mt-1 text-[11px] text-slate-400">
                          💡 La revisión ($7.990) nos permite analizar el equipo; luego tú decides si continúas con el trabajo.
                        </div>
                      </div>
                    )}
                  </div>
                ) : (
                  <div>
                    <div className="mb-1.5 flex items-center justify-between gap-2">
                      <label className="block text-xs font-bold uppercase tracking-wider text-emerald-400">
                        Servicio requerido ({isEmpresaCliente ? '🏢 Empresa B2B' : '👤 Particular B2C'})
                      </label>
                      <span className="text-[11px] font-semibold text-slate-400">Precios con terminación .990</span>
                    </div>
                    <div className="grid max-h-48 gap-2 overflow-y-auto pr-1 sm:grid-cols-2">
                      {planes.map((p) => (
                        <button
                          key={p.id}
                          type="button"
                          onClick={() => setPlanSel(p.id)}
                          className={`flex items-center justify-between rounded-xl border p-2.5 text-left text-xs transition ${planSel === p.id
                              ? 'border-emerald-400 bg-emerald-500/20 text-white'
                              : 'border-white/10 bg-slate-800/70 text-slate-300 hover:border-white/25'
                            }`}
                        >
                          <span className="font-semibold pr-2">{p.titulo}</span>
                          <span className="shrink-0 rounded-md bg-emerald-600 px-2 py-0.5 font-extrabold text-white">
                            {fmtCLP(p.precio)}
                          </span>
                        </button>
                      ))}
                    </div>
                  </div>
                )}

                {/* Si es Agendar Hora, mostrar día, bloque horario y modalidad */}
                {modalMode === 'HORA_NATURAL' && (
                  <div className="rounded-2xl border border-white/10 bg-slate-950/90 p-3.5 space-y-3">
                    <div>
                      <label className="mb-1.5 block text-xs font-bold text-emerald-300">
                        Selecciona Día y Bloque Horario:
                      </label>
                      <div className="flex flex-wrap gap-1.5">
                        {proximosDias.map((d) => (
                          <button
                            key={d}
                            type="button"
                            onClick={() => setFechaCita(d)}
                            className={`rounded-lg border px-2.5 py-1 text-xs font-bold ${fechaCita === d
                                ? 'border-emerald-400 bg-emerald-600 text-white'
                                : 'border-white/10 bg-slate-800 text-slate-300'
                              }`}
                          >
                            {fmtFecha(d)}
                          </button>
                        ))}
                      </div>
                    </div>
                    <div className="grid grid-cols-3 gap-2 sm:grid-cols-6">
                      {BLOQUES_HORARIOS.map((h) => (
                        <button
                          key={h}
                          type="button"
                          onClick={() => setHoraCita(h)}
                          className={`rounded-xl border py-1.5 text-center text-xs font-extrabold ${horaCita === h
                              ? 'border-emerald-400 bg-emerald-600 text-white'
                              : 'border-white/10 bg-slate-800 text-slate-300 hover:border-emerald-500/50'
                            }`}
                        >
                          🕒 {h}
                        </button>
                      ))}
                    </div>
                    <div className="grid grid-cols-2 gap-2">
                      <button
                        type="button"
                        onClick={() => setModalidad('LABORATORIO')}
                        className={`rounded-xl border py-2 text-xs font-bold ${modalidad === 'LABORATORIO'
                            ? 'border-emerald-400 bg-emerald-500/20 text-emerald-200'
                            : 'border-white/10 bg-slate-800 text-slate-400'
                          }`}
                      >
                        🏢 Llevo mi equipo al Laboratorio PCG
                      </button>
                      <button
                        type="button"
                        onClick={() => setModalidad('DOMICILIO')}
                        className={`rounded-xl border py-2 text-xs font-bold ${modalidad === 'DOMICILIO'
                            ? 'border-emerald-400 bg-emerald-500/20 text-emerald-200'
                            : 'border-white/10 bg-slate-800 text-slate-400'
                          }`}
                      >
                        🚗 Solicitar Retiro / Domicilio
                      </button>
                    </div>

                    {modalidad === 'DOMICILIO' && (
                      <div className="rounded-2xl border border-emerald-500/40 bg-emerald-950/40 p-3.5 space-y-3">
                        <div className="flex items-center justify-between">
                          <span className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-emerald-400">
                            📍 Dirección para Retiro a Domicilio
                          </span>
                          <span className="rounded bg-emerald-500/20 px-2 py-0.5 text-[10px] font-semibold text-emerald-300">
                            Requerido
                          </span>
                        </div>
                        <div className="grid gap-2.5 sm:grid-cols-3">
                          <div className="sm:col-span-2">
                            <label className="mb-1 block text-xs font-medium text-slate-300">
                              Dirección completa (Calle, Número, Depto / Oficina / Villa) *
                            </label>
                            <input
                              className="w-full rounded-xl border border-emerald-500/30 bg-slate-800 px-3 py-2 text-sm text-white placeholder-slate-500 focus:border-emerald-400 focus:outline-none"
                              value={direccion}
                              onChange={(e) => setDireccion(e.target.value)}
                              placeholder="Ej: Av. Providencia 1234, Depto 502"
                              required={modalidad === 'DOMICILIO'}
                            />
                          </div>
                          <div>
                            <label className="mb-1 block text-xs font-medium text-slate-300">
                              Comuna / Ciudad *
                            </label>
                            <input
                              className="w-full rounded-xl border border-emerald-500/30 bg-slate-800 px-3 py-2 text-sm text-white placeholder-slate-500 focus:border-emerald-400 focus:outline-none"
                              value={comuna}
                              onChange={(e) => setComuna(e.target.value)}
                              placeholder="Ej: Providencia, Santiago…"
                              required={modalidad === 'DOMICILIO'}
                            />
                          </div>
                          <div className="sm:col-span-3">
                            <label className="mb-1 block text-xs font-medium text-slate-300">
                              Referencia de retiro / acceso (Opcional)
                            </label>
                            <input
                              className="w-full rounded-xl border border-white/10 bg-slate-800 px-3 py-2 text-sm text-white placeholder-slate-500 focus:border-emerald-400 focus:outline-none"
                              value={referenciaDomicilio}
                              onChange={(e) => setReferenciaDomicilio(e.target.value)}
                              placeholder="Ej: Portón café, conserje autorizado para entregar equipo, llamar 5 min antes"
                            />
                          </div>
                        </div>
                      </div>
                    )}
                  </div>
                )}

                {/* Datos del / los equipo(s) */}
                <div className="space-y-2">
                  <div className="flex items-center justify-between">
                    <label className="block text-xs font-bold uppercase tracking-wider text-emerald-400">
                      {modalMode === 'TICKET_PUBLICO' ? `Equipos a revisar (${equiposForm.length})` : 'Datos del equipo'}
                    </label>
                    {modalMode === 'TICKET_PUBLICO' && (
                      <button
                        type="button"
                        onClick={() => setEquiposForm((prev) => [...prev, { tipo: prev[prev.length - 1]?.tipo ?? 'LAPTOP', marca: '', modelo: '' }])}
                        className="rounded-lg border border-emerald-500/50 bg-emerald-500/15 px-2.5 py-1 text-[11px] font-bold text-emerald-300 hover:bg-emerald-500/25"
                      >
                        + Agregar otro equipo
                      </button>
                    )}
                  </div>
                  {(modalMode === 'TICKET_PUBLICO' ? equiposForm : equiposForm.slice(0, 1)).map((eq, idx) => {
                    const upd = (patch: Partial<typeof eq>) =>
                      setEquiposForm((prev) => prev.map((x, i) => (i === idx ? { ...x, ...patch } : x)))
                    return (
                      <div key={idx} className="grid items-end gap-2 sm:grid-cols-[1fr_1fr_1fr_auto]">
                        <div>
                          {idx === 0 && <label className="mb-1 block text-xs font-medium text-slate-300">Tipo de equipo</label>}
                          <select
                            className="w-full rounded-xl border border-white/15 bg-slate-800 px-3 py-2 text-sm text-white"
                            value={eq.tipo}
                            onChange={(e) => upd({ tipo: e.target.value as TipoHw })}
                          >
                            {(['LAPTOP', 'DESKTOP', 'IMPRESORA', 'TARJETA_GRAFICA', 'SERVIDOR', 'CAMARA', 'OTRO'] as TipoHw[]).map((t) => (
                              <option key={t} value={t}>
                                {TIPO_HW_META[t].icon} {TIPO_HW_META[t].label}
                              </option>
                            ))}
                          </select>
                        </div>
                        <div>
                          {idx === 0 && <label className="mb-1 block text-xs font-medium text-slate-300">Marca</label>}
                          <input
                            className="w-full rounded-xl border border-white/15 bg-slate-800 px-3 py-2 text-sm text-white"
                            value={eq.marca}
                            onChange={(e) => upd({ marca: e.target.value })}
                            placeholder="Ej: Asus, Lenovo, HP…"
                            required={idx === 0}
                          />
                        </div>
                        <div>
                          {idx === 0 && <label className="mb-1 block text-xs font-medium text-slate-300">Modelo</label>}
                          <input
                            className="w-full rounded-xl border border-white/15 bg-slate-800 px-3 py-2 text-sm text-white"
                            value={eq.modelo}
                            onChange={(e) => upd({ modelo: e.target.value })}
                            placeholder="Ej: VivoBook / Gamer"
                          />
                        </div>
                        <div>
                          {modalMode === 'TICKET_PUBLICO' && equiposForm.length > 1 ? (
                            <button
                              type="button"
                              onClick={() => setEquiposForm((prev) => prev.filter((_, i) => i !== idx))}
                              className="rounded-xl border border-rose-500/40 px-2.5 py-2 text-xs font-bold text-rose-300 hover:bg-rose-500/15"
                              title="Quitar equipo"
                            >
                              ✕
                            </button>
                          ) : (
                            <span className="block w-8" />
                          )}
                        </div>
                      </div>
                    )
                  })}
                </div>

                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-300">
                    Síntomas o comentarios adicionales
                  </label>
                  <input
                    className="w-full rounded-xl border border-white/15 bg-slate-800 px-3 py-2 text-sm text-white"
                    value={comentarios}
                    onChange={(e) => setComentarios(e.target.value)}
                    placeholder="Ej: Se calienta, hace ruido el ventilador, necesito mantener mis archivos…"
                  />
                </div>

                <div className="flex items-center justify-between border-t border-white/10 pt-3">
                  <span className="text-xs text-slate-400">
                    Quedarás registrado en la Cartera de Clientes de {db.config.razonSocial}.
                  </span>
                  <div className="flex gap-2">
                    <button
                      type="button"
                      onClick={() => setModalMode(null)}
                      className="rounded-xl border border-white/15 px-4 py-2 text-xs font-semibold text-slate-300 hover:bg-white/10"
                    >
                      Cancelar
                    </button>
                    <button
                      type="submit"
                      className="rounded-xl bg-emerald-600 px-4 py-2 text-xs font-extrabold text-white shadow-sm hover:bg-emerald-500"
                    >
                      {modalMode === 'HORA_NATURAL' ? '✓ Confirmar Hora y Generar OT' : '✓ Enviar Solicitud'}
                    </button>
                  </div>
                </div>
              </form>
            )}
          </div>
        </div>
      )}

      {/* Modal Moderno y Atractivo de Bienvenida, Credenciales y Confirmación */}
      {modalBienvenida && (
        <div
          className="fixed inset-0 z-[60] flex items-start justify-center overflow-y-auto bg-slate-950/85 px-3 pt-6 pb-8 backdrop-blur-md animate-in fade-in duration-200 sm:px-4 sm:pt-10"
          onClick={() => {
            // No cerrar accidentalmente al hacer clic afuera
          }}
        >
          <div
            className="relative w-full max-w-lg overflow-hidden rounded-3xl border-2 border-emerald-400 bg-slate-900 p-6 text-white shadow-2xl animate-in zoom-in-95 duration-200"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Cabecera atractiva con gradiente esmeralda */}
            <div className="relative mb-4 overflow-hidden rounded-2xl bg-gradient-to-r from-emerald-600 via-teal-600 to-emerald-700 p-5 text-center shadow-lg">
              <div className="mx-auto mb-2 flex h-14 w-14 items-center justify-center rounded-2xl bg-white/20 text-3xl shadow-inner backdrop-blur-xs">
                {modalBienvenida.esNuevo ? '🎉' : '✅'}
              </div>
              <span className="inline-block rounded-full bg-white/20 px-3 py-0.5 text-[11px] font-black uppercase tracking-wider text-emerald-100">
                {modalBienvenida.esNuevo ? '¡Bienvenido a PCG SPA!' : 'Solicitud Recibida con Éxito'}
              </span>
              <h3 className="mt-1 text-xl font-black text-white leading-tight">
                {modalBienvenida.esNuevo
                  ? `¡Cuenta creada con éxito, ${modalBienvenida.nombre.split(' ')[0]}!`
                  : `¡Solicitud ${modalBienvenida.codigo} registrada!`}
              </h3>
              <p className="mt-1 text-xs text-emerald-100 max-w-sm mx-auto">
                {modalBienvenida.esNuevo
                  ? `Tu solicitud ${modalBienvenida.codigo} fue ingresada y tu portal de cliente ya está activo.`
                  : `Tu requerimiento fue asociado a tu cuenta de cliente en PCG SPA.`}
              </p>
            </div>

            <div className="space-y-3 text-xs">
              {/* Tarjeta de Credenciales de Acceso */}
              {modalBienvenida.esNuevo && (
                <div className="rounded-2xl border border-emerald-400/50 bg-slate-950/90 p-4 space-y-2.5 shadow-xs">
                  <div className="flex items-center justify-between border-b border-white/10 pb-2">
                    <span className="font-extrabold text-emerald-300 uppercase tracking-wider text-[11px] flex items-center gap-1.5">
                      <span>🔐</span> Tus Credenciales de Acceso al Portal:
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        const texto = `PCG SPA - Datos de Acceso al Portal\nUsuario: ${modalBienvenida.email}\nContraseña: ${modalBienvenida.password}\nPortal: http://localhost:5173/login\nSolicitud: ${modalBienvenida.codigo}`
                        navigator.clipboard.writeText(texto)
                        setCopiado(true)
                        setTimeout(() => setCopiado(false), 2500)
                      }}
                      className="rounded-lg bg-emerald-600/30 px-2.5 py-1 text-[11px] font-bold text-emerald-300 hover:bg-emerald-600/50 transition border border-emerald-500/40"
                    >
                      {copiado ? '✓ ¡Copiado!' : '📋 Copiar Datos'}
                    </button>
                  </div>

                  <div className="grid gap-2 sm:grid-cols-2">
                    <div className="rounded-xl bg-slate-900/90 p-2.5 border border-white/10">
                      <div className="text-[10px] uppercase font-bold text-slate-400">Usuario / Correo:</div>
                      <div className="mt-0.5 font-mono font-bold text-white text-xs truncate">
                        {modalBienvenida.email}
                      </div>
                    </div>
                    <div className="rounded-xl bg-slate-900/90 p-2.5 border border-white/10">
                      <div className="text-[10px] uppercase font-bold text-slate-400">Contraseña temporal:</div>
                      <div className="mt-0.5 font-mono font-extrabold text-emerald-400 text-sm">
                        {modalBienvenida.password}
                      </div>
                    </div>
                  </div>
                </div>
              )}

              {/* 📸 SUGERENCIA DESTACADA DE TOMAR FOTO */}
              <div className="rounded-2xl border-2 border-amber-400/70 bg-gradient-to-r from-amber-950/70 via-slate-950/85 to-amber-950/70 p-3.5 flex items-start gap-3 shadow-md">
                <span className="text-2xl shrink-0 mt-0.5">📸</span>
                <div>
                  <div className="font-extrabold text-amber-300 text-xs uppercase tracking-wide">
                    Sugerencia importante: ¡Toma una foto o captura!
                  </div>
                  <div className="mt-1 text-[11px] text-amber-100/90 leading-relaxed">
                    Guarda o <strong>toma una foto con tu teléfono / captura de pantalla</strong> a este aviso para que tengas siempre a mano tu usuario y contraseña cuando quieras ingresar a consultar el avance de tus equipos.
                  </div>
                </div>
              </div>

              {/* ✉️ AVISO DE CORREO ENVIADO Y REVISAR BANDEJA / SPAM */}
              <div className="rounded-2xl border border-sky-400/60 bg-gradient-to-r from-sky-950/70 via-slate-950/85 to-sky-950/70 p-3.5 flex items-start gap-3 shadow-md">
                <span className="text-2xl shrink-0 mt-0.5">✉️</span>
                <div>
                  <div className="font-extrabold text-sky-300 text-xs uppercase tracking-wide">
                    Correo de bienvenida y comprobante enviado
                  </div>
                  <div className="mt-1 text-[11px] text-sky-100/90 leading-relaxed">
                    Te enviamos un correo con tus credenciales y el comprobante de la solicitud a <strong className="text-white underline">{modalBienvenida.email}</strong>.
                    <span className="block mt-1 text-slate-300 text-[10px]">
                      💡 <em>¡Revisa tu bandeja de entrada o la carpeta de Spam / Correo no deseado si no lo ves de inmediato!</em>
                    </span>
                  </div>
                </div>
              </div>

              {/* 🔒 AVISO DE SEGURIDAD PARA CAMBIAR CONTRASEÑA */}
              {modalBienvenida.esNuevo && (
                <div className="flex items-center gap-2 rounded-xl bg-slate-950/60 px-3 py-2 text-[11px] text-slate-400 border border-white/5">
                  <span className="text-sm">🔒</span>
                  <span>
                    Tu contraseña actual es la clave inicial (<code className="font-mono text-emerald-300 font-bold">pcg123</code>). Podrás cambiarla una vez dentro de tu portal en <strong>Seguridad</strong>.
                  </span>
                </div>
              )}
            </div>

            {/* Botón de ingreso al portal */}
            <div className="mt-5 pt-3 border-t border-white/10 flex items-center justify-end">
              <button
                type="button"
                onClick={() => {
                  loginAs(modalBienvenida.targetUid)
                  const targetOt = modalBienvenida.otId
                  const targetTk = modalBienvenida.ticketId
                  setModalBienvenida(null)
                  if (targetOt) nav(`/app/ot?ot=${targetOt}`)
                  else if (targetTk) nav(`/app/tickets/${targetTk}`)
                  else nav('/app/tickets')
                }}
                className="w-full sm:w-auto rounded-xl bg-gradient-to-r from-emerald-600 via-teal-600 to-emerald-600 px-6 py-3 text-xs font-black text-white shadow-xl hover:from-emerald-500 hover:to-teal-500 transition transform active:scale-95 flex items-center justify-center gap-2"
              >
                <span>🚀 Ingresar a Mi Portal y Ver Solicitud</span>
                <span>→</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </section>
  )
}

/**
 * Tarjeta interactiva con física 3D Tilt, spotlight luminoso que persigue el cursor
 * y resplandor en los bordes conforme se desplaza el mouse con respuesta instantánea.
 */
function QuickAccessCard({
  children,
  className,
  glowColor = 'rgba(16, 185, 129, 0.28)',
  borderColor = 'rgba(52, 211, 153, 0.85)',
  shadowClass = 'hover:shadow-[0_25px_60px_-10px_rgba(16,185,129,0.45)] hover:border-emerald-400/80',
  delay = 0,
}: {
  children: React.ReactNode
  className?: string
  glowColor?: string
  borderColor?: string
  shadowClass?: string
  delay?: number
}) {
  const mouseX = useMotionValue(0)
  const mouseY = useMotionValue(0)
  const x = useMotionValue(0)
  const y = useMotionValue(0)

  // Resortes ultra-reactivos para respuesta inmediata sin lag ni desfase
  const springX = useSpring(x, { stiffness: 450, damping: 26 })
  const springY = useSpring(y, { stiffness: 450, damping: 26 })

  const rotateX = useTransform(springY, [-0.5, 0.5], ['7deg', '-7deg'])
  const rotateY = useTransform(springX, [-0.5, 0.5], ['-7deg', '7deg'])

  function handleMouseMove(e: React.MouseEvent<HTMLDivElement>) {
    const rect = e.currentTarget.getBoundingClientRect()
    const px = e.clientX - rect.left
    const py = e.clientY - rect.top
    mouseX.set(px)
    mouseY.set(py)
    x.set(px / rect.width - 0.5)
    y.set(py / rect.height - 0.5)
  }

  function handleMouseLeave() {
    x.set(0)
    y.set(0)
  }

  const spotlightBg = useMotionTemplate`radial-gradient(380px circle at ${mouseX}px ${mouseY}px, ${glowColor}, transparent 80%)`
  const borderHighlight = useMotionTemplate`radial-gradient(280px circle at ${mouseX}px ${mouseY}px, ${borderColor}, transparent 70%)`

  return (
    <motion.div
      initial={{ opacity: 0, y: 20 }}
      whileInView={{ opacity: 1, y: 0 }}
      viewport={{ once: true }}
      transition={{ delay, duration: 0.35 }}
      style={{ perspective: '1100px' }}
      className="h-full"
    >
      <motion.div
        onMouseMove={handleMouseMove}
        onMouseLeave={handleMouseLeave}
        style={{
          rotateX,
          rotateY,
          transformStyle: 'preserve-3d',
        }}
        whileHover={{
          y: -8,
          scale: 1.03,
          transition: { type: 'spring', stiffness: 500, damping: 25, mass: 0.6 },
        }}
        className={cx(
          'group relative flex h-full flex-col overflow-hidden rounded-2xl border border-white/10 bg-slate-900 p-6 transition-shadow duration-200',
          shadowClass,
          className,
        )}
      >
        {/* Borde dinámico reactivo al cursor sin retraso */}
        <motion.div
          className="pointer-events-none absolute -inset-px rounded-2xl opacity-0 transition-opacity duration-150 group-hover:opacity-100"
          style={{ background: borderHighlight }}
        />

        {/* Fondo interior para crear grosor de borde elegante */}
        <div className="pointer-events-none absolute inset-[1px] rounded-[15px] bg-gradient-to-b from-slate-900 via-slate-900/95 to-slate-950" />

        {/* Halo de luz que persigue el cursor */}
        <motion.div
          className="pointer-events-none absolute inset-0 rounded-2xl opacity-0 transition-opacity duration-150 group-hover:opacity-100"
          style={{ background: spotlightBg }}
        />

        {/* Contenido en relieve */}
        <div className="relative z-10 flex h-full flex-col">
          {children}
        </div>
      </motion.div>
    </motion.div>
  )
}

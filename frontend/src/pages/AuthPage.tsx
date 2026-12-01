import { useEffect, useState } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import { API_URL, useStore } from '@/lib/store'
import { nextId } from '@/lib/util'
import { Button } from '@/components/ui/button'
import type { Empresa, Usuario } from '@/lib/types'

const field =
  'w-full rounded-xl border border-white/15 bg-slate-900/90 px-3.5 py-2.5 text-sm text-white placeholder:text-slate-500 focus:border-pcg-green focus:outline-none focus:ring-1 focus:ring-pcg-green transition'

function buildVerificationEmail(nombre: string, email: string, verifyLink: string) {
  const primerNombre = nombre.trim().split(/\s+/)[0] || nombre
  const asunto = `🎉 ¡Bienvenido/a a PCG SPA, ${primerNombre}! Verifica tu cuenta e ingresa directo 🚀`

  const cuerpo = [
    `🎉 ¡Hola ${nombre}! ¡Te damos una genial bienvenida a PCG SPA Ingeniería & Servicios TI! 🚀✨`,
    '',
    '👏 ¡Tu cuenta ha sido creada exitosamente y ya eres parte de nuestra plataforma inteligente! 💻💚',
    '',
    '🔗 INGRESO DIRECTO A TU PORTAL (HAZ CLIC EN EL ENLACE):',
    verifyLink,
    '',
    '🔐 RECOMENDACIÓN IMPORTANTE DE SEGURIDAD:',
    '🛡️ Para proteger tus datos, tickets, equipos e informes, te sugerimos cambiar tu contraseña apenas ingreses al portal desde la sección "Cambiar Contraseña" 🔑✨.',
    '',
    '🌟 ¿Qué podrás hacer en tu portal PCG SPA?',
    '✅ Revisar el estado de tus equipos en tiempo real 💻',
    '✅ Solicitar tickets de soporte y agendar horas 📅',
    '✅ Descargar cotizaciones e informes técnicos 📄',
    '✅ Mantener comunicación directa con nuestro equipo especialista 🤝',
    '',
    `📧 Correo registrado: ${email}`,
    '',
    '¡Nos alegra muchísimo tenerte con nosotros! 🙌🚀',
    'Con cariño,',
    'Equipo PCG SPA · Ingeniería & Servicios TI 💚💻',
    'https://pcginformatica.cl',
  ].join('\n')

  const html = `<!doctype html>
<html lang="es">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <title>${asunto}</title>
  </head>
  <body style="margin:0;padding:0;background-color:#0b1120;font-family:'Segoe UI',Roboto,Helvetica,Arial,sans-serif;color:#e2e8f0;">
    <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background-color:#0b1120;padding:32px 16px;">
      <tr>
        <td align="center">
          <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:600px;background-color:#111827;border:1px solid #1f2937;border-radius:24px;overflow:hidden;box-shadow:0 20px 50px rgba(0,0,0,0.45);">
            <tr>
              <td style="background:linear-gradient(135deg,#064e3b 0%,#0f172a 60%,#1e1b4b 100%);padding:36px 32px;text-align:center;">
                <div style="display:inline-block;background:#ffffff;color:#0f172a;font-weight:800;font-size:18px;letter-spacing:1px;padding:8px 18px;border-radius:12px;margin-bottom:18px;">
                  PC-G · SPA 💻
                </div>
                <h1 style="margin:0;font-size:26px;line-height:1.25;color:#ffffff;">
                  🎉 ¡Bienvenido/a a bordo, ${primerNombre}! 🚀
                </h1>
                <p style="margin:10px 0 0;font-size:14px;color:#a7f3d0;">
                  ✨ Tu cuenta en PCG SPA Ingeniería &amp; Servicios TI está lista ✨
                </p>
              </td>
            </tr>

            <tr>
              <td style="padding:32px;">
                <p style="margin:0 0 16px;font-size:15px;line-height:1.65;color:#e2e8f0;">
                  👋 ¡Hola <strong>${nombre}</strong>! Qué genial tenerte por acá 🙌. Hemos creado tu cuenta con el correo <strong style="color:#34d399;">${email}</strong> para que puedas gestionar tus servicios, equipos, tickets y proyectos de forma rápida y transparente 💡.
                </p>

                <div style="text-align:center;margin:28px 0;">
                  <a href="${verifyLink}" style="display:inline-block;background-color:#16a34a;color:#ffffff;text-decoration:none;font-weight:700;font-size:16px;padding:14px 28px;border-radius:14px;box-shadow:0 10px 25px rgba(22,163,74,0.35);">
                    🚀 Verificar cuenta e ingresar directo →
                  </a>
                </div>

                <div style="background-color:#1f2937;border-left:4px solid #f59e0b;border-radius:12px;padding:16px 18px;margin:22px 0;">
                  <p style="margin:0;font-size:14px;line-height:1.6;color:#fde68a;">
                    <strong>🔐 Recomendación de seguridad:</strong><br/>
                    🛡️ Por tu seguridad y la protección de tu información, <strong>te sugerimos cambiar tu contraseña</strong> apenas ingreses a tu portal, desde la opción <em>"Cambiar Contraseña"</em> en el menú lateral 🔑✨.
                  </p>
                </div>

                <div style="background-color:#0f172a;border:1px solid #1e293b;border-radius:14px;padding:18px 20px;margin:20px 0;">
                  <p style="margin:0 0 10px;font-size:13px;font-weight:700;color:#34d399;text-transform:uppercase;letter-spacing:0.6px;">
                    🌟 Lo que puedes hacer hoy mismo:
                  </p>
                  <ul style="margin:0;padding-left:18px;font-size:14px;line-height:1.8;color:#cbd5e1;">
                    <li>💻 Seguir el estado de tus equipos y reparaciones en vivo</li>
                    <li>🎫 Crear tickets de soporte y agendar horas de atención</li>
                    <li>📄 Consultar cotizaciones, informes técnicos y documentos</li>
                    <li>🤝 Hablar directo con el equipo de ingeniería PCG SPA</li>
                  </ul>
                </div>

                <p style="margin:20px 0 6px;font-size:12px;color:#94a3b8;">
                  Si el botón no abre automáticamente, copia y pega este enlace directo en tu navegador 🔗:
                </p>
                <p style="margin:0;font-size:12px;word-break:break-all;background:#0f172a;padding:10px 12px;border-radius:8px;border:1px solid #1e293b;">
                  <a href="${verifyLink}" style="color:#34d399;text-decoration:none;">${verifyLink}</a>
                </p>
              </td>
            </tr>

            <tr>
              <td style="background-color:#0f172a;padding:20px 32px;text-align:center;border-top:1px solid #1e293b;">
                <p style="margin:0;font-size:12px;color:#94a3b8;">
                  💚 ¡Gracias por confiar en <strong>PCG SPA · Ingeniería &amp; Servicios TI</strong>! 🚀<br/>
                  Santiago, Chile · <a href="https://pcginformatica.cl" style="color:#34d399;text-decoration:none;">pcginformatica.cl</a>
                </p>
              </td>
            </tr>
          </table>
        </td>
      </tr>
    </table>
  </body>
</html>`

  return { asunto, cuerpo, html }
}

function encodeLocalVerifyToken(uid: number, email: string): string {
  const raw = JSON.stringify({ uid, email: email.toLowerCase().trim(), local: true, iat: Date.now() })
  return 'local.' + btoa(unescape(encodeURIComponent(raw)))
}

function decodeLocalVerifyToken(token: string): { uid: number; email: string } | null {
  try {
    if (!token.startsWith('local.')) return null
    const raw = decodeURIComponent(escape(atob(token.slice(6))))
    const parsed = JSON.parse(raw)
    if (parsed && typeof parsed.uid === 'number' && typeof parsed.email === 'string') {
      return { uid: parsed.uid, email: parsed.email }
    }
    return null
  } catch {
    return null
  }
}

export default function AuthPage({ mode }: { mode: 'login' | 'registro' }) {
  const { db, user, login, loginAs, logout, mutate } = useStore()
  const [params] = useSearchParams()
  const nav = useNavigate()
  const next = params.get('next') || '/app'
  const verifyParam = params.get('verify') || params.get('token')
  const isLogin = mode === 'login'

  const [tipoCliente, setTipoCliente] = useState<'EMPRESA' | 'PERSONA'>('EMPRESA')
  const [nombre, setNombre] = useState('')
  const [rut, setRut] = useState('')
  const [giro, setGiro] = useState('Servicios')
  const [ciudad, setCiudad] = useState('Santiago')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [showPassword, setShowPassword] = useState(false)
  const [err, setErr] = useState('')
  const [cargando, setCargando] = useState(false)

  // Estado de verificación automática por link directo del correo
  const [verifying, setVerifying] = useState(false)
  const [verifyMessage, setVerifyMessage] = useState('')

  // Estado posterior al registro exitoso (pantalla de correo de verificación enviado)
  const [registroExitoso, setRegistroExitoso] = useState<{
    nombre: string
    email: string
    verifyLink: string
    enviadoReal: boolean
    detalleEnvio: string
    reenviando?: boolean
  } | null>(null)

  // Procesar ingreso directo si viene ?verify=... o ?token=... desde el correo
  useEffect(() => {
    if (!verifyParam) return
    let cancelled = false

    const runVerify = async () => {
      setVerifying(true)
      setErr('')
      setVerifyMessage('🔐 Verificando tu enlace de acceso directo...')

      try {
        // 1. Intentar verificación oficial contra backend PHP / MySQL
        const res = await fetch(`${API_URL}/auth.php`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
          body: JSON.stringify({ action: 'verify_link', token: verifyParam }),
        })
        const data = await res.json().catch(() => null)
        if (!cancelled && res.ok && data?.ok && data?.user) {
          const verifiedUser: Usuario = {
            id: Number(data.user.id),
            nombre: data.user.nombre,
            email: data.user.email,
            password: '',
            rol: data.user.rol,
            rolEtiqueta: data.user.rolEtiqueta ?? undefined,
            rut: data.user.rut ?? undefined,
            empresaId: data.user.empresaId ?? undefined,
            color: data.user.color ?? '#10b981',
            activo: true,
          }
          mutate((d) => {
            if (!d.usuarios.some((u) => u.id === verifiedUser.id)) {
              d.usuarios.push(verifiedUser)
            }
          })
          loginAs(verifiedUser.id)
          setVerifyMessage(`🎉 ¡Bienvenido/a, ${verifiedUser.nombre}! Ingresando a tu portal...`)
          setTimeout(() => {
            if (!cancelled) nav('/app', { replace: true })
          }, 900)
          return
        }
      } catch {
        // Fallback local abajo
      }

      // 2. Fallback local (si el backend no estaba disponible al registrar)
      const localParsed = decodeLocalVerifyToken(verifyParam)
      if (!cancelled && localParsed) {
        const found = db.usuarios.find(
          (u) => u.id === localParsed.uid || u.email.toLowerCase() === localParsed.email.toLowerCase(),
        )
        if (found) {
          loginAs(found.id)
          setVerifyMessage(`🎉 ¡Bienvenido/a, ${found.nombre}! Ingresando a tu portal...`)
          setTimeout(() => {
            if (!cancelled) nav('/app', { replace: true })
          }, 900)
          return
        }
      }

      if (!cancelled) {
        setVerifying(false)
        setVerifyMessage('')
        setErr('El enlace de verificación es inválido o expiró. Inicia sesión con tu correo y contraseña.')
      }
    }

    runVerify()
    return () => {
      cancelled = true
    }
  }, [verifyParam])

  const enviarCorreoVerificacion = async (
    targetNombre: string,
    targetEmail: string,
    verifyLink: string,
  ): Promise<{ enviadoReal: boolean; detalle: string }> => {
    const { asunto, cuerpo, html } = buildVerificationEmail(targetNombre, targetEmail, verifyLink)
    let enviadoReal = false
    let detalle = 'Correo registrado en la bandeja del sistema.'

    try {
      const mailRes = await fetch(`${API_URL}/send_email.php`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify({
          tipo: 'OTRO',
          para: targetEmail,
          asunto,
          cuerpo,
          html,
        }),
      })
      const mailData = await mailRes.json().catch(() => null)
      if (mailRes.ok && mailData?.ok) {
        enviadoReal = Boolean(mailData.enviadoReal)
        detalle = mailData.detalle || detalle
      }
    } catch {
      detalle = 'Backend de correo no disponible localmente; puedes usar el botón de enlace directo abajo.'
    }

    mutate((d) => {
      d.correos.unshift({
        id: nextId(d.correos),
        tipo: 'OTRO',
        de: 'PCG SPA Servicios TI <serviciotecnicopcg@gmail.com>',
        para: targetEmail,
        asunto,
        cuerpo,
        fecha: new Date().toISOString().slice(0, 16).replace('T', ' '),
      })
    })

    return { enviadoReal, detalle }
  }

  return (
    <main className="relative flex min-h-screen items-center justify-center overflow-hidden bg-slate-950 px-4 py-12">
      {/* Fondos difuminados responsive: Móvil (celular) vs Computador/iPad (ordenador) */}
      <div className="fixed inset-0 -z-10 overflow-hidden pointer-events-none select-none">
        <img
          src="/img/login-mobile.jpg"
          alt="Fondo PCG Móvil"
          className="block md:hidden h-full w-full object-cover scale-110 filter blur-md sm:blur-lg brightness-[0.35] contrast-105"
        />
        <img
          src="/img/login-desktop.jpg"
          alt="Fondo PCG Ordenador"
          className="hidden md:block h-full w-full object-cover scale-110 filter blur-md lg:blur-lg brightness-[0.35] contrast-105"
        />
        <div className="absolute inset-0 bg-gradient-to-b from-slate-950/60 via-slate-950/70 to-slate-950/85" />
      </div>

      <div className="relative z-10 w-full max-w-md">
        {verifying ? (
          <div className="space-y-4 rounded-3xl border border-emerald-500/30 bg-slate-900/95 p-8 text-center shadow-2xl backdrop-blur-xl">
            <img src="/img/logo-pcg.png" alt="PC-G" className="mx-auto h-12 rounded-lg bg-white px-2 py-1 shadow-sm" />
            <div className="text-4xl animate-bounce">🚀</div>
            <h1 className="text-xl font-bold text-white">Acceso directo verificado</h1>
            <p className="text-sm text-emerald-300">{verifyMessage}</p>
          </div>
        ) : registroExitoso ? (
          <div className="space-y-5 rounded-3xl border border-emerald-500/30 bg-slate-900/95 p-8 shadow-2xl backdrop-blur-xl">
            <div className="text-center">
              <Link to="/" className="inline-block transition hover:opacity-90">
                <img src="/img/logo-pcg.png" alt="PC-G" className="mx-auto h-12 rounded-lg bg-white px-2 py-1 shadow-sm" />
              </Link>
              <div className="mt-4 text-4xl">🎉📩</div>
              <h1 className="mt-2 text-2xl font-bold text-white">¡Cuenta creada con éxito!</h1>
              <p className="mt-1.5 text-sm text-slate-300">
                ¡Bienvenido/a, <span className="font-semibold text-emerald-400">{registroExitoso.nombre}</span>! 🚀
              </p>
            </div>

            <div className="rounded-2xl border border-emerald-500/25 bg-emerald-500/10 p-4 text-xs leading-relaxed text-emerald-100">
              <p className="font-semibold text-emerald-300">
                {registroExitoso.enviadoReal
                  ? `✅ Enviamos un correo de verificación a ${registroExitoso.email}`
                  : `📬 Correo de verificación generado para ${registroExitoso.email}`}
              </p>
              <p className="mt-1.5 text-slate-300">
                Abre tu bandeja de entrada (o spam) y haz clic en el <strong>enlace directo de acceso</strong> para entrar automáticamente a tu portal.
              </p>
              <p className="mt-2 text-amber-300">
                🔐 <strong>Sugerencia de seguridad:</strong> al ingresar te recomendamos cambiar tu contraseña desde la sección <em>Cambiar Contraseña</em>.
              </p>
              {!registroExitoso.enviadoReal && (
                <p className="mt-2 text-[11px] text-slate-400">Detalle: {registroExitoso.detalleEnvio}</p>
              )}
            </div>

            <div className="space-y-2.5">
              <Button
                type="button"
                onClick={() => {
                  const hashPart = registroExitoso.verifyLink.split('#')[1]
                  if (hashPart) {
                    nav(hashPart)
                  } else {
                    const url = new URL(registroExitoso.verifyLink)
                    nav(`${url.pathname}${url.search}`)
                  }
                }}
                className="w-full rounded-xl bg-pcg-green py-2.5 text-sm font-bold text-white shadow-md transition hover:bg-pcg-green/90"
              >
                🚀 Ingresar ahora con enlace directo
              </Button>

              <Button
                type="button"
                variant="outline"
                disabled={registroExitoso.reenviando}
                onClick={async () => {
                  setRegistroExitoso((prev) => (prev ? { ...prev, reenviando: true } : prev))
                  const res = await enviarCorreoVerificacion(
                    registroExitoso.nombre,
                    registroExitoso.email,
                    registroExitoso.verifyLink,
                  )
                  setRegistroExitoso((prev) =>
                    prev
                      ? {
                          ...prev,
                          enviadoReal: res.enviadoReal,
                          detalleEnvio: res.detalle,
                          reenviando: false,
                        }
                      : prev,
                  )
                }}
                className="w-full rounded-xl border-white/15 bg-slate-800/80 py-2.5 text-xs font-semibold text-slate-200 hover:bg-slate-800"
              >
                {registroExitoso.reenviando ? 'Reenviando correo...' : '📩 Reenviar correo de verificación'}
              </Button>
            </div>

            <div className="pt-1 text-center text-xs text-slate-400">
              <Link className="font-semibold text-pcg-green hover:underline" to="/login">
                ← Volver a Iniciar sesión
              </Link>
            </div>
          </div>
        ) : (
          <form
            onSubmit={async (e) => {
              e.preventDefault()
              setErr('')
              setCargando(true)
              try {
                if (isLogin) {
                  const u = await login(email, password)
                  if (!u) {
                    setErr('Credenciales inválidas. Verifica tu correo y contraseña.')
                    setCargando(false)
                    return
                  }
                  nav(next)
                } else {
                  const cleanEmail = email.trim().toLowerCase()
                  const cleanNombre = nombre.trim()
                  if (!cleanEmail.includes('@') || !cleanEmail.includes('.')) {
                    setErr('Ingresa un correo electrónico válido para recibir tu enlace de verificación.')
                    setCargando(false)
                    return
                  }
                  if (password.trim().length < 4) {
                    setErr('La contraseña debe tener al menos 4 caracteres.')
                    setCargando(false)
                    return
                  }

                  let createdUser: Usuario | null = null
                  let createdEmpresa: Empresa | null = null
                  let verifyToken = ''

                  // 1. Intentar registro oficial en MySQL vía backend PHP
                  try {
                    const regRes = await fetch(`${API_URL}/auth.php`, {
                      method: 'POST',
                      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
                      body: JSON.stringify({
                        action: 'register',
                        tipoCliente,
                        nombre: cleanNombre,
                        rut: rut.trim(),
                        giro: giro.trim(),
                        ciudad: ciudad.trim(),
                        email: cleanEmail,
                        password: password.trim(),
                      }),
                    })
                    const regData = await regRes.json().catch(() => null)
                    if (regRes.status === 409) {
                      setErr(regData?.error || 'Ese correo ya está registrado. Intenta iniciar sesión.')
                      setCargando(false)
                      return
                    }
                    if (!regRes.ok && regData?.error) {
                      setErr(regData.error)
                      setCargando(false)
                      return
                    }
                    if (regRes.ok && regData?.ok && regData?.user) {
                      createdUser = {
                        id: Number(regData.user.id),
                        nombre: regData.user.nombre,
                        email: regData.user.email,
                        password: password.trim(),
                        rol: regData.user.rol,
                        rolEtiqueta: regData.user.rolEtiqueta ?? undefined,
                        rut: regData.user.rut ?? undefined,
                        empresaId: regData.user.empresaId ?? undefined,
                        color: regData.user.color ?? '#10b981',
                        activo: true,
                      }
                      createdEmpresa = regData.empresa ?? null
                      verifyToken = String(regData.verifyToken || '')
                    }
                  } catch {
                    // Fallback local si el backend PHP está offline
                  }

                  // 2. Fallback local si no respondió el backend
                  if (!createdUser) {
                    if (db.usuarios.some((u) => u.email.toLowerCase() === cleanEmail)) {
                      setErr('Ya existe una cuenta con ese correo electrónico. Intenta iniciar sesión.')
                      setCargando(false)
                      return
                    }
                    let uid = 0
                    mutate((d) => {
                      uid = nextId(d.usuarios)
                      if (tipoCliente === 'EMPRESA') {
                        const empId = nextId(d.empresas)
                        d.empresas.push({
                          id: empId,
                          razonSocial: cleanNombre,
                          rut: rut.trim(),
                          giro: giro.trim(),
                          ciudad: ciudad.trim(),
                          direccion: ciudad.trim(),
                          contactoId: uid,
                        })
                        d.usuarios.push({
                          id: uid,
                          nombre: cleanNombre,
                          email: cleanEmail,
                          password: password.trim(),
                          rol: 'CLIENTE_EMPRESA',
                          activo: true,
                          empresaId: empId,
                        })
                      } else {
                        d.usuarios.push({
                          id: uid,
                          nombre: cleanNombre,
                          email: cleanEmail,
                          password: password.trim(),
                          rol: 'CLIENTE_PERSONA',
                          rut: rut.trim(),
                          activo: true,
                        })
                      }
                    })
                    verifyToken = encodeLocalVerifyToken(uid, cleanEmail)
                  } else {
                    const uToStore = createdUser
                    const eToStore = createdEmpresa
                    mutate((d) => {
                      if (eToStore && !d.empresas.some((emp) => emp.id === eToStore.id)) {
                        d.empresas.push(eToStore)
                      }
                      if (!d.usuarios.some((usr) => usr.id === uToStore.id)) {
                        d.usuarios.push(uToStore)
                      }
                    })
                  }

                  const verifyLink = `${window.location.origin}/#/login?verify=${encodeURIComponent(verifyToken)}`
                  const mailStatus = await enviarCorreoVerificacion(cleanNombre, cleanEmail, verifyLink)

                  setRegistroExitoso({
                    nombre: cleanNombre,
                    email: cleanEmail,
                    verifyLink,
                    enviadoReal: mailStatus.enviadoReal,
                    detalleEnvio: mailStatus.detalle,
                  })
                }
              } catch {
                setErr('Ocurrió un error al procesar la solicitud. Intenta nuevamente.')
              } finally {
                setCargando(false)
              }
            }}
            className="space-y-4 rounded-3xl border border-white/10 bg-slate-900/90 p-8 shadow-2xl backdrop-blur-xl"
          >
            <div className="text-center">
              <Link to="/" className="inline-block transition hover:opacity-90">
                <img src="/img/logo-pcg.png" alt="PC-G" className="mx-auto h-12 rounded-lg bg-white px-2 py-1 shadow-sm" />
              </Link>
              <h1 className="mt-4 text-2xl font-bold tracking-tight text-white">
                {isLogin ? 'Iniciar sesión' : 'Crear cuenta de cliente'}
              </h1>
              <p className="mt-1 text-xs text-slate-400">
                {isLogin
                  ? 'Ingresa tus credenciales para acceder a la plataforma'
                  : 'Te enviaremos un correo de bienvenida con enlace de ingreso directo 📩✨'}
              </p>
            </div>

            {user && (
              <div className="flex items-center justify-between gap-2 rounded-xl border border-emerald-500/20 bg-emerald-500/10 px-3 py-2 text-xs text-emerald-200">
                <span>
                  Sesión activa: <strong>{user.nombre.split(' ')[0]}</strong>
                </span>
                <div className="flex items-center gap-2">
                  <Link to="/app" className="font-semibold text-emerald-300 hover:underline">
                    Ir al portal
                  </Link>
                  <span className="text-slate-500">·</span>
                  <button type="button" onClick={logout} className="text-red-300 hover:underline">
                    Salir
                  </button>
                </div>
              </div>
            )}

            {params.get('next') && (
              <p className="rounded-xl bg-emerald-500/10 p-2.5 text-center text-xs text-emerald-300 ring-1 ring-emerald-500/20">
                Inicia sesión o regístrate para continuar a tu solicitud.
              </p>
            )}

            {!isLogin && (
              <div className="grid grid-cols-2 gap-2 rounded-xl bg-slate-950 p-1 text-xs">
                <button
                  type="button"
                  onClick={() => setTipoCliente('EMPRESA')}
                  className={`rounded-lg py-2 font-medium transition ${tipoCliente === 'EMPRESA' ? 'bg-pcg-green text-white shadow-sm' : 'text-slate-400 hover:text-white'}`}
                >
                  Cliente Empresa (B2B)
                </button>
                <button
                  type="button"
                  onClick={() => setTipoCliente('PERSONA')}
                  className={`rounded-lg py-2 font-medium transition ${tipoCliente === 'PERSONA' ? 'bg-pcg-green text-white shadow-sm' : 'text-slate-400 hover:text-white'}`}
                >
                  Persona Natural (B2C)
                </button>
              </div>
            )}

            {!isLogin && (
              <input
                className={field}
                placeholder={tipoCliente === 'EMPRESA' ? 'Razón Social de la empresa' : 'Nombre completo'}
                value={nombre}
                onChange={(e) => setNombre(e.target.value)}
                required
              />
            )}

            {!isLogin && (
              <input
                className={field}
                placeholder="RUT (ej. 70.265.000-3)"
                value={rut}
                onChange={(e) => setRut(e.target.value)}
                required
              />
            )}

            {!isLogin && tipoCliente === 'EMPRESA' && (
              <div className="grid grid-cols-2 gap-2">
                <input className={field} placeholder="Giro" value={giro} onChange={(e) => setGiro(e.target.value)} required />
                <input className={field} placeholder="Ciudad" value={ciudad} onChange={(e) => setCiudad(e.target.value)} required />
              </div>
            )}

            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-300">
                {isLogin ? 'Correo electrónico o RUT' : 'Correo electrónico (recibirás tu verificación aquí)'}
              </label>
              <input
                className={field}
                type={isLogin ? 'text' : 'email'}
                placeholder={
                  isLogin
                    ? 'Correo (ej: brilan@pcg.cl) o RUT (19.442.810-3)'
                    : 'tu.correo@ejemplo.cl'
                }
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                required
                autoFocus
              />
            </div>

            <div>
              <div className="mb-1 flex items-center justify-between">
                <label className="block text-xs font-semibold text-slate-300">Contraseña</label>
                <button
                  type="button"
                  onClick={() => setShowPassword(!showPassword)}
                  className="text-[11px] font-medium text-emerald-400 hover:text-emerald-300 transition"
                >
                  {showPassword ? '🙈 Ocultar' : '👁️ Mostrar contraseña'}
                </button>
              </div>
              <div className="relative">
                <input
                  className={field}
                  type={showPassword ? 'text' : 'password'}
                  placeholder={isLogin ? 'Tu contraseña' : 'Crea una contraseña (mín. 4 caracteres)'}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  required
                />
              </div>
              {isLogin && (
                <div className="mt-1 flex items-center justify-between text-[11px] text-slate-400">
                  <span>Clave por defecto: <code className="text-emerald-400 font-mono">pcg123</code></span>
                  <button
                    type="button"
                    onClick={() => setPassword('pcg123')}
                    className="text-emerald-400 hover:underline"
                  >
                    Autocompletar
                  </button>
                </div>
              )}
            </div>

            {err && (
              <div className="rounded-xl border border-red-500/20 bg-red-500/10 p-3 text-center text-xs font-medium text-red-300">
                {err}
              </div>
            )}

            <Button
              type="submit"
              disabled={cargando}
              className="w-full rounded-xl bg-pcg-green py-2.5 text-sm font-bold text-white shadow-md transition hover:bg-pcg-green/90"
            >
              {cargando
                ? isLogin
                  ? 'Ingresando...'
                  : 'Creando cuenta y enviando correo...'
                : isLogin
                  ? 'Entrar al portal'
                  : 'Crear cuenta y enviar verificación 📩'}
            </Button>

            <div className="pt-2 text-center text-xs text-slate-400">
              {isLogin ? '¿No tienes cuenta? ' : '¿Ya tienes cuenta? '}
              <Link
                className="font-semibold text-pcg-green hover:underline"
                to={`${isLogin ? '/registro' : '/login'}${params.get('next') ? `?next=${encodeURIComponent(params.get('next')!)}` : ''}`}
              >
                {isLogin ? 'Regístrate aquí' : 'Inicia sesión'}
              </Link>
            </div>
          </form>
        )}
      </div>
    </main>
  )
}

import { useEffect, useState } from 'react'
import { createPortal } from 'react-dom'
import type { ButtonHTMLAttributes, MouseEvent, ReactNode } from 'react'
import { motion, useMotionTemplate, useMotionValue, useSpring, useTransform } from 'framer-motion'

export const cx = (...c: (string | false | null | undefined)[]) => c.filter(Boolean).join(' ')

// ---------- Botones ----------
type Variant = 'primary' | 'secondary' | 'danger' | 'ghost'
const variants: Record<Variant, string> = {
  primary:
    'bg-gradient-to-r from-[#7b2cbf] via-[#9333ea] to-[#d0143c] text-white shadow-md shadow-purple-900/25 hover:brightness-110 hover:shadow-lg hover:shadow-purple-900/35',
  secondary:
    'bg-white/10 text-slate-100 border border-white/20 shadow-xs backdrop-blur-md hover:border-[#a855f7]/60 hover:bg-[#7b2cbf]/25 hover:text-white',
  danger: 'bg-gradient-to-r from-[#d0143c] to-[#9f1239] text-white shadow-md shadow-rose-900/25 hover:brightness-110',
  ghost: 'text-slate-200 hover:bg-white/10 hover:text-white',
}

export function Btn({
  variant = 'primary',
  size = 'md',
  className,
  ...p
}: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: Variant; size?: 'sm' | 'md' }) {
  return (
    <button
      {...p}
      className={cx(
        'inline-flex cursor-pointer touch-manipulation items-center justify-center gap-1.5 rounded-xl font-semibold transition-all duration-150 ease-[cubic-bezier(0.23,1,0.32,1)] hover:-translate-y-0.5 active:translate-y-0 active:scale-[0.97] disabled:cursor-not-allowed disabled:opacity-50',
        size === 'sm' ? 'min-h-[36px] px-3 py-1.5 text-xs' : 'min-h-[40px] px-3.5 py-2 text-sm sm:px-4',
        variants[variant],
        className,
      )}
    />
  )
}

// ---------- Contenedores con Spotlight interactivo estilo Aceternity UI ----------
export function Card({
  children,
  className,
  title,
  action,
  accent = 'emerald',
}: {
  children: ReactNode
  className?: string
  title?: string
  action?: ReactNode
  accent?: 'emerald' | 'blue' | 'violet' | 'amber' | 'rose'
}) {
  const mouseX = useMotionValue(0)
  const mouseY = useMotionValue(0)

  const topBar = {
    emerald: 'from-[#7b2cbf] via-[#a855f7] to-[#d0143c]',
    blue: 'from-[#7b2cbf] via-indigo-500 to-sky-500',
    violet: 'from-[#7b2cbf] via-purple-500 to-[#d0143c]',
    amber: 'from-amber-400 via-orange-500 to-[#d0143c]',
    rose: 'from-[#d0143c] via-rose-500 to-[#7b2cbf]',
  }[accent]

  const spotColor = {
    emerald: 'rgba(123, 44, 191, 0.10)',
    blue: 'rgba(99, 102, 241, 0.10)',
    violet: 'rgba(123, 44, 191, 0.12)',
    amber: 'rgba(245, 158, 11, 0.10)',
    rose: 'rgba(208, 20, 60, 0.10)',
  }[accent]

  function onMouseMove({ currentTarget, clientX, clientY }: MouseEvent<HTMLElement>) {
    const { left, top } = currentTarget.getBoundingClientRect()
    mouseX.set(clientX - left)
    mouseY.set(clientY - top)
  }

  return (
    <motion.section
      onMouseMove={onMouseMove}
      initial={{ opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.22, ease: [0.23, 1, 0.32, 1] }}
      className={cx(
        'group relative overflow-hidden rounded-2xl border border-white/15 bg-[#181324]/55 shadow-[0_12px_36px_rgba(0,0,0,0.35),inset_0_1px_0_rgba(255,255,255,0.12)] backdrop-blur-xl transition-all duration-200 hover:border-purple-400/40 hover:shadow-2xl',
        className,
      )}
    >
      <motion.div
        className="pointer-events-none absolute -inset-px rounded-2xl opacity-0 transition duration-300 group-hover:opacity-100"
        style={{
          background: useMotionTemplate`radial-gradient(460px circle at ${mouseX}px ${mouseY}px, ${spotColor}, transparent 80%)`,
        }}
      />
      <div className={cx('relative z-10 h-1 w-full bg-gradient-to-r', topBar)} />
      {(title || action) && (
        <header className="relative z-10 flex flex-wrap items-center justify-between gap-2 border-b border-white/10 bg-white/[0.04] px-4 py-3 backdrop-blur-md sm:px-5 sm:py-3.5">
          <h2 className="text-sm font-bold tracking-tight text-white">{title}</h2>
          {action}
        </header>
      )}
      <div className="relative z-10 p-3.5 sm:p-5">{children}</div>
    </motion.section>
  )
}

export function PageHeader({ title, subtitle, actions }: { title: string; subtitle?: string; actions?: ReactNode }) {
  return (
    <motion.div
      initial={{ opacity: 0, y: -8 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.2, ease: [0.23, 1, 0.32, 1] }}
      className="mb-5 flex flex-wrap items-start justify-between gap-3 rounded-2xl border border-white/15 bg-[#131217]/65 px-5 py-4 shadow-lg backdrop-blur-md sm:mb-6 print:hidden"
    >
      <div className="min-w-0">
        <h1 className="bg-gradient-to-r from-white via-purple-200 to-rose-200 bg-clip-text text-xl font-extrabold tracking-tight text-transparent sm:text-2xl lg:text-3xl">
          {title}
        </h1>
        {subtitle && <p className="mt-1 text-xs text-slate-200/85 sm:text-sm">{subtitle}</p>}
      </div>
      <div className="flex w-full flex-wrap gap-2 sm:w-auto">{actions}</div>
    </motion.div>
  )
}

// ---------- KPI con Spotlight, resorte y contador numérico animado ----------
export type Tone = 'slate' | 'green' | 'red' | 'amber' | 'blue' | 'violet'

const kpiStyles: Record<Tone, { bg: string; border: string; pill: string; text: string; bar: string; spot: string }> = {
  blue: {
    bg: 'from-sky-500/18 via-[#181324]/55 to-[#131217]/50',
    border: 'border-white/15 hover:border-sky-400/50',
    pill: 'bg-sky-400 text-white shadow-sm shadow-sky-500/40',
    text: 'text-white',
    bar: 'from-sky-400 to-blue-500',
    spot: 'rgba(56, 189, 248, 0.22)',
  },
  violet: {
    bg: 'from-[#7b2cbf]/25 via-[#181324]/55 to-[#131217]/50',
    border: 'border-white/15 hover:border-purple-400/55',
    pill: 'bg-[#a855f7] text-white shadow-sm shadow-purple-500/40',
    text: 'text-white',
    bar: 'from-[#7b2cbf] to-[#d0143c]',
    spot: 'rgba(168, 85, 247, 0.24)',
  },
  green: {
    bg: 'from-emerald-500/18 via-[#181324]/55 to-[#131217]/50',
    border: 'border-white/15 hover:border-emerald-400/50',
    pill: 'bg-emerald-400 text-white shadow-sm shadow-emerald-500/40',
    text: 'text-white',
    bar: 'from-emerald-400 to-teal-500',
    spot: 'rgba(52, 211, 153, 0.22)',
  },
  amber: {
    bg: 'from-amber-500/18 via-[#181324]/55 to-[#131217]/50',
    border: 'border-white/15 hover:border-amber-400/50',
    pill: 'bg-amber-400 text-white shadow-sm shadow-amber-500/40',
    text: 'text-white',
    bar: 'from-amber-400 to-orange-500',
    spot: 'rgba(251, 191, 36, 0.22)',
  },
  red: {
    bg: 'from-[#d0143c]/24 via-[#181324]/55 to-[#131217]/50',
    border: 'border-white/15 hover:border-rose-400/55',
    pill: 'bg-[#d0143c] text-white shadow-sm shadow-rose-500/40',
    text: 'text-white',
    bar: 'from-[#d0143c] to-rose-500',
    spot: 'rgba(244, 63, 94, 0.24)',
  },
  slate: {
    bg: 'from-white/10 via-[#181324]/55 to-[#131217]/50',
    border: 'border-white/15 hover:border-white/30',
    pill: 'bg-slate-400 text-white',
    text: 'text-white',
    bar: 'from-slate-400 to-slate-500',
    spot: 'rgba(148, 163, 184, 0.18)',
  },
}

function SpringCounter({ value }: { value: number }) {
  const spring = useSpring(0, { stiffness: 75, damping: 18 })
  const display = useTransform(spring, (latest) => Math.round(latest).toLocaleString('es-CL'))
  useEffect(() => {
    spring.set(value)
  }, [value, spring])
  return <motion.span>{display}</motion.span>
}

export function Kpi({ label, value, hint, tone = 'slate' }: { label: string; value: ReactNode; hint?: string; tone?: Tone }) {
  const st = kpiStyles[tone]
  const mouseX = useMotionValue(0)
  const mouseY = useMotionValue(0)

  function onMouseMove({ currentTarget, clientX, clientY }: MouseEvent<HTMLDivElement>) {
    const { left, top } = currentTarget.getBoundingClientRect()
    mouseX.set(clientX - left)
    mouseY.set(clientY - top)
  }

  return (
    <motion.div
      onMouseMove={onMouseMove}
      initial={{ opacity: 0, y: 16, scale: 0.96 }}
      animate={{ opacity: 1, y: 0, scale: 1 }}
      whileHover={{ y: -5, scale: 1.02 }}
      transition={{ type: 'spring', stiffness: 320, damping: 22 }}
      className={cx(
        'group relative overflow-hidden rounded-2xl border bg-gradient-to-br p-4 shadow-[0_10px_30px_rgba(0,0,0,0.32),inset_0_1px_0_rgba(255,255,255,0.12)] backdrop-blur-xl transition-shadow hover:shadow-2xl',
        st.bg,
        st.border,
      )}
    >
      <motion.div
        className="pointer-events-none absolute -inset-px rounded-2xl opacity-0 transition duration-300 group-hover:opacity-100"
        style={{
          background: useMotionTemplate`radial-gradient(280px circle at ${mouseX}px ${mouseY}px, ${st.spot}, transparent 80%)`,
        }}
      />
      <div className={cx('absolute inset-x-0 top-0 h-1 bg-gradient-to-r', st.bar)} />
      <div className="relative z-10 flex items-center justify-between gap-2">
        <span className="text-xs font-semibold text-slate-200">{label}</span>
        <span className="relative flex h-2.5 w-2.5">
          <span className={cx('absolute inline-flex h-full w-full animate-ping rounded-full opacity-60', st.pill)} />
          <span className={cx('relative inline-flex h-2.5 w-2.5 rounded-full', st.pill)} />
        </span>
      </div>
      <div className={cx('relative z-10 mt-2 truncate text-2xl font-extrabold tracking-tight sm:text-3xl', st.text)}>
        {typeof value === 'number' ? <SpringCounter value={value} /> : value}
      </div>
      {hint && <div className="relative z-10 mt-1 text-xs font-medium text-slate-300/85">{hint}</div>}
    </motion.div>
  )
}

export function Empty({ children }: { children: ReactNode }) {
  return (
    <div className="rounded-2xl border border-dashed border-white/20 bg-white/[0.04] p-8 text-center text-sm text-slate-300 backdrop-blur-md">
      {children}
    </div>
  )
}

// ---------- Badges ----------
const tones: Record<Tone, string> = {
  slate: 'bg-slate-100 text-slate-700 ring-1 ring-slate-200',
  green: 'bg-emerald-100 text-emerald-800 ring-1 ring-emerald-300/70',
  red: 'bg-rose-100 text-rose-800 ring-1 ring-rose-300/70',
  amber: 'bg-amber-100 text-amber-900 ring-1 ring-amber-300/70',
  blue: 'bg-sky-100 text-sky-800 ring-1 ring-sky-300/70',
  violet: 'bg-violet-100 text-violet-800 ring-1 ring-violet-300/70',
}

export function Badge({ tone = 'slate', children }: { tone?: Tone; children: ReactNode }) {
  return (
    <span className={cx('inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-semibold', tones[tone])}>
      {children}
    </span>
  )
}

export const prioTone = { BAJA: 'slate', MEDIA: 'blue', ALTA: 'amber', URGENTE: 'red' } as const

// ---------- Formularios ----------
export const inputCls =
  'w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-pcg-green focus:outline-none focus:ring-2 focus:ring-pcg-green/20'

export function Field({ label, children, hint }: { label: string; children: ReactNode; hint?: string }) {
  return (
    <label className="block">
      <span className="mb-1 block text-xs font-semibold text-slate-600">{label}</span>
      {children}
      {hint && <span className="mt-1 block text-xs text-slate-400">{hint}</span>}
    </label>
  )
}

// ---------- Modal ----------
export function Modal({
  open,
  onClose,
  title,
  children,
  wide,
}: {
  open: boolean
  onClose: () => void
  title: string
  children: ReactNode
  wide?: boolean
}) {
  useEffect(() => {
    if (!open) return
    const h = (e: KeyboardEvent) => e.key === 'Escape' && onClose()
    window.addEventListener('keydown', h)
    return () => window.removeEventListener('keydown', h)
  }, [open, onClose])
  if (!open) return null
  return createPortal(
    <div
      className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-slate-950/60 px-3 pt-4 pb-8 backdrop-blur-sm sm:px-4 sm:pt-8 print:hidden"
      onMouseDown={onClose}
    >
      <motion.div
        initial={{ opacity: 0, scale: 0.96, y: -10 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        transition={{ duration: 0.18, ease: [0.23, 1, 0.32, 1] }}
        className={cx(
          'flex max-h-[88dvh] w-full flex-col overflow-hidden rounded-2xl bg-white shadow-2xl',
          wide ? 'max-w-3xl' : 'max-w-lg',
        )}
        onMouseDown={(e) => e.stopPropagation()}
      >
        <div className="h-1.5 w-full shrink-0 bg-gradient-to-r from-[#7b2cbf] via-[#a855f7] to-[#d0143c]" />
        <header className="flex shrink-0 items-center justify-between gap-2 border-b border-slate-100 px-4 py-3 sm:px-6 sm:py-4">
          <h2 className="truncate text-base font-bold text-slate-900 sm:text-lg">{title}</h2>
          <button
            onClick={onClose}
            className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl text-slate-400 hover:bg-slate-100 hover:text-slate-700"
            aria-label="Cerrar"
          >
            ✕
          </button>
        </header>
        <div className="overflow-y-auto p-4 sm:p-6">{children}</div>
      </motion.div>
    </div>,
    document.body,
  )
}

export function Avatar({
  name,
  color = '#64748b',
  size = 28,
  photo,
}: {
  name: string
  color?: string
  size?: number
  photo?: string
}) {
  const [imgErr, setImgErr] = useState(false)
  const norm = (name || '').toLowerCase()
  const resolvedPhoto =
    photo ||
    (norm.includes('javier')
      ? '/img/javier.jpeg'
      : norm.includes('yovylin')
        ? '/img/yovylin.jpeg'
        : undefined)

  if (resolvedPhoto && !imgErr) {
    return (
      <img
        src={resolvedPhoto}
        alt={name}
        onError={() => setImgErr(true)}
        className="inline-flex shrink-0 rounded-full object-cover shadow-xs ring-2 ring-white"
        style={{ width: size, height: size }}
        title={name}
      />
    )
  }

  const ini = (name || '?')
    .split(' ')
    .map((w) => w[0])
    .slice(0, 2)
    .join('')
    .toUpperCase()
  return (
    <span
      className="inline-flex shrink-0 items-center justify-center rounded-full font-bold text-white shadow-xs ring-2 ring-white"
      style={{ background: color, width: size, height: size, fontSize: size * 0.38 }}
      title={name}
    >
      {ini}
    </span>
  )
}

export function Table({ head, children }: { head: string[]; children: ReactNode }) {
  return (
    <motion.div
      initial={{ opacity: 0, y: 12 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.25 }}
      className="overflow-x-auto overscroll-x-contain rounded-2xl border border-white/15 bg-[#181324]/55 shadow-[0_12px_36px_rgba(0,0,0,0.35)] backdrop-blur-xl"
    >
      <table className="w-full min-w-[640px] text-left text-xs sm:text-sm">
        <thead className="bg-gradient-to-r from-[#131217] via-[#1f142d] to-[#3b1224] text-[11px] uppercase tracking-wider text-slate-100 sm:text-xs">
          <tr>
            {head.map((h) => (
              <th key={h} className="whitespace-nowrap px-3 py-3 font-semibold sm:px-4 sm:py-3.5">
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="divide-y divide-slate-100">{children}</tbody>
      </table>
    </motion.div>
  )
}

export const td = 'px-3 py-2.5 align-middle sm:px-4 sm:py-3.5'

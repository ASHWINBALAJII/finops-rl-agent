import { animate, motion, useInView, useMotionValue, useTransform } from 'framer-motion'
import { useEffect, useRef, type ReactNode } from 'react'
import { ACTION_META, type Action } from '../lib/api'

const EASE = [0.16, 1, 0.3, 1] as const

/** Content rises out of a blur as it scrolls into view. */
export function Reveal({
  children,
  delay = 0,
  y = 48,
  className,
}: {
  children: ReactNode
  delay?: number
  y?: number
  className?: string
}) {
  return (
    <motion.div
      className={className}
      initial={{ opacity: 0, y, filter: 'blur(10px)' }}
      whileInView={{ opacity: 1, y: 0, filter: 'blur(0px)' }}
      viewport={{ once: true, margin: '-80px' }}
      transition={{ duration: 1.1, delay, ease: EASE }}
    >
      {children}
    </motion.div>
  )
}

/** Headline that slides up word by word, each word masked by its own line. */
export function SplitText({ text, className, delay = 0 }: { text: string; className?: string; delay?: number }) {
  const words = text.split(' ')
  return (
    <span className={className} aria-label={text}>
      {words.map((w, i) => (
        <span key={i} className="inline-block overflow-hidden pb-[0.12em] align-bottom" aria-hidden>
          <motion.span
            className="inline-block"
            initial={{ y: '110%', rotate: 4 }}
            whileInView={{ y: '0%', rotate: 0 }}
            viewport={{ once: true }}
            transition={{ duration: 1.05, delay: delay + i * 0.06, ease: EASE }}
          >
            {w}
            {i < words.length - 1 ? '\u00a0' : ''}
          </motion.span>
        </span>
      ))}
    </span>
  )
}

export function CountUp({
  value,
  format,
  duration = 1.6,
}: {
  value: number
  format: (n: number) => string
  duration?: number
}) {
  const ref = useRef<HTMLSpanElement>(null)
  const inView = useInView(ref, { once: true })
  const mv = useMotionValue(0)
  const text = useTransform(mv, (v) => format(v))
  useEffect(() => {
    if (!inView) return
    const c = animate(mv, value, { duration, ease: EASE })
    return () => c.stop()
  }, [inView, value, duration, mv])
  return (
    <motion.span ref={ref} className="num">
      {text}
    </motion.span>
  )
}

export function Eyebrow({ children }: { children: ReactNode }) {
  return (
    <div className="mb-5 inline-flex items-center gap-2 rounded-full border hairline bg-white/[0.03] px-3 py-1 text-[11px] font-medium uppercase tracking-[0.18em] text-zinc-400">
      <span className="h-1.5 w-1.5 rounded-full bg-accent shadow-[0_0_12px_2px_rgb(94_234_212/0.6)]" />
      {children}
    </div>
  )
}

export function SectionHeading({
  eyebrow,
  title,
  sub,
}: {
  eyebrow: string
  title: string
  sub?: string
}) {
  return (
    <div className="mb-12 max-w-3xl">
      <Reveal>
        <Eyebrow>{eyebrow}</Eyebrow>
      </Reveal>
      <h2 className="text-4xl font-semibold leading-[1.05] tracking-[-0.035em] text-white md:text-[56px]">
        <SplitText text={title} />
      </h2>
      {sub && (
        <Reveal delay={0.15}>
          <p className="mt-5 max-w-2xl text-[17px] leading-relaxed text-zinc-400">{sub}</p>
        </Reveal>
      )}
    </div>
  )
}

export function ActionPill({ action, size = 'sm' }: { action: Action; size?: 'sm' | 'md' }) {
  const m = ACTION_META[action]
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full font-medium ${size === 'sm' ? 'px-2.5 py-0.5 text-xs' : 'px-3 py-1 text-sm'}`}
      style={{ color: m.color, background: m.bg }}
    >
      <span className="h-1.5 w-1.5 rounded-full" style={{ background: m.color }} />
      {m.label}
    </span>
  )
}

export function Card({ children, className = '' }: { children: ReactNode; className?: string }) {
  return <div className={`glass rounded-2xl ${className}`}>{children}</div>
}

export function RiskBar({ value }: { value: number }) {
  const color = value > 0.4 ? '#fb7185' : value > 0.15 ? '#fbbf24' : '#5eead4'
  return (
    <div className="flex items-center gap-2">
      <div className="h-1.5 w-16 overflow-hidden rounded-full bg-white/[0.06]">
        <motion.div
          className="h-full rounded-full"
          style={{ background: color }}
          initial={{ width: 0 }}
          whileInView={{ width: `${Math.min(100, value * 100)}%` }}
          viewport={{ once: true }}
          transition={{ duration: 1, ease: EASE }}
        />
      </div>
      <span className="num text-xs text-zinc-400">{Math.round(value * 100)}%</span>
    </div>
  )
}

// Small shared form pieces: inputs, buttons, the draft box and the risk gauge.
import { motion } from 'framer-motion'
import { Check, Copy, Loader2 } from 'lucide-react'
import { useEffect, useState, type ButtonHTMLAttributes, type InputHTMLAttributes, type ReactNode } from 'react'
import type { Draft } from '../lib/api'

export function Field({ label, hint, children, className = '' }: { label: string; hint?: string; children: ReactNode; className?: string }) {
  return (
    <label className={`block ${className}`}>
      <span className="mb-1.5 flex items-baseline justify-between text-[12px] font-medium text-zinc-400">
        {label}
        {hint && <span className="text-[11px] font-normal text-zinc-600">{hint}</span>}
      </span>
      {children}
    </label>
  )
}

const inputCls =
  'w-full rounded-lg border border-white/[0.08] bg-white/[0.025] px-3 py-2 text-sm text-zinc-100 outline-none transition-colors placeholder:text-zinc-600 focus:border-accent/50 focus:bg-white/[0.04] focus:ring-2 focus:ring-accent/15'

export function Input({ prefix, suffix, ...props }: InputHTMLAttributes<HTMLInputElement> & { prefix?: string; suffix?: string }) {
  if (!prefix && !suffix) return <input {...props} className={`${inputCls} ${props.className ?? ''}`} />
  return (
    <div className="relative">
      {prefix && <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-sm text-zinc-500">{prefix}</span>}
      <input {...props} className={`${inputCls} ${prefix ? 'pl-7' : ''} ${suffix ? 'pr-9' : ''} ${props.className ?? ''}`} />
      {suffix && <span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-sm text-zinc-500">{suffix}</span>}
    </div>
  )
}

export function Select({ value, onChange, options }: { value: string; onChange: (v: string) => void; options: string[] }) {
  return (
    <select value={value} onChange={(e) => onChange(e.target.value)} className={`${inputCls} appearance-none bg-[length:12px] bg-[right_12px_center] bg-no-repeat`}
      style={{ backgroundImage: "url(\"data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 12 12'%3E%3Cpath d='M3 4.5 6 7.5 9 4.5' stroke='%2371717a' fill='none' stroke-width='1.5'/%3E%3C/svg%3E\")" }}>
      {options.map((o) => (
        <option key={o} value={o} className="bg-ink-900">
          {o}
        </option>
      ))}
    </select>
  )
}

export function PrimaryButton({ loading, children, ...props }: ButtonHTMLAttributes<HTMLButtonElement> & { loading?: boolean }) {
  return (
    <button
      {...props}
      disabled={loading || props.disabled}
      className={`group relative inline-flex items-center justify-center gap-2 overflow-hidden rounded-xl bg-white px-5 py-2.5 text-sm font-semibold text-ink-950 transition-all hover:-translate-y-0.5 hover:shadow-[0_10px_30px_-10px_rgb(94_234_212/0.6)] disabled:translate-y-0 disabled:opacity-50 ${props.className ?? ''}`}
    >
      <span className="absolute inset-0 -translate-x-full bg-gradient-to-r from-transparent via-accent/25 to-transparent transition-transform duration-700 group-hover:translate-x-full" />
      {loading && <Loader2 className="h-4 w-4 animate-spin" />}
      <span className="relative flex items-center gap-2">{children}</span>
    </button>
  )
}

export function GhostButton(props: ButtonHTMLAttributes<HTMLButtonElement>) {
  return (
    <button
      {...props}
      className={`inline-flex items-center gap-1.5 rounded-lg border border-white/[0.08] px-3 py-1.5 text-xs text-zinc-300 transition-colors hover:border-white/20 hover:bg-white/[0.04] disabled:opacity-40 ${props.className ?? ''}`}
    />
  )
}

export function Typewriter({ text }: { text: string }) {
  const [n, setN] = useState(0)
  useEffect(() => {
    setN(0)
    const step = Math.max(2, Math.ceil(text.length / 160))
    const id = setInterval(() => setN((v) => (v >= text.length ? v : v + step)), 16)
    return () => clearInterval(id)
  }, [text])
  return (
    <>
      {text.slice(0, n)}
      {n < text.length && <span className="ml-0.5 inline-block h-4 w-[2px] translate-y-0.5 animate-pulse bg-accent" />}
    </>
  )
}

export function DraftBox({ draft, title }: { draft: Draft; title: string }) {
  const [copied, setCopied] = useState(false)
  return (
    <div className="rounded-2xl border hairline bg-white/[0.02] p-5">
      <div className="mb-3 flex items-center justify-between">
        <span className="text-sm font-medium text-zinc-200">{title}</span>
        <button
          onClick={() => {
            navigator.clipboard.writeText(draft.text)
            setCopied(true)
            setTimeout(() => setCopied(false), 1400)
          }}
          className="flex items-center gap-1.5 rounded-md px-2 py-1 text-xs text-zinc-400 hover:bg-white/[0.06] hover:text-white"
        >
          {copied ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
          {copied ? 'Copied' : 'Copy'}
        </button>
      </div>
      <pre className="whitespace-pre-wrap rounded-xl bg-ink-950 p-4 font-sans text-[13.5px] leading-relaxed text-zinc-200">
        <Typewriter text={draft.text} />
      </pre>
      <div className="mt-2 text-[11px] text-zinc-500">
        {draft.source === 'claude' ? `Drafted by ${draft.model}` : 'Drafted from a template using the invoice details'}
      </div>
    </div>
  )
}

/** Animated semicircle gauge for a probability. */
export function Gauge({ value, label }: { value: number; label: string }) {
  const color = value > 0.4 ? '#fb7185' : value > 0.15 ? '#fbbf24' : '#5eead4'
  const r = 70
  const c = Math.PI * r
  return (
    <div className="relative flex flex-col items-center">
      <svg viewBox="0 0 180 100" className="w-48">
        <path d="M20 90 A70 70 0 0 1 160 90" stroke="rgb(255 255 255 / 0.07)" strokeWidth="12" fill="none" strokeLinecap="round" />
        <motion.path
          d="M20 90 A70 70 0 0 1 160 90"
          stroke={color}
          strokeWidth="12"
          fill="none"
          strokeLinecap="round"
          strokeDasharray={c}
          initial={{ strokeDashoffset: c }}
          animate={{ strokeDashoffset: c * (1 - value) }}
          transition={{ duration: 1.2, ease: [0.16, 1, 0.3, 1] }}
          style={{ filter: `drop-shadow(0 0 8px ${color}66)` }}
        />
      </svg>
      <div className="absolute top-[46px] text-center">
        <div className="num text-3xl font-semibold tracking-tight text-white">{Math.round(value * 100)}%</div>
        <div className="text-[11px] uppercase tracking-[0.14em] text-zinc-500">{label}</div>
      </div>
    </div>
  )
}

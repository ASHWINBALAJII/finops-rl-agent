import { motion, useMotionValueEvent, useScroll } from 'framer-motion'
import { useState } from 'react'

const LINKS = [
  ['Workspace', '#workspace'],
  ['Worklist', '#worklist'],
  ['Policy', '#policy'],
  ['Tone', '#tone'],
  ['Risk', '#risk'],
] as const

export function Nav({ asOf }: { asOf?: string }) {
  const { scrollY } = useScroll()
  const [scrolled, setScrolled] = useState(false)
  useMotionValueEvent(scrollY, 'change', (v) => setScrolled(v > 24))

  return (
    <motion.header
      initial={{ y: -40, opacity: 0 }}
      animate={{ y: 0, opacity: 1 }}
      transition={{ duration: 0.9, ease: [0.16, 1, 0.3, 1] }}
      className="fixed inset-x-0 top-0 z-40 flex justify-center px-4 pt-4"
    >
      <nav
        className={`flex w-full max-w-6xl items-center justify-between rounded-2xl px-5 py-3 transition-all duration-500 ${
          scrolled ? 'glass shadow-[0_8px_40px_-12px_rgb(0_0_0/0.6)]' : 'border border-transparent'
        }`}
      >
        <a href="#top" className="flex items-center gap-2.5">
          <img src="/favicon.svg" alt="" className="h-7 w-7" />
          <span className="text-[15px] font-semibold tracking-tight text-white">Collections Copilot</span>
          <span className="hidden rounded-md border hairline px-1.5 py-0.5 text-[10px] font-medium uppercase tracking-wider text-zinc-500 sm:inline">
            for Peakflo
          </span>
        </a>
        <div className="hidden items-center gap-1 md:flex">
          {LINKS.map(([l, h]) => (
            <a
              key={h}
              href={h}
              className="rounded-lg px-3 py-1.5 text-sm text-zinc-400 transition-colors hover:bg-white/[0.05] hover:text-white"
            >
              {l}
            </a>
          ))}
        </div>
        <div className="flex items-center gap-2 text-xs text-zinc-500">
          <span className="relative flex h-2 w-2">
            <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-accent opacity-60" />
            <span className="relative inline-flex h-2 w-2 rounded-full bg-accent" />
          </span>
          <span className="num">Ledger as of {asOf ?? '—'}</span>
        </div>
      </nav>
    </motion.header>
  )
}

import { motion, useScroll, useSpring, useTransform } from 'framer-motion'
import { ArrowDown, Sparkles } from 'lucide-react'
import { useRef } from 'react'
import { usd, type Overview, type Policy, type WorkItem } from '../lib/api'
import { ActionPill, CountUp, Eyebrow, RiskBar, SplitText } from './ui'

const EASE = [0.16, 1, 0.3, 1] as const

export function Hero({ o, p, top }: { o: Overview; p: Policy; top: WorkItem[] }) {
  const ref = useRef<HTMLDivElement>(null)
  const { scrollYProgress } = useScroll({ target: ref, offset: ['start start', 'end start'] })
  const textY = useTransform(scrollYProgress, [0, 1], [0, -160])
  const textOpacity = useTransform(scrollYProgress, [0, 0.55], [1, 0])

  // product shot tilts up from the floor as you scroll toward it
  const shot = useRef<HTMLDivElement>(null)
  const { scrollYProgress: sp } = useScroll({ target: shot, offset: ['start end', 'center center'] })
  const s = useSpring(sp, { stiffness: 120, damping: 30, mass: 0.4 })
  const rotateX = useTransform(s, [0, 1], [32, 0])
  const scale = useTransform(s, [0, 1], [0.86, 1])
  const y = useTransform(s, [0, 1], [120, 0])
  const glow = useTransform(s, [0, 1], [0, 1])

  const daysSaved = p.rule.days_to_collect - p.rl.days_to_collect

  return (
    <section id="top" ref={ref} className="relative overflow-hidden pt-40">
      <div className="grid-bg pointer-events-none absolute inset-0" />
      <motion.div
        className="pointer-events-none absolute left-1/2 top-[-260px] h-[620px] w-[980px] -translate-x-1/2 rounded-full"
        style={{ background: 'radial-gradient(closest-side, rgb(129 140 248 / 0.22), transparent)' }}
        animate={{ scale: [1, 1.08, 1], opacity: [0.8, 1, 0.8] }}
        transition={{ duration: 9, repeat: Infinity, ease: 'easeInOut' }}
      />

      <motion.div style={{ y: textY, opacity: textOpacity }} className="relative mx-auto max-w-6xl px-6 text-center">
        <motion.div initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.9, ease: EASE }}>
          <Eyebrow>Reinforcement learning for accounts receivable</Eyebrow>
        </motion.div>
        <h1 className="mx-auto max-w-5xl text-[44px] font-semibold leading-[0.98] tracking-[-0.045em] md:text-[88px]">
          <SplitText text="Chase the right invoice," className="text-white" delay={0.1} />
          <br />
          <SplitText text="the right way, today." className="text-gradient" delay={0.35} />
        </h1>
        <motion.p
          initial={{ opacity: 0, y: 20, filter: 'blur(8px)' }}
          animate={{ opacity: 1, y: 0, filter: 'blur(0px)' }}
          transition={{ duration: 1.1, delay: 0.7, ease: EASE }}
          className="mx-auto mt-7 max-w-2xl text-lg leading-relaxed text-zinc-400"
        >
          A risk model scores every open invoice. A Q-learning agent picks the channel: wait, email, WhatsApp, call or
          escalate. A bandit learns the tone each customer responds to, and Claude writes the message. A second tool three-way matches vendor invoices before you pay them.
        </motion.p>

        <motion.div
          initial={{ opacity: 0, y: 24 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 1, delay: 0.9, ease: EASE }}
          className="mt-10 flex flex-wrap items-center justify-center gap-3"
        >
          <a
            href="#workspace"
            className="group inline-flex items-center gap-2 rounded-xl bg-white px-5 py-3 text-sm font-semibold text-ink-950 transition-transform hover:-translate-y-0.5"
          >
            <Sparkles className="h-4 w-4" /> Try it with your numbers
          </a>
          <a
            href="#worklist"
            className="inline-flex items-center gap-2 rounded-xl border hairline px-5 py-3 text-sm font-medium text-zinc-300 transition-colors hover:bg-white/[0.04]"
          >
            See the demo portfolio <ArrowDown className="h-4 w-4" />
          </a>
        </motion.div>

        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          transition={{ duration: 1.2, delay: 1.1 }}
          className="mx-auto mt-16 grid max-w-4xl grid-cols-2 gap-px overflow-hidden rounded-2xl border hairline bg-white/[0.06] md:grid-cols-4"
        >
          {[
            ['Open receivables', <CountUp key="a" value={o.total_ar} format={(n) => usd(n, true)} />],
            ['Overdue', <CountUp key="b" value={o.overdue_ar} format={(n) => usd(n, true)} />],
            ['DSO today', <CountUp key="c" value={o.dso} format={(n) => `${n.toFixed(1)}d`} />],
            [
              'Faster collection',
              <span key="d" className="text-accent">
                <CountUp value={daysSaved} format={(n) => `−${n.toFixed(1)}d`} />
              </span>,
            ],
          ].map(([label, val], i) => (
            <div key={i} className="bg-ink-950/80 px-6 py-5 text-left">
              <div className="text-[11px] uppercase tracking-[0.16em] text-zinc-500">{label}</div>
              <div className="mt-2 text-2xl font-semibold tracking-tight text-white md:text-[28px]">{val}</div>
            </div>
          ))}
        </motion.div>
      </motion.div>

      {/* product shot */}
      <div className="relative mx-auto mt-24 max-w-5xl px-6 [perspective:1400px]">
        <motion.div
          ref={shot}
          style={{ rotateX, scale, y, transformOrigin: 'center top' }}
          className="relative rounded-[22px] border hairline bg-ink-900/90 p-2 shadow-[0_40px_120px_-30px_rgb(0_0_0/0.9)]"
        >
          <motion.div
            style={{ opacity: glow }}
            className="pointer-events-none absolute -inset-px rounded-[22px] bg-[linear-gradient(120deg,rgb(129_140_248/0.5),transparent_30%,transparent_70%,rgb(94_234_212/0.45))] [mask:linear-gradient(#000_0_0)_content-box_exclude,linear-gradient(#000_0_0)] p-px"
          />
          <div className="rounded-2xl bg-ink-950 p-5">
            <div className="mb-4 flex items-center justify-between">
              <div className="flex gap-1.5">
                <span className="h-2.5 w-2.5 rounded-full bg-white/10" />
                <span className="h-2.5 w-2.5 rounded-full bg-white/10" />
                <span className="h-2.5 w-2.5 rounded-full bg-white/10" />
              </div>
              <span className="text-xs text-zinc-500">Top actions · agent recommendation</span>
            </div>
            <div className="divide-y divide-white/[0.05]">
              {top.map((w, i) => (
                <motion.div
                  key={w.invoice_id}
                  initial={{ opacity: 0, x: -20 }}
                  whileInView={{ opacity: 1, x: 0 }}
                  viewport={{ once: true }}
                  transition={{ delay: 0.2 + i * 0.08, duration: 0.8, ease: EASE }}
                  className="grid grid-cols-[1.6fr_1fr_1fr_1fr] items-center gap-4 py-3 text-sm"
                >
                  <div>
                    <div className="font-medium text-white">{w.customer}</div>
                    <div className="num text-xs text-zinc-500">
                      {w.invoice_id} · {w.days_overdue > 0 ? `${w.days_overdue}d overdue` : 'not due'}
                    </div>
                  </div>
                  <div className="num text-zinc-200">{usd(w.amount)}</div>
                  <RiskBar value={w.p_late30} />
                  <div className="text-right">
                    <ActionPill action={w.action} />
                  </div>
                </motion.div>
              ))}
            </div>
          </div>
        </motion.div>
      </div>
    </section>
  )
}

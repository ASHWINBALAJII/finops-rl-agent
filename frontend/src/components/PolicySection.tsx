// Shows what the RL agent learned and how it compares with a fixed reminder schedule.
import { motion } from 'framer-motion'
import { useState } from 'react'
import { CartesianGrid, Line, LineChart, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { ACTION_META, pct, RISK_LABEL, usd, type Policy, type PolicyStats } from '../lib/api'
import { Card, CountUp, Reveal, SectionHeading } from './ui'

const EASE = [0.16, 1, 0.3, 1] as const
const OVERDUE_LABEL = ['1–7d', '8–14d', '15–30d', '31–60d', '60d+']
const AMOUNT_LABEL = ['< $5k', '$5k–25k', '> $25k']
const TOUCH_LABEL = ['No reminders yet', '1–2 reminders', '3+ reminders']

type Metric = {
  key: keyof PolicyStats
  label: string
  fmt: (n: number) => string
  better: 'lower' | 'higher'
}

const METRICS: Metric[] = [
  { key: 'days_to_collect', label: 'Days to collect', fmt: (n) => `${n.toFixed(1)}d`, better: 'lower' },
  { key: 'default_rate', label: 'Invoices lost to default', fmt: (n) => pct(n), better: 'lower' },
  { key: 'collection_rate', label: 'Collected within 12 weeks', fmt: (n) => pct(n), better: 'higher' },
  { key: 'net_value_per_invoice_usd', label: 'Net value per invoice', fmt: (n) => usd(n), better: 'higher' },
  { key: 'touches_per_invoice', label: 'Contacts per invoice', fmt: (n) => n.toFixed(2), better: 'lower' },
  { key: 'cost_per_invoice', label: 'Collection cost per invoice', fmt: (n) => usd(n), better: 'lower' },
]

export function PolicySection({ p }: { p: Policy }) {
  const [amount, setAmount] = useState(1)
  const [touches, setTouches] = useState(0)
  const delta = p.rl.net_value_per_invoice_usd - p.rule.net_value_per_invoice_usd

  return (
    <section id="policy" className="relative mx-auto max-w-6xl px-6 py-32">
      <SectionHeading
        eyebrow="Q-learning policy"
        title="It learned when to wait, when to call, and when to push."
        sub={`The agent trained on ${(p.episodes / 1000).toFixed(0)}k simulated collection episodes. Customers pay, ignore reminders, get tired of repeat contact or default, based on hidden behaviour the agent never sees directly. Below, it is compared with a standard reminder calendar on ${(p.eval_episodes / 1000).toFixed(0)}k fresh episodes.`}
      />

      <div className="grid gap-4 md:grid-cols-[1.1fr_1fr]">
        <Reveal>
          <Card className="relative h-full overflow-hidden p-8">
            <div
              className="pointer-events-none absolute -right-24 -top-24 h-72 w-72 rounded-full"
              style={{ background: 'radial-gradient(closest-side, rgb(94 234 212 / 0.18), transparent)' }}
            />
            <div className="text-[11px] uppercase tracking-[0.16em] text-zinc-500">Value recovered vs. standard dunning</div>
            <div className="mt-3 text-6xl font-semibold tracking-[-0.04em] text-white md:text-7xl">
              <CountUp value={delta} format={(n) => `+${usd(n)}`} />
            </div>
            <div className="mt-2 text-zinc-400">per overdue invoice, net of contact costs and defaults</div>
            <div className="mt-8 grid grid-cols-2 gap-6 border-t hairline pt-6">
              <div>
                <div className="text-3xl font-semibold tracking-tight text-accent">
                  <CountUp value={p.rule.days_to_collect - p.rl.days_to_collect} format={(n) => `−${n.toFixed(1)} days`} />
                </div>
                <div className="mt-1 text-sm text-zinc-500">faster to collect</div>
              </div>
              <div>
                <div className="text-3xl font-semibold tracking-tight text-accent">
                  <CountUp
                    value={(1 - p.rl.default_rate / p.rule.default_rate) * 100}
                    format={(n) => `−${n.toFixed(0)}%`}
                  />
                </div>
                <div className="mt-1 text-sm text-zinc-500">fewer invoices lost to default</div>
              </div>
            </div>
          </Card>
        </Reveal>

        <Reveal delay={0.1}>
          <Card className="h-full p-2">
            <div className="grid grid-cols-[1.5fr_1fr_1fr] px-4 pb-2 pt-4 text-[11px] uppercase tracking-[0.14em] text-zinc-500">
              <span>Metric</span>
              <span className="text-right">Rules</span>
              <span className="text-right text-accent">RL agent</span>
            </div>
            {METRICS.map((m, i) => {
              const a = p.rule[m.key]
              const b = p.rl[m.key]
              const win = m.better === 'lower' ? b < a : b > a
              return (
                <motion.div
                  key={m.key}
                  initial={{ opacity: 0, x: 24 }}
                  whileInView={{ opacity: 1, x: 0 }}
                  viewport={{ once: true }}
                  transition={{ delay: 0.15 + i * 0.07, duration: 0.8, ease: EASE }}
                  className="grid grid-cols-[1.5fr_1fr_1fr] items-center rounded-xl px-4 py-3 text-sm odd:bg-white/[0.02]"
                >
                  <span className="text-zinc-300">{m.label}</span>
                  <span className="num text-right text-zinc-500">{m.fmt(a)}</span>
                  <span className={`num text-right font-medium ${win ? 'text-accent' : 'text-warn'}`}>{m.fmt(b)}</span>
                </motion.div>
              )
            })}
            <p className="px-4 pb-4 pt-3 text-xs leading-relaxed text-zinc-500">
              The agent spends more per invoice: it calls and escalates large, risky invoices earlier, because the
              defaults it avoids are worth far more than the calls cost.
            </p>
          </Card>
        </Reveal>
      </div>

      <Reveal className="mt-4">
        <Card className="p-6">
          <div className="mb-4 flex flex-wrap items-end justify-between gap-2">
            <div>
              <div className="text-sm font-medium text-zinc-200">Learning curve</div>
              <div className="text-xs text-zinc-500">
                Greedy-policy net value per invoice, measured on 3,000 held-out episodes during training
              </div>
            </div>
            <div className="flex items-center gap-4 text-xs text-zinc-400">
              <span className="flex items-center gap-2"><i className="h-0.5 w-5 bg-accent" />Q-learning</span>
              <span className="flex items-center gap-2"><i className="h-0 w-5 border-t border-dashed border-zinc-400" />Rule baseline</span>
            </div>
          </div>
          <div className="h-64">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={p.curve} margin={{ top: 8, right: 12, bottom: 0, left: 0 }}>
                <CartesianGrid stroke="rgb(255 255 255 / 0.05)" vertical={false} />
                <XAxis
                  dataKey="episode"
                  tickFormatter={(v: number) => `${Math.round(v / 1000)}k`}
                  tick={{ fill: '#71717a', fontSize: 11 }}
                  axisLine={false}
                  tickLine={false}
                />
                <YAxis
                  tickFormatter={(v: number) => usd(v)}
                  tick={{ fill: '#71717a', fontSize: 11 }}
                  axisLine={false}
                  tickLine={false}
                  width={70}
                  domain={['auto', 'auto']}
                />
                <Tooltip
                  contentStyle={{ background: '#10131a', border: '1px solid rgb(255 255 255 / 0.08)', borderRadius: 10, fontSize: 12 }}
                  labelFormatter={(v) => `Episode ${Number(v).toLocaleString()}`}
                  formatter={(v) => [usd(Number(v)), 'Net value / invoice']}
                />
                <ReferenceLine y={p.rule_curve_value} stroke="#a1a1aa" strokeDasharray="5 5" />
                <Line type="monotone" dataKey="net_value" stroke="#5eead4" strokeWidth={2.2} dot={false} animationDuration={2200} />
              </LineChart>
            </ResponsiveContainer>
          </div>
        </Card>
      </Reveal>

      <Reveal className="mt-4">
        <Card className="p-6">
          <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
            <div>
              <div className="text-sm font-medium text-zinc-200">The learned policy</div>
              <div className="text-xs text-zinc-500">Best action for each state. Change invoice size and reminder count to see it adapt.</div>
            </div>
            <div className="flex flex-wrap gap-2">
              <Seg options={AMOUNT_LABEL} value={amount} onChange={setAmount} />
              <Seg options={TOUCH_LABEL} value={touches} onChange={setTouches} />
            </div>
          </div>
          <div className="grid grid-cols-[90px_repeat(3,1fr)] gap-1.5">
            <div />
            {RISK_LABEL.map((r) => (
              <div key={r} className="pb-1 text-center text-[11px] uppercase tracking-[0.14em] text-zinc-500">
                {r} risk
              </div>
            ))}
            {OVERDUE_LABEL.map((ol, o) => (
              <Row key={ol} label={ol} cells={[0, 1, 2].map((r) => p.heatmap.find((h) => h.risk === r && h.overdue === o && h.amount === amount && h.touches === touches)!)} />
            ))}
          </div>
          <div className="mt-4 flex flex-wrap gap-4 text-xs text-zinc-500">
            {p.actions.map((a) => (
              <span key={a} className="flex items-center gap-2">
                <i className="h-2.5 w-2.5 rounded" style={{ background: ACTION_META[a].color }} />
                {ACTION_META[a].label}
              </span>
            ))}
            <span className="ml-auto">Faded cells: states the agent rarely visited</span>
          </div>
        </Card>
      </Reveal>
    </section>
  )
}

function Row({ label, cells }: { label: string; cells: Policy['heatmap'] }) {
  return (
    <>
      <div className="flex items-center text-xs text-zinc-400">{label} overdue</div>
      {cells.map((c, i) => (
        <motion.div
          key={`${i}-${c.action}-${c.amount}-${c.touches}`}
          initial={{ opacity: 0, scale: 0.9 }}
          animate={{ opacity: c.visits < 200 ? 0.35 : 1, scale: 1 }}
          transition={{ duration: 0.45, ease: EASE, delay: i * 0.04 }}
          className="flex h-12 items-center justify-center rounded-lg text-xs font-medium"
          style={{ background: ACTION_META[c.action].bg, color: ACTION_META[c.action].color, boxShadow: `inset 0 0 0 1px ${ACTION_META[c.action].color}22` }}
          title={`${c.visits.toLocaleString()} visits`}
        >
          {ACTION_META[c.action].label}
        </motion.div>
      ))}
    </>
  )
}

function Seg({ options, value, onChange }: { options: string[]; value: number; onChange: (i: number) => void }) {
  return (
    <div className="flex rounded-lg border hairline bg-white/[0.02] p-0.5">
      {options.map((o, i) => (
        <button
          key={o}
          onClick={() => onChange(i)}
          className={`rounded-md px-2.5 py-1 text-xs transition-colors ${value === i ? 'bg-white/[0.09] text-white' : 'text-zinc-500 hover:text-zinc-300'}`}
        >
          {o}
        </button>
      ))}
    </div>
  )
}

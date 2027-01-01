// Shows how good the late-payment risk model is and what drives it.
import { motion } from 'framer-motion'
import { Area, AreaChart, Bar, BarChart, CartesianGrid, Cell, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { usd, type Overview } from '../lib/api'
import { Card, CountUp, Reveal, SectionHeading } from './ui'

const EASE = [0.16, 1, 0.3, 1] as const
const AGING_COLORS = ['#5eead4', '#818cf8', '#fbbf24', '#fb923c', '#fb7185']
const FEATURE_LABEL: Record<string, string> = {
  logit_late30: 'Customer late history (smoothed)',
  mean_late_capped: 'Average days late',
  big_invoice: 'Invoice > 1.6× usual size',
  mid_invoice: 'Invoice 1.15–1.6× usual size',
  lunar_new_year: 'Issued Jan–Feb (Lunar New Year)',
  quarter_end: 'Issued at quarter end',
  short_terms: 'Short payment terms (≤14d)',
}
const tip = { background: '#10131a', border: '1px solid rgb(255 255 255 / 0.08)', borderRadius: 10, fontSize: 12 }

export function RiskSection({ o }: { o: Overview }) {
  const m = o.risk_metrics
  const coefs = [...m.coefficients].sort((a, b) => Math.abs(b.weight) - Math.abs(a.weight))
  const maxW = Math.max(...coefs.map((c) => Math.abs(c.weight)))

  return (
    <section id="risk" className="relative mx-auto max-w-6xl px-6 py-32">
      <SectionHeading
        eyebrow="Risk model & cash forecast"
        title="A risk score a finance team can read."
        sub="A logistic model predicts the chance each invoice ends up more than 30 days late, using only history available at the time the invoice was issued. We tested it on an out-of-time window, ending early enough that late invoices have had time to be paid."
      />

      <div className="grid gap-4 md:grid-cols-3">
        {[
          ['ROC-AUC (out of time)', m.auc, (n: number) => n.toFixed(3), `naive history rule: ${m.auc_naive}`],
          ['Ceiling with hidden truth', m.auc_ceiling ?? 0, (n: number) => n.toFixed(3), 'if you knew true reliability'],
          ['Days-late error (MAE)', m.mae_days, (n: number) => `${n.toFixed(1)}d`, `${m.n_train.toLocaleString()} train · ${m.n_test.toLocaleString()} test`],
        ].map(([label, v, f, sub], i) => (
          <Reveal key={String(label)} delay={i * 0.08}>
            <Card className="p-6">
              <div className="text-[11px] uppercase tracking-[0.16em] text-zinc-500">{label as string}</div>
              <div className="mt-2 text-4xl font-semibold tracking-tight text-white">
                <CountUp value={v as number} format={f as (n: number) => string} />
              </div>
              <div className="mt-1 text-xs text-zinc-500">{sub as string}</div>
            </Card>
          </Reveal>
        ))}
      </div>

      <div className="mt-4 grid gap-4 md:grid-cols-2">
        <Reveal>
          <Card className="h-full p-6">
            <div className="text-sm font-medium text-zinc-200">What drives late payment</div>
            <div className="mb-5 text-xs text-zinc-500">Standardised logistic coefficients</div>
            <div className="space-y-3">
              {coefs.map((c, i) => (
                <div key={c.feature} className="grid grid-cols-[1fr_1fr] items-center gap-4 text-xs">
                  <span className="text-zinc-400">{FEATURE_LABEL[c.feature] ?? c.feature}</span>
                  <div className="relative h-2 rounded-full bg-white/[0.04]">
                    <div className="absolute inset-y-0 left-1/2 w-px bg-white/10" />
                    <motion.div
                      className="absolute inset-y-0 rounded-full"
                      style={{
                        background: c.weight > 0 ? '#fb7185' : '#5eead4',
                        [c.weight > 0 ? 'left' : 'right']: '50%',
                      }}
                      initial={{ width: 0 }}
                      whileInView={{ width: `${(Math.abs(c.weight) / maxW) * 50}%` }}
                      viewport={{ once: true }}
                      transition={{ duration: 1, delay: i * 0.06, ease: EASE }}
                    />
                  </div>
                </div>
              ))}
            </div>
            <div className="mt-4 flex justify-between text-[11px] text-zinc-500">
              <span>← pays faster</span>
              <span>pays later →</span>
            </div>
          </Card>
        </Reveal>

        <Reveal delay={0.1}>
          <Card className="h-full p-6">
            <div className="text-sm font-medium text-zinc-200">Receivables aging</div>
            <div className="mb-4 text-xs text-zinc-500">
              {usd(o.at_risk_ar, true)} of receivables at risk of running more than 30 days late
            </div>
            <div className="h-56">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={o.aging} margin={{ left: -8, right: 4 }}>
                  <CartesianGrid stroke="rgb(255 255 255 / 0.05)" vertical={false} />
                  <XAxis dataKey="bucket" tick={{ fill: '#71717a', fontSize: 11 }} axisLine={false} tickLine={false} />
                  <YAxis tickFormatter={(v: number) => usd(v, true)} tick={{ fill: '#71717a', fontSize: 11 }} axisLine={false} tickLine={false} />
                  <Tooltip cursor={{ fill: 'rgb(255 255 255 / 0.03)' }} contentStyle={tip} formatter={(v) => [usd(Number(v)), 'Open']} />
                  <Bar dataKey="amount" radius={[6, 6, 0, 0]} animationDuration={1400}>
                    {o.aging.map((a, i) => (
                      <Cell key={a.bucket} fill={AGING_COLORS[i]} />
                    ))}
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            </div>
          </Card>
        </Reveal>
      </div>

      <Reveal className="mt-4">
        <Card className="p-6">
          <div className="text-sm font-medium text-zinc-200">12-week cash-in forecast</div>
          <div className="mb-4 text-xs text-zinc-500">Expected payment week for each open invoice, from the days-late regressor</div>
          <div className="h-60">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={o.forecast} margin={{ left: -4, right: 8 }}>
                <defs>
                  <linearGradient id="cash" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor="#818cf8" stopOpacity={0.4} />
                    <stop offset="100%" stopColor="#818cf8" stopOpacity={0} />
                  </linearGradient>
                </defs>
                <CartesianGrid stroke="rgb(255 255 255 / 0.05)" vertical={false} />
                <XAxis dataKey="week" tickFormatter={(w: number) => `W${w + 1}`} tick={{ fill: '#71717a', fontSize: 11 }} axisLine={false} tickLine={false} />
                <YAxis tickFormatter={(v: number) => usd(v, true)} tick={{ fill: '#71717a', fontSize: 11 }} axisLine={false} tickLine={false} />
                <Tooltip contentStyle={tip} labelFormatter={(w) => `Week ${Number(w) + 1}`} formatter={(v) => [usd(Number(v)), 'Expected cash-in']} />
                <Area type="monotone" dataKey="amount" stroke="#818cf8" strokeWidth={2.2} fill="url(#cash)" animationDuration={2000} />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </Card>
      </Reveal>
    </section>
  )
}

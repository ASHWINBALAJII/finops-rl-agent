// Shows how the tone bandit learned which tone works for each customer group.
import { motion } from 'framer-motion'
import { useState } from 'react'
import { Area, AreaChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { RISK_LABEL, type Bandit } from '../lib/api'
import { Card, Reveal, SectionHeading } from './ui'

const EASE = [0.16, 1, 0.3, 1] as const
const TONE_COLOR = { friendly: '#5eead4', neutral: '#818cf8', firm: '#fb7185' } as const
const SEGMENTS = ['Enterprise', 'Mid-Market', 'SMB']

export function ToneSection({ b }: { b: Bandit }) {
  const [seg, setSeg] = useState('SMB')
  const ctx = b.contexts.filter((c) => c.segment === seg)
  const last = b.regret[b.regret.length - 1]

  return (
    <section id="tone" className="relative mx-auto max-w-6xl px-6 py-32">
      <SectionHeading
        eyebrow="Thompson-sampling bandit"
        title="Friendly or firm? It learned that too."
        sub={`Each message goes out in one of three tones. A Beta-Bernoulli bandit per customer segment and risk level tracks which tone gets paid within 14 days, and shifts traffic toward the winner as evidence builds. After ${b.rounds.toLocaleString()} messages, its regret is ${Math.round((1 - last.regret / last.random_regret) * 100)}% lower than picking tones at random.`}
      />

      <div className="grid gap-4 md:grid-cols-[1.2fr_1fr]">
        <Reveal>
          <Card className="h-full p-6">
            <div className="mb-6 flex items-center justify-between">
              <div className="text-sm font-medium text-zinc-200">Posterior P(paid within 14 days)</div>
              <div className="flex rounded-lg border hairline bg-white/[0.02] p-0.5">
                {SEGMENTS.map((s) => (
                  <button
                    key={s}
                    onClick={() => setSeg(s)}
                    className={`rounded-md px-2.5 py-1 text-xs transition-colors ${seg === s ? 'bg-white/[0.09] text-white' : 'text-zinc-500 hover:text-zinc-300'}`}
                  >
                    {s}
                  </button>
                ))}
              </div>
            </div>
            <div className="space-y-6">
              {ctx.map((c) => (
                <div key={`${seg}-${c.risk}`}>
                  <div className="mb-2 flex items-center justify-between text-xs">
                    <span className="text-zinc-400">{RISK_LABEL[c.risk]} risk</span>
                    <span className="text-zinc-500">
                      best: <span style={{ color: TONE_COLOR[c.best] }}>{c.best}</span>
                    </span>
                  </div>
                  <div className="space-y-1.5">
                    {c.arms.map((a, i) => (
                      <div key={a.tone} className="grid grid-cols-[64px_1fr_92px] items-center gap-3 text-xs">
                        <span className="text-zinc-400">{a.tone}</span>
                        <div className="relative h-2.5 rounded-full bg-white/[0.05]">
                          <motion.div
                            className="absolute inset-y-0 rounded-full opacity-25"
                            style={{ background: TONE_COLOR[a.tone] }}
                            initial={{ left: '0%', width: '0%' }}
                            animate={{ left: `${a.lo * 100}%`, width: `${(a.hi - a.lo) * 100}%` }}
                            transition={{ duration: 0.9, ease: EASE, delay: i * 0.05 }}
                          />
                          <motion.div
                            className="absolute top-1/2 h-3.5 w-1 -translate-y-1/2 rounded-full"
                            style={{ background: TONE_COLOR[a.tone], boxShadow: `0 0 10px ${TONE_COLOR[a.tone]}` }}
                            initial={{ left: '0%' }}
                            animate={{ left: `${a.mean * 100}%` }}
                            transition={{ duration: 0.9, ease: EASE, delay: i * 0.05 }}
                          />
                        </div>
                        <span className="num text-right text-zinc-500">
                          {(a.mean * 100).toFixed(0)}% · {a.pulls.toLocaleString()}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              ))}
            </div>
            <div className="mt-5 text-[11px] text-zinc-500">Marker: posterior mean. Band: 95% credible interval. Number: messages sent in that tone.</div>
          </Card>
        </Reveal>

        <Reveal delay={0.1}>
          <Card className="h-full p-6">
            <div className="text-sm font-medium text-zinc-200">Cumulative regret</div>
            <div className="mb-4 text-xs text-zinc-500">Payments lost against always choosing the best tone</div>
            <div className="h-72">
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={b.regret} margin={{ top: 8, right: 8, bottom: 0, left: -12 }}>
                  <defs>
                    <linearGradient id="g1" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="0%" stopColor="#5eead4" stopOpacity={0.35} />
                      <stop offset="100%" stopColor="#5eead4" stopOpacity={0} />
                    </linearGradient>
                    <linearGradient id="g2" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="0%" stopColor="#fb7185" stopOpacity={0.18} />
                      <stop offset="100%" stopColor="#fb7185" stopOpacity={0} />
                    </linearGradient>
                  </defs>
                  <CartesianGrid stroke="rgb(255 255 255 / 0.05)" vertical={false} />
                  <XAxis dataKey="round" tickFormatter={(v: number) => `${v / 1000}k`} tick={{ fill: '#71717a', fontSize: 11 }} axisLine={false} tickLine={false} />
                  <YAxis tick={{ fill: '#71717a', fontSize: 11 }} axisLine={false} tickLine={false} />
                  <Tooltip
                    contentStyle={{ background: '#10131a', border: '1px solid rgb(255 255 255 / 0.08)', borderRadius: 10, fontSize: 12 }}
                    labelFormatter={(v) => `${Number(v).toLocaleString()} messages`}
                  />
                  <Area type="monotone" dataKey="random_regret" name="Random tone" stroke="#fb7185" fill="url(#g2)" strokeWidth={1.5} strokeDasharray="4 4" animationDuration={2000} />
                  <Area type="monotone" dataKey="regret" name="Bandit" stroke="#5eead4" fill="url(#g1)" strokeWidth={2.2} animationDuration={2000} />
                </AreaChart>
              </ResponsiveContainer>
            </div>
          </Card>
        </Reveal>
      </div>
    </section>
  )
}

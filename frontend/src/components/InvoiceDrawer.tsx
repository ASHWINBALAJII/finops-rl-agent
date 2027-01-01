// Side panel with the full story for one invoice from the demo portfolio.
import { AnimatePresence, motion } from 'framer-motion'
import { Check, Copy, Loader2, Sparkles, X } from 'lucide-react'
import { useEffect, useState } from 'react'
import { Bar, BarChart, Cell, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { ACTION_META, api, usd, type Action, type Customer, type Draft, type Policy, type WorkItem } from '../lib/api'
import { ActionPill } from './ui'

const EASE = [0.16, 1, 0.3, 1] as const

function Typewriter({ text }: { text: string }) {
  const [n, setN] = useState(0)
  useEffect(() => {
    setN(0)
    const id = setInterval(() => setN((v) => (v >= text.length ? v : v + Math.max(2, Math.ceil(text.length / 160)))), 16)
    return () => clearInterval(id)
  }, [text])
  return (
    <>
      {text.slice(0, n)}
      {n < text.length && <span className="ml-0.5 inline-block h-4 w-[2px] translate-y-0.5 animate-pulse bg-accent" />}
    </>
  )
}

export function InvoiceDrawer({ item, policy, onClose }: { item: WorkItem | null; policy: Policy; onClose: () => void }) {
  const [cust, setCust] = useState<Customer | null>(null)
  const [draft, setDraft] = useState<Draft | null>(null)
  const [loading, setLoading] = useState(false)
  const [copied, setCopied] = useState(false)

  useEffect(() => {
    setDraft(null)
    setCust(null)
    if (item) api.customer(item.customer_id).then(setCust).catch(() => setCust(null))
  }, [item])

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose()
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])

  const generate = async () => {
    if (!item) return
    setLoading(true)
    try {
      setDraft(await api.draft(item.invoice_id))
    } finally {
      setLoading(false)
    }
  }

  // All Q-values are negative (they are costs), so we show how much
  // better each action is than the worst one.
  const qMin = item?.q_values ? Math.min(...item.q_values) : 0
  const qData =
    item?.q_values?.map((q, i) => ({
      action: policy.actions[i] as Action,
      value: +((q - qMin) * 100).toFixed(2),
      raw: +(q * 100).toFixed(2),
    })) ?? []
  const best = item?.q_values ? policy.actions[item.q_values.indexOf(Math.max(...item.q_values))] : null

  return (
    <AnimatePresence>
      {item && (
        <>
          <motion.div
            key="scrim"
            className="fixed inset-0 z-50 bg-black/60 backdrop-blur-[2px]"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={onClose}
          />
          <motion.aside
            key="panel"
            data-lenis-prevent
            initial={{ x: '100%', opacity: 0.6 }}
            animate={{ x: 0, opacity: 1 }}
            exit={{ x: '100%', opacity: 0.6 }}
            transition={{ duration: 0.7, ease: EASE }}
            className="scrollbar-thin fixed right-0 top-0 z-50 h-full w-full max-w-[560px] overflow-y-auto border-l hairline bg-ink-900 shadow-[-40px_0_120px_-20px_rgb(0_0_0/0.8)]"
          >
            <div className="sticky top-0 z-10 flex items-center justify-between border-b hairline bg-ink-900/85 px-6 py-4 backdrop-blur-xl">
              <div>
                <div className="num text-xs text-zinc-500">{item.invoice_id}</div>
                <div className="text-lg font-semibold tracking-tight text-white">{item.customer}</div>
              </div>
              <button onClick={onClose} className="rounded-lg p-2 text-zinc-400 hover:bg-white/[0.06] hover:text-white">
                <X className="h-5 w-5" />
              </button>
            </div>

            <motion.div
              className="space-y-6 p-6"
              initial="h"
              animate="s"
              variants={{ s: { transition: { staggerChildren: 0.06, delayChildren: 0.2 } } }}
            >
              {[
                <div key="facts" className="grid grid-cols-3 gap-3">
                  {[
                    ['Amount', usd(item.amount)],
                    ['Overdue', item.days_overdue > 0 ? `${item.days_overdue} days` : `due in ${-item.days_overdue}d`],
                    ['P(>30d late)', `${Math.round(item.p_late30 * 100)}%`],
                    ['Due', item.due],
                    ['Expected pay', item.expected_pay_date],
                    ['Reminders sent', String(item.touches)],
                  ].map(([k, v]) => (
                    <div key={k} className="rounded-xl border hairline bg-white/[0.02] p-3">
                      <div className="text-[10px] uppercase tracking-[0.14em] text-zinc-500">{k}</div>
                      <div className="num mt-1 text-[15px] font-medium text-zinc-100">{v}</div>
                    </div>
                  ))}
                </div>,

                <div key="decision" className="rounded-2xl border hairline bg-white/[0.02] p-5">
                  <div className="mb-1 flex items-center justify-between">
                    <span className="text-sm font-medium text-zinc-200">Agent decision</span>
                    <ActionPill action={item.action} size="md" />
                  </div>
                  <p className="text-sm text-zinc-400">
                    {item.q_values
                      ? `Q-values are the learned long-run value of each action, as a share of the invoice net of contact costs, carrying cost and expected losses, for invoices in this state: risk bucket, days overdue, reminders sent and size. Bars show each action's advantage over the worst, in percentage points; the agent picks the highest. The "${item.tone}" tone comes from the bandit's estimate for ${item.segment} customers.`
                      : `Rule for invoices not yet due: ${item.reason}.`}
                  </p>
                  {item.q_values && (
                    <div className="mt-4 h-44">
                      <ResponsiveContainer width="100%" height="100%">
                        <BarChart data={qData} layout="vertical" margin={{ left: 8, right: 16 }}>
                          <XAxis type="number" hide domain={[0, 'dataMax']} />
                          <YAxis
                            type="category"
                            dataKey="action"
                            width={74}
                            tickLine={false}
                            axisLine={false}
                            tick={{ fill: '#a1a1aa', fontSize: 12 }}
                            tickFormatter={(a: Action) => ACTION_META[a].label}
                          />
                                                    <Tooltip
                            cursor={{ fill: 'rgb(255 255 255 / 0.03)' }}
                            contentStyle={{ background: '#10131a', border: '1px solid rgb(255 255 255 / 0.08)', borderRadius: 10, fontSize: 12 }}
                            formatter={(v, _n, e) => [`+${v} pts vs worst (Q = ${(e.payload as { raw: number }).raw}%)`, 'Advantage']}
                          />
                          <Bar dataKey="value" radius={[4, 4, 4, 4]} barSize={14} animationDuration={900} minPointSize={3} label={{ position: 'right', fill: '#71717a', fontSize: 11, formatter: (v: unknown) => `+${v}` }}>
                            {qData.map((d) => (
                              <Cell key={d.action} fill={d.action === best ? ACTION_META[d.action].color : 'rgb(255 255 255 / 0.12)'} />
                            ))}
                          </Bar>
                        </BarChart>
                      </ResponsiveContainer>
                    </div>
                  )}
                </div>,

                <div key="history" className="rounded-2xl border hairline bg-white/[0.02] p-5">
                  <div className="mb-3 flex items-center justify-between text-sm">
                    <span className="font-medium text-zinc-200">Payment history</span>
                    <span className="text-xs text-zinc-500">
                      {cust ? `${cust.terms}-day terms · ${cust.segment}` : '…'}
                    </span>
                  </div>
                  <div className="flex h-20 items-end gap-1">
                    {(cust?.history ?? []).map((h, i) => (
                      <motion.div
                        key={h.invoice_id}
                        title={`${h.invoice_id}: ${h.days_late}d late`}
                        className="flex-1 rounded-t"
                        style={{ background: h.days_late > 30 ? '#fb7185' : h.days_late > 0 ? '#fbbf24' : '#5eead4' }}
                        initial={{ height: 0 }}
                        animate={{ height: `${Math.min(100, 12 + Math.max(0, h.days_late) * 1.2)}%` }}
                        transition={{ delay: 0.3 + i * 0.03, duration: 0.7, ease: EASE }}
                      />
                    ))}
                  </div>
                  <div className="mt-2 flex gap-4 text-[11px] text-zinc-500">
                    <span className="flex items-center gap-1.5"><i className="h-2 w-2 rounded-sm bg-accent" />on time</span>
                    <span className="flex items-center gap-1.5"><i className="h-2 w-2 rounded-sm bg-warn" />1–30d late</span>
                    <span className="flex items-center gap-1.5"><i className="h-2 w-2 rounded-sm bg-bad" />30d+ late</span>
                  </div>
                </div>,

                <div key="draft" className="rounded-2xl border hairline bg-white/[0.02] p-5">
                  <div className="mb-3 flex items-center justify-between">
                    <span className="text-sm font-medium text-zinc-200">
                      {ACTION_META[item.action].label === 'Call' ? 'Call script' : 'Message'} · {item.tone}
                    </span>
                    {draft && (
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
                    )}
                  </div>
                  {!draft ? (
                    <button
                      disabled={loading || item.action === 'wait'}
                      onClick={generate}
                      className="flex w-full items-center justify-center gap-2 rounded-xl bg-white py-3 text-sm font-semibold text-ink-950 transition-opacity disabled:opacity-40"
                    >
                      {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : <Sparkles className="h-4 w-4" />}
                      {item.action === 'wait' ? 'No message needed today' : loading ? 'Drafting…' : 'Draft with Claude'}
                    </button>
                  ) : (
                    <>
                      <pre className="whitespace-pre-wrap rounded-xl bg-ink-950 p-4 font-sans text-[13.5px] leading-relaxed text-zinc-200">
                        <Typewriter text={draft.text} />
                      </pre>
                      <div className="mt-2 text-[11px] text-zinc-500">
                        {draft.source === 'claude' ? `Drafted by ${draft.model}` : 'Drafted from a template using the invoice details'}
                      </div>
                    </>
                  )}
                </div>,
              ].map((el, i) => (
                <motion.div
                  key={i}
                  variants={{ h: { opacity: 0, y: 24 }, s: { opacity: 1, y: 0, transition: { duration: 0.7, ease: EASE } } }}
                >
                  {el}
                </motion.div>
              ))}
            </motion.div>
          </motion.aside>
        </>
      )}
    </AnimatePresence>
  )
}

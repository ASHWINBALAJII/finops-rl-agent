// Demo portfolio: every open invoice, ranked by how much acting today is worth.
import { AnimatePresence, LayoutGroup, motion } from 'framer-motion'
import { ChevronRight, Search } from 'lucide-react'
import { useMemo, useState } from 'react'
import { ACTION_META, usd, type Action, type WorkItem } from '../lib/api'
import { ActionPill, Card, Reveal, RiskBar, SectionHeading } from './ui'

const FILTERS: (Action | 'all')[] = ['all', 'call', 'whatsapp', 'email', 'escalate', 'wait']
const PAGE = 14

export function Worklist({ items, onOpen }: { items: WorkItem[]; onOpen: (w: WorkItem) => void }) {
  const [filter, setFilter] = useState<Action | 'all'>('all')
  const [q, setQ] = useState('')
  const [limit, setLimit] = useState(PAGE)

  const counts = useMemo(() => {
    const c: Record<string, number> = { all: items.length }
    for (const w of items) c[w.action] = (c[w.action] ?? 0) + 1
    return c
  }, [items])

  const rows = useMemo(
    () =>
      items.filter(
        (w) =>
          (filter === 'all' || w.action === filter) &&
          (q === '' || `${w.customer} ${w.invoice_id}`.toLowerCase().includes(q.toLowerCase())),
      ),
    [items, filter, q],
  )

  const gain = items.reduce((s, w) => s + w.expected_gain_usd, 0)

  return (
    <section id="worklist" className="relative mx-auto max-w-6xl px-6 py-32">
      <SectionHeading
        eyebrow="Today's worklist"
        title="Every open invoice, ranked and routed."
        sub={`${items.length} open invoices sorted by value at risk. The agent's action, the learned tone and the expected gain from acting today (${usd(gain, true)} in total) come with each one. Click a row to see why and draft the message.`}
      />

      <Reveal>
        <Card className="overflow-hidden">
          <div className="flex flex-col gap-3 border-b hairline p-4 md:flex-row md:items-center md:justify-between">
            <LayoutGroup>
              <div className="flex flex-wrap gap-1">
                {FILTERS.map((f) => (
                  <button
                    key={f}
                    onClick={() => {
                      setFilter(f)
                      setLimit(PAGE)
                    }}
                    className="relative rounded-lg px-3 py-1.5 text-sm transition-colors"
                    style={{ color: filter === f ? '#fff' : '#a1a1aa' }}
                  >
                    {filter === f && (
                      <motion.span
                        layoutId="filter-pill"
                        className="absolute inset-0 rounded-lg bg-white/[0.08]"
                        transition={{ type: 'spring', stiffness: 380, damping: 32 }}
                      />
                    )}
                    <span className="relative flex items-center gap-2">
                      {f !== 'all' && (
                        <span className="h-1.5 w-1.5 rounded-full" style={{ background: ACTION_META[f].color }} />
                      )}
                      {f === 'all' ? 'All' : ACTION_META[f].label}
                      <span className="num text-xs text-zinc-500">{counts[f] ?? 0}</span>
                    </span>
                  </button>
                ))}
              </div>
            </LayoutGroup>
            <label className="flex items-center gap-2 rounded-lg border hairline bg-white/[0.02] px-3 py-1.5 text-sm text-zinc-400 focus-within:border-white/20">
              <Search className="h-4 w-4" />
              <input
                value={q}
                onChange={(e) => setQ(e.target.value)}
                placeholder="Search customer or invoice"
                className="w-56 bg-transparent text-zinc-200 outline-none placeholder:text-zinc-600"
              />
            </label>
          </div>

          <div className="hidden grid-cols-[2fr_1fr_0.9fr_1fr_1fr_0.9fr_24px] gap-4 border-b hairline px-5 py-2.5 text-[11px] font-medium uppercase tracking-[0.12em] text-zinc-500 md:grid">
            <div>Customer</div>
            <div className="text-right">Amount</div>
            <div>Overdue</div>
            <div>Late risk</div>
            <div>Action</div>
            <div className="text-right">Gain today</div>
            <div />
          </div>

          <motion.div layout className="divide-y divide-white/[0.045]">
            <AnimatePresence mode="popLayout" initial={false}>
              {rows.slice(0, limit).map((w, i) => (
                <motion.button
                  layout
                  key={w.invoice_id}
                  initial={{ opacity: 0, y: 16 }}
                  animate={{ opacity: 1, y: 0, transition: { delay: Math.min(i, 10) * 0.025, duration: 0.5 } }}
                  exit={{ opacity: 0, transition: { duration: 0.15 } }}
                  onClick={() => onOpen(w)}
                  className="group grid w-full grid-cols-2 items-center gap-4 px-5 py-3.5 text-left text-sm transition-colors hover:bg-white/[0.025] md:grid-cols-[2fr_1fr_0.9fr_1fr_1fr_0.9fr_24px]"
                >
                  <div className="min-w-0">
                    <div className="truncate font-medium text-zinc-100">{w.customer}</div>
                    <div className="num mt-0.5 truncate text-xs text-zinc-500">
                      {w.invoice_id} · {w.segment} · {w.country}
                    </div>
                  </div>
                  <div className="num text-right text-zinc-200">{usd(w.amount)}</div>
                  <div className="num">
                    {w.days_overdue > 0 ? (
                      <span className={w.days_overdue > 60 ? 'text-bad' : w.days_overdue > 30 ? 'text-warn' : 'text-zinc-300'}>
                        {w.days_overdue}d
                      </span>
                    ) : (
                      <span className="text-zinc-500">due in {-w.days_overdue}d</span>
                    )}
                  </div>
                  <RiskBar value={w.p_late30} />
                  <div className="flex items-center gap-2">
                    <ActionPill action={w.action} />
                    {w.action !== 'wait' && <span className="hidden text-xs text-zinc-500 lg:inline">{w.tone}</span>}
                  </div>
                  <div className="num text-right text-zinc-300">
                    {w.expected_gain_usd > 0 ? `+${usd(w.expected_gain_usd)}` : '—'}
                  </div>
                  <ChevronRight className="hidden h-4 w-4 text-zinc-600 transition-transform group-hover:translate-x-0.5 group-hover:text-zinc-300 md:block" />
                </motion.button>
              ))}
            </AnimatePresence>
          </motion.div>

          <div className="flex items-center justify-between border-t hairline px-5 py-3 text-xs text-zinc-500">
            <span className="num">
              Showing {Math.min(limit, rows.length)} of {rows.length}
            </span>
            {limit < rows.length && (
              <button onClick={() => setLimit((l) => l + PAGE * 2)} className="rounded-md px-2 py-1 text-zinc-300 hover:bg-white/[0.05]">
                Show more
              </button>
            )}
          </div>
        </Card>
      </Reveal>
    </section>
  )
}

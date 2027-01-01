// Tool 1: customers paying late. Type an invoice (or paste a CSV) and get the next action + a message.
import { AnimatePresence, motion } from 'framer-motion'
import { AlertCircle, ArrowRight, CalendarClock, FileSpreadsheet, Receipt, TrendingUp } from 'lucide-react'
import { useState } from 'react'
import { ACTION_META, tools, usd, type Action, type ArInput, type ArResult } from '../lib/api'
import { DraftBox, Field, Gauge, GhostButton, Input, PrimaryButton, Select } from './form'
import { ActionPill } from './ui'

const EASE = [0.16, 1, 0.3, 1] as const
const today = new Date().toISOString().slice(0, 10)
const daysAgo = (d: number) => new Date(Date.now() - d * 864e5).toISOString().slice(0, 10)

const EXAMPLES: { name: string; data: Partial<ArInput> }[] = [
  {
    name: 'Big invoice, slow payer',
    data: { customer: 'Harbor Foods', contact: 'Mei', invoice_id: 'INV-20931', segment: 'Mid-Market', country: 'SG', amount: '48000', due_date: daysAgo(42), terms: '30', reminders_sent: '1', past_invoices: '14', avg_days_late: '19', pct_over_30: '35', typical_amount: '22000' },
  },
  {
    name: 'Reliable enterprise, just due',
    data: { customer: 'Lion City Logistics', contact: 'Daniel', invoice_id: 'INV-20944', segment: 'Enterprise', country: 'SG', amount: '61000', due_date: daysAgo(5), terms: '60', reminders_sent: '0', past_invoices: '30', avg_days_late: '1', pct_over_30: '3', typical_amount: '58000' },
  },
  {
    name: 'Chronic late SMB',
    data: { customer: 'Batik Express', contact: 'Rizal', invoice_id: 'INV-20950', segment: 'SMB', country: 'ID', amount: '3400', due_date: daysAgo(70), terms: '14', reminders_sent: '4', past_invoices: '22', avg_days_late: '38', pct_over_30: '55', typical_amount: '2900' },
  },
]

const EMPTY: ArInput = {
  customer: '', contact: '', invoice_id: '', segment: 'Mid-Market', country: 'SG', amount: '', due_date: today, terms: '30',
  reminders_sent: '0', past_invoices: '0', avg_days_late: '0', pct_over_30: '0', typical_amount: '', as_of: today,
}

const SAMPLE_CSV = `customer,invoice_id,amount,due_date,terms,segment,reminders_sent,past_invoices,avg_days_late,pct_over_30,typical_amount
Harbor Foods,INV-1001,48000,${daysAgo(42)},30,Mid-Market,1,14,19,35,22000
Lion City Logistics,INV-1002,61000,${daysAgo(5)},60,Enterprise,0,30,1,3,58000
Batik Express,INV-1003,3400,${daysAgo(70)},14,SMB,4,22,38,55,2900
Mekong Cold Chain,INV-1004,15500,${daysAgo(18)},45,Mid-Market,1,9,12,20,14000
Coral Marketplace,INV-1005,8200,${daysAgo(-6)},30,SMB,0,11,27,45,4000
Sunda Pharma,INV-1006,94000,${daysAgo(33)},60,Enterprise,2,18,8,10,60000`

export function CollectionsTool() {
  const [mode, setMode] = useState<'single' | 'batch'>('single')
  const [form, setForm] = useState<ArInput>({ ...EMPTY, ...EXAMPLES[0].data })
  const [res, setRes] = useState<ArResult | null>(null)
  const [csv, setCsv] = useState(SAMPLE_CSV)
  const [rows, setRows] = useState<ArResult[] | null>(null)
  const [loading, setLoading] = useState(false)
  const [err, setErr] = useState<string | null>(null)

  const set = (k: keyof ArInput) => (v: string) => setForm((f) => ({ ...f, [k]: v }))
  const on = (k: keyof ArInput) => (e: React.ChangeEvent<HTMLInputElement>) => set(k)(e.target.value)

  const analyze = async (input = form) => {
    setErr(null)
    if (!Number(input.amount)) return setErr('Enter the invoice amount.')
    setLoading(true)
    try {
      setRes(await tools.arScore(input))
    } catch (e) {
      setErr((e as Error).message)
    } finally {
      setLoading(false)
    }
  }

  const scoreCsv = async () => {
    setErr(null)
    setLoading(true)
    try {
      setRows(await tools.arBatch(csv, form.as_of))
    } catch (e) {
      setErr((e as Error).message)
    } finally {
      setLoading(false)
    }
  }

  const openRow = (r: ArResult) => {
    const lines = csv.trim().split('\n')
    const head = lines[0].split(',').map((h) => h.trim().toLowerCase().replace(/ /g, '_'))
    const rec = lines.slice(1).map((l) => Object.fromEntries(l.split(',').map((v, i) => [head[i], v.trim()])))
    const src = rec.find((x) => x.invoice_id === r.invoice_id)
    if (!src) return
    const next = { ...EMPTY, ...src, as_of: form.as_of } as ArInput
    setForm(next)
    setMode('single')
    analyze(next)
  }

  return (
    <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.15fr)]">
      {/* ---------------- input */}
      <div className="glass rounded-2xl p-6">
        <div className="mb-5 flex items-center justify-between">
          <div className="flex rounded-lg border hairline bg-white/[0.02] p-0.5">
            {([['single', 'One invoice', Receipt], ['batch', 'Aging report (CSV)', FileSpreadsheet]] as const).map(([k, l, Icon]) => (
              <button key={k} onClick={() => setMode(k)}
                className={`flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs transition-colors ${mode === k ? 'bg-white/[0.09] text-white' : 'text-zinc-500 hover:text-zinc-300'}`}>
                <Icon className="h-3.5 w-3.5" /> {l}
              </button>
            ))}
          </div>
          <Field label="" className="w-40">
            <Input type="date" value={form.as_of} onChange={on('as_of')} title="Today's date for the analysis" />
          </Field>
        </div>

        <AnimatePresence mode="wait" initial={false}>
          {mode === 'single' ? (
            <motion.div key="single" initial={{ opacity: 0, x: -16 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: 16 }} transition={{ duration: 0.35, ease: EASE }}>
              <div className="mb-5 flex flex-wrap gap-2">
                <span className="self-center text-xs text-zinc-500">Try:</span>
                {EXAMPLES.map((ex) => (
                  <GhostButton key={ex.name} onClick={() => { const n = { ...EMPTY, ...ex.data, as_of: form.as_of }; setForm(n); analyze(n) }}>
                    {ex.name}
                  </GhostButton>
                ))}
                <GhostButton onClick={() => { setForm({ ...EMPTY, as_of: form.as_of }); setRes(null) }}>Clear</GhostButton>
              </div>

              <Group title="Customer">
                <Field label="Company"><Input value={form.customer} onChange={on('customer')} placeholder="Harbor Foods" /></Field>
                <Field label="Contact name"><Input value={form.contact} onChange={on('contact')} placeholder="Mei" /></Field>
                <Field label="Segment"><Select value={form.segment} onChange={set('segment')} options={['Enterprise', 'Mid-Market', 'SMB']} /></Field>
                <Field label="Country"><Select value={form.country} onChange={set('country')} options={['SG', 'ID', 'PH', 'MY', 'VN', 'TH']} /></Field>
              </Group>
              <Group title="Invoice">
                <Field label="Invoice #"><Input value={form.invoice_id} onChange={on('invoice_id')} placeholder="INV-20931" /></Field>
                <Field label="Amount"><Input prefix="$" inputMode="decimal" value={form.amount} onChange={on('amount')} placeholder="48000" /></Field>
                <Field label="Due date"><Input type="date" value={form.due_date} onChange={on('due_date')} /></Field>
                <Field label="Payment terms"><Input suffix="d" inputMode="numeric" value={form.terms} onChange={on('terms')} /></Field>
              </Group>
              <Group title="Payment history">
                <Field label="Past invoices paid"><Input inputMode="numeric" value={form.past_invoices} onChange={on('past_invoices')} /></Field>
                <Field label="Avg days late"><Input suffix="d" inputMode="decimal" value={form.avg_days_late} onChange={on('avg_days_late')} /></Field>
                <Field label="Paid 30+ days late"><Input suffix="%" inputMode="decimal" value={form.pct_over_30} onChange={on('pct_over_30')} /></Field>
                <Field label="Typical invoice"><Input prefix="$" inputMode="decimal" value={form.typical_amount} onChange={on('typical_amount')} /></Field>
                <Field label="Reminders already sent"><Input inputMode="numeric" value={form.reminders_sent} onChange={on('reminders_sent')} /></Field>
              </Group>
              <div className="mt-6 flex items-center justify-between">
                {err ? <span className="flex items-center gap-1.5 text-xs text-bad"><AlertCircle className="h-3.5 w-3.5" />{err}</span> : <span className="text-xs text-zinc-600">Nothing leaves your machine except the Claude draft request.</span>}
                <PrimaryButton loading={loading} onClick={() => analyze()}>
                  Decide next action <ArrowRight className="h-4 w-4" />
                </PrimaryButton>
              </div>
            </motion.div>
          ) : (
            <motion.div key="batch" initial={{ opacity: 0, x: 16 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: -16 }} transition={{ duration: 0.35, ease: EASE }}>
              <p className="mb-3 text-sm text-zinc-400">
                Paste an aging report. Required columns: <code className="text-accent">amount, due_date</code>. Optional:
                customer, invoice_id, terms, segment, reminders_sent, past_invoices, avg_days_late, pct_over_30, typical_amount.
              </p>
              <textarea
                value={csv}
                onChange={(e) => setCsv(e.target.value)}
                data-lenis-prevent
                spellCheck={false}
                className="scrollbar-thin h-72 w-full resize-none rounded-xl border border-white/[0.08] bg-ink-950 p-4 font-mono text-[12px] leading-relaxed text-zinc-300 outline-none focus:border-accent/50"
              />
              <div className="mt-4 flex items-center justify-between">
                <div className="flex gap-2">
                  <GhostButton onClick={() => setCsv(SAMPLE_CSV)}>Load sample</GhostButton>
                  <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-white/[0.08] px-3 py-1.5 text-xs text-zinc-300 hover:bg-white/[0.04]">
                    Upload .csv
                    <input type="file" accept=".csv,text/csv" className="hidden" onChange={async (e) => { const f = e.target.files?.[0]; if (f) setCsv(await f.text()) }} />
                  </label>
                </div>
                <PrimaryButton loading={loading} onClick={scoreCsv}>
                  Rank &amp; route <ArrowRight className="h-4 w-4" />
                </PrimaryButton>
              </div>
              {err && <div className="mt-3 flex items-center gap-1.5 text-xs text-bad"><AlertCircle className="h-3.5 w-3.5" />{err}</div>}
            </motion.div>
          )}
        </AnimatePresence>
      </div>

      {/* ---------------- output */}
      <div className="min-h-[560px]">
        <AnimatePresence mode="wait">
          {mode === 'batch' && rows ? (
            <BatchResult key="batch" rows={rows} onOpen={openRow} />
          ) : mode === 'single' && res ? (
            <SingleResult key={`${res.invoice_id}-${res.amount}-${res.due}-${res.touches}-${res.p_late30}`} r={res} />
          ) : (
            <Empty key="empty" text={mode === 'single' ? 'Enter an invoice, or pick an example, to see what the agent would do today.' : 'Paste or upload an aging report to rank it.'} />
          )}
        </AnimatePresence>
      </div>
    </div>
  )
}

function Group({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="mb-5">
      <div className="mb-2.5 text-[11px] font-medium uppercase tracking-[0.14em] text-zinc-500">{title}</div>
      <div className="grid grid-cols-2 gap-3">{children}</div>
    </div>
  )
}

export function Empty({ text }: { text: string }) {
  return (
    <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
      className="grid h-full min-h-[560px] place-items-center rounded-2xl border border-dashed border-white/[0.08] p-10 text-center text-sm text-zinc-500">
      <div>
        <motion.div className="mx-auto mb-4 h-12 w-12 rounded-2xl border hairline bg-white/[0.03]"
          animate={{ rotate: [0, 8, -8, 0], y: [0, -4, 0] }} transition={{ duration: 4, repeat: Infinity, ease: 'easeInOut' }} />
        {text}
      </div>
    </motion.div>
  )
}

const stagger = { s: { transition: { staggerChildren: 0.07 } } }
const item = { h: { opacity: 0, y: 24, filter: 'blur(6px)' }, s: { opacity: 1, y: 0, filter: 'blur(0px)', transition: { duration: 0.7, ease: EASE } } }

function SingleResult({ r }: { r: ArResult }) {
  const verb: Record<Action, string> = {
    wait: 'No action today for',
    email: 'Email',
    whatsapp: 'WhatsApp',
    call: 'Call',
    escalate: 'Escalate',
  }
  const qMin = r.q_values ? Math.min(...r.q_values) : 0
  const qMax = r.q_values ? Math.max(...r.q_values) : 1
  return (
    <motion.div variants={stagger} initial="h" animate="s" exit={{ opacity: 0, y: -12, transition: { duration: 0.2 } }} className="space-y-4">
      <motion.div variants={item} className="glass relative overflow-hidden rounded-2xl p-6">
        <div className="pointer-events-none absolute -right-20 -top-20 h-60 w-60 rounded-full"
          style={{ background: `radial-gradient(closest-side, ${ACTION_META[r.action].color}33, transparent)` }} />
        <div className="flex flex-wrap items-start justify-between gap-6">
          <div className="max-w-sm">
            <div className="text-[11px] uppercase tracking-[0.16em] text-zinc-500">Recommended today</div>
            <div className="mt-2 text-[28px] font-semibold leading-tight tracking-tight text-white">
              {verb[r.action]} {r.action === 'wait' ? r.customer : <>{r.contact} at {r.customer}</>}
            </div>
            <div className="mt-3 flex flex-wrap items-center gap-2">
              <ActionPill action={r.action} size="md" />
              {r.action !== 'wait' && <span className="rounded-full bg-white/[0.05] px-3 py-1 text-sm text-zinc-300">{r.tone} tone</span>}
            </div>
            <p className="mt-3 text-sm text-zinc-400">{r.reason}</p>
          </div>
          <Gauge value={r.p_late30} label={`${r.risk_level} risk`} />
        </div>
        <div className="mt-6 grid grid-cols-3 gap-3 border-t hairline pt-5">
          <Stat icon={<CalendarClock className="h-4 w-4" />} label="Expected payment" value={r.expected_pay_date} />
          <Stat icon={<Receipt className="h-4 w-4" />} label="Days overdue" value={r.days_overdue > 0 ? `${r.days_overdue}` : `due in ${-r.days_overdue}d`} />
          <Stat icon={<TrendingUp className="h-4 w-4" />} label="Gain from acting" value={r.expected_gain_usd > 0 ? `+${usd(r.expected_gain_usd)}` : '—'} />
        </div>
      </motion.div>

      <div className="grid gap-4 md:grid-cols-2">
        <motion.div variants={item} className="rounded-2xl border hairline bg-white/[0.02] p-5">
          <div className="mb-3 text-sm font-medium text-zinc-200">Why this invoice is risky</div>
          {r.drivers.length ? (
            <ul className="space-y-2">
              {r.drivers.map((d) => (
                <li key={d} className="flex gap-2 text-sm text-zinc-400"><span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-warn" />{d}</li>
              ))}
            </ul>
          ) : <div className="text-sm text-zinc-500">No strong risk signals.</div>}
        </motion.div>
        <motion.div variants={item} className="rounded-2xl border hairline bg-white/[0.02] p-5">
          <div className="mb-1 text-sm font-medium text-zinc-200">RL agent's options</div>
          <div className="mb-3 text-[11px] text-zinc-500">Q-value advantage over the worst action (pts of invoice value)</div>
          {r.q_values ? (
            <div className="space-y-2">
              {r.actions.map((a, i) => {
                const v = (r.q_values![i] - qMin) / (qMax - qMin || 1)
                const best = r.q_values![i] === qMax
                return (
                  <div key={a} className="grid grid-cols-[70px_1fr_44px] items-center gap-2 text-xs">
                    <span className={best ? 'text-white' : 'text-zinc-500'}>{ACTION_META[a].label}</span>
                    <div className="h-2 rounded-full bg-white/[0.05]">
                      <motion.div className="h-full rounded-full" style={{ background: best ? ACTION_META[a].color : 'rgb(255 255 255 / 0.15)' }}
                        initial={{ width: 0 }} animate={{ width: `${Math.max(3, v * 100)}%` }} transition={{ duration: 0.9, delay: 0.2 + i * 0.05, ease: EASE }} />
                    </div>
                    <span className="num text-right text-zinc-500">+{((r.q_values![i] - qMin) * 100).toFixed(2)}</span>
                  </div>
                )
              })}
            </div>
          ) : <div className="text-sm text-zinc-500">Not overdue yet, so a simple pre-due rule applies.</div>}
        </motion.div>
      </div>

      {r.draft && (
        <motion.div variants={item}>
          <DraftBox draft={r.draft} title={`${r.action === 'call' ? 'Call script' : ACTION_META[r.action].label + ' message'} · ${r.tone}`} />
        </motion.div>
      )}
    </motion.div>
  )
}

function Stat({ icon, label, value }: { icon: React.ReactNode; label: string; value: string }) {
  return (
    <div>
      <div className="flex items-center gap-1.5 text-[11px] uppercase tracking-[0.12em] text-zinc-500">{icon}{label}</div>
      <div className="num mt-1 text-[17px] font-medium text-white">{value}</div>
    </div>
  )
}

function BatchResult({ rows, onOpen }: { rows: ArResult[]; onOpen: (r: ArResult) => void }) {
  const ok = rows.filter((r) => !r.error)
  const total = ok.reduce((s, r) => s + r.amount, 0)
  const atRisk = ok.reduce((s, r) => s + r.amount * r.p_late30, 0)
  const gain = ok.reduce((s, r) => s + r.expected_gain_usd, 0)
  return (
    <motion.div variants={stagger} initial="h" animate="s" exit={{ opacity: 0 }} className="space-y-4">
      <motion.div variants={item} className="grid grid-cols-3 gap-3">
        {[['Receivables', usd(total, true)], ['At risk (30d+ late)', usd(atRisk, true)], ['Gain from acting today', `+${usd(gain, true)}`]].map(([l, v]) => (
          <div key={l} className="glass rounded-2xl p-4">
            <div className="text-[11px] uppercase tracking-[0.12em] text-zinc-500">{l}</div>
            <div className="num mt-1 text-2xl font-semibold tracking-tight text-white">{v}</div>
          </div>
        ))}
      </motion.div>
      <motion.div variants={item} className="glass overflow-hidden rounded-2xl">
        <div className="grid grid-cols-[1.6fr_1fr_0.8fr_0.8fr_1fr] gap-3 border-b hairline px-5 py-2.5 text-[11px] uppercase tracking-[0.12em] text-zinc-500">
          <span>Customer</span><span className="text-right">Amount</span><span>Overdue</span><span>Risk</span><span>Action</span>
        </div>
        {ok.map((r, i) => (
          <motion.button key={r.invoice_id} onClick={() => onOpen(r)}
            initial={{ opacity: 0, x: 24 }} animate={{ opacity: 1, x: 0 }} transition={{ delay: 0.15 + i * 0.05, duration: 0.6, ease: EASE }}
            className="group grid w-full grid-cols-[1.6fr_1fr_0.8fr_0.8fr_1fr] items-center gap-3 border-b border-white/[0.04] px-5 py-3 text-left text-sm hover:bg-white/[0.03]">
            <span className="min-w-0">
              <span className="block truncate text-zinc-100">{i + 1}. {r.customer}</span>
              <span className="num text-xs text-zinc-500">{r.invoice_id}</span>
            </span>
            <span className="num text-right text-zinc-200">{usd(r.amount)}</span>
            <span className="num text-zinc-400">{r.days_overdue > 0 ? `${r.days_overdue}d` : 'not due'}</span>
            <span className="num text-zinc-400">{Math.round(r.p_late30 * 100)}%</span>
            <span className="flex items-center justify-between"><ActionPill action={r.action} /><ArrowRight className="h-3.5 w-3.5 text-zinc-600 group-hover:text-zinc-300" /></span>
          </motion.button>
        ))}
        {rows.filter((r) => r.error).map((r) => (
          <div key={r.invoice_id} className="px-5 py-2 text-xs text-bad">{r.invoice_id}: {r.error}</div>
        ))}
        <div className="px-5 py-3 text-xs text-zinc-500">Click a row to open it with the full explanation and a drafted message.</div>
      </motion.div>
    </motion.div>
  )
}

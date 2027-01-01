// Tool 2: vendor invoices. Compare PO, goods receipt and invoice, then decide what to pay.
import { AnimatePresence, motion } from 'framer-motion'
import { AlertCircle, ArrowRight, CheckCircle2, ClipboardPaste, Plus, ShieldAlert, Trash2, XCircle } from 'lucide-react'
import { useState } from 'react'
import { tools, usd, type ApDoc, type ApLine, type ApResult } from '../lib/api'
import { Empty } from './CollectionsTool'
import { DraftBox, Field, GhostButton, Input, PrimaryButton } from './form'

const EASE = [0.16, 1, 0.3, 1] as const
type DocKey = 'po' | 'receipt' | 'invoice'

const MESSY: Record<DocKey, ApDoc> = {
  po: {
    number: 'PO-4471', vendor: 'Straits Packaging Pte Ltd',
    lines: [
      { sku: 'BOX-12', description: 'Corrugated box 12in', qty: 500, unit_price: 1.3 },
      { sku: 'TAPE-48', description: 'Packing tape 48mm', qty: 120, unit_price: 2.1 },
      { sku: 'PAL-STD', description: 'Wooden pallet', qty: 40, unit_price: 18.5 },
      { sku: 'WRAP-500', description: 'Stretch wrap 500mm', qty: 60, unit_price: 9.8 },
    ],
  },
  receipt: {
    number: 'GRN-9920',
    lines: [
      { sku: 'BOX-12', qty: 500 },
      { sku: 'TAPE-48', qty: 100 },
      { sku: 'PAL-STD', qty: 40 },
      { sku: 'WRAP-500', qty: 60 },
    ],
  },
  invoice: {
    number: 'SP-88213', vendor: 'Straits Packaging Pte Ltd', tax: 207.0, total: 2535.0,
    lines: [
      { sku: 'BOX-12', description: 'Corrugated box 12in', qty: 500, unit_price: 1.35 },
      { sku: 'TAPE-48', description: 'Packing tape 48mm', qty: 120, unit_price: 2.1 },
      { sku: 'PAL-STD', description: 'Wooden pallet', qty: 40, unit_price: 18.5 },
      { sku: 'WRAP-500', description: 'Stretch wrap 500mm', qty: 60, unit_price: 9.8 },
      { sku: 'FUEL-SUR', description: 'Fuel surcharge', qty: 1, unit_price: 45 },
    ],
  },
}

const CLEAN: Record<DocKey, ApDoc> = {
  po: { number: 'PO-4502', vendor: 'Mekong Office Supplies', lines: [{ sku: 'PAPER-A4', description: 'A4 paper, box', qty: 80, unit_price: 24 }, { sku: 'TONER-K', description: 'Black toner', qty: 12, unit_price: 65 }] },
  receipt: { number: 'GRN-9951', lines: [{ sku: 'PAPER-A4', qty: 80 }, { sku: 'TONER-K', qty: 12 }] },
  invoice: { number: 'MOS-3310', vendor: 'Mekong Office Supplies', tax: 242.1, total: 2932.1, lines: [{ sku: 'PAPER-A4', description: 'A4 paper, box', qty: 80, unit_price: 24 }, { sku: 'TONER-K', description: 'Black toner', qty: 12, unit_price: 65 }] },
}

const SAMPLE_TEXT = `Vendor: Straits Packaging Pte Ltd
Invoice No: SP-88213
Date: 2026-12-18

BOX-12    Corrugated box 12in     500 x 1.35
TAPE-48   Packing tape 48mm       120 x 2.10
PAL-STD   Wooden pallet            40 x 18.50
WRAP-500  Stretch wrap 500mm       60 x 9.80
FUEL-SUR  Fuel surcharge            1 x 45.00

GST 9%: 207.00
Total: 2535.00`

const clone = (d: Record<DocKey, ApDoc>) => JSON.parse(JSON.stringify(d)) as Record<DocKey, ApDoc>

export function MatchTool() {
  const [docs, setDocs] = useState<Record<DocKey, ApDoc>>(clone(MESSY))
  const [tab, setTab] = useState<DocKey>('invoice')
  const [tol, setTol] = useState({ price_pct: 2, qty_pct: 0 })
  const [res, setRes] = useState<ApResult | null>(null)
  const [loading, setLoading] = useState(false)
  const [err, setErr] = useState<string | null>(null)
  const [paste, setPaste] = useState<string | null>(null)
  const [pasteNote, setPasteNote] = useState<string | null>(null)

  const upd = (k: DocKey, patch: Partial<ApDoc>) => setDocs((d) => ({ ...d, [k]: { ...d[k], ...patch } }))
  const updLine = (k: DocKey, i: number, patch: Partial<ApLine>) =>
    setDocs((d) => ({ ...d, [k]: { ...d[k], lines: d[k].lines.map((l, j) => (j === i ? { ...l, ...patch } : l)) } }))

  const run = async (d = docs) => {
    setErr(null)
    setLoading(true)
    try {
      setRes(await tools.apMatch(d.po, d.receipt, d.invoice, tol))
    } catch (e) {
      setErr((e as Error).message)
    } finally {
      setLoading(false)
    }
  }

  const extract = async () => {
    if (!paste) return
    setLoading(true)
    setErr(null)
    try {
      const { invoice, source } = await tools.apExtract(paste)
      if (!invoice.lines.length) throw new Error('No line items found. Use lines like "SKU  description  qty x price".')
      upd('invoice', invoice)
      setTab('invoice')
      setPaste(null)
      setPasteNote(`Extracted ${invoice.lines.length} lines ${source === 'claude' ? 'with Claude' : 'with the built-in parser'}. Check them, then run the match.`)
    } catch (e) {
      setErr((e as Error).message)
    } finally {
      setLoading(false)
    }
  }

  const doc = docs[tab]
  const showPrice = tab !== 'receipt'

  return (
    <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.15fr)]">
      {/* ---------------- input */}
      <div className="glass rounded-2xl p-6">
        <div className="mb-5 flex flex-wrap items-center gap-2">
          <span className="text-xs text-zinc-500">Try:</span>
          <GhostButton onClick={() => { const d = clone(MESSY); setDocs(d); run(d) }}>Invoice with problems</GhostButton>
          <GhostButton onClick={() => { const d = clone(CLEAN); setDocs(d); run(d) }}>Clean invoice</GhostButton>
          <GhostButton onClick={() => setPaste(SAMPLE_TEXT)}><ClipboardPaste className="h-3.5 w-3.5" />Paste invoice text</GhostButton>
        </div>

        <div className="mb-4 flex rounded-xl border hairline bg-white/[0.02] p-1">
          {(['po', 'receipt', 'invoice'] as DocKey[]).map((k) => (
            <button key={k} onClick={() => setTab(k)} className="relative flex-1 rounded-lg px-3 py-2 text-sm">
              {tab === k && <motion.span layoutId="doc-tab" className="absolute inset-0 rounded-lg bg-white/[0.08]" transition={{ type: 'spring', stiffness: 380, damping: 32 }} />}
              <span className={`relative ${tab === k ? 'text-white' : 'text-zinc-500'}`}>
                {{ po: 'Purchase order', receipt: 'Goods receipt', invoice: 'Vendor invoice' }[k]}
                <span className="num ml-1.5 text-xs text-zinc-500">{docs[k].lines.length}</span>
              </span>
            </button>
          ))}
        </div>

        <AnimatePresence mode="wait" initial={false}>
          <motion.div key={tab} initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -10 }} transition={{ duration: 0.3, ease: EASE }}>
            <div className="mb-4 grid grid-cols-2 gap-3">
              <Field label={tab === 'receipt' ? 'Receipt #' : tab === 'po' ? 'PO #' : 'Invoice #'}>
                <Input value={doc.number ?? ''} onChange={(e) => upd(tab, { number: e.target.value })} />
              </Field>
              {tab !== 'receipt' && (
                <Field label="Vendor"><Input value={doc.vendor ?? ''} onChange={(e) => upd(tab, { vendor: e.target.value })} /></Field>
              )}
              {tab === 'invoice' && (
                <>
                  <Field label="Tax"><Input prefix="$" inputMode="decimal" value={String(doc.tax ?? '')} onChange={(e) => upd(tab, { tax: e.target.value })} /></Field>
                  <Field label="Invoice total (as stated)"><Input prefix="$" inputMode="decimal" value={String(doc.total ?? '')} onChange={(e) => upd(tab, { total: e.target.value })} /></Field>
                </>
              )}
            </div>

            <div className={`grid ${showPrice ? 'grid-cols-[1fr_1.4fr_0.6fr_0.8fr_28px]' : 'grid-cols-[1fr_1.4fr_0.6fr_28px]'} gap-2 px-1 pb-1.5 text-[11px] uppercase tracking-[0.12em] text-zinc-500`}>
              <span>SKU</span><span>Description</span><span>Qty</span>{showPrice && <span>Unit price</span>}<span />
            </div>
            <div className="space-y-1.5">
              <AnimatePresence initial={false}>
                {doc.lines.map((l, i) => (
                  <motion.div key={i} layout initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: 'auto' }} exit={{ opacity: 0, height: 0 }}
                    className={`grid ${showPrice ? 'grid-cols-[1fr_1.4fr_0.6fr_0.8fr_28px]' : 'grid-cols-[1fr_1.4fr_0.6fr_28px]'} items-center gap-2`}>
                    <Input value={l.sku} onChange={(e) => updLine(tab, i, { sku: e.target.value })} className="font-mono text-xs" />
                    <Input value={l.description ?? ''} onChange={(e) => updLine(tab, i, { description: e.target.value })} />
                    <Input inputMode="decimal" value={String(l.qty)} onChange={(e) => updLine(tab, i, { qty: e.target.value })} />
                    {showPrice && <Input inputMode="decimal" value={String(l.unit_price ?? '')} onChange={(e) => updLine(tab, i, { unit_price: e.target.value })} />}
                    <button onClick={() => upd(tab, { lines: doc.lines.filter((_, j) => j !== i) })} className="grid h-8 w-7 place-items-center rounded-md text-zinc-600 hover:bg-white/[0.05] hover:text-bad">
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </motion.div>
                ))}
              </AnimatePresence>
            </div>
            <button onClick={() => upd(tab, { lines: [...doc.lines, { sku: '', description: '', qty: 1, unit_price: 0 }] })}
              className="mt-2 flex items-center gap-1.5 rounded-md px-2 py-1.5 text-xs text-zinc-400 hover:bg-white/[0.04] hover:text-white">
              <Plus className="h-3.5 w-3.5" /> Add line
            </button>
          </motion.div>
        </AnimatePresence>

        <div className="mt-5 grid grid-cols-2 gap-4 border-t hairline pt-5">
          <Tolerance label="Price tolerance" value={tol.price_pct} max={10} onChange={(v) => setTol((t) => ({ ...t, price_pct: v }))} />
          <Tolerance label="Quantity tolerance" value={tol.qty_pct} max={10} onChange={(v) => setTol((t) => ({ ...t, qty_pct: v }))} />
        </div>

        <div className="mt-5 flex items-center justify-between">
          {err ? <span className="flex items-center gap-1.5 text-xs text-bad"><AlertCircle className="h-3.5 w-3.5" />{err}</span>
            : <span className="text-xs text-zinc-500">{pasteNote ?? 'Edit any cell, then run the match.'}</span>}
          <PrimaryButton loading={loading} onClick={() => run()}>Run 3-way match <ArrowRight className="h-4 w-4" /></PrimaryButton>
        </div>

        <AnimatePresence>
          {paste !== null && (
            <motion.div initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: 12 }} className="mt-5 rounded-xl border border-accent/25 bg-accent/[0.03] p-4">
              <div className="mb-2 text-sm font-medium text-zinc-200">Paste the vendor invoice (email body or PDF text)</div>
              <textarea value={paste} onChange={(e) => setPaste(e.target.value)} data-lenis-prevent spellCheck={false}
                className="scrollbar-thin h-52 w-full resize-none rounded-lg border border-white/[0.08] bg-ink-950 p-3 font-mono text-[12px] text-zinc-300 outline-none focus:border-accent/50" />
              <div className="mt-3 flex justify-end gap-2">
                <GhostButton onClick={() => setPaste(null)}>Cancel</GhostButton>
                <PrimaryButton loading={loading} onClick={extract}>Extract lines</PrimaryButton>
              </div>
            </motion.div>
          )}
        </AnimatePresence>
      </div>

      {/* ---------------- output */}
      <div className="min-h-[560px]">
        <AnimatePresence mode="wait">
          {res ? <MatchResult key={JSON.stringify(res.summary) + res.invoice_number} r={res} /> : <Empty key="e" text="Pick an example, or enter a PO, goods receipt and vendor invoice, to see the match." />}
        </AnimatePresence>
      </div>
    </div>
  )
}

function Tolerance({ label, value, max, onChange }: { label: string; value: number; max: number; onChange: (v: number) => void }) {
  return (
    <div>
      <div className="mb-2 flex justify-between text-xs"><span className="text-zinc-400">{label}</span><span className="num text-white">±{value}%</span></div>
      <input type="range" min={0} max={max} step={0.5} value={value} onChange={(e) => onChange(Number(e.target.value))}
        className="h-1 w-full cursor-pointer appearance-none rounded-full bg-white/10 accent-[#5eead4]" />
    </div>
  )
}

const stagger = { s: { transition: { staggerChildren: 0.07 } } }
const item = { h: { opacity: 0, y: 24, filter: 'blur(6px)' }, s: { opacity: 1, y: 0, filter: 'blur(0px)', transition: { duration: 0.7, ease: EASE } } }

const DECISION = {
  approve: { label: 'Approve for payment', sub: 'All lines match within tolerance. No human review needed.', color: '#5eead4', Icon: CheckCircle2 },
  partial: { label: 'Pay the matched part, hold the rest', sub: 'Some lines don\'t match the PO or the goods receipt.', color: '#fbbf24', Icon: ShieldAlert },
  reject: { label: 'Reject and contact vendor', sub: 'Header-level problem. Do not pay this invoice.', color: '#fb7185', Icon: XCircle },
}

function MatchResult({ r }: { r: ApResult }) {
  const d = DECISION[r.decision]
  const s = r.summary
  const share = s.invoice_total ? s.approve_amount / s.invoice_total : 0
  return (
    <motion.div variants={stagger} initial="h" animate="s" exit={{ opacity: 0, y: -12, transition: { duration: 0.2 } }} className="space-y-4">
      <motion.div variants={item} className="glass relative overflow-hidden rounded-2xl p-6">
        <div className="pointer-events-none absolute -right-20 -top-20 h-60 w-60 rounded-full" style={{ background: `radial-gradient(closest-side, ${d.color}30, transparent)` }} />
        <div className="flex items-start gap-4">
          <motion.div initial={{ scale: 0, rotate: -30 }} animate={{ scale: 1, rotate: 0 }} transition={{ type: 'spring', stiffness: 260, damping: 18, delay: 0.15 }}>
            <d.Icon className="h-10 w-10" style={{ color: d.color }} />
          </motion.div>
          <div>
            <div className="text-[11px] uppercase tracking-[0.16em] text-zinc-500">Decision · {r.invoice_number} vs {r.po_number}</div>
            <div className="mt-1 text-2xl font-semibold tracking-tight text-white">{d.label}</div>
            <div className="mt-1 text-sm text-zinc-400">{d.sub}</div>
          </div>
        </div>
        <div className="mt-6">
          <div className="mb-2 flex justify-between text-xs">
            <span className="text-accent">Pay now {usd(s.approve_amount)}</span>
            <span className="text-warn">Hold {usd(s.hold_amount)}</span>
          </div>
          <div className="flex h-3 overflow-hidden rounded-full bg-white/[0.05]">
            <motion.div className="h-full bg-accent" initial={{ width: 0 }} animate={{ width: `${share * 100}%` }} transition={{ duration: 1.1, ease: EASE, delay: 0.2 }} />
            <motion.div className="h-full bg-warn/80" initial={{ width: 0 }} animate={{ width: `${(1 - share) * 100}%` }} transition={{ duration: 1.1, ease: EASE, delay: 0.35 }} />
          </div>
          <div className="mt-4 grid grid-cols-3 gap-3 text-sm">
            <div><div className="text-[11px] uppercase tracking-[0.12em] text-zinc-500">Invoice total</div><div className="num mt-0.5 text-white">{usd(s.invoice_total)}</div></div>
            <div><div className="text-[11px] uppercase tracking-[0.12em] text-zinc-500">Lines matched</div><div className="num mt-0.5 text-white">{s.matched_lines} / {s.lines}</div></div>
            <div><div className="text-[11px] uppercase tracking-[0.12em] text-zinc-500">Issues</div><div className="num mt-0.5 text-white">{s.issues}</div></div>
          </div>
        </div>
      </motion.div>

      <motion.div variants={item} className="glass overflow-hidden rounded-2xl">
        <div className="grid grid-cols-[1fr_0.7fr_0.7fr_0.7fr_0.9fr_1.6fr] gap-2 border-b hairline px-5 py-2.5 text-[11px] uppercase tracking-[0.12em] text-zinc-500">
          <span>SKU</span><span className="text-right">PO</span><span className="text-right">Recv</span><span className="text-right">Billed</span><span className="text-right">Price</span><span className="pl-3">Result</span>
        </div>
        {r.lines.map((l, i) => {
          const c = l.status === 'matched' ? '#5eead4' : l.status === 'blocked' ? '#fb7185' : '#94a3b8'
          return (
            <motion.div key={l.sku} initial={{ opacity: 0, x: 20 }} animate={{ opacity: 1, x: 0 }} transition={{ delay: 0.3 + i * 0.06, duration: 0.6, ease: EASE }}
              className="grid grid-cols-[1fr_0.7fr_0.7fr_0.7fr_0.9fr_1.6fr] items-center gap-2 border-b border-white/[0.04] px-5 py-3 text-sm">
              <span className="min-w-0"><span className="block truncate font-mono text-xs text-zinc-200">{l.sku}</span><span className="block truncate text-[11px] text-zinc-500">{l.description}</span></span>
              <span className="num text-right text-zinc-400">{l.po_qty ?? '—'}</span>
              <span className="num text-right text-zinc-400">{l.received_qty || '—'}</span>
              <span className="num text-right text-zinc-200">{l.inv_qty ?? '—'}</span>
              <span className="num text-right text-zinc-400">{l.inv_price != null ? l.inv_price.toFixed(2) : '—'}</span>
              <span className="flex items-start gap-2 pl-3 text-xs" style={{ color: c }}>
                <span className="mt-1 h-1.5 w-1.5 shrink-0 rounded-full" style={{ background: c }} />
                <span>{l.flags.length ? l.flags.join('; ') : 'Matched'}{l.at_risk > 0 && <span className="num text-zinc-500"> · {usd(l.at_risk)}</span>}</span>
              </span>
            </motion.div>
          )
        })}
        {r.issues.filter((i) => i.sku === 'TOTAL' || i.sku === 'HEADER').map((i) => (
          <div key={i.code} className="flex items-center gap-2 bg-bad/[0.06] px-5 py-3 text-xs text-bad"><AlertCircle className="h-3.5 w-3.5" />{i.message}</div>
        ))}
      </motion.div>

      {r.draft && <motion.div variants={item}><DraftBox draft={r.draft} title={`Email to ${r.vendor}`} /></motion.div>}
    </motion.div>
  )
}

// The "bring your own problem" section: pick a problem, get a tool.
import { AnimatePresence, motion } from 'framer-motion'
import { FileCheck2, HandCoins } from 'lucide-react'
import { useState } from 'react'
import { CollectionsTool } from './CollectionsTool'
import { MatchTool } from './MatchTool'
import { Reveal, SectionHeading } from './ui'

const TOOLS = [
  {
    key: 'ar',
    Icon: HandCoins,
    title: 'Customers are paying late',
    sub: 'Accounts receivable · decide who to chase, how, and draft it',
    color: '#5eead4',
  },
  {
    key: 'ap',
    Icon: FileCheck2,
    title: 'Vendor invoices need checking',
    sub: 'Accounts payable · 3-way match of PO, goods receipt and invoice',
    color: '#818cf8',
  },
] as const

export function Workspace() {
  const [tool, setTool] = useState<'ar' | 'ap'>('ar')
  return (
    <section id="workspace" className="relative mx-auto max-w-6xl px-6 py-32">
      <SectionHeading
        eyebrow="Workspace"
        title="Bring your own problem. Get a decision back."
        sub="Pick the problem your finance team is facing, enter your own numbers or paste a document, and the agents return a decision, the reasoning and a ready-to-send message."
      />

      <Reveal>
        <div className="mb-6 grid gap-3 md:grid-cols-2">
          {TOOLS.map((t) => {
            const active = tool === t.key
            return (
              <button key={t.key} onClick={() => setTool(t.key)}
                className={`relative overflow-hidden rounded-2xl border p-5 text-left transition-colors ${active ? 'border-white/15 bg-white/[0.04]' : 'border-white/[0.06] bg-white/[0.015] hover:bg-white/[0.03]'}`}>
                {active && (
                  <motion.span layoutId="tool-glow" className="pointer-events-none absolute inset-0"
                    style={{ background: `radial-gradient(500px circle at 0% 0%, ${t.color}22, transparent 60%)` }}
                    transition={{ type: 'spring', stiffness: 300, damping: 30 }} />
                )}
                <div className="relative flex items-start gap-4">
                  <span className="grid h-11 w-11 shrink-0 place-items-center rounded-xl border hairline" style={{ background: `${t.color}14`, color: t.color }}>
                    <t.Icon className="h-5 w-5" />
                  </span>
                  <span>
                    <span className="block text-[17px] font-semibold tracking-tight text-white">{t.title}</span>
                    <span className="mt-0.5 block text-sm text-zinc-500">{t.sub}</span>
                  </span>
                  {active && <motion.span layoutId="tool-dot" className="ml-auto mt-2 h-2 w-2 rounded-full" style={{ background: t.color, boxShadow: `0 0 12px ${t.color}` }} />}
                </div>
              </button>
            )
          })}
        </div>
      </Reveal>

      <AnimatePresence mode="wait">
        <motion.div key={tool} initial={{ opacity: 0, y: 30, filter: 'blur(8px)' }} animate={{ opacity: 1, y: 0, filter: 'blur(0px)' }}
          exit={{ opacity: 0, y: -20, filter: 'blur(6px)' }} transition={{ duration: 0.55, ease: [0.16, 1, 0.3, 1] }}>
          {tool === 'ar' ? <CollectionsTool /> : <MatchTool />}
        </motion.div>
      </AnimatePresence>
    </section>
  )
}

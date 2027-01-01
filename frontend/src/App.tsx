import { motion, useScroll, useSpring } from 'framer-motion'
import Lenis from 'lenis'
import { useEffect, useState } from 'react'
import { Hero } from './components/Hero'
import { InvoiceDrawer } from './components/InvoiceDrawer'
import { Nav } from './components/Nav'
import { PolicySection } from './components/PolicySection'
import { RiskSection } from './components/RiskSection'
import { ToneSection } from './components/ToneSection'
import { Worklist } from './components/Worklist'
import { Workspace } from './components/Workspace'
import { api, type Bandit, type Overview, type Policy, type WorkItem } from './lib/api'

interface Data {
  o: Overview
  w: WorkItem[]
  p: Policy
  b: Bandit
}

export default function App() {
  const [data, setData] = useState<Data | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [open, setOpen] = useState<WorkItem | null>(null)
  const { scrollYProgress } = useScroll()
  const progress = useSpring(scrollYProgress, { stiffness: 140, damping: 30 })

  useEffect(() => {
    Promise.all([api.overview(), api.worklist(), api.policy(), api.bandit()])
      .then(([o, w, p, b]) => setData({ o, w, p, b }))
      .catch((e: Error) => setError(e.message))
  }, [])

  useEffect(() => {
    const lenis = new Lenis({ duration: 1.15, easing: (t) => Math.min(1, 1.001 - Math.pow(2, -10 * t)), anchors: true })
    let raf = 0
    const loop = (t: number) => {
      lenis.raf(t)
      raf = requestAnimationFrame(loop)
    }
    raf = requestAnimationFrame(loop)
    return () => {
      cancelAnimationFrame(raf)
      lenis.destroy()
    }
  }, [])

  useEffect(() => {
    document.documentElement.style.overflow = open ? 'hidden' : ''
  }, [open])

  if (error)
    return (
      <div className="grid min-h-screen place-items-center p-6 text-center text-zinc-400">
        <div>
          <div className="text-lg text-white">Can&apos;t reach the API</div>
          <div className="mt-2 text-sm">
            Start the backend: <code className="text-accent">cd backend && .venv/bin/uvicorn api:app --port 8000</code>
          </div>
          <div className="mt-1 text-xs text-zinc-600">{error}</div>
        </div>
      </div>
    )

  if (!data)
    return (
      <div className="grid min-h-screen place-items-center">
        <motion.div
          className="h-10 w-10 rounded-full border-2 border-white/10 border-t-accent"
          animate={{ rotate: 360 }}
          transition={{ repeat: Infinity, duration: 0.9, ease: 'linear' }}
        />
      </div>
    )

  return (
    <div className="relative overflow-x-clip">
      <motion.div style={{ scaleX: progress }} className="fixed inset-x-0 top-0 z-[60] h-[2px] origin-left bg-gradient-to-r from-accent-2 to-accent" />
      <Nav asOf={data.o.as_of} />
      <Hero o={data.o} p={data.p} top={data.w.filter((w) => w.action !== 'wait').slice(0, 5)} />
      <Workspace />
      <div id="portfolio" className="mx-auto max-w-6xl px-6"><div className="border-t hairline" /></div>
      <Worklist items={data.w} onOpen={setOpen} />
      <PolicySection p={data.p} />
      <ToneSection b={data.b} />
      <RiskSection o={data.o} />
      <footer className="mx-auto max-w-6xl border-t hairline px-6 py-12 text-sm text-zinc-500">
        <div className="flex flex-col justify-between gap-4 md:flex-row">
          <span>Collections Copilot · a demo built for Peakflo · synthetic data, no real customers</span>
          <span>Q-learning · Thompson sampling · logistic risk model · Claude</span>
        </div>
      </footer>
      <InvoiceDrawer item={open} policy={data.p} onClose={() => setOpen(null)} />
    </div>
  )
}

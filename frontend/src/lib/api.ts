// Types and fetch calls for talking to the Python backend.
export type Action = 'wait' | 'email' | 'whatsapp' | 'call' | 'escalate'
export type Tone = 'friendly' | 'neutral' | 'firm'

export interface Overview {
  as_of: string
  total_ar: number
  overdue_ar: number
  at_risk_ar: number
  open_invoices: number
  customers: number
  dso: number
  dso_projected: number
  actions_today: number
  aging: { bucket: string; amount: number }[]
  forecast: { week: number; amount: number }[]
  risk_metrics: {
    auc: number
    auc_naive: number
    auc_ceiling?: number
    brier: number
    mae_days: number
    base_rate: number
    n_train: number
    n_test: number
    coefficients: { feature: string; weight: number }[]
  }
}

export interface WorkItem {
  invoice_id: string
  customer_id: string
  customer: string
  contact: string
  country: string
  segment: string
  amount: number
  issued: string
  due: string
  days_overdue: number
  touches: number
  p_late30: number
  customer_risk: number
  expected_pay_date: string
  action: Action
  tone: Tone
  q_values: number[] | null
  expected_gain_usd: number
  reason: string
  priority: number
}

export interface PolicyStats {
  collection_rate: number
  default_rate: number
  days_to_collect: number
  cost_per_invoice: number
  escalations_per_100: number
  good_customer_escalations_per_100: number
  touches_per_invoice: number
  net_value_per_invoice_usd: number
}

export interface Policy {
  actions: Action[]
  edges: { risk: number[]; overdue: number[]; amount: number[] }
  rl: PolicyStats
  rule: PolicyStats
  email_only: PolicyStats
  curve: { episode: number; net_value: number; days: number; collection_rate: number }[]
  rule_curve_value: number
  heatmap: { risk: number; overdue: number; touches: number; amount: number; action: Action; q: number[]; visits: number }[]
  episodes: number
  eval_episodes: number
}

export interface Bandit {
  contexts: {
    segment: string
    risk: number
    best: Tone
    arms: { tone: Tone; mean: number; lo: number; hi: number; pulls: number }[]
  }[]
  regret: { round: number; regret: number; random_regret: number }[]
  rounds: number
}

export interface Customer {
  id: string
  name: string
  contact: string
  country: string
  segment: string
  terms: number
  risk: number
  history: { invoice_id: string; amount: number; due: string; paid: string; days_late: number }[]
}

export interface Draft {
  text: string
  source: 'claude' | 'template'
  model?: string
  note?: string
}

async function get<T>(path: string): Promise<T> {
  const r = await fetch(path)
  if (!r.ok) throw new Error(`${path}: ${r.status}`)
  return r.json() as Promise<T>
}

export const api = {
  overview: () => get<Overview>('/api/overview'),
  worklist: () => get<WorkItem[]>('/api/worklist'),
  policy: () => get<Policy>('/api/policy'),
  bandit: () => get<Bandit>('/api/bandit'),
  customer: (id: string) => get<Customer>(`/api/customers/${id}`),
  draft: async (invoiceId: string): Promise<Draft> => {
    const r = await fetch(`/api/draft/${invoiceId}`, { method: 'POST' })
    if (!r.ok) throw new Error(`draft: ${r.status}`)
    return r.json() as Promise<Draft>
  },
}

export const usd = (n: number, compact = false) =>
  new Intl.NumberFormat('en-US', {
    style: 'currency',
    currency: 'USD',
    maximumFractionDigits: compact ? 1 : 0,
    notation: compact ? 'compact' : 'standard',
  }).format(n)

export const pct = (n: number, d = 1) => `${(n * 100).toFixed(d)}%`

export const ACTION_META: Record<Action, { label: string; color: string; bg: string }> = {
  wait: { label: 'Wait', color: '#94a3b8', bg: 'rgb(148 163 184 / 0.12)' },
  email: { label: 'Email', color: '#818cf8', bg: 'rgb(129 140 248 / 0.14)' },
  whatsapp: { label: 'WhatsApp', color: '#5eead4', bg: 'rgb(94 234 212 / 0.13)' },
  call: { label: 'Call', color: '#fbbf24', bg: 'rgb(251 191 36 / 0.13)' },
  escalate: { label: 'Escalate', color: '#fb7185', bg: 'rgb(251 113 133 / 0.14)' },
}

export const RISK_LABEL = ['Low', 'Medium', 'High']

// ------------------------------------------------------------ interactive tools
export interface ArInput {
  customer: string
  contact: string
  invoice_id: string
  segment: string
  country: string
  amount: string
  due_date: string
  terms: string
  reminders_sent: string
  past_invoices: string
  avg_days_late: string
  pct_over_30: string
  typical_amount: string
  as_of: string
}

export interface ArResult {
  customer: string
  contact: string
  invoice_id: string
  segment: string
  amount: number
  due: string
  days_overdue: number
  touches: number
  p_late30: number
  risk_level: string
  pred_days_late: number
  expected_pay_date: string
  action: Action
  tone: Tone
  q_values: number[] | null
  actions: Action[]
  expected_gain_usd: number
  reason: string
  drivers: string[]
  tone_evidence: { tone: Tone; mean: number; lo: number; hi: number; pulls: number }[]
  draft?: Draft
  error?: string
}

export interface ApLine {
  sku: string
  description?: string
  qty: number | string
  unit_price?: number | string
}

export interface ApDoc {
  number?: string
  vendor?: string
  tax?: number | string
  total?: number | string
  lines: ApLine[]
}

export interface ApResult {
  decision: 'approve' | 'partial' | 'reject'
  summary: {
    invoice_total: number
    computed_total: number
    approve_amount: number
    hold_amount: number
    lines: number
    matched_lines: number
    issues: number
    touchless: boolean
  }
  lines: {
    sku: string
    description: string
    po_qty: number | null
    po_price: number | null
    received_qty: number
    inv_qty: number | null
    inv_price: number | null
    line_total: number | null
    status: 'matched' | 'blocked' | 'info'
    flags: string[]
    at_risk: number
  }[]
  issues: { sku: string; code: string; message: string; amount: number }[]
  vendor: string
  po_number: string
  invoice_number: string
  draft?: Draft
}

async function post<T>(path: string, body: unknown): Promise<T> {
  const r = await fetch(path, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) })
  if (!r.ok) {
    const j = await r.json().catch(() => ({}))
    throw new Error((j as { detail?: string }).detail ?? `${path}: ${r.status}`)
  }
  return r.json() as Promise<T>
}

export const tools = {
  arScore: (i: ArInput) => post<ArResult>('/api/ar/score', i),
  arBatch: (csv: string, as_of: string) => post<ArResult[]>('/api/ar/batch', { csv, as_of }),
  apMatch: (po: ApDoc, receipt: ApDoc, invoice: ApDoc, tolerance: { price_pct: number; qty_pct: number }) =>
    post<ApResult>('/api/ap/match', { po, receipt, invoice, tolerance }),
  apExtract: (text: string) => post<{ invoice: ApDoc; source: 'claude' | 'parser' }>('/api/ap/extract', { text }),
}

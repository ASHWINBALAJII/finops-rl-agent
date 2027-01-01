# Collections Copilot

An AI collections agent for accounts receivable, built as a demo for Peakflo.
It decides **who to chase today, on which channel, in what tone**, then drafts the message.

- **Risk model:** a logistic model predicts P(invoice ends up more than 30 days late) from leak-free history.
- **Q-learning agent (RL):** learns the weekly action for each overdue invoice: wait, email, WhatsApp, call or escalate.
- **Thompson-sampling bandit (RL):** learns which tone (friendly, neutral or firm) gets each segment to pay.
- **Claude:** drafts the email, WhatsApp message or call script in that channel and tone.
- **React UI:** the worklist, an explanation of each decision, policy analysis and a cash forecast.

All data is synthetic: 140 Southeast Asian B2B customers and about 4,500 invoices. No real companies or people.

## Results (20,000 held-out simulated episodes)

| Metric | Reminder-calendar rules | RL agent |
|---|---|---|
| Days to collect | 20.6 | **18.1** |
| Invoices lost to default | 9.9% | **9.4%** |
| Collection cost per invoice | $382 | **$293** |
| Escalations per 100 invoices | 60 | **50** |
| Net value per invoice | −$1,360 | **−$1,082** (+$278) |

Risk model, out of time: AUC 0.697, against 0.682 for the naive "customer's late rate" rule. The ceiling is 0.716 if you knew each customer's hidden reliability.

## Workspace: bring your own problem

The page opens on an interactive workspace with two tools, one for each side of Peakflo's product:

1. **Customers are paying late (AR).** Enter one invoice and the customer's payment history, or paste or upload an aging-report CSV. You get back the late-payment risk, the RL agent's channel (wait, email, WhatsApp, call or escalate), the tone from the bandit, an expected payment date, the reasons behind the risk, and a drafted message. Endpoints: `POST /api/ar/score` and `POST /api/ar/batch`.
2. **Vendor invoices need checking (AP).** Edit the PO, goods receipt and vendor invoice tables, or paste the invoice text to extract its lines. A three-way match with price and quantity tolerances decides approve, partial pay or reject. It shows the amount to pay and the amount to hold line by line, and drafts the email to the vendor. Endpoints: `POST /api/ap/match` and `POST /api/ap/extract`.

## How it works

![System design](docs/system-design.svg)


```
backend/
  data.py    synthetic customers and invoices; each customer has hidden reliability, channel and tone preferences
  risk.py    leak-free features, logistic P(>30d late), gradient-boosted days-late regressor
  rl.py      CollectionsEnv (weekly MDP), tabular Q-learning, rule baseline, Thompson-sampling tone bandit
  train.py   trains everything and writes artifacts/*.json
  drafts.py  Claude drafting (claude-opus-5-6), with a template fallback
  api.py     FastAPI
frontend/    Vite + React + TypeScript + Tailwind + Framer Motion + Recharts + Lenis
```

**MDP.**
- **State:** risk bucket (3) × days overdue (6) × reminders sent (3) × invoice size (3), 162 states in total.
- **Actions:** wait, email, WhatsApp, call, escalate.
- **Reward:** a share of invoice value, made up of:
  - the contact cost;
  - a weekly carrying cost;
  - relationship damage, when the agent escalates or calls good payers too early;
  - losses from defaults, whose hazard grows with days overdue;
  - a write-off if the invoice is still unpaid after 12 weeks.
- **Customer behaviour:** fatigue after 3 or more contacts lowers response, and each customer's reliability and channel preferences are hidden from the agent.

Lessons from building it (each is in the code comments):
1. **Right-censoring:** testing the risk model on recent invoices drops the late ones that are still unpaid, so the test window ends 150 days before today.
2. **Model choice:** gradient boosting overfit about 2,000 rows, while a logistic model on engineered features won out of time.
3. **Reward scale:** rewards in raw dollars made returns vary 30× within a state. Normalising them to a share of invoice value fixed learning.
4. **Learning rate:** a fixed floor on the learning rate left Q-values noisy. Letting it decay toward a sample average made the policy coherent.

## Run it

```bash
# backend
cd backend
uv venv --python 3.12 .venv && uv pip install -p .venv -r requirements.txt
.venv/bin/python train.py                    # about 10 s on CPU
.venv/bin/uvicorn api:app --port 8000

# frontend (second terminal)
cd frontend && npm install && npm run dev    # http://localhost:5173
```

To draft with Claude rather than templates, sign in before starting the API:
`ant auth login   # or set ANTHROPIC_API_KEY, ant CLI: https://platform.claude.com/docs/en/cli-sdks-libraries/cli/quickstart`

## 90-second Loom script (for Peakflo's founders)

1. **(0–10s)** "Peakflo's customers say late payments are their biggest pain, and most AR teams still chase on a fixed reminder calendar. I built an agent that learns a better one."
2. **(10–35s)** The worklist: every invoice ranked by value at risk. Open one and show the Q-values: why it chose *call*, not *email*. Click **Draft with Claude**.
3. **(35–60s)** The policy section: against standard dunning it collects 2.4 days faster, at 23% lower cost, with fewer escalations. Show the heatmap: WhatsApp early for low-risk customers, escalation only for high-risk, late invoices.
4. **(60–80s)** The tone bandit: friendly works on reliable Enterprise payers, firm on chronic late payers, learned rather than hard-coded.
5. **(80–90s)** "This would plug straight into Peakflo's AI voice and WhatsApp agents as the decision layer. I'd love to build it with you."

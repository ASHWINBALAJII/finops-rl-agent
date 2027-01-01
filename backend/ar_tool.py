"""Tool 1 (customers paying late): score an invoice the user typed in, or a whole CSV."""
from __future__ import annotations

import csv
import io
import json
import math
import pickle
from datetime import date, timedelta
from functools import lru_cache
from pathlib import Path

import numpy as np
import pandas as pd

import drafts
import risk
from data import SEGMENTS
from rl import ACTIONS, RISK_EDGES, bucket, state_index

ART = Path(__file__).parent / "artifacts"


@lru_cache(maxsize=1)
def _models():
    with open(ART / "models.pkl", "rb") as f:
        m = pickle.load(f)
    bandit = json.loads((ART / "bandit.json").read_text())
    return m["Q"], m["clf"], m["reg"], bandit


def _f(x, default=0.0) -> float:
    try:
        if x is None or x == "":
            return default
        return float(str(x).replace(",", "").replace("$", "").replace("%", "").strip())
    except ValueError:
        return default


def _date(x, default: date) -> date:
    if not x:
        return default
    return date.fromisoformat(str(x).strip()[:10])


def score(inp: dict, with_draft: bool = True) -> dict:
    """Risk -> best action -> tone -> pay date -> message, for one invoice."""
    Q, clf, reg, bandit = _models()
    as_of = _date(inp.get("as_of"), date.today())
    amount = max(_f(inp.get("amount"), 0.0), 1.0)
    terms = int(_f(inp.get("terms"), 30))
    due = _date(inp.get("due_date"), as_of)
    segment = inp.get("segment") if inp.get("segment") in SEGMENTS else "Mid-Market"
    n = int(_f(inp.get("past_invoices"), 0))
    avg_late = _f(inp.get("avg_days_late"), 0.0)
    pct30 = min(max(_f(inp.get("pct_over_30"), 0.0) / 100.0, 0.0), 1.0)
    typical = _f(inp.get("typical_amount"), amount) or amount
    touches = int(_f(inp.get("reminders_sent"), 0))
    issued = due - timedelta(days=terms)

    smoothed = (pct30 * n + 0.2 * 4) / (n + 4)
    ratio = amount / typical
    row = {
        "hist_mean_late": avg_late if n else np.nan,
        "hist_std_late": max(5.0, abs(avg_late) * 0.8) if n else np.nan,
        "hist_pct_late30": pct30 if n else np.nan,
        "hist_n": n,
        "smoothed_late30": smoothed,
        "recent_mean_late": avg_late if n else np.nan,
        "log_amount": math.log1p(amount),
        "amount_ratio": ratio,
        "terms": terms,
        "segment_code": SEGMENTS.index(segment),
        "issue_month": issued.month,
    }
    df = risk.engineer(pd.DataFrame([row]))
    p = float(clf.predict_proba(df[risk.CLF_FEATURES])[:, 1][0])
    pred_late = float(reg.predict(df[risk.FEATURES])[0])

    overdue = (as_of - due).days
    if overdue <= 0:
        action = "email" if (p > 0.4 and overdue > -7) else "wait"
        qvals, gain = None, 0.0
        reason = ("Not due yet, but the risk is high: send a friendly pre-due reminder." if action == "email"
                  else "Not due yet. No action needed today.")
        exp_pay = due + timedelta(days=int(round(max(pred_late, 0))))
    else:
        s = state_index(p, overdue, touches, amount)
        qs = Q[s]
        best = int(qs.argmax())
        action = ACTIONS[best]
        qvals = [round(float(x), 5) for x in qs]
        gain = max(0.0, float(qs[best] - qs[0])) * amount
        reason = "Chosen by the Q-learning policy for this state."
        remaining = max(pred_late - overdue, 0) + (0.35 * overdue if overdue > pred_late else 0) + 3
        exp_pay = as_of + timedelta(days=int(round(remaining)))

    rb = bucket(p, RISK_EDGES)
    ctx = next(c for c in bandit["contexts"] if c["segment"] == segment and c["risk"] == rb)
    tone = ctx["best"]

    drivers = []
    if n == 0:
        drivers.append("No payment history yet, so the score starts from the portfolio average")
    elif pct30 >= 0.3:
        drivers.append(f"{round(pct30 * 100)}% of past invoices were paid 30+ days late")
    elif avg_late <= 2:
        drivers.append("Usually pays on time")
    if ratio > 1.6:
        drivers.append(f"Invoice is {ratio:.1f}× their usual size (big invoices stall in approvals)")
    if issued.month in (1, 2):
        drivers.append("Issued in Jan–Feb (Lunar New Year slowdown)")
    if terms <= 14:
        drivers.append("Short payment terms are often missed")

    result = {
        "customer": inp.get("customer") or "Customer",
        "contact": inp.get("contact") or "there",
        "invoice_id": inp.get("invoice_id") or "INV-NEW",
        "segment": segment, "country": inp.get("country") or "SG",
        "amount": round(amount, 2), "due": str(due), "days_overdue": overdue, "touches": touches,
        "p_late30": round(p, 3), "risk_level": ["Low", "Medium", "High"][rb],
        "pred_days_late": round(pred_late, 1), "expected_pay_date": str(exp_pay),
        "action": action, "tone": tone, "q_values": qvals, "actions": ACTIONS,
        "expected_gain_usd": round(gain, 2), "reason": reason, "drivers": drivers,
        "tone_evidence": ctx["arms"],
    }
    if with_draft and action != "wait":
        summary = (f"{n} past invoices: on average {avg_late:.0f} days late, "
                   f"{round(pct30 * 100)}% paid 30+ days late." if n else "New customer, no payment history.")
        result["draft"] = drafts.draft({"invoice": result, "history_summary": summary})
    return result


CSV_COLUMNS = ["customer", "invoice_id", "amount", "due_date", "terms", "segment", "reminders_sent",
               "past_invoices", "avg_days_late", "pct_over_30", "typical_amount"]


def score_csv(text: str, as_of: str | None = None) -> list[dict]:
    """Score every row of an aging report and sort by who to chase first."""
    reader = csv.DictReader(io.StringIO(text.strip()))
    if not reader.fieldnames:
        raise ValueError("CSV needs a header row")
    reader.fieldnames = [h.strip().lower().replace(" ", "_") for h in reader.fieldnames]
    if "amount" not in reader.fieldnames or "due_date" not in reader.fieldnames:
        raise ValueError("CSV needs at least 'amount' and 'due_date' columns")
    out = []
    for i, r in enumerate(reader):
        r = {k: (v or "").strip() for k, v in r.items() if k}
        r.setdefault("invoice_id", f"ROW-{i + 1}")
        if as_of:
            r["as_of"] = as_of
        try:
            out.append(score(r, with_draft=False))
        except ValueError as e:
            out.append({"invoice_id": r.get("invoice_id"), "customer": r.get("customer"), "error": str(e)})
    ok = [o for o in out if "error" not in o]
    ok.sort(key=lambda o: -(o["amount"] * o["p_late30"] * (1 + max(o["days_overdue"], 0) / 30) + o["expected_gain_usd"] * 20))
    return ok + [o for o in out if "error" in o]

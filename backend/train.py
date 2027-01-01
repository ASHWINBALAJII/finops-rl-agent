"""Train all models and save the results the API serves (takes ~10 seconds).

    python train.py
"""
from __future__ import annotations

import json
import pickle
import random
import time
from datetime import timedelta
from pathlib import Path

import numpy as np
import pandas as pd

import risk
from data import SEGMENTS, TONES, TODAY, generate
from rl import (ACTIONS, AMOUNT_EDGES, OVERDUE_EDGES, RISK_EDGES, CollectionsEnv, ToneBandit,
                bucket, decode_state, evaluate, rule_policy, state_index, tone_response_prob, train_q)

ART = Path(__file__).parent / "artifacts"
ART.mkdir(exist_ok=True)
EPISODES = 1_000_000
EVAL_N = 20_000


def main():
    t0 = time.time()
    customers, cust, inv = generate()
    cmap = {c.id: c for c in customers}
    print(f"[data] {len(cust)} customers, {len(inv)} invoices ({(inv.status == 'open').sum()} open)")

    # ------------------------------------------------------------ risk model
    clf, reg, feats, metrics = risk.train(cust, inv, {c.id: c.reliability for c in customers})
    feats["p_late30"] = clf.predict_proba(feats[risk.CLF_FEATURES])[:, 1]
    feats["pred_days_late"] = reg.predict(feats[risk.FEATURES])
    print(f"[risk] AUC {metrics['auc']} (naive {metrics['auc_naive']}), MAE {metrics['mae_days']}d")

    recent = feats.sort_values("issued").groupby("customer_id").tail(8)
    risk_by_customer = recent.groupby("customer_id").p_late30.mean().to_dict()

    # ------------------------------------------------------------ Q-learning
    def env_factory(seed):
        return CollectionsEnv(customers, risk_by_customer, seed=seed)

    def q_eval(Q, n=3000, seed=123):
        r = evaluate(env_factory, lambda s, ep: int(Q[s].argmax()), n=n, seed=seed)
        return {"net_value": r["net_value_per_invoice_usd"], "days": r["days_to_collect"],
                "collection_rate": r["collection_rate"]}

    Q, N, curve = train_q(env_factory(0), episodes=EPISODES, eval_every=EPISODES // 24, eval_fn=q_eval)
    rl_res = evaluate(env_factory, lambda s, ep: int(Q[s].argmax()), n=EVAL_N)
    rule_res = evaluate(env_factory, lambda s, ep: rule_policy(ep), n=EVAL_N)
    email_res = evaluate(env_factory, lambda s, ep: ACTIONS.index("email"), n=EVAL_N)
    rule_curve_value = evaluate(env_factory, lambda s, ep: rule_policy(ep), n=3000, seed=123)
    print(f"[rl] RL {rl_res}\n[rl] rule {rule_res}")

    heat = []
    for s in range(Q.shape[0]):
        d = decode_state(s)
        heat.append({**d, "action": ACTIONS[int(Q[s].argmax())],
                     "q": [round(float(x), 4) for x in Q[s]], "visits": int(N[s].sum())})

    # ------------------------------------------------------------ tone bandit
    contexts = [f"{seg}|{r}" for seg in SEGMENTS for r in range(3)]
    bandit = ToneBandit(contexts, seed=1)
    rng = random.Random(5)
    regret, cum_regret, history = 0.0, [], []
    for t in range(20_000):
        c = rng.choice(customers)
        ctx = f"{c.segment}|{bucket(risk_by_customer[c.id], RISK_EDGES)}"
        arm = bandit.choose(ctx)
        p = tone_response_prob(c, TONES[arm])
        bandit.update(ctx, arm, int(rng.random() < p))
        regret += max(tone_response_prob(c, tn) for tn in TONES) - p
        if (t + 1) % 500 == 0:
            cum_regret.append({"round": t + 1, "regret": round(regret, 1),
                               "random_regret": round((t + 1) * 0.13, 1)})
    bandit_out = []
    for ctx in contexts:
        seg, r = ctx.split("|")
        a, b = bandit.a[ctx], bandit.b[ctx]
        bandit_out.append({
            "segment": seg, "risk": int(r), "best": TONES[int(np.argmax(a / (a + b)))],
            "arms": [{"tone": TONES[i], "mean": round(float(a[i] / (a[i] + b[i])), 3),
                      "lo": round(float(np.clip(a[i] / (a[i] + b[i]) - 1.96 * np.sqrt(a[i] * b[i] / ((a[i] + b[i]) ** 2 * (a[i] + b[i] + 1))), 0, 1)), 3),
                      "hi": round(float(np.clip(a[i] / (a[i] + b[i]) + 1.96 * np.sqrt(a[i] * b[i] / ((a[i] + b[i]) ** 2 * (a[i] + b[i] + 1))), 0, 1)), 3),
                      "pulls": int(a[i] + b[i] - 2)} for i in range(3)],
        })
    # how much a random tone choice loses each round (for the chart)
    rr = np.mean([max(tone_response_prob(c, tn) for tn in TONES)
                  - np.mean([tone_response_prob(c, tn) for tn in TONES]) for c in customers])
    for pt in cum_regret:
        pt["random_regret"] = round(pt["round"] * rr, 1)

    # ------------------------------------------------------------ worklist
    open_inv = feats[feats.status == "open"].copy()
    rng_np = np.random.default_rng(11)
    work = []
    for _, r in open_inv.iterrows():
        c = cmap[r.customer_id]
        overdue = (TODAY - r.due).days
        touches = 0 if overdue <= 3 else int(min(5, overdue // 12 + rng_np.integers(0, 2)))
        cr = risk_by_customer[c.id]
        p = float(r.p_late30)
        pred = float(r.pred_days_late)
        if overdue <= 0:
            exp_pay = r.due + timedelta(days=int(round(max(pred, 0))))
        else:
            # already later than predicted: very late invoices tend to drag on
            remaining = max(pred - overdue, 0) + (0.35 * overdue if overdue > pred else 0) + 3
            exp_pay = TODAY + timedelta(days=int(round(remaining)))
        if overdue <= 0:
            action = "email" if (p > 0.4 and overdue > -7) else "wait"
            qvals, gain, reason = None, 0.0, ("pre-due reminder for a high-risk invoice" if action == "email"
                                              else "not due yet")
        else:
            s = state_index(cr, overdue, touches, r.amount)
            qs = Q[s]
            best = int(qs.argmax())
            action = ACTIONS[best]
            gain = max(0.0, float(qs[best] - qs[0])) * float(r.amount)  # Q is a share of value
            qvals = [round(float(x), 4) for x in qs]
            reason = "learned policy"
        tone = TONES[int(np.argmax(bandit.a[f"{c.segment}|{bucket(cr, RISK_EDGES)}"] /
                                   (bandit.a[f"{c.segment}|{bucket(cr, RISK_EDGES)}"] + bandit.b[f"{c.segment}|{bucket(cr, RISK_EDGES)}"])))]
        work.append({
            "invoice_id": r.invoice_id, "customer_id": c.id, "customer": c.name, "contact": c.contact,
            "country": c.country, "segment": c.segment, "amount": round(float(r.amount), 2),
            "issued": str(r.issued), "due": str(r.due), "days_overdue": int(overdue),
            "touches": touches, "p_late30": round(p, 3), "customer_risk": round(cr, 3),
            "expected_pay_date": str(exp_pay), "action": action, "tone": tone,
            "q_values": qvals, "expected_gain_usd": round(gain, 2), "reason": reason,
            "priority": round(float(r.amount) * p * (1 + max(overdue, 0) / 30) / 1000 + gain / 50, 3),
        })
    work.sort(key=lambda w: -w["priority"])

    # ------------------------------------------------------------ overview
    paid = inv[inv.status == "paid"].copy()
    last90 = paid[pd.to_datetime(paid.paid) >= pd.Timestamp(TODAY - timedelta(days=90))]
    dso = float(((pd.to_datetime(last90.paid) - pd.to_datetime(last90.issued)).dt.days * last90.amount).sum()
                / last90.amount.sum())
    # how many days faster the RL policy collects the overdue money
    speedup = rule_res["days_to_collect"] - rl_res["days_to_collect"]
    overdue_share = sum(w["amount"] for w in work if w["days_overdue"] > 0) / sum(w["amount"] for w in work)
    aging = {"Current": 0.0, "1-30": 0.0, "31-60": 0.0, "61-90": 0.0, "90+": 0.0}
    for w in work:
        d = w["days_overdue"]
        k = "Current" if d <= 0 else "1-30" if d <= 30 else "31-60" if d <= 60 else "61-90" if d <= 90 else "90+"
        aging[k] += w["amount"]
    forecast = {}
    for w in work:
        wk = max(0, (pd.Timestamp(w["expected_pay_date"]) - pd.Timestamp(TODAY)).days // 7)
        if wk < 12:
            forecast[wk] = forecast.get(wk, 0) + w["amount"]
    overview = {
        "as_of": str(TODAY),
        "total_ar": round(sum(w["amount"] for w in work), 2),
        "overdue_ar": round(sum(w["amount"] for w in work if w["days_overdue"] > 0), 2),
        "at_risk_ar": round(sum(w["amount"] * w["p_late30"] for w in work), 2),
        "open_invoices": len(work),
        "customers": len(customers),
        "dso": round(dso, 1),
        "dso_projected": round(dso - speedup * overdue_share, 1),
        "actions_today": sum(1 for w in work if w["action"] not in ("wait",)),
        "aging": [{"bucket": k, "amount": round(v, 2)} for k, v in aging.items()],
        "forecast": [{"week": i, "amount": round(forecast.get(i, 0.0), 2)} for i in range(12)],
        "risk_metrics": metrics,
    }

    customers_out = {}
    for c in customers:
        h = inv[(inv.customer_id == c.id) & (inv.status == "paid")].sort_values("paid").tail(12)
        customers_out[c.id] = {
            "id": c.id, "name": c.name, "contact": c.contact, "country": c.country,
            "segment": c.segment, "terms": c.terms, "risk": round(risk_by_customer[c.id], 3),
            "history": [{"invoice_id": x.invoice_id, "amount": x.amount, "due": str(x.due),
                         "paid": str(x.paid), "days_late": int(x.days_late)} for x in h.itertuples()],
        }

    policy = {
        "actions": ACTIONS,
        "edges": {"risk": RISK_EDGES, "overdue": OVERDUE_EDGES, "amount": AMOUNT_EDGES},
        "rl": rl_res, "rule": rule_res, "email_only": email_res,
        "curve": curve, "rule_curve_value": rule_curve_value["net_value_per_invoice_usd"],
        "heatmap": heat, "episodes": EPISODES, "eval_episodes": EVAL_N,
    }
    bandit_json = {"contexts": bandit_out, "regret": cum_regret, "rounds": 20_000}

    for name, obj in [("overview", overview), ("worklist", work), ("policy", policy),
                      ("bandit", bandit_json), ("customers", customers_out)]:
        (ART / f"{name}.json").write_text(json.dumps(obj, indent=1, default=str))
    with open(ART / "models.pkl", "wb") as f:
        pickle.dump({"Q": Q, "clf": clf, "reg": reg}, f)
    print(f"[done] artifacts written in {time.time() - t0:.1f}s")


if __name__ == "__main__":
    main()

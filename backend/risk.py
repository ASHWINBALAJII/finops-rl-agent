"""Predicts how likely an invoice is to be paid late.

For each invoice we only use payments that happened before it was sent,
so the model never peeks at the future. We test on later invoices than
we train on, like real life.
"""
from __future__ import annotations

import numpy as np
import pandas as pd
from sklearn.ensemble import HistGradientBoostingRegressor
from sklearn.linear_model import LogisticRegression
from sklearn.pipeline import make_pipeline
from sklearn.preprocessing import StandardScaler
from sklearn.metrics import brier_score_loss, mean_absolute_error, roc_auc_score

from data import SEGMENTS, TODAY

# how many days late: a tree model works well for this
FEATURES = [
    "hist_mean_late", "hist_std_late", "hist_pct_late30", "hist_n", "smoothed_late30",
    "recent_mean_late",
    "log_amount", "amount_ratio", "terms", "segment_code", "issue_month",
]
# chance of being 30+ days late: a simple logistic model
# (it beat a fancier tree model here, which overfit the small data)
CLF_FEATURES = ["logit_late30", "mean_late_capped", "big_invoice", "mid_invoice",
                "lunar_new_year", "quarter_end", "short_terms"]


def engineer(df: pd.DataFrame) -> pd.DataFrame:
    s = df.smoothed_late30.clip(0.01, 0.99)
    df["logit_late30"] = np.log(s / (1 - s))
    df["mean_late_capped"] = df.hist_mean_late.fillna(8).clip(-5, 60)
    df["big_invoice"] = (df.amount_ratio > 1.6).astype(int)
    df["mid_invoice"] = ((df.amount_ratio > 1.15) & (df.amount_ratio <= 1.6)).astype(int)
    df["lunar_new_year"] = df.issue_month.isin([1, 2]).astype(int)
    df["quarter_end"] = df.issue_month.isin([3, 6, 9, 12]).astype(int)
    df["short_terms"] = (df.terms <= 14).astype(int)
    return df


def _history_features(hist_late: list[int], hist_amt: list[float]) -> dict:
    prior_rate, k = 0.2, 4.0  # Bayesian smoothing toward the portfolio late rate
    if not hist_late:
        return {"hist_mean_late": np.nan, "hist_std_late": np.nan, "hist_pct_late30": np.nan,
                "hist_n": 0, "smoothed_late30": prior_rate, "recent_mean_late": np.nan,
                "_mean_amt": np.nan}
    arr = np.array(hist_late, dtype=float)
    return {"hist_mean_late": arr.mean(), "hist_std_late": arr.std(),
            "hist_pct_late30": float((arr > 30).mean()), "hist_n": len(arr),
            "smoothed_late30": float(((arr > 30).sum() + prior_rate * k) / (len(arr) + k)),
            "recent_mean_late": float(arr[-5:].mean()),
            "_mean_amt": float(np.mean(hist_amt))}


def build_features(cust: pd.DataFrame, inv: pd.DataFrame) -> pd.DataFrame:
    """One row per invoice, using only payments completed before issue date."""
    cmap = cust.set_index("id")
    out = []
    for cid, g in inv.sort_values("issued").groupby("customer_id"):
        paid = g[g.status == "paid"].sort_values("paid")
        for _, r in g.iterrows():
            prior = paid[paid.paid < r.issued]
            f = _history_features(prior.days_late.astype(int).tolist(), prior.amount.tolist())
            mean_amt = f.pop("_mean_amt")
            c = cmap.loc[cid]
            f.update({
                "invoice_id": r.invoice_id,
                "log_amount": np.log1p(r.amount),
                "amount_ratio": r.amount / mean_amt if mean_amt == mean_amt else 1.0,
                "terms": c.terms,
                "segment_code": SEGMENTS.index(c.segment),
                "issue_month": r.issued.month,
            })
            out.append(f)
    return engineer(inv.merge(pd.DataFrame(out), on="invoice_id"))


def train(cust: pd.DataFrame, inv: pd.DataFrame, hidden_reliability: dict | None = None):
    df = build_features(cust, inv)
    hist = df[df.status == "paid"].copy()
    hist["late30"] = (hist.days_late > 30).astype(int)
    # Split by date. The test period ends 150 days ago so that even late
    # invoices in it have been paid by now. Otherwise only the on-time
    # payers would show up, and the scores would look better than they are.
    issued = pd.to_datetime(hist.issued)
    t_end = pd.Timestamp(TODAY) - pd.Timedelta(days=150)
    t_start = t_end - pd.Timedelta(days=150)
    tr = hist[issued < t_start]
    te = hist[(issued >= t_start) & (issued < t_end)]

    clf = make_pipeline(StandardScaler(), LogisticRegression(C=1.0, max_iter=3000))
    clf.fit(tr[CLF_FEATURES], tr.late30)
    p = clf.predict_proba(te[CLF_FEATURES])[:, 1]

    reg = HistGradientBoostingRegressor(max_iter=200, learning_rate=0.04, max_depth=3,
                                        min_samples_leaf=40, loss="absolute_error",
                                        random_state=0)
    reg.fit(tr[FEATURES], tr.days_late)
    pred_late = reg.predict(te[FEATURES])

    # simple baseline: "how often was this customer 30+ days late before?"
    naive = te.hist_pct_late30.fillna(tr.late30.mean())

    metrics = {
        "auc": round(float(roc_auc_score(te.late30, p)), 3),
        "auc_naive": round(float(roc_auc_score(te.late30, naive)), 3),
        "brier": round(float(brier_score_loss(te.late30, p)), 3),
        "mae_days": round(float(mean_absolute_error(te.days_late, pred_late)), 1),
        "base_rate": round(float(te.late30.mean()), 3),
        "n_train": int(len(tr)), "n_test": int(len(te)),
    }
    if hidden_reliability:  # ceiling: what you'd get if you knew the hidden truth
        metrics["auc_ceiling"] = round(float(roc_auc_score(
            te.late30, -te.customer_id.map(hidden_reliability))), 3)
    lr = clf[-1]
    metrics["coefficients"] = [{"feature": f, "weight": round(float(w), 3)}
                               for f, w in zip(CLF_FEATURES, lr.coef_[0])]

    # retrain on everything before scoring today's open invoices
    clf.fit(hist[CLF_FEATURES], hist.late30)
    reg.fit(hist[FEATURES], hist.days_late)
    return clf, reg, df, metrics

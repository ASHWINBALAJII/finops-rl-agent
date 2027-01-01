"""Fake but realistic invoice data for a B2B seller in Southeast Asia.

Each customer has hidden habits: how reliably they pay, which channel they
answer, and which tone works on them. The models never see these habits.
They only see past payments, just like a real finance team.
"""
from __future__ import annotations

import random
from dataclasses import dataclass, field
from datetime import date, timedelta

import numpy as np
import pandas as pd

TODAY = date(2026, 12, 31)
SEED = 7

COUNTRIES = ["SG", "ID", "PH", "MY", "VN", "TH"]
SEGMENTS = ["Enterprise", "Mid-Market", "SMB"]
CHANNELS = ["email", "whatsapp", "call"]
TONES = ["friendly", "neutral", "firm"]

_PREFIX = [
    "Harbor", "Lion City", "Straits", "Archipelago", "Mekong", "Sunda", "Coral",
    "Monsoon", "Batik", "Jade", "Orchid", "Tidewater", "Equator", "Lotus",
    "Kampong", "Pearl", "Saffron", "Teak", "Nusantara", "Andaman", "Banyan",
    "Komodo", "Rattan", "Durian", "Tanjong", "Selat", "Borneo", "Bayan",
]
_SUFFIX = [
    "Logistics", "Freight", "Retail Group", "Foods", "Supply Co.", "Distribution",
    "Trading", "Cold Chain", "Express", "Marketplace", "Manufacturing", "Pharma",
]
_FIRST = [
    "Wei Ling", "Arjun", "Siti", "Marco", "Nguyen", "Priya", "Daniel", "Aisha",
    "Kenji", "Maria", "Farid", "Chloe", "Rizal", "Mei", "Somchai", "Grace",
    "Hafiz", "Lina", "Joshua", "Thanh", "Nurul", "Ethan", "Bella", "Ravi",
]


@dataclass
class Customer:
    id: str
    name: str
    contact: str
    country: str
    segment: str
    terms: int
    avg_amount: float
    # hidden habits (the models never see these)
    reliability: float
    channel_resp: dict = field(default_factory=dict)
    tone_pref: str = "neutral"


def _make_customers(rng: np.random.Generator, n: int = 140) -> list[Customer]:
    names: set[str] = set()
    customers = []
    seg_p = [0.2, 0.45, 0.35]
    for i in range(n):
        while True:
            nm = f"{rng.choice(_PREFIX)} {rng.choice(_SUFFIX)}"
            if nm not in names:
                names.add(nm)
                break
        seg = rng.choice(SEGMENTS, p=seg_p)
        a, b = {"Enterprise": (5, 2), "Mid-Market": (3.5, 2.5), "SMB": (2.2, 2.8)}[seg]
        rel = float(rng.beta(a, b))
        terms = int({"Enterprise": rng.choice([45, 60]), "Mid-Market": rng.choice([30, 45]),
                     "SMB": rng.choice([14, 30])}[seg])
        avg = float({"Enterprise": 42000, "Mid-Market": 11000, "SMB": 2800}[seg]
                    * rng.lognormal(0, 0.35))
        if seg == "SMB":
            resp = {"email": rng.uniform(.2, .6), "whatsapp": rng.uniform(.6, 1), "call": rng.uniform(.4, .9)}
        elif seg == "Enterprise":
            resp = {"email": rng.uniform(.5, .9), "whatsapp": rng.uniform(.1, .4), "call": rng.uniform(.5, 1)}
        else:
            resp = {"email": rng.uniform(.4, .8), "whatsapp": rng.uniform(.3, .8), "call": rng.uniform(.4, .9)}
        # reliable payers dislike firm tone; chronic late payers respond to it
        tone_p = [0.55, 0.35, 0.10] if rel > 0.6 else [0.2, 0.35, 0.45]
        customers.append(Customer(
            id=f"C{i + 1:03d}", name=nm, contact=str(rng.choice(_FIRST)),
            country=str(rng.choice(COUNTRIES)), segment=str(seg), terms=terms,
            avg_amount=round(avg, 2), reliability=rel,
            channel_resp={k: float(v) for k, v in resp.items()},
            tone_pref=str(rng.choice(TONES, p=tone_p)),
        ))
    return customers


def _days_late(rng: np.random.Generator, c: Customer, amount: float, issued: date) -> int:
    """How many days late this invoice really gets paid (hidden truth)."""
    on_time_p = 0.02 + 0.96 * c.reliability
    size_ratio = amount / c.avg_amount
    if size_ratio > 1.6:
        on_time_p -= 0.22  # big invoices get stuck in multi-level approvals
    elif size_ratio > 1.15:
        on_time_p -= 0.08
    if issued.month in (1, 2):
        on_time_p -= 0.12  # Lunar New Year slowdown
    if issued.month in (3, 6, 9, 12):
        on_time_p += 0.05  # quarter-end clean-up
    if c.terms <= 14:
        on_time_p -= 0.06  # short terms are often missed by small buyers
    if rng.random() < on_time_p:
        return int(max(-5, round(rng.normal(-1, 4))))
    return int(round(rng.exponential(10 + (1 - c.reliability) * 60)) + 3)


def generate():
    rng = np.random.default_rng(SEED)
    random.seed(SEED)
    customers = _make_customers(rng)
    rows = []
    start = TODAY - timedelta(days=540)
    inv_no = 10000
    for c in customers:
        n = int(rng.integers(22, 44))
        issue_days = sorted(rng.integers(0, 540, size=n))
        for d in issue_days:
            inv_no += 1
            issued = start + timedelta(days=int(d))
            amount = round(float(c.avg_amount * rng.lognormal(0, 0.45)), 2)
            due = issued + timedelta(days=c.terms)
            late = _days_late(rng, c, amount, issued)
            paid = due + timedelta(days=late)
            is_open = paid > TODAY
            rows.append({
                "invoice_id": f"INV-{inv_no}",
                "customer_id": c.id,
                "amount": amount,
                "issued": issued,
                "due": due,
                "paid": None if is_open else paid,
                "days_late": None if is_open else late,
                "status": "open" if is_open else "paid",
            })
    inv = pd.DataFrame(rows)
    cust = pd.DataFrame([{k: v for k, v in c.__dict__.items()} for c in customers])
    return customers, cust, inv

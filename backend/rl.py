"""The learning part: which action to take on an unpaid invoice.

1. CollectionsEnv is a small game. Each step is one week of one unpaid invoice.
   The agent sees: how risky the customer is, how late the invoice is,
   how many reminders were sent, and how big the invoice is.
2. Q-learning plays this game many times and learns the best action for
   each situation: wait, email, WhatsApp, call or escalate.
3. rule_policy is the usual fixed reminder schedule. The agent must beat it.
4. ToneBandit learns which tone (friendly, neutral, firm) gets replies.
"""
from __future__ import annotations

import random
from dataclasses import dataclass

import numpy as np

from data import Customer

ACTIONS = ["wait", "email", "whatsapp", "call", "escalate"]
ACTION_COST = {"wait": 0.0, "email": 2.0, "whatsapp": 3.0, "call": 45.0, "escalate": 150.0}
ACTION_LIFT = {"wait": 0.0, "email": 0.10, "whatsapp": 0.16, "call": 0.28, "escalate": 0.45}
WEEKLY_CARRY = 0.0040      # cost of capital per week, as share of amount
WRITE_OFF = 0.35           # share lost if unpaid after horizon (sent to agency)
DEFAULT_LOSS = 0.60        # share lost if the customer defaults mid-way
HORIZON_WEEKS = 12

RISK_EDGES = (0.15, 0.40)          # predicted P(>30 days late)
OVERDUE_EDGES = (7, 14, 30, 60, 90)  # days
AMOUNT_EDGES = (5_000, 25_000)     # USD
N_OVERDUE = len(OVERDUE_EDGES) + 1
N_STATES = 3 * N_OVERDUE * 3 * 3


def bucket(x: float, edges) -> int:
    for i, e in enumerate(edges):
        if x <= e:
            return i
    return len(edges)


def state_index(risk: float, overdue: int, touches: int, amount: float) -> int:
    """Turn an invoice's situation into one number (its row in the Q-table)."""
    r = bucket(risk, RISK_EDGES)
    o = bucket(overdue, OVERDUE_EDGES)
    t = 0 if touches == 0 else (1 if touches <= 2 else 2)
    a = bucket(amount, AMOUNT_EDGES)
    return ((r * N_OVERDUE + o) * 3 + t) * 3 + a


def decode_state(s: int) -> dict:
    a = s % 3; s //= 3
    t = s % 3; s //= 3
    o = s % N_OVERDUE; r = s // N_OVERDUE
    return {"risk": r, "overdue": o, "touches": t, "amount": a}


@dataclass
class Episode:
    customer: Customer
    risk: float
    amount: float
    overdue: int
    touches: int = 0
    week: int = 0
    done: bool = False


class CollectionsEnv:
    def __init__(self, customers: list[Customer], risk_by_customer: dict[str, float], seed=0):
        self.customers = customers
        self.risk = risk_by_customer
        self.rng = random.Random(seed)
        self.ep: Episode | None = None

    def reset(self) -> int:
        c = self.rng.choice(self.customers)
        amount = c.avg_amount * self.rng.lognormvariate(0, 0.45)
        self.ep = Episode(c, self.risk[c.id], amount, overdue=self.rng.randint(1, 120))
        return self._s()

    def _s(self) -> int:
        e = self.ep
        return state_index(e.risk, e.overdue, e.touches, e.amount)

    def pay_prob(self, action: str) -> float:
        e = self.ep
        c = e.customer
        base = (0.06 + 0.5 * c.reliability) * np.exp(-e.overdue / 90)
        lift = ACTION_LIFT[action]
        if action in ("email", "whatsapp", "call"):
            lift *= c.channel_resp[action]
        if action != "wait" and e.touches >= 3:
            lift *= 0.6 if e.touches < 5 else 0.35  # contact fatigue
        return 1 - (1 - base) * (1 - lift)

    def step(self, a: int):
        e = self.ep
        action = ACTIONS[a]
        # Rewards are a share of the invoice amount, not raw dollars.
        # Otherwise big invoices drown out everything else.
        k = 1.0
        cost = ACTION_COST[action]
        if action == "call" and e.overdue <= 14 and e.customer.reliability > 0.6:
            cost += 0.003 * e.amount  # calling a good payer days after due date annoys them
        if action == "escalate":
            # pushing too hard annoys customers, good ones most of all
            cost += (0.04 if e.customer.reliability > 0.6 else 0.01) * e.amount
        reward = -(cost / e.amount) - WEEKLY_CARRY * k
        paid = self.rng.random() < self.pay_prob(action)
        # the longer an invoice stays unpaid, the more likely it is never paid
        default_h = (0.004 + 0.025 * (1 - e.customer.reliability)) * (1 + e.overdue / 45)
        defaulted = (not paid) and self.rng.random() < default_h
        if action != "wait":
            e.touches += 1
        e.week += 1
        e.overdue += 7
        if paid:
            e.done = True
        elif defaulted:
            reward -= DEFAULT_LOSS * k
            e.done = True
        elif e.week >= HORIZON_WEEKS:
            reward -= WRITE_OFF * k
            e.done = True
        return self._s(), reward, e.done, {"paid": paid, "action": action, "cost": cost,
                                           "defaulted": defaulted}


# ---------------------------------------------------------------- policies
def rule_policy(ep: Episode) -> int:
    """What most finance teams do today: the same reminder schedule for everyone."""
    d, t = ep.overdue, ep.touches
    if d >= 60 and t >= 4:
        return ACTIONS.index("escalate")
    if d >= 30:
        return ACTIONS.index("call")
    if d >= 7:
        return ACTIONS.index("email")
    return ACTIONS.index("wait")


def train_q(env: CollectionsEnv, episodes=600_000, gamma=0.97, eval_every=7_500, eval_fn=None):
    """Play the game many times and fill in a score table: state x action."""
    Q = np.zeros((N_STATES, len(ACTIONS)))
    N = np.zeros_like(Q)
    curve = []
    for ep_i in range(episodes):
        eps = max(0.05, 1.0 - ep_i / (episodes * 0.5))
        s = env.reset()
        done = False
        while not done:
            a = env.rng.randrange(len(ACTIONS)) if env.rng.random() < eps else int(Q[s].argmax())
            s2, r, done, _ = env.step(a)
            N[s, a] += 1
            alpha = max(0.002, 1.0 / (N[s, a] ** 0.7))  # decays toward a sample average
            target = r if done else r + gamma * Q[s2].max()
            Q[s, a] += alpha * (target - Q[s, a])
            s = s2
        if eval_fn and (ep_i + 1) % eval_every == 0:
            curve.append({"episode": ep_i + 1, **eval_fn(Q, n=600, seed=123)})
    return Q, N, curve


def evaluate(env_factory, policy, n=4000, seed=42) -> dict:
    """Run a policy on fresh invoices and report how well it collected."""
    env = env_factory(seed)
    tot = {"collected": 0, "days": 0.0, "cost": 0.0, "value": 0.0, "amount": 0.0, "lost": 0,
           "escalations": 0, "good_escalations": 0, "touches": 0}
    for _ in range(n):
        s = env.reset()
        ep = env.ep
        start_overdue, amt = ep.overdue, ep.amount
        ret, done = 0.0, False
        while not done:
            a = policy(s, ep)
            s, r, done, info = env.step(a)
            ret += r
            tot["cost"] += info["cost"]
            if info["action"] == "escalate":
                tot["escalations"] += 1
                if ep.customer.reliability > 0.6:
                    tot["good_escalations"] += 1
            if info["action"] != "wait":
                tot["touches"] += 1
            if info.get("defaulted"):
                tot["lost"] += 1
            if info["paid"]:
                tot["collected"] += 1
                tot["days"] += ep.overdue - start_overdue
        tot["value"] += ret * amt
        tot["amount"] += amt
    c = max(tot["collected"], 1)
    return {
        "collection_rate": round(tot["collected"] / n, 4),
        "default_rate": round(tot["lost"] / n, 4),
        "days_to_collect": round(tot["days"] / c, 2),
        "cost_per_invoice": round(tot["cost"] / n, 2),
        "escalations_per_100": round(100 * tot["escalations"] / n, 2),
        "good_customer_escalations_per_100": round(100 * tot["good_escalations"] / n, 2),
        "touches_per_invoice": round(tot["touches"] / n, 2),
        "net_value_per_invoice_usd": round(tot["value"] / n, 2),
    }


# ---------------------------------------------------------------- tone bandit
class ToneBandit:
    """Learns which tone works, separately for each customer group.

    It keeps a win/loss count per tone. To choose, it makes a random guess
    from each count and picks the best guess, so it still tries
    other tones now and then (Thompson sampling).
    """

    def __init__(self, contexts: list[str], seed=0):
        self.rng = np.random.default_rng(seed)
        self.a = {c: np.ones(3) for c in contexts}
        self.b = {c: np.ones(3) for c in contexts}

    def choose(self, ctx: str) -> int:
        return int(np.argmax(self.rng.beta(self.a[ctx], self.b[ctx])))

    def update(self, ctx: str, arm: int, reward: int):
        self.a[ctx][arm] += reward
        self.b[ctx][arm] += 1 - reward


def tone_response_prob(c: Customer, tone: str) -> float:
    """Hidden truth: chance the customer pays within 14 days of this tone."""
    base = 0.18 + 0.35 * c.reliability
    order = ["friendly", "neutral", "firm"]
    gap = abs(order.index(tone) - order.index(c.tone_pref))
    mult = [1.35, 1.0, 0.7][gap]
    return min(0.95, base * mult)

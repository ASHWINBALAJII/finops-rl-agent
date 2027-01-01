"""Writes the reminder message. Uses Claude if an API key is set, otherwise a template."""
from __future__ import annotations

import os

MODEL = "claude-opus-5-6"

SYSTEM = """You write accounts-receivable collection messages for a B2B company in Southeast Asia.
Rules:
- Match the requested channel. Email: first line "Subject: ...", then a short body.
  WhatsApp: 2-4 short lines, no subject. Call: a short call script with an opener,
  two talking points and a clear ask. Escalate: a formal final notice email.
- Match the requested tone (friendly, neutral or firm) and stay professional.
- Mention invoice numbers, amounts and due dates exactly as given. Never invent numbers.
- Reference the customer's payment history only if it helps (for example, thank a usually punctual payer).
- End with one concrete next step (pay link, confirm a date, or reply).
Output only the message."""


def has_credentials() -> bool:
    if os.environ.get("ANTHROPIC_API_KEY") or os.environ.get("ANTHROPIC_AUTH_TOKEN"):
        return True
    return os.path.isdir(os.path.expanduser("~/.config/anthropic"))


def _prompt(ctx: dict) -> str:
    inv = ctx["invoice"]
    hist = ctx.get("history", [])
    late = [h["days_late"] for h in hist]
    hist_line = ctx.get("history_summary") or (
        f"Last {len(late)} invoices: average {sum(late) / len(late):.0f} days late, "
        f"{sum(1 for x in late if x <= 0)} paid on time." if late else "No payment history.")
    return (f"Channel: {inv['action']}\nTone: {inv['tone']}\n"
            f"Customer: {inv['customer']} ({inv['segment']}, {inv['country']}), contact {inv['contact']}\n"
            f"Invoice {inv['invoice_id']}: USD {inv['amount']:,.2f}, due {inv['due']}, "
            f"{max(inv['days_overdue'], 0)} days overdue, {inv['touches']} earlier reminders.\n"
            f"{hist_line}\nSender: Accounts Receivable team, Peakflo demo co.")


def _template(inv: dict) -> str:
    amt = f"USD {inv['amount']:,.2f}"
    d = max(inv["days_overdue"], 0)
    name = inv["contact"]
    tone = inv["tone"]
    opener = {"friendly": f"Hi {name}, hope you're well!",
              "neutral": f"Hello {name},",
              "firm": f"Dear {name},"}[tone]
    act = inv["action"]
    if act == "whatsapp":
        return (f"{opener} Quick note from Accounts: invoice {inv['invoice_id']} ({amt}) was due on "
                f"{inv['due']} and is now {d} days overdue.\n"
                f"Could you share an expected payment date? Pay link: pay.example.com/{inv['invoice_id']}")
    if act == "call":
        return (f"CALL SCRIPT - {inv['customer']} ({name})\n\n"
                f"Opener: {opener} I'm calling from Accounts about invoice {inv['invoice_id']}.\n"
                f"1. It's {amt}, due {inv['due']}, now {d} days overdue after {inv['touches']} reminders.\n"
                f"2. Ask whether anything is blocking approval (PO mismatch, missing documents).\n"
                f"Ask: agree a payment date this week and confirm it by email.")
    if act == "escalate":
        return (f"Subject: Final notice - invoice {inv['invoice_id']} ({amt}) is {d} days overdue\n\n"
                f"{opener}\n\nDespite {inv['touches']} earlier reminders, invoice {inv['invoice_id']} for {amt}, "
                f"due {inv['due']}, remains unpaid. Please settle it within 7 days or contact us to agree "
                f"a plan. After that, we may need to pause further orders.\n\nAccounts Receivable")
    close = {"friendly": "Thanks so much, really appreciate it!",
             "neutral": "Thank you.",
             "firm": "Please arrange payment by the end of this week."}[tone]
    return (f"Subject: Invoice {inv['invoice_id']} ({amt}) - "
            f"{'due soon' if d == 0 else f'{d} days overdue'}\n\n{opener}\n\n"
            f"This is a reminder that invoice {inv['invoice_id']} for {amt} was due on {inv['due']}. "
            f"You can pay here: pay.example.com/{inv['invoice_id']}\n\n{close}\n\nAccounts Receivable")


def draft(ctx: dict) -> dict:
    inv = ctx["invoice"]
    if has_credentials():
        try:
            import anthropic

            client = anthropic.Anthropic()
            resp = client.beta.messages.create(
                model=MODEL,
                max_tokens=2000,
                betas=["server-side-fallback-2026-07-01"],
                fallbacks="default",
                output_config={"effort": "low"},
                system=SYSTEM,
                messages=[{"role": "user", "content": _prompt(ctx)}],
            )
            if resp.stop_reason != "refusal":
                text = "".join(b.text for b in resp.content if b.type == "text").strip()
                if text:
                    return {"text": text, "source": "claude", "model": resp.model}
        except Exception as e:  # noqa: BLE001 - demo falls back to templates
            return {"text": _template(inv), "source": "template", "note": f"Claude unavailable: {type(e).__name__}"}
    return {"text": _template(inv), "source": "template",
            "note": "Sign in with `ant auth login` or set ANTHROPIC_API_KEY to draft with Claude."}

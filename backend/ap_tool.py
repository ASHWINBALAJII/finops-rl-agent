"""Tool 2 (checking vendor invoices): the three-way match.

Before paying a vendor, check three documents agree:
what we ordered (PO), what arrived (goods receipt), and what they billed (invoice).
"""
from __future__ import annotations

import json
import re

import drafts

BLOCKING = {"not_on_po", "over_received", "price_variance", "over_po_qty", "total_mismatch", "vendor_mismatch"}


def _num(x, d=0.0) -> float:
    try:
        return float(str(x).replace(",", "").replace("$", "").strip())
    except (TypeError, ValueError):
        return d


def _key(s) -> str:
    return re.sub(r"\s+", "", str(s or "")).upper()


def match(po: dict, receipt: dict, invoice: dict, tol: dict | None = None) -> dict:
    """Compare the three documents line by line and decide: pay, pay part, or reject."""
    tol = tol or {}
    price_tol = _num(tol.get("price_pct"), 2.0) / 100
    qty_tol = _num(tol.get("qty_pct"), 0.0) / 100

    po_lines = {_key(l.get("sku")): l for l in po.get("lines", []) if l.get("sku")}
    rc_lines = {}
    for l in receipt.get("lines", []):
        if l.get("sku"):
            rc_lines[_key(l["sku"])] = rc_lines.get(_key(l["sku"]), 0) + _num(l.get("qty"))
    inv_lines = {_key(l.get("sku")): l for l in invoice.get("lines", []) if l.get("sku")}

    lines, issues = [], []
    hold = 0.0
    for sku in list(dict.fromkeys([*inv_lines, *po_lines, *rc_lines])):
        pl, il = po_lines.get(sku), inv_lines.get(sku)
        rq = rc_lines.get(sku, 0.0)
        po_q, po_p = (_num(pl.get("qty")), _num(pl.get("unit_price"))) if pl else (0.0, 0.0)
        iv_q, iv_p = (_num(il.get("qty")), _num(il.get("unit_price"))) if il else (0.0, 0.0)
        desc = (il or pl or {}).get("description") or ""
        flags, at_risk = [], 0.0

        if il and not pl:
            flags.append(("not_on_po", "Billed but not on the purchase order"))
            at_risk = iv_q * iv_p
        elif il:
            if iv_q > rq * (1 + qty_tol) + 1e-9:
                extra = iv_q - rq
                flags.append(("over_received", f"Billed {iv_q:g}, only {rq:g} received"))
                at_risk += extra * iv_p
            if iv_q > po_q * (1 + qty_tol) + 1e-9 and iv_q <= rq:
                flags.append(("over_po_qty", f"Billed {iv_q:g}, PO ordered {po_q:g}"))
                at_risk += (iv_q - po_q) * iv_p
            if po_p > 0 and iv_p > po_p * (1 + price_tol) + 1e-9:
                diff = iv_p - po_p
                flags.append(("price_variance", f"Unit price {iv_p:,.2f} vs PO {po_p:,.2f} (+{diff / po_p:.1%})"))
                billable_q = min(iv_q, rq) if rq else iv_q
                at_risk += diff * billable_q
        else:
            if pl and rq:
                flags.append(("not_invoiced", "Received but not invoiced yet"))
            elif pl:
                flags.append(("open_po", "Ordered, not yet received or invoiced"))
            else:
                flags.append(("receipt_only", "Received but not on PO or invoice"))

        status = "matched" if not flags else ("blocked" if any(f[0] in BLOCKING for f in flags) else "info")
        hold += at_risk
        for code, msg in flags:
            if code in BLOCKING:
                issues.append({"sku": sku, "code": code, "message": msg, "amount": round(at_risk, 2)})
        lines.append({
            "sku": sku, "description": desc, "po_qty": po_q if pl else None, "po_price": po_p if pl else None,
            "received_qty": rq, "inv_qty": iv_q if il else None, "inv_price": iv_p if il else None,
            "line_total": round(iv_q * iv_p, 2) if il else None,
            "status": status, "flags": [m for _, m in flags], "at_risk": round(at_risk, 2),
        })

    subtotal = sum(_num(l.get("qty")) * _num(l.get("unit_price")) for l in invoice.get("lines", []))
    tax = _num(invoice.get("tax"))
    stated = _num(invoice.get("total"), subtotal + tax)
    if abs(stated - (subtotal + tax)) > 0.01:
        issues.append({"sku": "TOTAL", "code": "total_mismatch",
                       "message": f"Invoice total {stated:,.2f} but lines + tax add up to {subtotal + tax:,.2f}",
                       "amount": round(stated - (subtotal + tax), 2)})
        hold += max(0.0, stated - (subtotal + tax))
    if po.get("vendor") and invoice.get("vendor") and _key(po["vendor"]) != _key(invoice["vendor"]):
        issues.append({"sku": "HEADER", "code": "vendor_mismatch",
                       "message": f"Invoice vendor '{invoice['vendor']}' differs from PO vendor '{po['vendor']}'",
                       "amount": round(stated, 2)})

    hard_stop = any(i["code"] == "vendor_mismatch" for i in issues)
    hold = min(hold, stated) if not hard_stop else stated
    decision = "approve" if not issues else ("reject" if hard_stop else "partial")
    matched = sum(1 for l in lines if l["status"] == "matched")
    result = {
        "decision": decision,
        "summary": {
            "invoice_total": round(stated, 2), "computed_total": round(subtotal + tax, 2),
            "approve_amount": round(max(stated - hold, 0), 2), "hold_amount": round(hold, 2),
            "lines": len(lines), "matched_lines": matched, "issues": len(issues),
            "touchless": decision == "approve",
        },
        "lines": lines, "issues": issues,
        "po_number": po.get("number"), "invoice_number": invoice.get("number"),
        "vendor": invoice.get("vendor") or po.get("vendor"),
    }
    if issues:
        result["draft"] = _vendor_email(result)
    return result


def _vendor_email(r: dict) -> dict:
    s = r["summary"]
    bullets = "\n".join(f"- {i['sku']}: {i['message']}" for i in r["issues"])
    if drafts.has_credentials():
        try:
            import anthropic

            client = anthropic.Anthropic()
            resp = client.beta.messages.create(
                model=drafts.MODEL, max_tokens=2000,
                betas=["server-side-fallback-2026-07-01"], fallbacks="default",
                output_config={"effort": "low"},
                system=("You write short, polite accounts-payable emails to vendors about invoice discrepancies. "
                        "First line 'Subject: ...'. State what will be paid now, what is on hold and why, and ask "
                        "for a credit note or corrected invoice. Use the numbers exactly as given."),
                messages=[{"role": "user", "content": (
                    f"Vendor: {r['vendor']}\nInvoice {r['invoice_number']} against PO {r['po_number']}.\n"
                    f"Invoice total {s['invoice_total']:,.2f}. Approving {s['approve_amount']:,.2f}, "
                    f"holding {s['hold_amount']:,.2f}.\nIssues:\n{bullets}")}],
            )
            if resp.stop_reason != "refusal":
                text = "".join(b.text for b in resp.content if b.type == "text").strip()
                if text:
                    return {"text": text, "source": "claude", "model": resp.model}
        except Exception as e:  # noqa: BLE001
            note = f"Claude unavailable: {type(e).__name__}"
        else:
            note = ""
    else:
        note = "Sign in with `ant auth login` or set ANTHROPIC_API_KEY to draft with Claude."
    text = (f"Subject: Invoice {r['invoice_number']} - discrepancies against PO {r['po_number']}\n\n"
            f"Hello {r['vendor']} team,\n\nThank you for invoice {r['invoice_number']}. While matching it against "
            f"PO {r['po_number']} and our goods receipt, we found the following:\n\n{bullets}\n\n"
            f"We are releasing {s['approve_amount']:,.2f} for payment now and holding {s['hold_amount']:,.2f} "
            f"until this is resolved. Could you send a credit note or a corrected invoice?\n\n"
            f"Best regards,\nAccounts Payable")
    return {"text": text, "source": "template", "note": note}


# ------------------------------------------------------------- text extraction
_SCHEMA = {
    "type": "object",
    "properties": {
        "number": {"type": "string"}, "vendor": {"type": "string"},
        "tax": {"type": "number"}, "total": {"type": "number"},
        "lines": {"type": "array", "items": {
            "type": "object",
            "properties": {"sku": {"type": "string"}, "description": {"type": "string"},
                           "qty": {"type": "number"}, "unit_price": {"type": "number"}},
            "required": ["sku", "description", "qty", "unit_price"], "additionalProperties": False}},
    },
    "required": ["number", "vendor", "tax", "total", "lines"], "additionalProperties": False,
}

_LINE = re.compile(
    r"^\s*([A-Z0-9][A-Z0-9\-_/.]{2,})\s+(.*?)\s+(\d+(?:\.\d+)?)\s*(?:x|@|×|pcs|units|ea)?\s*"
    r"(?:@|x|×)?\s*\$?\s*([\d,]+(?:\.\d+)?)(?:\s+\$?[\d,]+(?:\.\d+)?)?\s*$", re.I)


def _regex_extract(text: str) -> dict:
    out = {"number": "", "vendor": "", "tax": 0.0, "total": 0.0, "lines": []}
    for raw in text.splitlines():
        line = raw.strip()
        if not line or len(line) > 300:  # skip empty and very long lines (keeps the regex fast)
            continue
        low = line.lower()
        m = re.search(r"(invoice\s*(no|number|#)?)[:\s#]+([A-Z0-9\-/]+)", line, re.I)
        if m and not out["number"]:
            out["number"] = m.group(3)
            continue
        m = re.match(r"(vendor|from|supplier)\s*[:\-]\s*(.+)", line, re.I)
        if m:
            out["vendor"] = m.group(2).strip()
            continue
        nums = re.findall(r"[\d,]+(?:\.\d+)?", line)
        if re.match(r"(tax|gst|vat)\b", low) and nums:
            out["tax"] = _num(nums[-1])  # last number: skips a rate like "9%"
            continue
        if re.match(r"(grand\s+)?total\b", low) and nums:
            out["total"] = _num(nums[-1])
            continue
        if low.startswith("subtotal"):
            continue
        m = _LINE.match(line)
        if m:
            out["lines"].append({"sku": m.group(1).upper(), "description": m.group(2).strip(" -:"),
                                 "qty": _num(m.group(3)), "unit_price": _num(m.group(4))})
    return out


def extract(text: str) -> dict:
    """Pull invoice lines out of pasted text (Claude if available, else a simple parser)."""
    if drafts.has_credentials():
        try:
            import anthropic

            client = anthropic.Anthropic()
            resp = client.messages.create(
                model=drafts.MODEL, max_tokens=4000, output_config={"effort": "low", "format": {
                    "type": "json_schema", "schema": _SCHEMA}},
                system="Extract the vendor invoice into the schema. Use 0 when tax or total is missing. "
                       "Use the item code as sku, or a short slug of the description if there is none.",
                messages=[{"role": "user", "content": text}],
            )
            if resp.stop_reason == "end_turn":
                txt = next(b.text for b in reversed(resp.content) if b.type == "text")
                return {"invoice": json.loads(txt), "source": "claude"}
        except Exception:  # noqa: BLE001
            pass
    return {"invoice": _regex_extract(text), "source": "parser"}

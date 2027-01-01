"""The web server. The React app calls these endpoints.

    uvicorn api:app --reload --port 8000
"""
from __future__ import annotations

import json
from pathlib import Path

from fastapi import Body, FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware

import ap_tool
import ar_tool
import drafts

ART = Path(__file__).parent / "artifacts"
app = FastAPI(title="Collections Copilot")
app.add_middleware(CORSMiddleware, allow_origins=["http://localhost:5173"], allow_methods=["*"],
                   allow_headers=["*"])


def _load(name: str):
    p = ART / f"{name}.json"
    if not p.exists():
        raise HTTPException(503, "Run `python train.py` first.")
    return json.loads(p.read_text())


@app.get("/api/overview")
def overview():
    return _load("overview")


@app.get("/api/worklist")
def worklist():
    return _load("worklist")


@app.get("/api/policy")
def policy():
    return _load("policy")


@app.get("/api/bandit")
def bandit():
    return _load("bandit")


@app.get("/api/customers/{cid}")
def customer(cid: str):
    c = _load("customers").get(cid)
    if not c:
        raise HTTPException(404, "customer not found")
    return c


@app.post("/api/draft/{invoice_id}")
def draft(invoice_id: str):
    inv = next((w for w in _load("worklist") if w["invoice_id"] == invoice_id), None)
    if not inv:
        raise HTTPException(404, "invoice not found")
    hist = _load("customers")[inv["customer_id"]]["history"]
    return drafts.draft({"invoice": inv, "history": hist})


# ----------------------------------------------------------------- interactive tools
@app.post("/api/ar/score")
def ar_score(body: dict = Body(...)):
    try:
        return ar_tool.score(body)
    except ValueError as e:
        raise HTTPException(422, str(e)) from e


@app.post("/api/ar/batch")
def ar_batch(body: dict = Body(...)):
    try:
        return ar_tool.score_csv(body.get("csv", ""), body.get("as_of"))
    except ValueError as e:
        raise HTTPException(422, str(e)) from e


@app.post("/api/ap/match")
def ap_match(body: dict = Body(...)):
    return ap_tool.match(body.get("po", {}), body.get("receipt", {}), body.get("invoice", {}),
                         body.get("tolerance"))


@app.post("/api/ap/extract")
def ap_extract(body: dict = Body(...)):
    text = (body.get("text") or "").strip()
    if not text:
        raise HTTPException(422, "Paste the invoice text first.")
    return ap_tool.extract(text)

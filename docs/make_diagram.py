"""Generates docs/system-design.svg. Run: python3 docs/make_diagram.py"""
from pathlib import Path

W, H = 1500, 910
BG, LINE, SHADE = "#f8f2e7", "#e4d9c7", "#f0e5d2"
BOX, T1, T2, ARW = "#ecdfca", "#4f453b", "#8a7d6e", "#a8998a"
TEAL, CORAL, BEIGE, BEIGE_T = "#1a9a86", "#ee6a55", "#e3d5be", "#6b5e50"
MONO = "'JetBrains Mono','SF Mono',Menlo,monospace"
SERIF = "Georgia,'Times New Roman',serif"
C = [430, 710, 990, 1270]
BW = 200
out = []
add = out.append


def text(x, y, s, size=11, fill=T1, anchor="middle", ls=0, font=MONO, weight=400):
    s = s.replace("&", "&amp;").replace("<", "&lt;").replace(">", "&gt;")
    add(f'<text x="{x}" y="{y}" font-family="{font}" font-size="{size}" fill="{fill}" '
        f'text-anchor="{anchor}" letter-spacing="{ls}" font-weight="{weight}">{s}</text>')


def pill(cx, cy, s, kind="beige", size=10.5):
    w = len(s) * size * 0.61 + 16
    bg, fg = {"teal": (TEAL, "#fff"), "coral": (CORAL, "#fff"), "beige": (BEIGE, BEIGE_T)}[kind]
    add(f'<rect x="{cx - w / 2:.1f}" y="{cy - 9}" width="{w:.1f}" height="18" rx="2" fill="{bg}"/>')
    text(cx, cy + 3.8, s, size=size, fill=fg)
    return w


def box(cx, y, h, title, lines, w=BW, dashed=False):
    x = cx - w / 2
    stroke = f'stroke="{ARW}" stroke-dasharray="4 3" fill="{BG}"' if dashed else f'fill="{BOX}"'
    add(f'<rect x="{x}" y="{y}" width="{w}" height="{h}" rx="4" {stroke}/>')
    text(cx, y + 24, title, size=11.5, ls=1.6)
    for i, l in enumerate(lines):
        text(cx, y + 43 + i * 15, l, size=10.5, fill=T2)


def arrow(d, label=None, at=None, kind="beige"):
    add(f'<path d="{d}" fill="none" stroke="{ARW}" stroke-width="1" marker-end="url(#ah)"/>')
    if label:
        pill(*at, label, kind)


def band(y0, y1, num, name, subs, shaded=False):
    if shaded:
        add(f'<rect x="40" y="{y0}" width="{W - 80}" height="{y1 - y0}" fill="{SHADE}"/>')
    add(f'<line x1="40" y1="{y1}" x2="{W - 40}" y2="{y1}" stroke="{LINE}"/>')
    text(62, y0 + 34, num, size=11.5, anchor="start")
    text(86, y0 + 34, name, size=11.5, anchor="start", ls=1.4)
    for i, s in enumerate(subs):
        text(86, y0 + 52 + i * 13, s, size=9, fill=T2, anchor="start", ls=1)


add(f'<svg xmlns="http://www.w3.org/2000/svg" width="{W}" height="{H}" viewBox="0 0 {W} {H}">')
add(f'<defs><marker id="ah" viewBox="0 0 8 8" refX="7" refY="4" markerWidth="7" markerHeight="7" orient="auto">'
    f'<path d="M0 0 L8 4 L0 8" fill="none" stroke="{ARW}"/></marker></defs>')
add(f'<rect width="{W}" height="{H}" fill="{BG}"/>')
text(40, 58, "Collections Copilot · system design", size=32, font=SERIF, anchor="start", fill="#3b3631")
text(40, 88, "peakflo demo · React UI -> FastAPI -> risk model + Q-learning + bandit -> Claude drafts · trained offline on a simulator",
     size=11, fill=T2, anchor="start")

# bands
add(f'<line x1="40" y1="110" x2="{W - 40}" y2="110" stroke="{LINE}"/>')
band(110, 230, "0", "CLIENT", ["REACT 19 · VITE :5173", "TAILWIND · FRAMER-MOTION"])
band(230, 350, "1", "API", ["FASTAPI · UVICORN :8000", "VITE PROXIES /API"])
band(350, 490, "2", "SERVICES", ["PER-REQUEST LOGIC"])
band(490, 650, "3", "MODELS", ["IN MEMORY,", "LOADED AT STARTUP"])
band(650, 840, "4", "OFFLINE TRAINING", ["PYTHON TRAIN.PY", "~10 S ON A LAPTOP"], shaded=True)

# 0 client
box(C[0], 135, 70, "AR WORKSPACE", ["invoice form · aging CSV", "-> action, tone, draft"])
box(C[1], 135, 70, "AP WORKSPACE", ["PO · receipt · invoice", "editor + paste text"])
box(C[2], 135, 70, "PORTFOLIO", ["worklist · policy", "tone · risk dashboards"])
box(C[3], 135, 70, "FINANCE USER", ["types inputs,", "pastes documents"], dashed=True)
arrow(f"M{C[3] - BW / 2} 170 H{C[2] + BW / 2 + 4}")

# 1 api
add(f'<rect x="{C[0] - BW / 2}" y="255" width="{C[2] - C[0] + BW}" height="75" rx="4" fill="{BOX}"/>')
text(C[0] - BW / 2 + 16, 279, "FASTAPI · API.PY", size=11.5, anchor="start", ls=1.6)
x = C[0] - BW / 2 + 16
for s, k in [("POST /ar/score", "teal"), ("POST /ar/batch", "teal"), ("POST /ap/match", "coral"),
             ("POST /ap/extract", "coral"), ("GET /overview /worklist /policy", "beige")]:
    w = len(s) * 10.5 * 0.61 + 16
    pill(x + w / 2, 307, s, k)
    x += w + 9
arrow(f"M{C[0]} 205 V253", "/api/ar/*", (C[0], 230), "teal")
arrow(f"M{C[1]} 205 V253", "/api/ap/*", (C[1], 230), "coral")
arrow(f"M{C[2]} 205 V253", "GET /api/*", (C[2], 230))

# 2 services
box(C[0], 380, 80, "AR_TOOL.PY", ["features -> risk -> RL action", "-> tone -> expected pay date"])
box(C[1], 380, 80, "AP_TOOL.PY", ["3-way match · tolerances", "approve / partial / reject"])
box(C[2], 380, 80, "DRAFTS.PY", ["prompt builder", "template fallback if no key"])
box(C[3], 380, 80, "CLAUDE API", ["claude-opus-5-6", "JSON-schema output"], dashed=True)
arrow(f"M{C[0]} 330 V378")
arrow(f"M{C[1]} 330 V378")
arrow(f"M{C[1] + BW / 2} 420 H{C[2] - BW / 2 - 2}", "email", (C[1] + 140, 420))
arrow(f"M{C[2] + BW / 2} 420 H{C[3] - BW / 2 - 2}", "API call", (C[2] + 140, 420))
arrow(f"M{C[0] + 60} 460 V476 H{C[2]} V462", "draft(ctx)", (C[1] + 80, 476), "teal")
arrow(f"M{C[1] + 60} 380 V364 H{C[3]} V378", "extract invoice text", (C[2] + 60, 364), "coral")
# portfolio reads artifacts directly
arrow(f"M{C[2] + BW / 2} 292 H1420 V745 H{C[3] + BW / 2 + 2}", "read JSON", (1420, 560))

# 3 models
add(f'<rect x="{C[0] - BW / 2}" y="505" width="{C[3] - C[0] + BW}" height="130" rx="4" fill="none" '
    f'stroke="{ARW}" stroke-dasharray="4 3"/>')
box(C[0], 525, 92, "RISK MODEL", ["logistic regression", "7 leak-free features", "P(paid 30+ days late)"])
box(C[1], 525, 92, "DAYS-LATE MODEL", ["HistGradientBoosting", "regressor", "-> expected pay date"])
box(C[2], 525, 92, "Q-LEARNING AGENT", ["162 states × 5 actions", "wait · email · whatsapp", "call · escalate"])
box(C[3], 525, 92, "TONE BANDIT", ["Thompson sampling", "Beta(a,b) per segment", "× risk bucket"])
arrow(f"M{C[0] - 60} 460 V503", "p · Q(s,·) · tone", (C[0] - 60, 490), "teal")

# 4 offline
box(C[0], 700, 90, "DATA.PY", ["synthetic ledger", "140 customers", "22-44 invoices each"])
box(C[1], 700, 90, "RISK.PY", ["time-split train / test", "150-day censor gap", "AUC 0.697 vs 0.682 naive"])
box(C[2], 700, 90, "RL.PY SIMULATOR", ["weekly MDP · 12-wk horizon", "1M episodes, eps-greedy", "beats rule policy"])
box(C[3], 700, 90, "ARTIFACTS/", ["models.pkl", "overview · worklist", "policy · bandit .json"])
arrow(f"M{C[0] + BW / 2} 745 H{C[1] - BW / 2 - 2}")
arrow(f"M{C[1] + BW / 2} 745 H{C[2] - BW / 2 - 2}")
arrow(f"M{C[2] + BW / 2} 745 H{C[3] - BW / 2 - 2}")
arrow(f"M{C[3]} 700 V637", "load at startup", (C[3], 668))
pill(C[0] + 140, 730, "ledger")
pill(C[1] + 140, 730, "p(late)")
pill(C[2] + 140, 730, "Q-table")

# legend
y = 872
for i, (k, s) in enumerate([("teal", "collections · AR"), ("coral", "payables · AP"), ("beige", "shared · data")]):
    pill(110 + i * 170, y, s, k)
text(W - 40, y + 4, "dashed = external or grouping", size=10, fill=T2, anchor="end")

add("</svg>")
Path(__file__).with_name("system-design.svg").write_text("\n".join(out))
print("ok")

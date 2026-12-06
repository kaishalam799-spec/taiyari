#!/usr/bin/env python3
"""Build the app's data from the lesson sources in content/.

    python3 scripts/build.py

Reads content/*.txt, checks every lesson, draws the !graph diagrams as SVG,
cleans every hand-drawn SVG (no scripts, no event handlers, no links), and
writes data/<subject>.json, data/index.json and data/plan.json.

Lesson source format (one file per subject, many lessons per file):

=== LESSON <id> | <subject> | <unit> | <title>
> one line: why this topic matters
## Concept            text: paragraphs, "- " bullets, **bold**, x_{sub}, x^{sup}
## Key points
## Formulas           lines "formula :: meaning"
## Diagram: <title>   then an <svg ...>...</svg> block or a !graph block, then "tip: ..."
## Answer: <question> exam-style written answer (text)
## Numerical          "Q: ..." then "S: ..." step lines
## Quiz               "? question", "- wrong", "+ right", "= explanation"
## Questions          "Q: question [marks]" then "A: answer outline"
## Remember           text (memory tricks)
"""
import html
import json
import math
import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
CONTENT = ROOT / "content"
DATA = ROOT / "data"

SUBJECTS = {
    "EE501": {"name": "Electrical Machine-II", "short": "EM-II", "color": "#4f7cff"},
    "EE502": {"name": "Power Electronics", "short": "PE", "color": "#ff7a45"},
    "EE503A": {"name": "Power Generation & Economy", "short": "PGE", "color": "#22b07d"},
    "EE504A": {"name": "Industrial Electronics", "short": "IE", "color": "#b45cff"},
    "EE506": {"name": "MATLAB", "short": "MATLAB", "color": "#e0a800"},
}

errors = []


def err(where, msg):
    errors.append(f"{where}: {msg}")


# ---------- inline text -> safe HTML ----------

def inline(s):
    # code spans are kept verbatim; maths markup applies only outside them
    parts = re.split(r"(`[^`]+`)", s)
    out = []
    for p in parts:
        if p.startswith("`") and p.endswith("`") and len(p) > 1:
            out.append("<code>" + html.escape(p[1:-1], quote=False) + "</code>")
            continue
        p = html.escape(p, quote=False)
        p = re.sub(r"\*\*(.+?)\*\*", r"<b>\1</b>", p)
        p = re.sub(r"_\{(.+?)\}", r"<sub>\1</sub>", p)
        p = re.sub(r"\^\{(.+?)\}", r"<sup>\1</sup>", p)
        p = re.sub(r"(?<=[A-Za-zα-ωΑ-Ω])_([A-Za-z0-9]{1,4})(?![A-Za-z0-9_])", r"<sub>\1</sub>", p)
        out.append(p)
    return "".join(out)


def text_blocks(lines):
    """Paragraphs and bullet lists -> list of HTML strings."""
    out, para, items, code = [], [], [], []

    def li(item):
        text, subs = item
        sub = "<ul>" + "".join("<li>" + inline(x) + "</li>" for x in subs) + "</ul>" if subs else ""
        return "<li>" + inline(text) + sub + "</li>"

    def flush():
        nonlocal para, items, code
        if para:
            out.append("<p>" + inline(" ".join(para)) + "</p>")
            para = []
        if items:
            out.append("<ul>" + "".join(li(i) for i in items) + "</ul>")
            items = []
        if code:
            out.append("<pre><code>" + html.escape("\n".join(code), quote=False) + "</code></pre>")
            code = []

    for ln in lines:
        t = ln.strip()
        if ln.startswith("| ") or ln == "|":
            if para or items:
                flush()
            code.append(ln[2:])
            continue
        if code:
            flush()
        if not t:
            flush()
        elif ln.startswith("  - ") and items:
            items[-1][1].append(t[2:])
        elif t.startswith("- "):
            if para:
                out.append("<p>" + inline(" ".join(para)) + "</p>")
                para = []
            items.append([t[2:], []])
        elif ln.startswith("  ") and items:
            if items[-1][1]:
                items[-1][1][-1] += " " + t
            else:
                items[-1][0] += " " + t
        else:
            if items:
                flush()
            para.append(t)
    flush()
    return "".join(out)


# ---------- SVG cleaning ----------

ALLOWED_TAGS = {"svg", "g", "path", "line", "polyline", "polygon", "rect", "circle",
                "ellipse", "text", "tspan", "defs", "marker", "title"}
ALLOWED_ATTRS = {"viewbox", "d", "x", "y", "x1", "y1", "x2", "y2", "cx", "cy", "r", "rx", "ry",
                 "width", "height", "points", "class", "transform", "text-anchor",
                 "font-size", "font-weight", "id", "marker-end", "marker-start", "refx", "refy",
                 "markerwidth", "markerheight", "orient", "dy", "dx", "stroke-dasharray",
                 "opacity", "font-style", "xmlns"}


def svg_subs(svg):
    """v_o inside <text> -> v<tspan class='sb'>o</tspan>."""
    def fix(m):
        body = re.sub(r"(?<=[A-Za-zα-ωΑ-Ω])_\{?([A-Za-z0-9]{1,4})\}?(?![A-Za-z0-9_])", r"<tspan class='sb'>\1</tspan>", m.group(2))
        return m.group(1) + body + "</text>"
    return re.sub(r"(<text\b[^>]*>)([^<]*)</text>", fix, svg)


def clean_svg(svg, where):
    svg = svg_subs(svg)
    for m in re.finditer(r"<\s*/?\s*([a-zA-Z][\w:-]*)([^>]*)>", svg):
        tag = m.group(1).lower()
        if tag not in ALLOWED_TAGS:
            err(where, f"SVG tag <{tag}> not allowed")
        for a in re.finditer(r"([\w:-]+)\s*=\s*(['\"])(.*?)\2", m.group(2)):
            name, val = a.group(1).lower(), a.group(3)
            if name not in ALLOWED_ATTRS:
                err(where, f"SVG attribute {name} not allowed")
            if "url(" in val and not re.fullmatch(r"url\(#[\w-]+\)", val):
                err(where, f"SVG url() must point inside the SVG: {val}")
    if re.search(r"javascript:|on\w+\s*=|<!|&(?!amp;|lt;|gt;|quot;|#\d+;|#x[0-9a-fA-F]+;)", svg, re.I):
        err(where, "SVG contains forbidden content")
    if "viewBox" not in svg:
        err(where, "SVG needs a viewBox")
    svg = re.sub(r"\s+", " ", svg).replace("> <", "><")
    return svg.strip()


# ---------- !graph -> SVG ----------

def _pos(v):
    return v if v > 0 else 0.0


def _sq(v):  # square wave, period 2pi
    return 1.0 if (v % (2 * math.pi)) < math.pi else -1.0


def _tri(v):  # triangle wave, period 2pi, range -1..1
    t = (v % (2 * math.pi)) / (2 * math.pi)
    return 4 * t - 1 if t < 0.5 else 3 - 4 * t


def _mod(a, b):
    return a % b


def _step(v):
    return 1.0 if v >= 0 else 0.0


ENV = {"sin": math.sin, "cos": math.cos, "tan": math.tan, "exp": math.exp, "sqrt": math.sqrt,
       "abs": abs, "pi": math.pi, "pos": _pos, "sq": _sq, "tri": _tri, "mod": _mod, "log": math.log,
       "max": max, "min": min, "step": _step, "tanh": math.tanh, "atan": math.atan, "e": math.e,
       "rnd": round, "floor": math.floor, "int": int, "sign": lambda v: (v > 0) - (v < 0)}


def ev(expr, env):
    return eval(expr, {"__builtins__": {}}, env)  # author's own build-time expressions


def graph(lines, where):
    head = dict(re.findall(r"(\w+)=(\S+)", lines[0]))
    W, H = int(head.get("w", 320)), int(head.get("h", 150))
    x0, x1 = [ev(v, dict(ENV)) for v in head.get("x", "0:2*pi").split(":")]
    env = dict(ENV)
    curves, vlines, hlines, pts, labels, segs = [], [], [], [], [], []
    for ln in lines[1:]:
        p = [t.strip() for t in ln.split("|")]
        kind, rest = p[0].split(" ", 1) if " " in p[0] else (p[0], "")
        if kind == "let":
            k, v = rest.split("=", 1)
            env[k.strip()] = ev(v, env)
        elif kind == "c":
            curves.append((rest, p[1] if len(p) > 1 else "", p[2] if len(p) > 2 else "",
                           float(p[3]) if len(p) > 3 else 0.97))
        elif kind == "v":
            vlines.append((ev(rest, env), p[1] if len(p) > 1 else ""))
        elif kind == "h":
            hlines.append((ev(rest, env), p[1] if len(p) > 1 else ""))
        elif kind == "l":
            a = [ev(v, env) for v in rest.split()]
            segs.append((a, p[1] if len(p) > 1 else ""))
        elif kind == "t":
            xs, ys = rest.split()
            labels.append((ev(xs, env), ev(ys, env), p[1] if len(p) > 1 else ""))
        else:
            err(where, f"unknown graph line: {ln}")
    N = 160
    data = []
    for expr, style, lab, lx in curves:
        ys = []
        for i in range(N + 1):
            x = x0 + (x1 - x0) * i / N
            env["x"] = x
            try:
                y = float(ev(expr, env))
            except (ValueError, ZeroDivisionError, OverflowError):
                y = float("nan")
            ys.append((x, y))
        data.append((ys, style, lab, lx))
    allv = [y for ys, _, _, _ in data for _, y in ys if y == y]
    ymin = ev(head["ymin"], env) if "ymin" in head else min(allv + [0])
    ymax = ev(head["ymax"], env) if "ymax" in head else max(allv + [0])
    if ymax - ymin < 1e-9:
        ymax = ymin + 1
    L, R, T, B = 28, 14, 12, 22
    pw, ph = W - L - R, H - T - B

    def X(x):
        return L + (x - x0) / (x1 - x0) * pw

    def Y(y):
        return T + (ymax - y) / (ymax - ymin) * ph

    out = [f"<svg viewBox='0 0 {W} {H}'>"]
    yz = Y(0) if ymin <= 0 <= ymax else Y(ymin)
    out.append(f"<line x1='{L}' y1='{yz:.1f}' x2='{W - 4}' y2='{yz:.1f}' class='ax'/>")
    out.append(f"<path d='M{W - 4} {yz:.1f} l-6 -3 v6 z' class='f'/>")
    out.append(f"<line x1='{L}' y1='{T + ph + 4}' x2='{L}' y2='4' class='ax'/>")
    out.append(f"<path d='M{L} 3 l-3 6 h6 z' class='f'/>")
    out.append(f"<text x='{W - 4}' y='{yz + 14:.1f}' text-anchor='end'>{html.escape(head.get('xl', 'x'))}</text>")
    out.append(f"<text x='{L + 4}' y='11'>{html.escape(head.get('yl', 'y'))}</text>")
    for xv, lab in vlines:
        out.append(f"<line x1='{X(xv):.1f}' y1='{T}' x2='{X(xv):.1f}' y2='{T + ph}' class='d'/>")
        if lab:
            out.append(f"<text x='{X(xv):.1f}' y='{T + ph + 15}' text-anchor='middle'>{html.escape(lab)}</text>")
    for yv, lab in hlines:
        out.append(f"<line x1='{L}' y1='{Y(yv):.1f}' x2='{L + pw}' y2='{Y(yv):.1f}' class='d'/>")
        if lab:
            out.append(f"<text x='{L + 4}' y='{Y(yv) - 3:.1f}'>{html.escape(lab)}</text>")
    span = ymax - ymin
    for ys, style, lab, lx in data:
        d, pen = [], False
        for x, y in ys:
            if y != y or y > ymax + span * 0.04 or y < ymin - span * 0.04:
                pen = False
                continue
            d.append(("L" if pen else "M") + f"{X(x):.1f} {Y(y):.1f}")
            pen = True
        cls = " ".join(c for c in style.split() if c in ("a", "d", "b", "thin"))
        out.append(f"<path d='{' '.join(d)}'" + (f" class='{cls}'" if cls else "") + "/>")
        if lab:
            i = min(int(round(lx * N)), N)
            px, py = ys[i]
            if py != py or py > ymax or py < ymin:
                ok = [(x, y) for x, y in ys if y == y and ymin <= y <= ymax]
                px, py = ok[-1] if ok else (x1, ymax)
            anchor = "end" if lx > 0.6 else ("start" if lx < 0.3 else "middle")
            out.append(f"<text x='{X(px):.1f}' y='{Y(py) - 4:.1f}' text-anchor='{anchor}' class='lab'>{html.escape(lab)}</text>")
    for (ax, ay, bx, by), cls in segs:
        c = " ".join(k for k in cls.split() if k in ("a", "d", "b", "thin"))
        out.append(f"<line x1='{X(ax):.1f}' y1='{Y(ay):.1f}' x2='{X(bx):.1f}' y2='{Y(by):.1f}'" + (f" class='{c}'" if c else "") + "/>")
    for xv, yv, lab in labels:
        out.append(f"<text x='{X(xv):.1f}' y='{Y(yv):.1f}' class='lab'>{html.escape(lab)}</text>")
    out.append("</svg>")
    return "".join(out)


# ---------- lesson parser ----------

def parse_file(path):
    lessons = []
    cur = None
    sec = None
    for raw in path.read_text(encoding="utf-8").splitlines():
        if raw.startswith("=== LESSON"):
            parts = [p.strip() for p in raw[len("=== LESSON"):].split("|")]
            cur = {"id": parts[0], "s": parts[1], "u": int(parts[2]), "t": parts[3], "hook": "", "secs": []}
            lessons.append(cur)
            sec = None
            continue
        if cur is None:
            continue
        if raw.startswith("> ") and sec is None:
            cur["hook"] = raw[2:].strip()
            continue
        if raw.startswith("## "):
            head = raw[3:].strip()
            name, _, arg = head.partition(":")
            sec = {"name": name.strip().lower(), "arg": arg.strip(), "lines": []}
            cur["secs"].append(sec)
            continue
        if sec is not None:
            sec["lines"].append(raw)
    return lessons


def build_section(sec, where):
    n, lines = sec["name"], sec["lines"]
    if n in ("concept", "key points", "remember", "exam tips"):
        return {"k": "text", "h": {"concept": "Concept", "key points": "Key points",
                                   "remember": "Remember", "exam tips": "Exam tips"}[n],
                "html": text_blocks(lines)}
    if n == "formulas":
        items = []
        for ln in lines:
            if ln.strip():
                f, _, m = ln.partition("::")
                items.append([inline(f.strip()), inline(m.strip())])
        return {"k": "formulas", "items": items}
    if n == "diagram":
        body = "\n".join(lines)
        tip = ""
        tips = [ln.strip()[4:].strip() for ln in lines if ln.strip().startswith("tip:")]
        if tips:
            tip = " ".join(tips)
        if "!graph" in body:
            g = []
            on = False
            for ln in lines:
                if ln.strip().startswith("!graph"):
                    on = True
                if on:
                    if not ln.strip() or ln.strip().startswith("tip:"):
                        break
                    g.append(ln.strip())
            svg = graph(g, where)
        else:
            m = re.search(r"<svg.*?</svg>", body, re.S)
            if not m:
                err(where, f"diagram '{sec['arg']}' has no svg")
                return None
            svg = m.group(0)
        return {"k": "diagram", "h": inline(sec["arg"]), "svg": clean_svg(svg, where + " / " + sec["arg"]), "tip": inline(tip)}
    if n == "answer":
        return {"k": "answer", "q": inline(sec["arg"]), "html": text_blocks(lines)}
    if n == "numerical":
        nums, cur = [], None
        for ln in lines:
            t = ln.strip()
            if t.startswith("Q:"):
                cur = {"q": inline(t[2:].strip()), "s": []}
                nums.append(cur)
            elif t.startswith("S:") and cur:
                cur["s"].append(inline(t[2:].strip()))
            elif t and cur and cur["s"]:
                cur["s"][-1] += " " + inline(t)
        return {"k": "num", "items": nums}
    if n == "quiz":
        qs, cur = [], None
        for ln in lines:
            t = ln.strip()
            if t.startswith("? "):
                cur = {"q": inline(t[2:]), "o": [], "a": -1, "x": ""}
                qs.append(cur)
            elif t.startswith(("- ", "+ ")) and cur:
                if t[0] == "+":
                    cur["a"] = len(cur["o"])
                cur["o"].append(inline(t[2:]))
            elif t.startswith("= ") and cur:
                cur["x"] = inline(t[2:])
        for q in qs:
            if q["a"] < 0 or len(q["o"]) < 2:
                err(where, f"quiz question without a right answer: {q['q']}")
        return {"k": "quiz", "items": qs}
    if n == "questions":
        qs, cur = [], None
        for ln in lines:
            t = ln.strip()
            if t.startswith("Q:"):
                q = t[2:].strip()
                mk = re.search(r"\[(\d+)\]\s*$", q)
                cur = {"q": inline(re.sub(r"\s*\[\d+\]\s*$", "", q)), "m": int(mk.group(1)) if mk else 0, "a": ""}
                qs.append(cur)
            elif t.startswith("A:") and cur:
                cur["a"] = inline(t[2:].strip())
            elif t and cur:
                cur["a"] += " " + inline(t)
        return {"k": "qs", "items": qs}
    err(where, f"unknown section '{n}'")
    return None


def main():
    DATA.mkdir(exist_ok=True)
    by_subject = {s: [] for s in SUBJECTS}
    ids = set()
    for f in sorted(CONTENT.glob("*.txt")):
        for L in parse_file(f):
            where = f"{f.name}:{L['id']}"
            if L["id"] in ids:
                err(where, "duplicate id")
            ids.add(L["id"])
            if L["s"] not in SUBJECTS:
                err(where, f"unknown subject {L['s']}")
                continue
            blocks = [b for b in (build_section(s, where) for s in L["secs"]) if b]
            kinds = {b["k"] for b in blocks}
            for need in ("text", "quiz", "qs"):
                if need not in kinds:
                    err(where, f"missing a {need} section")
            by_subject[L["s"]].append({"id": L["id"], "s": L["s"], "u": L["u"], "t": inline(L["t"]),
                                       "hook": inline(L["hook"]), "b": blocks})
    plan = json.loads((ROOT / "scripts" / "plan.json").read_text())
    for day in plan["days"]:
        for lid in day.get("lessons", []):
            if lid not in ids:
                err(f"plan day {day['d']}", f"unknown lesson {lid}")
    planned = {lid for d in plan["days"] for lid in d.get("lessons", [])}
    for lid in sorted(ids - planned):
        err("plan", f"lesson {lid} is not in any day")
    if errors:
        print("\n".join(errors))
        sys.exit(1)
    index = {"subjects": SUBJECTS, "lessons": []}
    for s, ls in by_subject.items():
        ls.sort(key=lambda l: l["id"])
        (DATA / f"{s}.json").write_text(json.dumps(ls, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
        for l in ls:
            index["lessons"].append({
                "id": l["id"], "s": s, "u": l["u"], "t": l["t"], "hook": l["hook"],
                "diagrams": [b["h"] for b in l["b"] if b["k"] == "diagram"],
                "nq": sum(len(b["items"]) for b in l["b"] if b["k"] == "quiz"),
            })
    (DATA / "index.json").write_text(json.dumps(index, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    (DATA / "plan.json").write_text(json.dumps(plan, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    nd = sum(len(x["diagrams"]) for x in index["lessons"])
    nq = sum(x["nq"] for x in index["lessons"])
    print(f"ok: {len(index['lessons'])} lessons, {nd} diagrams, {nq} quiz questions")


if __name__ == "__main__":
    main()

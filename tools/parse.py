"""Parse AutoCAD DXF chunks (blocks VB<n>) into one JSON per library symbol."""
import json, glob, sys, os, math

S = os.path.dirname(os.path.abspath(__file__))
files = json.load(open(os.path.join(S, "files.json")))


def pairs(path):
    with open(path, encoding="utf-8", errors="replace") as f:
        lines = f.read().split("\n")
    for i in range(0, len(lines) - 1, 2):
        yield lines[i].strip(), lines[i + 1].rstrip("\r")


def parse(path):
    blocks, cur, ent, sec = {}, None, None, None
    expect_sec = False
    for c, v in pairs(path):
        if c == "0" and v == "SECTION":
            expect_sec = True
            continue
        if expect_sec and c == "2":
            sec, expect_sec = v, False
            continue
        if sec != "BLOCKS":
            continue
        if c == "0":
            if ent is not None and cur is not None:
                cur["ents"].append(ent)
            ent = None
            if v == "BLOCK":
                cur = {"name": None, "base": None, "ents": [], "hdr": True}
            elif v == "ENDBLK":
                if cur and cur["name"]:
                    blocks[cur["name"]] = cur
                cur = None
            elif cur is not None:
                cur["hdr"] = False
                ent = {"type": v, "g": []}
            continue
        if cur is None:
            continue
        if cur["hdr"]:
            if c == "2" and cur["name"] is None:
                cur["name"] = v
            elif c == "10":
                cur["bx"] = float(v)
            elif c == "20":
                cur["base"] = (cur.get("bx", 0.0), float(v))
        elif ent is not None:
            ent["g"].append((c, v))
    return blocks


def first(g, code, default=None):
    for c, v in g:
        if c == code:
            return v
    return default


def attdef(e):
    g = e["g"]
    # ATTDEF repeats codes 1/2/3/7/72 across its TEXT and ATTDEF subclasses; take the AcDbAttributeDefinition ones
    sub, d = None, {}
    for c, v in g:
        if c == "100":
            sub = v
            continue
        d.setdefault((sub, c), v)
    T, A = "AcDbText", "AcDbAttributeDefinition"
    get = lambda c, s=T, dflt=None: d.get((s, c), d.get((A, c), dflt))
    flags = int(d.get((A, "70"), "0"))
    return {
        "tag": d.get((A, "2")),
        "default": get("1"),
        "prompt": d.get((A, "3"), ""),
        "invisible": bool(flags & 1),
        "constant": bool(flags & 2),
        "preset": bool(flags & 8),
        "x": round(float(get("10")), 4), "y": round(float(get("20")), 4),
        "ax": round(float(get("11", dflt="0")), 4), "ay": round(float(get("21", dflt="0")), 4),
        "h": round(float(get("40")), 4),
        "rot": round(float(get("50", dflt="0")), 1),
        "hjust": int(get("72", dflt="0")),
        "vjust": int(d.get((A, "74"), "0")),
        "layer": first(g, "8"),
        "style": get("7", dflt="STANDARD"),
    }


def bbox(ents):
    xs, ys = [], []
    for e in ents:
        t, g = e["type"], e["g"]
        try:
            if t == "LINE":
                xs += [float(first(g, "10")), float(first(g, "11"))]
                ys += [float(first(g, "20")), float(first(g, "21"))]
            elif t in ("CIRCLE", "ARC"):
                x, y, r = float(first(g, "10")), float(first(g, "20")), float(first(g, "40"))
                xs += [x - r, x + r]; ys += [y - r, y + r]
            elif t == "LWPOLYLINE":
                xs += [float(v) for c, v in g if c == "10"]
                ys += [float(v) for c, v in g if c == "20"]
            elif t in ("SOLID", "POINT"):
                xs.append(float(first(g, "10"))); ys.append(float(first(g, "20")))
        except (TypeError, ValueError):
            pass
    if not xs:
        return None
    return [round(min(xs), 4), round(min(ys), 4), round(max(xs), 4), round(max(ys), 4)]


out = []
for path in sorted(glob.glob(os.path.join(S, sys.argv[1] if len(sys.argv) > 1 else "c*.dxf"))):
    for name, b in parse(path).items():
        if not name.startswith("VB") or not name[2:].isdigit():
            continue
        lib, fn = files[int(name[2:])]
        ents = b["ents"]
        layers = sorted({first(e["g"], "8") for e in ents if e["type"] != "ATTDEF"} - {None})
        out.append({
            "lib": lib, "file": fn, "block": fn[:-4],
            "base": b["base"],
            "geom_bbox": bbox(ents),
            "geom_layers": layers,
            "ent_types": sorted({e["type"] for e in ents}),
            "nested": sorted({first(e["g"], "2") for e in ents if e["type"] == "INSERT"}),
            "attrs": [attdef(e) for e in ents if e["type"] == "ATTDEF"],
        })
json.dump(out, open(os.path.join(S, "symbols.json"), "w"), indent=0)
print(len(out), "symbols")

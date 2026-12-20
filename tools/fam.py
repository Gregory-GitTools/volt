"""Per-family attribute rules from symbols.json -> fam.json (modal values per family/orientation/role/tag)."""
import json, re, collections as C
d = json.load(open("symbols.json"))  # from parse.py
RX = re.compile(r"^([HV])([A-Z]0|[A-Z]{2})(\d)?(\d)?")
J = {0: "L", 1: "C", 2: "R", 3: "A", 4: "M", 5: "F"}
VJ = {0: "", 1: "B", 2: "M", 3: "T"}

def key(s):
    B = s["block"].upper()
    if B[:2] in ("HH", "HV", "VH", "VV"):
        return None
    m = RX.match(B)
    if not m:
        return None
    o, fam, r, c = m.groups()
    role = "child" if r == "2" else "parent"
    return fam, o, role

def where(a, bb):
    # anchor point: align point when justified, else insertion point
    x, y = (a["ax"], a["ay"]) if (a["hjust"] or a["vjust"]) else (a["x"], a["y"])
    x0, y0, x1, y1 = bb
    hx = "L" if x < x0 - .01 else "R" if x > x1 + .01 else "c"
    vy = "↑" if y > y1 + .01 else "↓" if y < y0 - .01 else "·"
    # offset from nearest relevant bbox edge, rounded to 0.25
    dx = x - x0 if hx == "L" or hx == "c" and x - x0 < x1 - x else x - x1
    dy = y - y1 if vy == "↑" else y - y0 if vy == "↓" else y
    return hx + vy, round(dx * 4) / 4, round(dy * 4) / 4

out = {}
groups = C.defaultdict(list)
for s in d:
    if s["lib"] != "iec2" or not s["geom_bbox"]:
        continue
    k = key(s)
    if k:
        groups[k].append(s)
h4 = C.defaultdict(C.Counter)
for s in d:
    if s["lib"] == "iec4":
        k = key(s)
        if k:
            for a in s["attrs"]:
                h4[(k, a["tag"])][a["h"]] += 1
for k, ss in groups.items():
    n = len(ss)
    tags = C.defaultdict(list)
    for s in ss:
        for a in s["attrs"]:
            tags[a["tag"]].append((a, s["geom_bbox"]))
    rows = []
    for t, L in tags.items():
        f = len({id(b) for _, b in L})
        cnt = len(L) / n
        if cnt < .3:
            continue
        mode = lambda fn: C.Counter(fn(a, b) for a, b in L).most_common(1)[0][0]
        rows.append({
            "tag": t, "freq": round(cnt, 2),
            "vis": "inv" if mode(lambda a, b: a["invisible"]) else ("const" if mode(lambda a, b: a["constant"]) else "vis"),
            "h2": mode(lambda a, b: a["h"]), "h4": h4[(k, t)].most_common(1)[0][0] if h4[(k, t)] else None,
            "rot": mode(lambda a, b: a["rot"]),
            "just": mode(lambda a, b: J.get(a["hjust"], "?") + VJ.get(a["vjust"], "")),
            "pos": mode(lambda a, b: where(a, b)),
            "default": mode(lambda a, b: a["default"] or ""),
        })
    out["|".join(k)] = {"n": n, "examples": sorted(s["block"] for s in ss)[:6], "attrs": rows,
                        "size": C.Counter((round(s["geom_bbox"][2]-s["geom_bbox"][0],1), round(s["geom_bbox"][3]-s["geom_bbox"][1],1)) for s in ss).most_common(1)[0][0]}
json.dump(out, open("fam.json", "w", encoding="utf-8"), ensure_ascii=False, indent=0)
print(len(out), "groups")
for k in sorted(out, key=lambda k: -out[k]["n"])[:200]:
    print(k, out[k]["n"], out[k]["size"], out[k]["examples"][:3])

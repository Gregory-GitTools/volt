"""Write accoreconsole scripts c00.scr.. that insert every library symbol as block VB<n> and DXFOUT the drawing.

Run each:  MSYS_NO_PATHCONV=1 accoreconsole.exe /s cNN.scr /l en-US
Paths use the 8.3 short form because spaces break script input.
"""
import json, os

S = os.path.dirname(os.path.abspath(__file__))
SL = r"C:\Users\Public\Documents\Autodesk\ACADE2~1\Libs"
items = list(enumerate(json.load(open(os.path.join(S, "files.json")))))
for part in range(0, len(items), 700):
    out = os.path.join(S, f"c{part // 700:02d}.dxf")
    s = "CMDECHO 0\nFILEDIA 0\nATTREQ 0\nATTDIA 0\n"
    for i, (lib, b) in items[part:part + 700]:
        s += f"_.-INSERT\nVB{i}={SL}/{lib}/{b}\n_S\n1\n_R\n0\n0,0\n"
    s += f'_.DXFOUT\n"{out}"\n16\n_.QUIT\n_Y\n'
    open(os.path.join(S, f"c{part // 700:02d}.scr"), "w").write(s)

"""Writes worst-legal.json (and Eworst.json, its request) beside this file: the E-J legal worst case from the font metrics and
the auditor's Etight, read from Report-Engine's own code at fix 7 (AUDIT 164 HA-4235 ruling 1, HA-4256 corrected bound).

    python3 -I tests/fixtures/audit164/regen-worst-legal.py <Report-Engine checkout> [--check]

Run it with a Python that has Report-Engine's requirements.txt (and pytest: the bound lives in RE's tests). From RE:
  - the worst case: tests/test_postcard_designs_v3.py `_worst("cobrand")`: every free field 79 x the widest character the field
    rules print + the widest letter they keep (both found by sweeping every code point through the real rules: U+2030, U+0152),
    both NMLS at 10 of the widest NMLS digit; the mailing ZIP 84121. Eworst.json is that request.
  - Etight.json: the AUDIT 164 P1 auditor's (four 80-character U+2030 fields, a ZIP-safe break).
  - `fillAt6`: RE's last try (`_wrap_chars(fill=True)`, the ZIP rule on every break) at 6 pt in the 253 pt measure.
  - the bound (`legal_lines_bound`): each line but the last advances more than w - n_max - c, n_max the widest printed
    character, c what the ZIP rule takes back at that break; the worst c over every ZIP form in pairs and triples through the
    real fill is `breakCostPt`; a costly break in a free field nets <= 0 (`netMaxPt`), so only the credentials count:
    (L - 1)(w - n_max) < T + credentials x breakCostPt. `boundLines` is that L.
--check writes nothing and exits 1 if either file on disk differs."""
import json
import os
import subprocess
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
OUT, REQ = os.path.join(HERE, "worst-legal.json"), os.path.join(HERE, "Eworst.json")
MEASURE_PT = 253.0


def main() -> int:
    args = [a for a in sys.argv[1:] if a != "--check"]
    if len(args) != 1:
        print(__doc__, file=sys.stderr)
        return 2
    re_dir = os.path.abspath(args[0])
    head = subprocess.run(["git", "-C", re_dir, "rev-parse", "HEAD"], capture_output=True, text=True, check=True).stdout.strip()
    sys.path.insert(0, re_dir)
    os.chdir(re_dir)
    from app import designs
    from app.templates import postcard_design as pd
    from app.templates.base import ensure_fonts
    from app.templates.farm_mailers import FarmMailerRequest
    from tests import test_postcard_designs_v3 as v3

    ensure_fonts()
    designs.require_catalogue_fonts()
    worst = v3.body(v3.design("E", 2), sender=None)
    worst["branding"] = v3._worst("cobrand")
    worst["design"] = {k: worst["design"][k] for k in ("id", "version", "entrySha256", "headline", "note") if k in worst["design"]}
    with open(os.path.join(HERE, "Etight.json"), encoding="utf-8") as f:
        etight = json.load(f)
    texts, entries = {}, {}
    for key, b, request in (("worst-cobrand", worst, "Eworst.json"), ("etight", etight, "Etight.json")):
        req = FarmMailerRequest.model_validate(b)
        card = pd._prepare(req, pd.Render())
        layer = next(lay for lay in card.entry["back"]["layers"] if lay.get("slot") == "legal")
        zv = pd._low_zip_values(card, "back", layer, pd._fill_values(req, req.homes[0]))
        face = pd._face(layer)
        text = pd._legal_text(req.branding, req.homes[0], zv, face=face)
        texts[key] = text
        entries[key] = {"face": face, "fillAt6": len(pd._wrap_chars(text, face, 6.0, MEASURE_PT, 0.0, zv, fill=True)),
                        "request": request, "widthAt6": round(pd._width(text, face, 6.0), 3)}
    bound, t, creds = v3.legal_lines_bound("cobrand")
    entries["worst-cobrand"].update(boundLines=bound, credentials=creds)
    sw = v3.swept_widths()
    doc = {
        "bound": {"breakCostPt": v3.BREAK_COST_PT, "keptLetter": f"U+{ord(v3.kept_letter()):04X}",
                  "keptLetterPt": round(sw["officer"]["kept"][0], 3), "netMaxPt": v3.NET_MAX_PT,
                  "widestPrinted": f"U+{ord(sw['printed'][1]):04X}", "widestPrintedPt": round(sw["printed"][0], 3)},
        "count": len(texts),
        "entries": entries,
        "provenance": {
            "command": "python3 -I tests/fixtures/audit164/regen-worst-legal.py <Report-Engine checkout at reCommit>",
            "measure": f"fillAt6: RE's _wrap_chars(fill=True) at 6 pt in a {MEASURE_PT:g} pt measure (the E-J legal width), with the ZIP rule",
            "reCommit": head,
            "reFunctions": "app/templates/postcard_design.py: _legal_text, _wrap_chars, _width; tests/test_postcard_designs_v3.py: "
                           "_worst, swept_widths, kept_letter, legal_lines_bound, BREAK_COST_PT, NET_MAX_PT (AUDIT 164 P2 fix 7)",
            "requests": "synthetic, beside this file: Eworst.json (RE's _worst('cobrand')), Etight.json (AUDIT 164 P1 auditor)",
        },
        "texts": texts,
    }
    out = json.dumps(doc, ensure_ascii=False, indent=2, sort_keys=True) + "\n"
    req_out = json.dumps(worst, ensure_ascii=False, indent=2, sort_keys=True) + "\n"
    if "--check" in sys.argv[1:]:
        same = all(open(p, encoding="utf-8").read() == s for p, s in ((OUT, out), (REQ, req_out)))
        print("worst-legal.json and Eworst.json are " + ("what RE builds" if same else "NOT what RE builds"))
        return 0 if same else 1
    for p, s in ((OUT, out), (REQ, req_out)):
        with open(p, "w", encoding="utf-8", newline="\n") as f:
            f.write(s)
    print(f"wrote {OUT} and {REQ}: {len(texts)} texts from Report-Engine {head}")
    return 0


if __name__ == "__main__":
    sys.exit(main())

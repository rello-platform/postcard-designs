"""Writes legal-texts.json beside this file: the legal sentences Report-Engine builds for the AUDIT 162 P3 requests, read from RE's
own code, and where each came from (AUDIT 163 HA-4209).

    python3 -I tests/fixtures/audit162/regen-legal-texts.py <Report-Engine checkout> [<folder holding the request JSONs>] [--check]

Run it with a Python that has Report-Engine's requirements.txt (reportlab, pydantic, pillow, httpx). RE's ensure_fonts() takes its
pinned TTFs from its font folder, or downloads them, and checks each one's SHA-256 before registering it. The requests are
synthetic (W and U+2030): the auditor's AUDIT 162 P3 requests, rebuilt from the report's words into requests/ by
rebuild-requests.py (the auditor's own JSONs were not retained; KA 1547, 2026-12-20). The folder defaults to requests/. The checkout's HEAD is written as `provenance.reCommit`. --check
writes nothing and exits 1 if the file on disk differs.

Each text is what RE's _fit_legal builds for that request, with the ZIP values _draw_side gives an E-J back (_low_zip_values):
the complete sentence (_legal_text) and, for an agent, the shorter try without the licence (_legal_text_without_licence).
`linesAt6` is RE's greedy wrap (_wrap_reportlab) at 6 pt in A@2's 253 pt measure. tests/19 measures the same with the catalogue's
advances and requires the same number. `rePrints` is what RE draws on the request's own design (_fit_legal): the sentence it chose, its lines and size, and whether
it took HA-4224's last try (lines filled to their width)."""
import json
import os
import subprocess
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.join(HERE, "legal-texts.json")
MEASURE_PT = 253  # A@2's legal width, the same on E@2-J@2 (tests/19)

# key -> (request file, sentence). The two older keys keep their names: AUDIT 162 and 163 cite them.
TEXTS = {
    "e-agent-ha4065-sa84121ab": ("E-overflow.json", "complete"),
    "e-agent-ha4065-sa84121ab-without-licence": ("E-overflow.json", "without licence"),
    "e-license-sa84121ab": ("E-license.json", "complete"),
    "e-license-sa84121ab-without-licence": ("E-license.json", "without licence"),
    # the other three licences the auditor names for E-license (report line 33): the same request, one licence each
    "e-license-sa84121": ("E-license-SA-84121.json", "complete"),
    "e-license-84121": ("E-license-84121.json", "complete"),
    "e-license-sa98765ab": ("E-license-SA-98765-AB.json", "complete"),
    "g-cobrand-80w": ("G-overflow.json", "complete"),
}


def main() -> int:
    args = [a for a in sys.argv[1:] if a != "--check"]
    if len(args) not in (1, 2):
        print(__doc__, file=sys.stderr)
        return 2
    re_dir = os.path.abspath(args[0])
    req_dir = os.path.abspath(args[1]) if len(args) == 2 else os.path.join(HERE, "requests")
    head = subprocess.run(["git", "-C", re_dir, "rev-parse", "HEAD"], capture_output=True, text=True, check=True).stdout.strip()
    sys.path.insert(0, re_dir)
    os.chdir(re_dir)  # RE reads its fonts and vendored catalogue relative to the package
    from app import designs
    from app.templates import postcard_design as pd
    from app.templates.base import ensure_fonts
    from app.templates.farm_mailers import FarmMailerRequest

    ensure_fonts()
    designs.require_catalogue_fonts()  # as render_design_pdf does: every catalogue face is the pinned TTF

    built = {}
    for request in sorted({r for r, _ in TEXTS.values()}):
        with open(os.path.join(req_dir, request), encoding="utf-8") as f:
            req = FarmMailerRequest.model_validate(json.load(f))
        home = req.homes[0]
        card = pd._prepare(req, pd.Render())
        layer = next(lay for lay in card.entry["back"]["layers"] if lay.get("slot") == "legal")
        zv = pd._low_zip_values(card, "back", layer, pd._fill_values(req, home))
        face = pd._face(layer)
        full = pd._legal_text(req.branding, home, zv, face=face)
        short = pd._legal_text_without_licence(req.branding, zv, face)
        render, chosen = pd.Render(), []
        pt, lines = pd._fit_legal(layer, req.branding, home, render, zv, chosen)
        greedy = len(pd._wrap_reportlab(chosen[0], face, pt, float(layer["rect"]["w"])))
        drawn = {
            "design": f"{req.design.id}@{req.design.version}",
            # HA-4224's last try: every line filled to its width, a word split at a line end (fewer lines than a greedy wrap)
            "filledToLineEnds": len(lines) < greedy,
            "lines": len(lines),
            "pt": pt,
            "sentence": "complete" if chosen[0] == full else "without licence",
        }
        built[request] = {"complete": full, "without licence": short, "face": face, "drawn": drawn}

    texts, entries = {}, {}
    for key, (request, which) in TEXTS.items():
        b = built[request]
        text = b[which]
        if which == "without licence" and text == b["complete"]:
            raise SystemExit(f"{key}: RE builds no shorter sentence for {request}")
        texts[key] = text
        entries[key] = {
            "linesAt6": len(pd._wrap_reportlab(text, b["face"], 6.0, float(MEASURE_PT))),
            "rePrints": b["drawn"],
            "request": request,
            "sentence": which,
        }

    doc = {
        "count": len(texts),
        "entries": entries,
        "provenance": {
            "command": "python3 -I tests/fixtures/audit162/regen-legal-texts.py <Report-Engine checkout at reCommit> "
                       "(requests: tests/fixtures/audit162/requests/)",
            "measure": f"linesAt6: RE's _wrap_reportlab at 6 pt in a {MEASURE_PT} pt measure (A@2's and E@2-J@2's legal width)",
            "reCommit": head,
            "reFunctions": "app/templates/postcard_design.py: _legal_text, _legal_text_without_licence and _fit_legal, "
                           "with _low_zip_values (the ZIP values an E-J back passes)",
            "requests": "the AUDIT 162 P3 auditor's synthetic requests, rebuilt in tests/fixtures/audit162/requests/: "
                        "E-overflow.json, E-license.json (and its three other licences), G-overflow.json",
            "requestsRebuilt": "the auditor's own JSONs (audit162-phase3-evidence/) were not retained. rebuild-requests.py builds "
                               "each from the auditor's words in ~/Agents/Prompts/home-insight/pastebacks/evidence/"
                               "audit162-phase3-re62-copy.md (G-overflow: line 9; E-overflow: line 15; E-license: line 33, its four "
                               "licences), the E-license name and brokerage from the text RE 8ad013b built for the original "
                               "(legal-texts.json @ c19e676). Proof: at RE 8ad013b the rebuilt requests give the c19e676 "
                               "legal-texts.json byte for byte (regen-legal-texts.py @ c19e676 --check: what RE builds).",
        },
        "texts": texts,
    }
    text = json.dumps(doc, ensure_ascii=False, indent=2, sort_keys=True) + "\n"
    if "--check" in sys.argv[1:]:
        with open(OUT, encoding="utf-8") as f:
            same = f.read() == text
        print("legal-texts.json is " + ("what RE builds" if same else "NOT what RE builds"))
        return 0 if same else 1
    with open(OUT, "w", encoding="utf-8", newline="\n") as f:
        f.write(text)
    print(f"wrote {OUT}: {len(texts)} texts from Report-Engine {head}")
    return 0


if __name__ == "__main__":
    sys.exit(main())

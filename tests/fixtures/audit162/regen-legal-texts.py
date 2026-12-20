"""Writes legal-texts.json beside this file: the legal sentences Report-Engine builds for the AUDIT 162 P3 requests, read from RE's
own code, and where each came from (AUDIT 163 HA-4209; AUDIT 168 HA-4287).

    python3 -I tests/fixtures/audit162/regen-legal-texts.py <Report-Engine checkout> [<folder holding the request JSONs>] [--check]

Run it with a Python that has Report-Engine's requirements.txt (reportlab, pydantic, pillow, httpx). RE's ensure_fonts() takes its
pinned TTFs from its font folder, or downloads them, and checks each one's SHA-256 before registering it. The checkout's HEAD is
written as `provenance.reCommit`. --check writes nothing and exits 1 if the file on disk differs.

The requests are the AUDIT 162 P3 auditor's own synthetic files (W and U+2030), copied byte for byte into requests/ from
ChatGPT Project Folders/Audits/home-insight/work/audit162-phase3-evidence/ (linked from the report work/audit162-phase3-re62.md,
lines 9, 15 and 33); `provenance.requestFiles` gives each file's sha256 and source, and the folder defaults to requests/. The
report names four licences for E-license (line 33); E-license.json carries SA-84121-AB, and the other three (SA-84121, 84121,
SA-98765-AB) are derived here from E-license.json with only its licenseNumber changed, each entry labelled `derivedLicense`.

Each text is what RE's _fit_legal builds for that request, with the ZIP values _draw_side gives an E-J back (_low_zip_values):
the complete sentence (_legal_text) and, for an agent, the shorter try without the licence (_legal_text_without_licence).
`linesAt6` is RE's greedy wrap (_wrap_reportlab) at 6 pt in A@2's 253 pt measure. tests/19 measures the same with the catalogue's
advances and requires the same number. `rePrints` is what RE draws on the request's own design (_fit_legal): the sentence it
chose, its lines and size, and whether it took the last try (lines filled to their width)."""
import copy
import hashlib
import json
import os
import subprocess
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.join(HERE, "legal-texts.json")
MEASURE_PT = 253  # A@2's legal width, the same on E@2-J@2 (tests/19)
SOURCE = "ChatGPT Project Folders/Audits/home-insight/work/audit162-phase3-evidence"
REQUEST_FILES = ("E-license.json", "E-overflow.json", "G-overflow.json")

# key -> (request file, the licence it is derived with or None, sentence). The older keys keep their names: AUDIT 162/163 cite them.
TEXTS = {
    "e-agent-ha4065-sa84121ab": ("E-overflow.json", None, "complete"),
    "e-agent-ha4065-sa84121ab-without-licence": ("E-overflow.json", None, "without licence"),
    "e-license-sa84121ab": ("E-license.json", None, "complete"),
    "e-license-sa84121ab-without-licence": ("E-license.json", None, "without licence"),
    # the other three licences the report names for E-license (line 33): E-license.json, only its licenseNumber changed
    "e-license-sa84121": ("E-license.json", "SA-84121", "complete"),
    "e-license-84121": ("E-license.json", "84121", "complete"),
    "e-license-sa98765ab": ("E-license.json", "SA-98765-AB", "complete"),
    "g-cobrand-80w": ("G-overflow.json", None, "complete"),
}


def main() -> int:
    args = [a for a in sys.argv[1:] if a != "--check"]
    if len(args) not in (1, 2):
        print(__doc__, file=sys.stderr)
        return 2
    re_dir = os.path.abspath(args[0])
    req_dir = os.path.abspath(args[1]) if len(args) == 2 else os.path.join(HERE, "requests")
    head = subprocess.run(["git", "-C", re_dir, "rev-parse", "HEAD"], capture_output=True, text=True, check=True).stdout.strip()
    raw = {}
    for name in REQUEST_FILES:
        with open(os.path.join(req_dir, name), "rb") as f:
            raw[name] = f.read()
    sys.path.insert(0, re_dir)
    os.chdir(re_dir)  # RE reads its fonts and vendored catalogue relative to the package
    from app import designs
    from app.templates import postcard_design as pd
    from app.templates.base import ensure_fonts
    from app.templates.farm_mailers import FarmMailerRequest

    ensure_fonts()
    designs.require_catalogue_fonts()  # as render_design_pdf does: every catalogue face is the pinned TTF

    built = {}
    for request, licence in sorted({(r, lic) for r, lic, _ in TEXTS.values()}, key=lambda t: (t[0], t[1] or "")):
        body = json.loads(raw[request])
        if licence is not None:
            body = copy.deepcopy(body)
            body["branding"]["sender"]["licenseNumber"] = licence
        req = FarmMailerRequest.model_validate(body)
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
            # the last try: every line filled to its width, a word split at a line end (fewer lines than a greedy wrap)
            "filledToLineEnds": len(lines) < greedy,
            "lines": len(lines),
            "pt": pt,
            "sentence": "complete" if chosen[0] == full else "without licence",
        }
        built[(request, licence)] = {"complete": full, "without licence": short, "face": face, "drawn": drawn}

    texts, entries = {}, {}
    for key, (request, licence, which) in TEXTS.items():
        b = built[(request, licence)]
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
        if licence is not None:
            entries[key]["derivedLicense"] = licence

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
            "requestFiles": {name: {"sha256": hashlib.sha256(raw[name]).hexdigest(), "source": f"{SOURCE}/{name}"}
                             for name in REQUEST_FILES},
            "requests": "the AUDIT 162 P3 auditor's own synthetic requests, copied byte for byte into tests/fixtures/audit162/"
                        "requests/ from the auditor's evidence folder (requestFiles: sha256 and source); linked from the "
                        "report work/audit162-phase3-re62.md, lines 9 (G-overflow), 15 (E-overflow) and 33 (E-license, whose "
                        "other three licences are derived here: entries with derivedLicense)",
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

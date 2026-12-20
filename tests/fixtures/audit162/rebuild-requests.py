"""Rebuilds the AUDIT 162 P3 auditor's synthetic requests into requests/ beside this file (KA 1547 ruling 2, 2026-12-20). The
auditor's own JSONs (audit162-phase3-evidence/) were not retained, so each request is built from the auditor's words in
~/Agents/Prompts/home-insight/pastebacks/evidence/audit162-phase3-re62-copy.md, with Report-Engine's own test request helpers
(tests/postcard_designs_cases.py: design, body, home, LO) for everything the words leave to an ordinary request:

  G-overflow.json  (report line 9, HA-4193): G@1, coBranded true, loanOfficer.name, loanOfficer.company, partner.name and
                   partner.company each 80 uppercase W; ordinary 7-digit NMLS (LO's 1234567 and 7654321); a normal home; headline
                   "Hello", note "See your page."; no photo ("The request needs no photo, ZIP-bearing copy or network").
  E-overflow.json  (report line 15, HA-4193): E@1 with RE's tests/fixtures/audit155_ha4065/legal.json name and brokerage (the
                   rest of that request as it is) and licence "SA-84121-AB".
  E-license*.json  (report line 33, HA-4196): E@1 with "the supplied 80-character wide name and brokerage", one request per
                   licence the auditor names: "SA-84121-AB" (E-license.json, the key AUDIT 162/163 cite), "SA-84121", "84121" and
                   the nonmatching control "SA-98765-AB". The report does not spell the name and brokerage out; they are taken
                   from the text Report-Engine 8ad013b built for the auditor's own E-license.json (legal-texts.json at c19e676,
                   key e-license-sa84121ab: the name before ", real estate agent with ", the brokerage up to ". License #"),
                   the rest of the request as E-overflow's.

    python3 -I tests/fixtures/audit162/rebuild-requests.py <Report-Engine checkout> [--check]

--check writes nothing and exits 1 if a file on disk differs."""
import copy
import json
import os
import subprocess
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.join(HERE, "requests")
REPORT = "~/Agents/Prompts/home-insight/pastebacks/evidence/audit162-phase3-re62-copy.md"
# the E-license name and brokerage, as Report-Engine 8ad013b printed them for the auditor's E-license.json (see above)
E_LICENSE_TEXT_COMMIT = "c19e67620eff76d8192ab4c8a4fdd1eba8668176"
E_LICENSE_TEXT_KEY = "e-license-sa84121ab"
LICENCES = {"E-license.json": "SA-84121-AB", "E-license-SA-84121.json": "SA-84121", "E-license-84121.json": "84121",
            "E-license-SA-98765-AB.json": "SA-98765-AB"}


def e_license_parts() -> tuple:
    blob = subprocess.run(["git", "-C", HERE, "show", f"{E_LICENSE_TEXT_COMMIT}:tests/fixtures/audit162/legal-texts.json"],
                          capture_output=True, text=True, check=True).stdout
    text = json.loads(blob)["texts"][E_LICENSE_TEXT_KEY]
    name, rest = text.split(", real estate agent with ", 1)
    brokerage = rest.split(". License #", 1)[0]
    assert (len(name), len(brokerage)) == (80, 80), (len(name), len(brokerage))  # "80-character wide name and brokerage"
    return name, brokerage


def main() -> int:
    args = [a for a in sys.argv[1:] if a != "--check"]
    if len(args) != 1:
        print(__doc__, file=sys.stderr)
        return 2
    re_dir = os.path.abspath(args[0])
    sys.path.insert(0, re_dir)
    os.chdir(re_dir)
    from tests.postcard_designs_cases import LO, body, design, home

    w80 = "W" * 80
    g = body(design("G", 1, photo=False, headline="Hello", note="See your page."), homes=[home(1)])
    g["branding"] = {"loanOfficer": dict(LO, name=w80, company=w80), "coBranded": True, "partner": {"name": w80, "company": w80}}

    with open(os.path.join(re_dir, "tests/fixtures/audit155_ha4065/legal.json"), encoding="utf-8") as f:
        ha4065 = json.load(f)
    e = copy.deepcopy(ha4065)
    keep = {k: ha4065["design"][k] for k in ("headline", "note", "fills")}
    e["design"] = dict(design("E", 1, photo=False), **keep)
    e["branding"]["sender"]["licenseNumber"] = "SA-84121-AB"

    name, brokerage = e_license_parts()
    out = {"G-overflow.json": g, "E-overflow.json": e}
    for fname, lic in LICENCES.items():
        r = copy.deepcopy(e)
        r["branding"]["sender"].update(name=name, brokerage=brokerage, licenseNumber=lic)
        out[fname] = r
    texts = {k: json.dumps(v, ensure_ascii=False, indent=2, sort_keys=True) + "\n" for k, v in out.items()}
    if "--check" in sys.argv[1:]:
        bad = [k for k, t in texts.items() if not os.path.exists(os.path.join(OUT, k)) or open(os.path.join(OUT, k), encoding="utf-8").read() != t]
        print("requests/ is " + ("what this builds" if not bad else f"NOT what this builds: {bad}"))
        return 0 if not bad else 1
    os.makedirs(OUT, exist_ok=True)
    for k, t in texts.items():
        with open(os.path.join(OUT, k), "w", encoding="utf-8", newline="\n") as f:
            f.write(t)
    print(f"wrote {len(texts)} requests to {OUT}")
    return 0


if __name__ == "__main__":
    sys.exit(main())

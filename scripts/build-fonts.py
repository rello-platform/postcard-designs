#!/usr/bin/env python3
"""Build fonts/*.woff2 and catalogue/fonts.v1.json from the pinned TTFs.

Maintainer tool, run only when a font changes (it needs fontTools and brotli; the package's
tests do not). Its output is committed, and tests/fonts.test.ts checks every woff2 against the
sha256 written here.

    python3 scripts/build-fonts.py <folder holding the source TTFs>

The source TTFs are the exact files Report-Engine pins (app/templates/base.py @ ba93a25ab):
each is refused unless its sha256 equals the pin below, so the package and the print renderer
draw from the same font bytes.

fonts.v1.json holds, per face: where the TTF came from, its sha256, the woff2's sha256, the
licence file, unitsPerEm, the code points the words may use (the font's own cmap, kept to the
ALLOWED blocks below), and each such code point's advance width in font units. Text width is
the sum of advances (no kerning: ReportLab draws without kerning, so the preview, the fit check
and the print agree).
"""
import hashlib
import json
import sys
from pathlib import Path

from fontTools.ttLib import TTFont

ROOT = Path(__file__).resolve().parent.parent

GOOGLE = "https://raw.githubusercontent.com/google/fonts/e634b72cb743cd82997a607c6da096edcc760d11"
USWDS = "https://raw.githubusercontent.com/uswds/public-sans/e40fcf567e44b4f5f08a658247663275fa1ad741/fonts/ttf"

FACES = {
    "display": {
        "family": "DM Serif Display",
        "weight": 400,
        "reportEngineName": "DMSerifDisplay-Regular",
        "ttf": "DMSerifDisplay-Regular.ttf",
        "source": GOOGLE + "/ofl/dmserifdisplay/DMSerifDisplay-Regular.ttf",
        "sha256": "8cc3643535edf039aa5d95440a8542735e9197e4f4b8d9303e980fefbf5ab616",
        "licence": "fonts/OFL-DMSerifDisplay.txt",
    },
    "text": {
        "family": "Public Sans",
        "weight": 400,
        "reportEngineName": "PublicSans-Regular",
        "ttf": "PublicSans-Regular.ttf",
        "source": USWDS + "/PublicSans-Regular.ttf",
        "sha256": "b577e9bc9887284e90aae5ad0699689ce36b5cd96207efbec68f77f8aed88379",
        "licence": "fonts/OFL-PublicSans.md",
    },
    "textBold": {
        "family": "Public Sans",
        "weight": 700,
        "reportEngineName": "PublicSans-Bold",
        "ttf": "PublicSans-Bold.ttf",
        "source": USWDS + "/PublicSans-Bold.ttf",
        "sha256": "bddd96a0bcd49b292524b4beff57d770ce97482fb3f84b788959422e06b863a6",
        "licence": "fonts/OFL-PublicSans.md",
    },
}

# The blocks words may use (then only what the font itself maps): printable ASCII, Latin-1,
# Latin Extended-A, and the general punctuation people type (dashes, curly quotes, bullet,
# ellipsis, per mille, single guillemets), plus the euro sign.
ALLOWED = [(0x20, 0x7E), (0xA0, 0x17F), (0x2010, 0x2027), (0x2030, 0x203A), (0x20AC, 0x20AC)]


def allowed(cp: int) -> bool:
    return any(lo <= cp <= hi for lo, hi in ALLOWED)


def sha256(path: Path) -> str:
    return hashlib.sha256(path.read_bytes()).hexdigest()


def main() -> int:
    if len(sys.argv) != 2:
        print("usage: build-fonts.py <folder with the source TTFs>", file=sys.stderr)
        return 2
    src = Path(sys.argv[1])
    out = {}
    for key, face in FACES.items():
        ttf = src / face["ttf"]
        got = sha256(ttf)
        if got != face["sha256"]:
            print(f"{ttf}: sha256 {got} is not the pinned {face['sha256']}", file=sys.stderr)
            return 1
        font = TTFont(ttf, recalcTimestamp=False)
        cmap = font.getBestCmap()
        hmtx = font["hmtx"].metrics
        advances = {str(cp): hmtx[name][0] for cp, name in sorted(cmap.items()) if allowed(cp)}
        woff2_name = face["ttf"].replace(".ttf", ".woff2")
        woff2_path = ROOT / "fonts" / woff2_name
        font.flavor = "woff2"
        font.save(woff2_path)
        out[key] = {
            "family": face["family"],
            "weight": face["weight"],
            "reportEngineName": face["reportEngineName"],
            "sourceUrl": face["source"],
            "sourceSha256": face["sha256"],
            "woff2": "fonts/" + woff2_name,
            "woff2Sha256": sha256(woff2_path),
            "licence": face["licence"],
            "unitsPerEm": font["head"].unitsPerEm,
            "advances": advances,
        }
    (ROOT / "catalogue" / "fonts.v1.json").write_text(
        json.dumps({"fonts": out, "fontsVersion": 1}, indent=2, sort_keys=True, ensure_ascii=False) + "\n",
        encoding="utf-8",
    )
    print("wrote catalogue/fonts.v1.json and", ", ".join(f["woff2"] for f in out.values()))
    return 0


if __name__ == "__main__":
    sys.exit(main())

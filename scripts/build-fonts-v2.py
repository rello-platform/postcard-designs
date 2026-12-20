#!/usr/bin/env python3
"""Build fonts/ttf/*.ttf, fonts/*.woff2 and catalogue/fonts.v2.json (RE-36 U-10, the v2 catalogue's faces).

Maintainer tool, run only when a font changes (it needs fontTools 4.55.3 and brotli 1.1.0, pinned below; the package's tests
do not). Its output is committed. fonts.v1.json is never touched: v2 is a new file, as every published file is immutable.

    python3 scripts/build-fonts-v2.py <folder holding the source files>

The folder holds the google/fonts files below, named "<family dir>__<file>" (for example
"jost__Jost[wght].ttf"); each is refused unless its sha256 equals the pin. Most of the new families are published there only
as VARIABLE fonts, and Report-Engine's PDF library draws static TrueType only, so each face is a static INSTANCE of its
variable source at the named axis values (fontTools' instancer, names updated from the font's STAT table, no timestamp
change), written to fonts/ttf/<name>.ttf. That TTF is what Report-Engine vendors from the package's tag, and the woff2 Rello's
preview loads is made from the same instance, so the print and the preview draw the same outlines and advances.

fonts.v2.json holds, per face, what fonts.v1.json holds (family, weight, the source and its sha256, the woff2 and its sha256,
the licence, unitsPerEm, the advance of every code point the words may use) and, for a face built here, its `style`,
`instance` (the axis values) and `ttf` with its sha256. The three v1 faces are carried over from fonts.v1.json unchanged
(Report-Engine already pins their TTFs), with `style: "normal"` added.
"""
import hashlib
import json
import sys
from pathlib import Path

import fontTools
from fontTools.ttLib import TTFont
from fontTools.varLib.instancer import instantiateVariableFont

ROOT = Path(__file__).resolve().parent.parent
FONTTOOLS = "4.55.3"

GOOGLE = "https://raw.githubusercontent.com/google/fonts/e634b72cb743cd82997a607c6da096edcc760d11/ofl"

SOURCES = {
    "cormorantgaramond__CormorantGaramond[wght].ttf": "b20b7d9626dd956b2c5e558692ad328b1f19e3275e2782db4fa07670d83f35e0",
    "cormorantgaramond__CormorantGaramond-Italic[wght].ttf": "0f48ea6abb2084537854f7174c470991a463b13036309e3b50a81511611c530d",
    "jost__Jost[wght].ttf": "6343b70971000b04c5d401c96ae08ce371086135e999d5e1e1413039c0213076",
    "bodonimoda__BodoniModa[opsz,wght].ttf": "550f5e34ee0a828d7941b1fe9bc58b34e5260d3f33a61532e6d0a0114e79a5cf",
    "bodonimoda__BodoniModa-Italic[opsz,wght].ttf": "dfff1619f8f6871c6372f8855b67211f9a73b4e93d45aca868cd8f46a48622de",
    "manrope__Manrope[wght].ttf": "d0639be45d0af36e798172419d7bd173c4bd4f29e2b76cbb69db1d11bf8b0a40",
    "pinyonscript__PinyonScript-Regular.ttf": "4aab130a6ed27f8b8117738c84a5602edf9300cdcc0651a9a65bf96f451ac29a",
    "cormorantgaramond__OFL.txt": "60700d351cac4650c51f3f9db318d2a420f8b45052dba2715eb5fec41f0f6956",
    "jost__OFL.txt": "1af3438a4d5f0ed2bdbc5751a5a67ebf6d537334161184b7fbb68503ef0ea0c5",
    "bodonimoda__OFL.txt": "931dfe2e0cd3c9443295f5c1d754b8a8403bf060df50c1d5900267ade83d0046",
    "manrope__OFL.txt": "e01b637272e0cbdfb240184dd98ea5cc671556d9894dae2668d92ab2c906787c",
    "pinyonscript__OFL.txt": "61d07cb0eaa943943648df2b11d0c2210e772053c192871e13f680b53fe0b77e",
}

LICENCES = {
    "cormorantgaramond": "fonts/OFL-CormorantGaramond.txt",
    "jost": "fonts/OFL-Jost.txt",
    "bodonimoda": "fonts/OFL-BodoniModa.txt",
    "manrope": "fonts/OFL-Manrope.txt",
    "pinyonscript": "fonts/OFL-PinyonScript.txt",
}

# Bodoni Moda has an optical-size axis; the browser picks it from the type size, a static face cannot. Each face takes the opsz
# of the sizes it prints at in the six designs (names and addresses 20-27 pt; the italic lines 13-17 pt).
NEW_FACES = {
    "cgMedium": ("Cormorant Garamond", 500, "normal", "cormorantgaramond__CormorantGaramond[wght].ttf", {"wght": 500}, "CormorantGaramond-Medium"),
    "cgMediumItalic": ("Cormorant Garamond", 500, "italic", "cormorantgaramond__CormorantGaramond-Italic[wght].ttf", {"wght": 500}, "CormorantGaramond-MediumItalic"),
    "cgSemiBold": ("Cormorant Garamond", 600, "normal", "cormorantgaramond__CormorantGaramond[wght].ttf", {"wght": 600}, "CormorantGaramond-SemiBold"),
    "cgSemiBoldItalic": ("Cormorant Garamond", 600, "italic", "cormorantgaramond__CormorantGaramond-Italic[wght].ttf", {"wght": 600}, "CormorantGaramond-SemiBoldItalic"),
    "jost": ("Jost", 400, "normal", "jost__Jost[wght].ttf", {"wght": 400}, "Jost-Regular"),
    "jostMedium": ("Jost", 500, "normal", "jost__Jost[wght].ttf", {"wght": 500}, "Jost-Medium"),
    "jostSemiBold": ("Jost", 600, "normal", "jost__Jost[wght].ttf", {"wght": 600}, "Jost-SemiBold"),
    "bodoniItalic": ("Bodoni Moda", 400, "italic", "bodonimoda__BodoniModa-Italic[opsz,wght].ttf", {"wght": 400, "opsz": 14}, "BodoniModa-Italic"),
    "bodoniMedium": ("Bodoni Moda", 500, "normal", "bodonimoda__BodoniModa[opsz,wght].ttf", {"wght": 500, "opsz": 24}, "BodoniModa-Medium"),
    "bodoniMediumItalic": ("Bodoni Moda", 500, "italic", "bodonimoda__BodoniModa-Italic[opsz,wght].ttf", {"wght": 500, "opsz": 17}, "BodoniModa-MediumItalic"),
    "manrope": ("Manrope", 400, "normal", "manrope__Manrope[wght].ttf", {"wght": 400}, "Manrope-Regular"),
    "manropeMedium": ("Manrope", 500, "normal", "manrope__Manrope[wght].ttf", {"wght": 500}, "Manrope-Medium"),
    "manropeSemiBold": ("Manrope", 600, "normal", "manrope__Manrope[wght].ttf", {"wght": 600}, "Manrope-SemiBold"),
    "manropeBold": ("Manrope", 700, "normal", "manrope__Manrope[wght].ttf", {"wght": 700}, "Manrope-Bold"),
    "pinyon": ("Pinyon Script", 400, "normal", "pinyonscript__PinyonScript-Regular.ttf", None, "PinyonScript-Regular"),
}

# The blocks words may use (then only what the font itself maps), as fonts.v1.json.
ALLOWED = [(0x20, 0x7E), (0xA0, 0x17F), (0x2010, 0x2027), (0x2030, 0x203A), (0x20AC, 0x20AC)]


def allowed(cp: int) -> bool:
    return any(lo <= cp <= hi for lo, hi in ALLOWED)


WEIGHT_NAMES = {400: "Regular", 500: "Medium", 600: "SemiBold", 700: "Bold"}


def set_names(font: TTFont, family: str, weight: int, style: str, ps_name: str) -> None:
    """The instance's own names (the source's STAT does not name every instance, Bodoni Moda's optical sizes among them): a
    typographic family and style, and a PostScript name unique per face, so no two embedded faces in a PDF share a name."""
    sub = WEIGHT_NAMES[weight] + (" Italic" if style == "italic" else "")
    sub = "Italic" if sub == "Regular Italic" else sub
    legacy_family = family if weight in (400, 700) else f"{family} {WEIGHT_NAMES[weight]}"
    legacy_sub = ("Bold " if weight == 700 else "") + ("Italic" if style == "italic" else "")
    names = {1: legacy_family, 2: legacy_sub.strip() or "Regular", 4: f"{family} {sub}", 6: ps_name, 16: family, 17: sub}
    table = font["name"]
    for rec in [r for r in table.names if r.nameID in (1, 2, 3, 4, 6, 16, 17, 25)]:
        table.removeNames(nameID=rec.nameID)
    for name_id, text in names.items():
        table.setName(text, name_id, 3, 1, 0x409)
    table.setName(f"{ps_name};postcard-designs fonts.v2", 3, 3, 1, 0x409)


def sha256(path: Path) -> str:
    return hashlib.sha256(path.read_bytes()).hexdigest()


def main() -> int:
    if fontTools.version != FONTTOOLS:
        print(f"fontTools {fontTools.version}: this build is pinned to {FONTTOOLS} (instances must be byte-reproducible)", file=sys.stderr)
        return 1
    if len(sys.argv) != 2:
        print("usage: build-fonts-v2.py <folder with the source files>", file=sys.stderr)
        return 2
    src = Path(sys.argv[1])
    for name, pin in SOURCES.items():
        got = sha256(src / name)
        if got != pin:
            print(f"{name}: sha256 {got} is not the pinned {pin}", file=sys.stderr)
            return 1
    for family, rel in LICENCES.items():
        (ROOT / rel).write_bytes((src / f"{family}__OFL.txt").read_bytes())

    v1 = json.loads((ROOT / "catalogue" / "fonts.v1.json").read_text(encoding="utf-8"))
    out = {key: dict(face, style="normal") for key, face in v1["fonts"].items()}

    (ROOT / "fonts" / "ttf").mkdir(exist_ok=True)
    for key, (family, weight, style, source, axes, name) in NEW_FACES.items():
        font = TTFont(src / source, recalcTimestamp=False)
        if axes is not None:
            font = instantiateVariableFont(font, axes, inplace=False, updateFontNames=False)
        font.recalcTimestamp = False
        set_names(font, family, weight, style, name)
        ttf_path = ROOT / "fonts" / "ttf" / f"{name}.ttf"
        font.save(ttf_path)
        font = TTFont(ttf_path, recalcTimestamp=False)
        cmap = font.getBestCmap()
        hmtx = font["hmtx"].metrics
        advances = {str(cp): hmtx[g][0] for cp, g in sorted(cmap.items()) if allowed(cp)}
        woff2_path = ROOT / "fonts" / f"{name}.woff2"
        font.flavor = "woff2"
        font.save(woff2_path)
        family_dir, file_name = source.split("__", 1)
        face = {
            "family": family,
            "weight": weight,
            "style": style,
            "reportEngineName": name,
            "sourceUrl": f"{GOOGLE}/{family_dir}/{file_name}",
            "sourceSha256": SOURCES[source],
            "ttf": f"fonts/ttf/{name}.ttf",
            "ttfSha256": sha256(ttf_path),
            "woff2": f"fonts/{name}.woff2",
            "woff2Sha256": sha256(woff2_path),
            "licence": LICENCES[family_dir],
            "unitsPerEm": font["head"].unitsPerEm,
            "advances": advances,
        }
        if axes is not None:
            face["instance"] = axes
        out[key] = face
    (ROOT / "catalogue" / "fonts.v2.json").write_text(
        json.dumps({"fonts": out, "fontsVersion": 2}, indent=2, sort_keys=True, ensure_ascii=False) + "\n",
        encoding="utf-8",
    )
    print("wrote catalogue/fonts.v2.json:", ", ".join(sorted(out)))
    return 0


if __name__ == "__main__":
    sys.exit(main())

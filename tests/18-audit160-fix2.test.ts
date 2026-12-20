// AUDIT 160 fix 2, HA-4165 (KA 1524 ruling, 2026-12-20 04:3xZ; it corrects the HA-4154 wording and governs): the after-fills
// ZIP check reads the words exactly as they will print (after the fills AND after the layer's case transform) and matches
// the USPS state codes case-insensitively ("ut 84070", "Ut 84070", "UT 84070" all count). Rules 1 and 3 are unchanged; a bare
// 5-digit run still prints; the outcome is unchanged (that field's default, why "refused", the card prints).
// Case-insensitive means the ASCII letters only, in both ports: a regex case-blind flag would not (Python's re.IGNORECASE
// also matches the Kelvin sign and dotless i to ASCII letters; JavaScript's /i does not), so the ports would disagree.

import { describe, expect, it } from "vitest";
import { printedWords } from "../src/index.js";
import { zipAfterFills } from "../src/words.js";
import { caseWith } from "../src/fit.js";
import type { DesignEntry } from "../src/types.js";
import { disk, tokensOf } from "./helpers.js";

const entry = (id: string, v: number) => disk().designs.find((d) => d.id === id && d.version === v)!;
type Field = Parameters<typeof printedWords>[2];
const print = (e: DesignEntry, field: string, street: string, zip = "84121") =>
  printedWords(e, "farm", field as Field, "{street}", { street, zip });

describe("HA-4165: the state code is read case-insensitively, on the words as they print", () => {
  it("the auditor's case: E, H and I backCtaLead (case upper) with 'Sandy ut 84070' print the default, never the ZIP", () => {
    for (const id of ["E", "H", "I"]) {
      const e = entry(id, 1);
      const p = print(e, "backCtaLead", "10 Main St, Sandy ut 84070");
      expect([id, p.words, p.why]).toEqual([id, "default_used", "refused"]);
      expect(p.text).not.toMatch(/84070/);
    }
  });

  it("a lower- or mixed-case state on a low slot with no case transform (F point3) prints the default", () => {
    const f = entry("F", 1);
    const point3 = f.back.layers.find((l) => l.type === "text" && l.field === "point3")!;
    expect("case" in point3).toBe(false);
    for (const st of ["ut", "Ut", "uT", "UT", "ny", "Dc"]) {
      const p = print(f, "point3", `10 Main St, Sandy ${st} 84070`);
      expect([st, p.words, p.why]).toEqual([st, "default_used", "refused"]);
      const p4 = print(f, "point3", `10 Main St, Sandy ${st} 84070-1234`);
      expect([st, "zip+4", p4.why]).toEqual([st, "zip+4", "refused"]);
    }
  });

  it("every low slot of A@2-D@2 and E-J: 'ut 84070' brought in by a fill prints the slot's default", () => {
    let n = 0;
    for (const e of disk().designs.filter((d) => d.cardTokens >= 2)) {
      const rule = tokensOf(e).zipRule!;
      for (const l of e.back.layers) {
        if (l.type !== "text" || l.slot === "credit" || l.slot === "legal" || l.rect.y + l.rect.h <= rule.belowY) continue;
        const field = l.slot === "words" ? l.field! : l.slot;
        const p = print(e, field, "10 Main St, Sandy ut 84070");
        expect([e.id, e.version, field, p.why]).toEqual([e.id, e.version, field, "refused"]);
        n++;
      }
    }
    expect(n).toBe(13 + 9 + 7); // the four A@2-D@2 notes and nine of E@1-J@1's, then the same nine of E@2-J@2's (v0.4.0), then E@3-H@3's and J@3's seven of them (v0.5.0)
  });

  it("controls still print as sent: a 5-digit house or unit number, lower-case words that are no state, a run-in state", () => {
    const f = entry("F", 1);
    for (const street of ["14820 S 2700 W", "14820 W Sample Ridge Mountain View Dr Unit 12000", "1 Oak Ln 84070 Unit 12000",
      "10 Main St xut 84070", "10 Main St zz 84070", "10 Main St uk 84070", "10 Main St ut 840701"]) {
      const p = print(f, "point2", street, "84121"); // the mailing's ZIP differs, so rule 1 is not what is tested
      expect([street, p.why]).toEqual([street, null]);
    }
    const e = entry("E", 1);
    expect(print(e, "backCtaLead", "14820 S 2700 W").why).not.toBe("refused");
  });

  it("only the ASCII letters count: the long s, the dotless i and fullwidth letters are not the letters of a state code", () => {
    // (The Kelvin sign is not here: sanitising (NFC) makes it a plain K, so "\u212AS 84070" IS Kansas and is refused.)
    const f = entry("F", 1);
    expect(print(f, "point3", "10 Main St \u212AS 84070", "84121").why).toBe("refused");
    for (const street of ["10 Main St M\u017F 84070", "10 Main St \u0131a 84070", "10 Main St \u0131D 84070", "10 Main St \uFF35\uFF34 84070"]) {
      // never refused for a ZIP (a glyph the font lacks drops the fill instead: "empty", the existing drop rule)
      expect([street, print(f, "point3", street, "84121").why === "refused"]).toEqual([street, false]);
    }
    expect(print(f, "point3", "10 Main St ks 84070", "84121").why).toBe("refused");
  });

  it("the structural reason reading before or after the case transform cannot differ: the map keeps the ASCII class", () => {
    // The rule reads ASCII letters and digits only (the state, the edges, the digits) and matches the state's letters in either
    // case; tokens.type.upperMap maps a-z to A-Z and the Latin-1 letters among themselves, so no character enters or leaves
    // [0-9A-Za-z] and a letter keeps its letter: the answer before the transform is the answer after it, for every text.
    const map = tokensOf(entry("E", 1)).type.upperMap!;
    const ascii = (cp: number) => (cp >= 48 && cp <= 57) || (cp >= 65 && cp <= 90) || (cp >= 97 && cp <= 122);
    for (const [lo, hi, to] of map) {
      for (let cp = lo; cp <= hi; cp++) {
        expect([cp, ascii(cp)]).toEqual([cp, ascii(to + cp - lo)]);
        // HA-4173: and it stays the same letter: its capital, never another letter of the class ("a" -> "A", never "B")
        expect([cp, String.fromCodePoint(to + cp - lo).toLowerCase()]).toEqual([cp, String.fromCodePoint(cp)]);
      }
    }
    const s = "10 main st, sandy ut 84070";
    expect(zipAfterFills(caseWith(s, { case: "upper" }, map), {}, tokensOf(entry("E", 1)).words)).toBe(true);
    expect(zipAfterFills(s, {}, tokensOf(entry("E", 1)).words)).toBe(true);
  });
});

// AUDIT 132 HA-3853 (1316j): the two ports read their runtimes' Unicode tables (TypeScript \p{L} \p{N} \p{P}; Python
// unicodedata.category), and the tables disagree where one runtime knows a newer Unicode (Node 22's 17.0 against Python's
// 16.0: U+088F and U+16EA0 among others). Designed out at the font gate: checkWords refuses every code point a font lacks
// (src/words.ts, cannot_print), so the two ports can only print differently through a code point the fonts accept. This
// test computes the code points whose class differs between the two tables and requires that none of them is one the fonts
// accept. A later font, or a runtime with another table, that brings one in turns it red. Matching is unchanged.
// The Python table is tests/fixtures/unicode-classes.python.json, written by `python3 -I ref_port.py <repo> unicode` (its
// `verify` fails while the fixture is not its runtime's table).
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { internals } from "../src/catalogue.js";

type Klass = "L" | "N" | "P";
const KLASSES: Klass[] = ["L", "N", "P"];
const FIXTURE = join(dirname(fileURLToPath(import.meta.url)), "fixtures", "unicode-classes.python.json");
const LAST = 0x10ffff;

interface PyTable {
  unicodedata: string;
  L: string[];
  N: string[];
  P: string[];
}

/** One byte per code point: 0 none, 1 L, 2 N, 3 P. */
function fromRanges(t: Pick<PyTable, Klass>): Uint8Array {
  const out = new Uint8Array(LAST + 1);
  KLASSES.forEach((k, i) => {
    for (const r of t[k]) {
      const [lo, hi = lo] = r.split("-").map((h) => parseInt(h, 16)) as [number, number?];
      out.fill(i + 1, lo, hi + 1);
    }
  });
  return out;
}

/** This runtime's classes, read exactly as src/words.ts reads them. */
function runtimeTable(): Uint8Array {
  const out = new Uint8Array(LAST + 1);
  const res = [/^\p{L}$/u, /^\p{N}$/u, /^\p{P}$/u];
  for (let cp = 0; cp <= LAST; cp++) {
    if (cp >= 0xd800 && cp <= 0xdfff) continue; // surrogates: no class in either port (Python: Cs)
    const ch = String.fromCodePoint(cp);
    for (let i = 0; i < 3; i++) {
      if (res[i]!.test(ch)) {
        out[cp] = i + 1;
        break;
      }
    }
  }
  return out;
}

const differing = (a: Uint8Array, b: Uint8Array): number[] => {
  const out: number[] = [];
  for (let cp = 0; cp <= LAST; cp++) if (a[cp] !== b[cp]) out.push(cp);
  return out;
};

/** Every code point some font accepts (the keys of its advances: checkWords refuses the rest). */
const fontAccepted = (): Set<number> => new Set(Object.values(internals().fonts.fonts).flatMap((f) => Object.keys(f.advances).map(Number)));

const hex = (cp: number) => `U+${cp.toString(16).toUpperCase().padStart(4, "0")}`;

describe("AUDIT 132 HA-3853: no code point a font accepts is classed differently by the two ports' Unicode tables", () => {
  const py = JSON.parse(readFileSync(FIXTURE, "utf8")) as PyTable;
  const js = runtimeTable();
  const pyT = fromRanges(py);
  const fonts = fontAccepted();

  it("the instruments read known classes (A letter, 5 number, '.' punctuation, space none) in both tables, and the fonts accept A", () => {
    for (const t of [js, pyT]) expect([t[0x41], t[0x35], t[0x2e], t[0x20]]).toEqual([1, 2, 3, 0]);
    expect(fonts.has(0x41)).toBe(true);
    expect(fonts.size).toBeGreaterThan(90);
  });

  it("the intersection of (classes differ) and (a font accepts) is empty", () => {
    const diff = differing(js, pyT);
    const hit = diff.filter((cp) => fonts.has(cp));
    expect(hit.map(hex), `Unicode ${py.unicodedata} (Python) against this runtime: ${diff.length} code points differ`).toEqual([]);
  });

  it("control: a table that classes a font's letter differently is caught (the check can fail)", () => {
    const flipped = { ...py, L: [...py.L], N: [...py.N, "0041"] };
    const t = fromRanges(flipped);
    expect(differing(js, t).filter((cp) => fonts.has(cp)).map(hex)).toEqual(["U+0041"]);
  });
});

// AUDIT 160 fix 1 (KA 1524, 2026-12-20): HA-4153 the legal words, HA-4154 a ZIP through a fill in a low slot, HA-4155 the
// slot table. Read from the files on disk where a rule can be, so a bug in the code under test cannot hide a bad entry.

import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { DATA_CHART, DATA_IMAGE, DATA_TEXT, checkWords, printedWords, rectOf } from "../src/index.js";
import type { DataSlot, DesignEntry, Layer, TextLayer } from "../src/types.js";
import { disk, fontsOf, ROOT, tokensOf } from "./helpers.js";

const entry = (id: string, v: number) => disk().designs.find((d) => d.id === id && d.version === v)!;
const legalOf = (e: DesignEntry) => e.back.layers.find((l) => l.type === "text" && l.slot === "legal") as TextLayer;
const A2 = () => entry("A", 2);
const OLD = () => ["A", "B", "C", "D"].map((i) => entry(i, 2));
const NEW = () => ["E", "F", "G", "H", "I", "J"].map((i) => entry(i, 1));
const asSentAt6 = (e: DesignEntry, text: string) => {
  const p = printedWords(e, "farm", "legal", text, {});
  return p.words === "as_sent" && p.pt !== null && p.pt >= 6;
};

// The auditor's disclosure, 575 ASCII characters, no newline (audit160-phase1-postcard-designs3.md, HA-4153).
const L575 =
  "EQUAL HOUSING OPPORTUNITY. THIS COMMUNICATION IS FOR INFORMATIONAL PURPOSES ONLY. IT IS NOT AN OFFER TO SELL OR A SOLICITATION TO BUY REAL ESTATE. IF YOUR PROPERTY IS CURRENTLY LISTED WITH ANOTHER BROKER, PLEASE DISREGARD THIS MESSAGE. ALL INFORMATION IS DEEMED RELIABLE BUT IS NOT GUARANTEED AND SHOULD BE INDEPENDENTLY VERIFIED. EACH OFFICE IS INDEPENDENTLY OWNED AND OPERATED. ALL TRADEMARKS ARE THE PROPERTY OF THEIR RESPECTIVE OWNERS. SEE www.mountainwesthomes.example/documents/public/2026/disclosures/legal-notices.pdf CONTACT OUR OFFICE FOR MORE INFORMATION ANY TIME.";
// The same, ending at ".pdf" (525 characters).
const L525 = L575.slice(0, L575.indexOf(".pdf") + 4);

function mulberry32(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

describe("HA-4153: what A@2's legal layer prints as sent at 6 pt or more, every E-J legal layer prints as sent too", () => {
  it("the auditor's strings are the lengths the report gives", () => {
    expect([L575.length, L525.length]).toEqual([575, 525]);
    expect(L525.endsWith("legal-notices.pdf")).toBe(true);
  });

  for (const [name, text] of [["575", L575], ["525", L525]] as const) {
    it(`the ${name}-character disclosure prints as sent at >= 6 pt on A@2-D@2 and on every one of E-J`, () => {
      for (const e of [...OLD(), ...NEW()]) {
        expect(checkWords(e, "legal", text).ok, `${e.id} checkWords`).toBe(true);
        const p = printedWords(e, "farm", "legal", text, {});
        expect([e.id, p.words, p.why], `${e.id} printed`).toEqual([e.id, "as_sent", null]);
        expect(p.pt!).toBeGreaterThanOrEqual(6);
        expect(p.lines.join(" ")).toBe(text);
      }
    });
  }

  it("the longest unbroken run of every glyph A@2 prints at 6 pt prints on every one of E-J (the Mmm wow worst case cannot show this)", () => {
    const a = A2();
    const l = legalOf(a);
    const face = fontsOf(a).fonts[l.font]!;
    const max = tokensOf(a).words.legalMaxChars;
    let tried = 0;
    const failures: string[] = [];
    for (const [cp, adv] of Object.entries(face.advances)) {
      const ch = String.fromCodePoint(Number(cp));
      if (adv <= 0 || ch === " " || ch === "{" || ch === "}") continue;
      // The longest run that fits A@2's slot width at its 6 pt floor, capped by the legal limit.
      let n = Math.min(max, Math.floor((l.rect.w * face.unitsPerEm) / (adv * l.minPt)));
      while (n > 0 && !asSentAt6(a, ch.repeat(n))) n--; // a run A@2 refuses (5 digits: a ZIP) steps down
      if (n === 0) continue;
      tried++;
      for (const e of NEW()) if (!asSentAt6(e, ch.repeat(n))) failures.push(`${e.id} U+${Number(cp).toString(16)} x${n}`);
    }
    expect(tried).toBeGreaterThan(300);
    expect(failures).toEqual([]);
  }, 60_000);

  it("a seeded generated property: every text A@2 prints as sent at >= 6 pt prints as sent at >= 6 pt on E-J", () => {
    const a = A2();
    const face = fontsOf(a).fonts[legalOf(a).font]!;
    const glyphs = Object.keys(face.advances).map((c) => String.fromCodePoint(Number(c))).filter((c) => c !== "{" && c !== "}" && c !== " ");
    const rnd = mulberry32(4153);
    let held = 0;
    const failures: string[] = [];
    for (let k = 0; k < 400; k++) {
      const words: string[] = [];
      const n = 1 + Math.floor(rnd() * 30);
      for (let w = 0; w < n; w++) {
        const len = rnd() < 0.15 ? 20 + Math.floor(rnd() * 70) : 1 + Math.floor(rnd() * 12);
        let s = "";
        for (let c = 0; c < len; c++) s += glyphs[Math.floor(rnd() * glyphs.length)];
        words.push(s);
      }
      const text = words.join(" ");
      if (!asSentAt6(a, text)) continue;
      held++;
      for (const e of NEW()) if (!asSentAt6(e, text)) failures.push(`${e.id} case ${k}`);
    }
    expect(held).toBeGreaterThan(100);
    expect(failures).toEqual([]);
  }, 60_000);

  it("why it holds for every text: each E-J legal layer is A@2's face at A@2's floor, at least as wide, holding at least as many lines", () => {
    const a = legalOf(A2());
    const aLines = Math.min(a.maxLines, Math.floor(a.rect.h / (a.minPt * a.lineHeight) + 1e-9));
    for (const e of NEW()) {
      const l = legalOf(e);
      expect([e.id, l.font], "the same advances, so every word measures the same and checkWords' cannot_print is the same").toEqual([e.id, a.font]);
      expect(l.rect.w).toBeGreaterThanOrEqual(a.rect.w);
      expect(l.minPt).toBeLessThanOrEqual(a.minPt);
      expect(Math.min(l.maxLines, Math.floor(l.rect.h / (l.minPt * l.lineHeight) + 1e-9))).toBeGreaterThanOrEqual(aLines);
      // tracking or capitals would change the widths
      expect([l.case, l.tracking]).toEqual([undefined, undefined]);
    }
  });

  it("the legal layers keep their place: bottom left, beside the Equal Housing mark, clear of Stannp's box and the USPS strip", () => {
    for (const e of NEW()) {
      const l = legalOf(e);
      const mark = e.back.layers.find((x) => x.type === "mark")!;
      expect([e.id, l.rect.x, l.rect.y + l.rect.h, l.valign]).toEqual([e.id, 52, 397, "bottom"]);
      expect([e.id, mark.rect]).toEqual([e.id, { x: 30, y: 381, w: 16, h: 16 }]);
      for (const z of tokensOf(e).noArtZones.back) {
        const r = rectOf(l), b = z.rect;
        const overlap = r.x < b.x + b.w && b.x < r.x + r.w && r.y < b.y + b.h && b.y < r.y + r.h;
        expect([e.id, z.name, overlap]).toEqual([e.id, z.name, false]);
      }
    }
  });
});

// --- HA-4155 ---------------------------------------------------------------------------------------------------------

describe("HA-4155: the README's data slot table is the catalogue's, read from the data", () => {
  const SLOTS: DataSlot[] = [...DATA_TEXT, ...DATA_IMAGE, ...DATA_CHART];
  const users = (slot: DataSlot) => {
    const out: string[] = [];
    for (const e of disk().designs) {
      for (const side of ["front", "back"] as const) {
        // once per design and side: E@2-J@2 print the slots E@1-J@1 print (v0.4.0)
        if (e[side].layers.some((l: Layer) => "data" in l && l.data === slot) && !out.includes(`${e.id} ${side}`)) out.push(`${e.id} ${side}`);
      }
    }
    return out;
  };

  it("one row per data slot, naming every design and side whose layers print it", () => {
    const readme = readFileSync(join(ROOT, "README.md"), "utf8");
    for (const slot of SLOTS) {
      const row = readme.split("\n").find((r) => r.startsWith(`| \`${slot}\` |`));
      expect(row, slot).toBeDefined();
      const cell = row!.split("|")[2]!.trim();
      expect([slot, cell]).toEqual([slot, users(slot).join(", ")]);
    }
  });

  it("agentPortrait is printed by E, F (both sides), G, H, I and J (the audit's list)", () => {
    expect(users("agentPortrait")).toEqual(["E back", "F front", "F back", "G back", "H back", "I back", "J front", "J back"]);
  });
});

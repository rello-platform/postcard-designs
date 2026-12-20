// The agent's legal words (AMENDED-1316-legal-words, Kelly 2026-12-18 14:28Z; spec RO-5 and RE-37). "We are not a gate for
// them. We simply show them what it should say."
//   (1) the message side's legal slot holds the agent's own text, prefilled with the default (tokens.words.legalDefault),
//       whose fills drop their part of the sentence when they have no value;
//   (2) one limit, LEGAL_MAX_CHARS: the largest count whose worst-case string (fit.json's "Mmm wow" construction, as for the
//       note) fits every entry's legal slot at >= 6 pt; cleared text is valid and prints no legal line;
//   (3) the Equal Housing mark is an on/off (default on), and the layout is valid both ways;
//   (4) checkWords and the fallback apply as to the note, except that cleared words are never replaced, and words are never
//       refused for what they say (no lender-words check): only for length, fills, braces and what the font can't print.
import { describe, expect, it } from "vitest";
import {
  checkWords,
  fillWords,
  fitText,
  LEGAL_DEFAULT,
  LEGAL_MAX_CHARS,
  layoutPoints,
  loadCatalogue,
  printedWords,
  validateEntry,
} from "../src/index.js";
import type { DesignEntry, FillValues, Layer, MarkLayer, TextLayer } from "../src/types.js";
import { fillWordsWith } from "../src/words.js";
import { codes, disk, entryFromDisk, layerOf, readJson } from "./helpers.js";

const DEFAULT = "{agent name}, real estate agent with {brokerage}. License #{number}. Equal Housing Opportunity. Values are estimates.";
const AGENT = { agentName: "Testagent Sample", brokerage: "Sample Ridge Realty", licenseNumber: "12345678-SA00" };
const byId = (id: string): DesignEntry => loadCatalogue().designs.find((d) => d.id === id && d.version === 1)!;
const worst = (n: number) => {
  const s = "Mmm wow ".repeat(Math.ceil(n / 8) + 1).slice(0, n);
  return s.endsWith(" ") ? s.slice(0, -1) + "M" : s;
};

interface FitCase { name: string; entry: string; layer: string; text: string; expect: { fits: boolean; pt: number | null; lines: string[] } }
interface FillCase { name: string; text: string; values: FillValues; out: string; field?: string }

describe("RO-5 / RE-37: the agent's legal words", () => {
  it("(1) the default is RO-5's words, held once in the tokens and exported", () => {
    expect(LEGAL_DEFAULT).toBe(DEFAULT);
    expect(loadCatalogue().tokens.words.legalDefault).toBe(DEFAULT);
  });

  it("(1) a fill with no value drops its part: no brokerage → 'real estate agent.'; no number → that sentence gone; no name → 'Real estate agent' (HA-3774)", () => {
    expect(fillWords(DEFAULT, AGENT, "legal")).toBe(
      "Testagent Sample, real estate agent with Sample Ridge Realty. License #12345678-SA00. Equal Housing Opportunity. Values are estimates.",
    );
    expect(fillWords(DEFAULT, { ...AGENT, brokerage: null }, "legal")).toBe(
      "Testagent Sample, real estate agent. License #12345678-SA00. Equal Housing Opportunity. Values are estimates.",
    );
    expect(fillWords(DEFAULT, { ...AGENT, licenseNumber: "" }, "legal")).toBe(
      "Testagent Sample, real estate agent with Sample Ridge Realty. Equal Housing Opportunity. Values are estimates.",
    );
    expect(fillWords(DEFAULT, {}, "legal")).toBe("Real estate agent. Equal Housing Opportunity. Values are estimates.");
  });

  it("(1) fill.json has the legal default under all 8 subsets of its three fills", () => {
    const all = readJson<{ cases: FillCase[] }>("vectors/fill.json").cases.filter((c) => c.field === "legal" && c.text === DEFAULT);
    // AUDIT 132 (1316l) adds one more on the same line, its values ending "Jr." and "Inc."; the 8 subsets are the rest.
    const cases = all.filter((c) => !c.name.includes("(1316l)"));
    expect([cases.length, all.length - cases.length]).toEqual([8, 1]);
    const seen = new Set(cases.map((c) => Object.keys(c.values).sort().join("+")));
    expect(seen.size).toBe(8);
    for (const c of cases) expect(fillWords(c.text, c.values, "legal"), c.name).toBe(c.out);
  });

  it("(1) the legal fills are the agent's, the note's fills are the home's: neither is a fill in the other", () => {
    expect(codes(checkWords(byId("A"), "legal", "Hi {first name}").problems)).toEqual(["unknown_fill"]);
    expect(codes(checkWords(byId("A"), "note", "Hi {agent name}").problems)).toEqual(["unknown_fill"]);
    expect(fillWords("{agent name} at {street}", { agentName: "X", street: "1 Main St" })).toBe("{agent name} at 1 Main St");
  });

  it("(2) LEGAL_MAX_CHARS is the largest worst-case count that fits every entry's legal slot at >= 6 pt", () => {
    const N = LEGAL_MAX_CHARS;
    expect(N).toBe(loadCatalogue().tokens.words.legalMaxChars);
    expect(Number.isInteger(N) && N > DEFAULT.length).toBe(true);
    const designs = loadCatalogue().designs;
    for (const e of designs) {
      const l = layerOf(e, "legal");
      const at = fitText(l, worst(N));
      expect(at.fits, `${e.id} N`).toBe(true);
      expect(at.pt! >= 6, `${e.id} N pt`).toBe(true);
      expect(worst(N).length).toBe(N);
    }
    expect(designs.some((e) => !fitText(layerOf(e, "legal"), worst(N + 1)).fits)).toBe(true);
  });

  it("(2) fit.json proves N on every entry: N fits, N+1 does not, and so does the default with the largest fills", () => {
    const cases = readJson<{ cases: FitCase[] }>("vectors/fit.json").cases.filter((c) => c.layer === "legal");
    for (const id of ["A", "B", "C", "D"]) {
      const mine = cases.filter((c) => c.entry === id);
      const n = mine.find((c) => c.text.length === LEGAL_MAX_CHARS && c.name.includes("LEGAL_MAX_CHARS "));
      const n1 = mine.find((c) => c.text.length === LEGAL_MAX_CHARS + 1);
      expect(n?.expect.fits, `${id} N`).toBe(true);
      expect(n1?.expect.fits, `${id} N+1`).toBe(false);
      expect(mine.some((c) => c.name.includes("legal default, largest fills") && c.expect.fits), id).toBe(true);
    }
  });

  it("(2) checkWords: N characters pass, N+1 are too long; cleared words are valid", () => {
    expect(checkWords(byId("B"), "legal", worst(LEGAL_MAX_CHARS)).ok).toBe(true);
    const over = checkWords(byId("B"), "legal", worst(LEGAL_MAX_CHARS + 1));
    expect(over.problems.map((p) => [p.code, p.detail])).toEqual([["too_long", `${LEGAL_MAX_CHARS + 1}/${LEGAL_MAX_CHARS}`]]);
    for (const t of ["", "   ", "\u200b"]) expect(checkWords(byId("B"), "legal", t), JSON.stringify(t)).toEqual({ ok: true, text: "", problems: [] });
  });

  it("(4) legal words are never refused for what they say: lender words pass; a line break is a space", () => {
    expect(checkWords(byId("A"), "legal", "Testagent, NMLS 1234, loan officer and agent.").ok).toBe(true);
    expect(checkWords(byId("A"), "legal", "Line one\nline two.")).toMatchObject({ ok: true, text: "Line one line two." });
  });

  it("(4) legal words are refused only for length, fills, braces and what the font can't print", () => {
    expect(codes(checkWords(byId("A"), "legal", "{agent name} {brokrage} 東 {").problems)).toEqual(["unknown_fill", "stray_brace", "cannot_print"]);
  });

  it("(4) printedWords: cleared words print no legal line, and nothing else changes", () => {
    for (const t of ["", "  "]) {
      expect(printedWords(byId("C"), "farm", "legal", t, AGENT)).toEqual({ text: "", pt: null, lines: [], words: "as_sent", why: null, dropped: [] });
    }
  });

  it("(4) printedWords: changed words print exactly as typed, with the agent's fills", () => {
    const p = printedWords(byId("D"), "sphere", "legal", "{agent name}, Sample Ridge Realty. Lic. {number}.", AGENT);
    expect([p.text, p.words, p.why]).toEqual(["Testagent Sample, Sample Ridge Realty. Lic. 12345678-SA00.", "as_sent", null]);
  });

  it("(4) printedWords: a missing licence number drops only that sentence", () => {
    const p = printedWords(byId("A"), "farm", "legal", DEFAULT, { ...AGENT, licenseNumber: undefined });
    expect(p.text).toBe("Testagent Sample, real estate agent with Sample Ridge Realty. Equal Housing Opportunity. Values are estimates.");
    expect(p.words).toBe("as_sent");
  });

  it("(4) printedWords: refused words print the default with the agent's fills (never the name dropped for nothing)", () => {
    const p = printedWords(byId("A"), "farm", "legal", "Testagent 東京 Realty", AGENT);
    expect([p.text, p.words, p.why]).toEqual([fillWords(DEFAULT, AGENT, "legal"), "default_used", "refused"]);
  });

  it("(4) printedWords: words that are only a fill with no value fall back to the default, as the note does", () => {
    const p = printedWords(byId("B"), "farm", "legal", "{brokerage}", { agentName: "Testagent Sample" });
    expect([p.text, p.words, p.why]).toEqual(["Testagent Sample, real estate agent. Equal Housing Opportunity. Values are estimates.", "default_used", "empty"]);
  });

  it("(4) printedWords: if the default with the agent's fills does not fit either, it prints with every fill missing", () => {
    // Unreachable in this catalogue (the default with 64-, 96- and 32-character fills fits; fit.json); an edited slot shows it.
    const e = structuredClone(byId("A"));
    const l = e.back.layers.find((x) => x.type === "text" && x.slot === "legal") as { maxLines: number };
    l.maxLines = 1;
    const withFills = fitText(layerOf(e, "legal"), fillWords(DEFAULT, AGENT, "legal"));
    expect(withFills.fits).toBe(false);
    const p = printedWords(e, "farm", "legal", "Testagent \u6771 Realty", AGENT);
    expect([p.text, p.words, p.why]).toEqual(["Real estate agent. Equal Housing Opportunity. Values are estimates.", "default_used", "refused"]);
  });

  it("final.json carries the legal cases, from the Python reference", () => {
    const fin = readJson<{ cases: Array<{ field: string; name: string; text: string }> }>("vectors/final.json").cases.filter((c) => c.field === "legal");
    expect(fin.length).toBeGreaterThanOrEqual(4 * 5);
    expect(fin.some((c) => c.text === "" && /cleared/.test(c.name))).toBe(true);
  });
});

describe("RO-5 / RE-37 (3): the Equal Housing mark is an on/off, and the layout is valid both ways", () => {
  const mark = (e: DesignEntry) => e.back.layers.find((l) => l.type === "mark");

  it("every entry has one Equal Housing mark on the message side, none on the picture side, beside the legal words", () => {
    for (const e of loadCatalogue().designs) {
      const m = mark(e) as Extract<Layer, { type: "mark" }> | undefined;
      expect(m?.mark, e.id).toBe("equalHousing");
      expect(e.front.layers.some((l) => l.type === "mark"), e.id).toBe(false);
      const legal = layerOf(e, "legal");
      const [a, b] = [(m as MarkLayer).rect, (legal as TextLayer).rect];
      const apart = a.x >= b.x + b.w || b.x >= a.x + a.w || a.y >= b.y + b.h || b.y >= a.y + a.h;
      expect(apart, `${e.id}: the mark never sits on the legal words`).toBe(true);
    }
  });

  it("on (the default) the layout draws the mark; off it does not, and nothing else moves", () => {
    for (const e of loadCatalogue().designs) {
      const on = layoutPoints(e);
      const off = layoutPoints(e, undefined, { equalHousingLogo: false });
      expect(on.back.some((l) => l.type === "mark"), e.id).toBe(true);
      expect(layoutPoints(e, undefined, { equalHousingLogo: true })).toEqual(on);
      expect(off.back.some((l) => l.type === "mark"), e.id).toBe(false);
      expect(off.back).toEqual(on.back.filter((l) => l.type !== "mark"));
      expect(off.front).toEqual(on.front);
    }
  });

  it("the validator checks the layout both ways: with the mark, and with it removed", () => {
    for (const id of ["A", "B", "C", "D"]) {
      const { tokens, fonts } = disk();
      const e = entryFromDisk(id);
      expect(validateEntry(e, tokens, fonts), id).toEqual([]);
      const off = entryFromDisk(id);
      off.back.layers = off.back.layers.filter((l) => l.type !== "mark");
      expect(codes(validateEntry(off, tokens, fonts)), id).toEqual(["schema"]); // the entry must say where the mark goes
    }
  });

  it("a mark on the legal words, on the vendor's address zone, or on the picture side is refused", () => {
    const { tokens, fonts } = disk();
    const e = entryFromDisk("A");
    const m = e.back.layers.find((l) => l.type === "mark")!;
    m.rect = { ...(layerOf(e, "legal") as TextLayer).rect, w: 24, h: 24 };
    expect(codes(validateEntry(e, tokens, fonts))).toContain("mark_on_words");
    const z = entryFromDisk("B");
    z.back.layers.find((l) => l.type === "mark")!.rect = { x: 400, y: 300, w: 24, h: 24 };
    expect(codes(validateEntry(z, tokens, fonts))).toContain("in_no_art_zone");
    const f = entryFromDisk("C");
    f.front.layers.push(f.back.layers.find((l) => l.type === "mark")!);
    expect(validateEntry(f, tokens, fonts).map((p) => p.message).join(" ")).toMatch(/front needs exactly 0 equalHousing mark/);
  });

  it("the mark's ink meets the contrast rule against what is under it", () => {
    const { tokens, fonts } = disk();
    const e = entryFromDisk("D");
    (e.back.layers.find((l) => l.type === "mark") as { colour: string }).colour = "#F4F1EA";
    expect(codes(validateEntry(e, tokens, fonts))).toContain("contrast");
  });
});

// AUDIT 120 P3 HA-3774 (KA 1328): an agent's legal words of only "License #{number}." printed "." with no number. A fill's
// phrases drop longest first, so the whole sentence goes with its fill; by construction a drop never leaves a sentence that
// is only punctuation. AUDIT 120 P4 (KA 1349): no capital any more (nothing typed is re-cased: the default's own casing
// is a phrase's replacement text), and a sentence no drop touched prints byte for byte (tests/12-drop-rule.test.ts).
describe("HA-3774: a sentence drops whole with its fill; no orphan punctuation; the agent's casing stays (AUDIT 120 P4)", () => {
  const SENTENCE = "License #{number}.";
  const NAME_ONLY_DEFAULT = "Jane Smith, real estate agent. Equal Housing Opportunity. Values are estimates.";

  it("the licence words are a phrase of their own in the locked tokens (the sentence's period is the sentence's, not the phrase's)", () => {
    const lic = loadCatalogue().tokens.words.legalFills.find((f) => f.key === "licenseNumber")!;
    expect(lic.phrases).toEqual([{ text: "License #{number}" }]);
  });

  it("'License #{number}.' alone with no number, an unusable one (a glyph the font lacks) or one over its cap: the default with the agent's name, on A-D", () => {
    for (const id of ["A", "B", "C", "D"]) {
      for (const licenseNumber of [undefined, "\u6771\u4eac", "1".repeat(33)]) {
        const p = printedWords(byId(id), "farm", "legal", SENTENCE, { agentName: "Jane Smith", ...(licenseNumber === undefined ? {} : { licenseNumber }) });
        expect([p.text, p.words, p.why], `${id} ${String(licenseNumber)}`).toEqual([NAME_ONLY_DEFAULT, "default_used", "empty"]);
        expect(p.lines.join(" ")).not.toMatch(/^\.|#\./);
      }
      const ok = printedWords(byId(id), "sphere", "legal", SENTENCE, { agentName: "Jane Smith", licenseNumber: "123" });
      expect([ok.text, ok.words, ok.why]).toEqual(["License #123.", "as_sent", null]);
    }
  });

  it("phrases are matched longest first whatever their order in the list (a shorter part never leaves the rest)", () => {
    const words = loadCatalogue().tokens.words;
    const fill = { key: "licenseNumber" as const, token: "{number}", maxChars: 32, phrases: [{ text: "#{number}" }, { text: "License #{number}" }] };
    expect(fillWordsWith("License #{number}. Values are estimates.", {}, words, [fill])).toBe("Values are estimates.");
    expect(fillWordsWith("License #{number}.", { licenseNumber: "7" }, words, [fill])).toBe("License #7.");
  });

  it("a drop never leaves a sentence that is only punctuation: alone, between sentences, after an abbreviation, of brackets", () => {
    expect(fillWords("{agent name}.", {}, "legal")).toBe("");
    expect(fillWords("License #{number}!", {}, "legal")).toBe("");
    expect(fillWords("({agent name}).", {}, "legal")).toBe("");
    expect(fillWords("Hi. {agent name}. Bye.", {}, "legal")).toBe("Hi. Bye.");
    expect(fillWords("Lic. {number}.", {}, "legal")).toBe("Lic.");
  });

  it("what no drop touched stays: a typed period prints, a typed '!' beside a drop stays, cleared words stay empty", () => {
    for (const id of ["A", "B", "C", "D"]) {
      const dot = printedWords(byId(id), "farm", "legal", ".", AGENT);
      expect([dot.text, dot.words, dot.why]).toEqual([".", "as_sent", null]);
      const cleared = printedWords(byId(id), "farm", "legal", "", AGENT);
      expect([cleared.text, cleared.pt, cleared.lines]).toEqual(["", null, []]);
    }
    expect(fillWords("Hi {agent name}. ! Bye.", {}, "legal")).toBe("Hi. ! Bye.");
  });

  it("no letter is re-cased (AUDIT 120 P4): the default's 'Real estate agent' is its phrase's replacement text; the agent's words keep their case", () => {
    expect(fillWords(DEFAULT, { brokerage: "Sample Ridge Realty" }, "legal")).toBe("Real estate agent with Sample Ridge Realty. Equal Housing Opportunity. Values are estimates.");
    expect(fillWords("{agent name} sells homes.", {}, "legal")).toBe("sells homes.");
    expect(fillWords("Hi. {agent name}, an agent.", {}, "legal")).toBe("Hi. an agent.");
    expect(fillWords("call {agent name} today.", {}, "legal")).toBe("call today.");
    expect(fillWords("real estate agent, {brokerage}.", {}, "legal")).toBe("real estate agent.");
    expect(fillWords("hi {first name}, your page.", {})).toBe("hi, your page.");
    expect(fillWords("{first name}, your page is ready.", {})).toBe("your page is ready.");
  });

  it("HA-3772 still reads the words with each subset dropped: NM{first name}LS is refused", () => {
    expect(codes(checkWords(byId("A"), "note", "Call NM{first name}LS today.").problems)).toContain("lender_words");
  });
});

// AUDIT 120 P4 (HOLD @ 8428bfa; KA 1349 rulings): the drop rule, narrowed until the class can't happen.
//   HA-3780: an emptied "()" or a quoted "." printed; HA-3781: removing a whole sentence re-cased or stripped the next one;
//   HA-3782: re-casing µ gave an unprintable Μ, so the whole field fell back.
// Rulings: (1) no re-casing of anything the agent typed (a phrase may carry its replacement text: the default's casing lives
// in data); (2) a drop removes only its own span, plus at most one adjoining space, and never touches another sentence;
// (3) a bracket or quote pair a drop left holding only spaces and punctuation goes with it, in the drop's own sentence; a
// sentence end is recognised after closing quotes or brackets; a typed "()" prints; (4) a generated property test in both
// ports: this file and ref_port.py's `prop` mode run the same generator from the same seed, and their outputs hash the same.
// The property run: SEED 1349, 2,500 generated texts x the 8 subsets of their 3 fills = 20,000 cases.
import { describe, expect, it } from "vitest";
import { fillWords, loadCatalogue, printedWords, sanitize, sha256Hex } from "../src/index.js";
import type { DesignEntry, Fill, FillKey, FillValues, Tokens } from "../src/types.js";

const byId = (id: string): DesignEntry => loadCatalogue().designs.find((d) => d.id === id && d.version === 1)!;
const isP = (ch: string) => /^\p{P}$/u.test(ch);
const IDS = ["A", "B", "C", "D"];

describe("AUDIT 120 P4: the auditor's rows print clean on A-D, and their controls print as typed", () => {
  const rows: Array<[string, "headline" | "note" | "legal", string, FillValues, string]> = [
    ["HA-3780 legal: no '()'", "legal", "Jane Smith (License #{number}). Equal Housing Opportunity.", {}, "Jane Smith. Equal Housing Opportunity."],
    ["HA-3780 headline: no '()'", "headline", "Your home ({zip}) is ready.", {}, "Your home is ready."],
    ["HA-3780 note: no quoted '.'", "note", "Hi. \u201c{first name}.\u201d Call me.", {}, "Hi. Call me."],
    ["HA-3781: the next sentence keeps its casing", "legal", "License #{number}. eXp Realty.", {}, "eXp Realty."],
    ["HA-3781: the typed '!' stays", "legal", "Hi. License #{number}. ! Bye.", {}, "Hi. ! Bye."],
    ["HA-3782: \u00b5 stays \u00b5 and prints", "legal", "{agent name}, \u00b5 test", {}, "\u00b5 test"],
    ["control: the same pair with a number", "legal", "Jane Smith (License #{number}). Equal Housing Opportunity.", { licenseNumber: "123" }, "Jane Smith (License #123). Equal Housing Opportunity."],
    ["control: the same pair with a zip", "headline", "Your home ({zip}) is ready.", { zip: "84121" }, "Your home (84121) is ready."],
    ["control: the same quote with a first name", "note", "Hi. \u201c{first name}.\u201d Call me.", { firstName: "Testfirst" }, "Hi. \u201cTestfirst.\u201d Call me."],
    ["control: the next sentence with a number", "legal", "License #{number}. eXp Realty.", { licenseNumber: "123" }, "License #123. eXp Realty."],
    ["control: a typed '()' with no fill in it prints as typed", "note", "Call me () today, {first name}.", {}, "Call me () today."],
  ];
  for (const [name, field, text, values, want] of rows) {
    it(name, () => {
      for (const id of IDS) {
        for (const kind of ["farm", "sphere"] as const) {
          const p = printedWords(byId(id), kind, field, text, values);
          expect([p.text, p.words, p.why], `${id} ${kind}`).toEqual([want, "as_sent", null]);
        }
      }
    });
  }

  it("an emptied quote that held the sentence's end keeps the end; nested emptied pairs go; a typed '()' with nothing dropped stays", () => {
    expect(fillWords("Hi \u201c{first name}.\u201d Call me.", {})).toBe("Hi. Call me.");
    expect(fillWords("Your home (\u201c{zip}\u201d) is ready.", {})).toBe("Your home is ready.");
    expect(fillWords("Call me () today.", { firstName: "Testfirst" })).toBe("Call me () today.");
    expect(fillWords('Say "{first name}" today.', {})).toBe("Say today.");
    expect(fillWords("It's '{first name}' today, it's {zip}.", {})).toBe("It's today, it's.");
  });

  it("controls: a pair that still holds a word stays; a straight quote before a letter is an apostrophe, never a closing quote", () => {
    expect(fillWords("Your home (at {zip}) is ready.", {})).toBe("Your home (at) is ready.");
    expect(fillWords("Visit '{street}'s page.", {})).toBe("Visit ''s page.");
    expect(fillWords("Visit '{street}' today.", {})).toBe("Visit today.");
  });

  it("a phrase's replacement is the default's own casing, used only where the sentence starts with the phrase", () => {
    expect(fillWords("{agent name}, real estate agent.", {}, "legal")).toBe("Real estate agent.");
    expect(fillWords("Call {agent name}, real estate agent.", {}, "legal")).toBe("Call, real estate agent.");
  });

  it("the locked tokens: phrases are {text} or {text, replace}, none holds . ! ? or starts or ends with a space; the pairs' closers are distinct", () => {
    const w = loadCatalogue().tokens.words;
    for (const f of [...w.fills, ...w.legalFills]) {
      for (const p of f.phrases ?? []) {
        expect(Object.keys(p).sort(), f.key).toEqual(p.replace === undefined ? ["text"] : ["replace", "text"]);
        expect(p.text.includes(f.token) && !/[.!?]/.test(p.text) && p.text.trim() === p.text, p.text).toBe(true);
        if (p.replace !== undefined) expect(/[{}]/.test(p.replace), p.replace).toBe(false);
      }
    }
    const closers = w.dropPairs.map(([, c]) => c);
    expect(new Set(closers).size).toBe(closers.length);
  });
});

// ---- AUDIT 120 P5 (KA 1349's ruling on §7, 1316g): a . ! ? inside a bracket or quote pair that opened in the same
// sentence and closes later does not end the sentence; only a boundary at pair depth 0 does. A pair that never closes (a
// stray "(", an apostrophe) suppresses nothing. The bytes below are the Python reference's (ref_port.py), the same here.
describe("AUDIT 120 P5: a sentence ends only at pair depth 0; an unmatched opener suppresses nothing", () => {
  const NOTE = { firstName: "\u00e9lan", street: "1482 E Sample Ridge Dr", zip: "84121" };
  const rows: Array<[string, string, FillValues, string]> = [
    // a4-1358's exploration, seed 3 (masks 0 and 4 printed '"Lic. "' at f6b926c: the quote's '.' cut the sentence in two)
    ["seed 3, no fills", 'what\'s... [eXp Hi] "Lic. {first name}", "{street}"s... "eXp"!?', {}, 'what\'s... [eXp Hi] "Lic.", ""s... "eXp"!?'],
    ["seed 3, the zip only", 'what\'s... [eXp Hi] "Lic. {first name}", "{street}"s... "eXp"!?', { zip: "84121" }, 'what\'s... [eXp Hi] "Lic.", ""s... "eXp"!?'],
    ["seed 3, all fills (control: as typed)", 'what\'s... [eXp Hi] "Lic. {first name}", "{street}"s... "eXp"!?', NOTE, 'what\'s... [eXp Hi] "Lic. \u00e9lan", "1482 E Sample Ridge Dr"s... "eXp"!?'],
    // seed 2026
    ["seed 2026, no fills", 'what\'s \u00e9lan, [home]s! ?, [O\'Neil \u201c\u201d]!? [], "St. {street}", (\u2014) "?"s? (iPhone) eXp "Realty"...', {}, 'what\'s \u00e9lan, [home]s! ?, [O\'Neil \u201c\u201d]!? [], "St.", (\u2014) "?"s? (iPhone) eXp "Realty"...'],
    ["seed 2026, first name and zip", 'what\'s \u00e9lan, [home]s! ?, [O\'Neil \u201c\u201d]!? [], "St. {street}", (\u2014) "?"s? (iPhone) eXp "Realty"...', { firstName: "\u00e9lan", zip: "84121" }, 'what\'s \u00e9lan, [home]s! ?, [O\'Neil \u201c\u201d]!? [], "St.", (\u2014) "?"s? (iPhone) eXp "Realty"...'],
    ["seed 2026, all fills (control: as typed)", 'what\'s \u00e9lan, [home]s! ?, [O\'Neil \u201c\u201d]!? [], "St. {street}", (\u2014) "?"s? (iPhone) eXp "Realty"...', NOTE, 'what\'s \u00e9lan, [home]s! ?, [O\'Neil \u201c\u201d]!? [], "St. 1482 E Sample Ridge Dr", (\u2014) "?"s? (iPhone) eXp "Realty"...'],
    // the KA's row: the quote's '.' is inside the pair; the name drops with the one space before it; "Lic." is typed and stays
    ["the KA's row, no name", '"Lic. {first name}" today.', {}, '"Lic." today.'],
    ["the KA's row with a name (control: as typed)", '"Lic. {first name}" today.', { firstName: "Testfirst" }, '"Lic. Testfirst" today.'],
    ["a bracket: its '.' is inside the pair", "(Call. {first name}) Bye.", {}, "(Call.) Bye."],
    ["a bracket with a name (control)", "(Call. {first name}) Bye.", { firstName: "Testfirst" }, "(Call. Testfirst) Bye."],
    // unmatched openers suppress nothing: the sentence after them still ends where it ends, and drops whole
    ["a stray '(' never closes: the next sentence still drops whole", "Hi (there. {first name}.", {}, "Hi (there."],
    ["a quote at the start that never closes suppresses nothing", "'Tis done. {first name}.", {}, "'Tis done."],
    ["an apostrophe suppresses nothing", "It's done. {first name}.", {}, "It's done."],
    ["the same with a name (control)", "Hi (there. {first name}.", { firstName: "Testfirst" }, "Hi (there. Testfirst."],
    // depth 0 after the closer: the sentence end after a closing quote still ends it (AUDIT 120 P4's row)
    ["a closing quote after the end still ends the sentence", "Hi \u201c{first name}.\u201d Call me.", {}, "Hi. Call me."],
  ];
  for (const [name, text, values, want] of rows) it(name, () => expect(fillWords(text, values)).toBe(want));

  it("printedWords prints the KA's row the same on A-D (farm and sphere)", () => {
    for (const id of IDS) {
      for (const kind of ["farm", "sphere"] as const) {
        const p = printedWords(byId(id), kind, "note", '"Lic. {first name}" today.', {});
        expect([p.text, p.words, p.why], `${id} ${kind}`).toEqual(['"Lic." today.', "as_sent", null]);
      }
    }
  });
});

// ---- Ruling 4: the generated property test. The generator, its PRNG (mulberry32) and the case order are ref_port.py's.
const SEED = 1349;
const TEXTS = 2500;
/** `python3 -I ref_port.py <repo> prop` (a4-1358; re-pinned a4-1360 for AUDIT 120 P5): the Python port's 20,000 outputs, joined by "\n", hashed. */
const OUTPUTS_SHA256 = "60f8aae7b7840e2ccae5ae935afbe2652e67a73d3e9ebc4de4682f8bbe74d6c7";
/** The same run's coverage, so neither port's run is vacuous (texts that typed an empty pair; cases a pair emptied, etc.). */
const COVERAGE = { cases: 20000, changed: 11096, sentence_removed: 2214, typed_empty_pair: 1544, pair_emptied: 5437 };

const G_WORDS = ["Hi", "hi", "call", "eXp", "Realty", "\u00b5", "\u00e9lan", "\u00df", "iPhone", "home", "page", "Lic.", "St.", "what's", "O'Neil", "x-ray", "today", "agent"];
const G_STRAY = ["!", "?", ".", "...", "\u2014", "&", ";"];
const G_EMPTY = ["()", "\u201c\u201d", "[]"];
const G_TERMS = [".", "!", "?", "...", "!?"];
const G_PAIRS: Array<[string, string]> = [["(", ")"], ["[", "]"], ["\u201c", "\u201d"], ["\u2018", "\u2019"], ["\u00ab", "\u00bb"], ['"', '"'], ["'", "'"]];
const G_GLUE = ["", "", ",", "!", ":"];
const G_START: [FillKey, string, string] = ["agentName", "{agent name}, real estate agent", "Real estate agent"];
const G_LEGAL_PH: Array<[FillKey, string]> = [["brokerage", "with {brokerage}"], ["licenseNumber", "License #{number}"]];
const G_VALUES: Record<"legal" | "note", Partial<Record<FillKey, string>>> = {
  legal: { agentName: "Jane Smith", brokerage: "eXp Realty", licenseNumber: "123" },
  note: { firstName: "\u00e9lan", street: "1482 E Sample Ridge Dr", zip: "84121" },
};

function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return (t ^ (t >>> 14)) >>> 0;
  };
}

type Unit = { u: "t"; s: string } | { u: "k"; key: FillKey; token: string } | { u: "p"; key: FillKey; text: string; replace: string | null };
const T = (s: string): Unit => ({ u: "t", s });
const K = (f: Fill): Unit => ({ u: "k", key: f.key, token: f.token });

function genText(r: () => number, words: Tokens["words"]): { field: "legal" | "note"; sents: Unit[][] } {
  const field = r() % 2 === 0 ? "legal" : "note";
  const legal = field === "legal";
  const fills = legal ? words.legalFills : words.fills;
  const nSent = 1 + (r() % 4);
  const sents: Unit[][] = [];
  for (let si = 0; si < nSent; si++) {
    const last = si === nSent - 1;
    const units: Unit[] = [];
    const nItems = 1 + (r() % 5);
    let wrappedEnd = false;
    for (let ii = 0; ii < nItems; ii++) {
      if (ii > 0) units.push(T(r() % 4 === 0 ? ", " : " "));
      const kind = r() % 10;
      let start = false;
      let it: Unit[];
      if (kind === 0 && legal && ii === 0) {
        it = [{ u: "p", key: G_START[0], text: G_START[1], replace: G_START[2] }];
        start = true;
      } else if (kind === 4 || kind === 5) {
        const f = fills[r() % 3]!;
        const g = G_GLUE[r() % 5]!;
        it = [K(f), ...(g ? [T(g)] : [])];
      } else if (kind === 6) {
        if (legal) {
          const [key, text] = G_LEGAL_PH[r() % 2]!;
          it = [{ u: "p", key, text, replace: null }];
        } else it = [K(fills[r() % 3]!)];
      } else if (kind === 7) it = [T(G_STRAY[r() % 7]!)];
      else if (kind === 8) it = [T(G_EMPTY[r() % 3]!)];
      else it = [T(G_WORDS[r() % G_WORDS.length]!)];
      let w = r() % 7;
      if (start) w = 6;
      if (w === 0) {
        const [o, c] = G_PAIRS[r() % 7]!;
        it = [T(o), ...it, T(c)];
      } else if (w === 1 && ii === nItems - 1) {
        const [o, c] = G_PAIRS[r() % 7]!;
        const term = G_TERMS[r() % 5]!;
        it = [T(o), ...it, T(term + c)];
        wrappedEnd = true;
      } else if (w === 2) {
        // a pair holding a word and the item: never emptied by a drop
        const [o, c] = G_PAIRS[r() % 7]!;
        const wd = G_WORDS[r() % G_WORDS.length]!;
        it = [T(o), T(wd + " "), ...it, T(c)];
      } else if (w === 3) {
        // a letter right after the closing character (a straight quote there is an apostrophe)
        const [o, c] = G_PAIRS[r() % 7]!;
        it = [T(o), ...it, T(c + "s")];
      }
      units.push(...it);
    }
    if (!wrappedEnd && (!last || r() % 3 !== 0)) units.push(T(G_TERMS[r() % 5]!));
    sents.push(units);
  }
  return { field, sents };
}

const typed = (u: Unit) => (u.u === "t" ? u.s : u.u === "k" ? u.token : u.text);
function kept(u: Unit, values: Partial<Record<FillKey, string>>, legalFills: Fill[]): string {
  if (u.u === "t") return u.s;
  if (u.u === "k") return values[u.key] ?? "";
  const v = values[u.key];
  return v !== undefined ? u.text.split(legalFills.find((f) => f.key === u.key)!.token).join(v) : (u.replace ?? "");
}

/** Escapes for inside a [...] class, and for a regex outside one. */
const esc = (s: string) => s.replace(/[\\\]^\-[]/g, "\\$&");
const escRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const CLOSERS = G_PAIRS.map(([, c]) => c);
const OPENS = G_PAIRS.filter(([o, c]) => o !== c).map(([o]) => o);
const SPLIT = new RegExp(`[.!?]+[${CLOSERS.map(esc).join("")}]*(?= |$)`, "gu");
/**
 * AUDIT 120 P5, the checker's own reading of the pairs a sentence end can't be inside (written apart from src/words.ts): for
 * each pair, a character that may close it is matched to the nearest earlier character that may open it and is not matched
 * yet; one that may open and closes nothing is an opening. May close: any closer of a two-character pair, or a straight
 * quote before the end, a space or punctuation. May open: any opener of a two-character pair, or a straight quote at the
 * start, after a space or after a two-character pair's opener. A straight quote that may do both and is followed by
 * something other than a space opens.
 */
function pairSpans(s: string): Array<[number, number]> {
  const spans: Array<[number, number]> = [];
  for (const [o, c] of G_PAIRS) {
    const opens: number[] = [];
    const used = new Set<number>();
    for (let i = 0; i < s.length; i++) {
      let mayClose = s[i] === c && (o !== c || i + 1 === s.length || s[i + 1] === " " || isP(s[i + 1]!));
      const mayOpen = s[i] === o && (o !== c || i === 0 || s[i - 1] === " " || OPENS.includes(s[i - 1]!));
      // a straight quote that may do both, with something other than a space after it, leans on what follows: it opens
      if (o === c && mayOpen && mayClose && i + 1 < s.length && s[i + 1] !== " ") mayClose = false;
      if (mayClose) {
        let k = opens.length - 1;
        while (k >= 0 && used.has(opens[k]!)) k -= 1;
        const at = k >= 0 ? opens[k] : undefined;
        if (at !== undefined) {
          used.add(at);
          spans.push([at, i]);
          continue;
        }
      }
      if (mayOpen) opens.push(i);
    }
  }
  return spans;
}
function propSplit(s: string): string[] {
  const segs: string[] = [];
  const spans = pairSpans(s);
  let last = 0;
  for (const m of s.matchAll(SPLIT)) {
    const end = m.index + m[0].length;
    if (spans.some(([a, b]) => a < end && end <= b)) continue; // inside a matched pair: not a sentence end
    segs.push(s.slice(last, end));
    last = end;
  }
  if (last < s.length) segs.push(s.slice(last));
  return segs;
}
const onlyP = (s: string) => [...s].every((ch) => ch === " " || isP(ch));
function emptyPairs(s: string): number {
  let n = 0;
  for (const [o, c] of G_PAIRS) {
    if (o !== c) {
      for (const m of s.matchAll(new RegExp(`${escRe(o)}([^${esc(o + c)}]*)${escRe(c)}`, "gu"))) if (onlyP(m[1]!)) n += 1;
    } else {
      const cs = [...s];
      const at = cs.flatMap((ch, i) => (ch === o ? [i] : []));
      for (let k = 0; k + 1 < at.length; k++) {
        const a = at[k]!;
        const b = at[k + 1]!;
        if ((a === 0 || cs[a - 1] === " " || OPENS.includes(cs[a - 1]!)) && (b === cs.length - 1 || cs[b + 1] === " " || isP(cs[b + 1]!)) && onlyP(cs.slice(a + 1, b).join(""))) n += 1;
      }
    }
  }
  return n;
}
function isSubseq(a: string, b: string): boolean {
  const bs = [...b];
  let j = 0;
  for (const ch of a) {
    while (j < bs.length && bs[j] !== ch) j += 1;
    if (j === bs.length) return false;
    j += 1;
  }
  return true;
}
const solid = (s: string) => [...s].filter((ch) => ch !== " " && !isP(ch)).join("");

describe("AUDIT 120 P4 ruling 4: generated property test (seed 1349, 2,500 texts x 8 subsets = 20,000 cases), same as ref_port.py prop", () => {
  it("the generator's phrases and pairs are the locked tokens'", () => {
    const w = loadCatalogue().tokens.words;
    const ph = (k: FillKey) => w.legalFills.find((f) => f.key === k)!.phrases ?? [];
    expect(ph("agentName")).toContainEqual({ text: G_START[1], replace: G_START[2] });
    for (const [k, text] of G_LEGAL_PH) expect(ph(k)).toContainEqual({ text });
    expect(w.dropPairs).toEqual(G_PAIRS);
  });

  it("(a) all fills present = plain substitution; (b) outside the dropped spans nothing changes or moves; (c) no sentence a drop touched is only punctuation; (d) no empty pair that was not typed empty; (e) each sentence is filled on its own; and both ports print the same bytes", () => {
    const words = loadCatalogue().tokens.words;
    const r = mulberry32(SEED);
    const outs: string[] = [];
    const fails: string[] = [];
    const byProp: Record<string, number> = {};
    const cov = { cases: 0, changed: 0, sentence_removed: 0, typed_empty_pair: 0, pair_emptied: 0 };
    for (let n = 0; n < TEXTS; n++) {
      const { field, sents } = genText(r, words);
      const text = sents.map((s) => s.map(typed).join("")).join(" ");
      expect(sanitize(text), "the generator writes clean text").toBe(text);
      const fills = field === "legal" ? words.legalFills : words.fills;
      const V = G_VALUES[field];
      const inSegs = propSplit(text);
      if (emptyPairs(text) > 0) cov.typed_empty_pair += 1;
      for (let mask = 0; mask < 8; mask++) {
        const values: Partial<Record<FillKey, string>> = {};
        fills.forEach((f, i) => {
          if ((mask >> i) & 1) values[f.key] = V[f.key]!;
        });
        const missing = fills.filter((f) => values[f.key] === undefined).map((f) => f.token);
        const out = fillWords(text, values, field);
        outs.push(out);
        cov.cases += 1;
        const want = sents.map((s) => s.map((u) => kept(u, values, words.legalFills)).join("")).join(" ");
        const bad: string[] = [];
        if (mask === 7 && out !== want) bad.push("a");
        if (solid(out) !== solid(want)) bad.push("b-solid");
        if (!isSubseq(out, want)) bad.push("b-order");
        if (out.includes("  ") || out !== out.trim()) bad.push("b-space");
        let cur = 0;
        for (const seg of inSegs) {
          if (missing.some((t) => seg.includes(t))) continue;
          let u = seg;
          for (const f of fills) if (values[f.key] !== undefined) u = u.split(f.token).join(values[f.key]!);
          if (cur === 0 && u.startsWith(" ") && out.startsWith(u.slice(1))) {
            cur = u.length - 1;
            continue;
          }
          const p = out.indexOf(u, cur);
          if (p < 0) {
            bad.push("b-untouched");
            break;
          }
          cur = p + u.length;
        }
        // (c), sentence by sentence (AUDIT 120 P5): each sentence of the typed text, cut the checker's own way (propSplit) and
        // filled on its own, is not only punctuation where a drop touched it (removed whole is ""); and (e) the words print as
        // those sentences' outputs joined by one space: a drop never reaches another sentence, and the checker's cut and the
        // rule's agree. (Re-cutting the output instead would read a new end where a drop left a "." against a closing quote.)
        const per: string[] = [];
        for (const seg of inSegs) {
          const o = fillWords(seg, values, field);
          if (o !== "" && onlyP(o) && missing.some((t) => seg.includes(t))) bad.push("c");
          if (o !== "") per.push(o);
        }
        if (per.join(" ") !== out) bad.push("e");
        if (emptyPairs(out) > emptyPairs(text)) bad.push("d");
        if (out !== want) cov.changed += 1;
        if (out !== "" && propSplit(out).length < inSegs.length) cov.sentence_removed += 1;
        if (mask < 7 && emptyPairs(want) > emptyPairs(out)) cov.pair_emptied += 1;
        if (bad.length > 0) {
          for (const x of new Set(bad.map((b) => b.split("-")[0]!))) byProp[x] = (byProp[x] ?? 0) + 1;
          if (fails.length < 12) fails.push(`${bad.join(",")} ${field} ${mask} ${JSON.stringify(text)} -> ${JSON.stringify(out)}`);
        }
      }
    }
    expect({ byProp, fails }).toEqual({ byProp: {}, fails: [] });
    expect(cov).toEqual(COVERAGE);
    expect(sha256Hex(outs.join("\n"))).toBe(OUTPUTS_SHA256);
  });
});

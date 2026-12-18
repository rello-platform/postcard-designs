// The agent's words (RE-36 §4.3). One rule for the counter on screen, the save in Rello and the render in Report-Engine,
// pinned by vectors/fill.json and vectors/sanitize.json. Every character class comes from tokens.words, so a port reads
// the same ranges instead of re-typing them.

import { fitTextWith, unitsOf } from "./fit.js";
import type { DesignEntry, FillKey, FillValues, Fonts, TextLayer, Tokens } from "./types.js";

type Ranges = Array<[number, number]>;
const inRanges = (cp: number, ranges: Ranges) => ranges.some(([lo, hi]) => cp >= lo && cp <= hi);

/** Unicode code points after NFC (an emoji is 1; "e" + a combining accent is 1). */
export function countChars(text: string): number {
  return [...text.normalize("NFC")].length;
}

/**
 * Every whitespace code point becomes a space; then the removed code points (controls, zero-width, bidi, BOM, soft hyphen)
 * go; then runs of spaces collapse to one and the ends are trimmed; then NFC (last, so removing an invisible character
 * between a letter and its accent still composes them). `<`, `>` and `&` are kept as text.
 */
export function sanitizeWith(text: string, words: Tokens["words"]): string {
  let out = "";
  for (const ch of text) {
    const cp = ch.codePointAt(0)!;
    if (inRanges(cp, words.whitespace)) out += " ";
    else if (!inRanges(cp, words.removed)) out += ch;
  }
  return out.replace(/ {2,}/g, " ").replace(/^ +| +$/g, "").normalize("NFC");
}

/**
 * The lender words' case-fold, as data (H-2664): each [lo, hi, to] in tokens.words.lenderFold maps a code point c in lo..hi
 * to to + (c - lo); every other code point is kept. One table, so the TypeScript and Python ports fold exactly the same
 * characters (vectors/sanitize.json "lenderFold" and the lender checkWords cases pin it).
 */
export function lenderFoldWith(text: string, fold: Tokens["words"]["lenderFold"]): string {
  let out = "";
  for (const ch of text) {
    const cp = ch.codePointAt(0)!;
    const r = fold.find(([lo, hi]) => cp >= lo && cp <= hi);
    out += r ? String.fromCodePoint(r[2] + (cp - r[0])) : ch;
  }
  return out;
}

export interface WordProblem {
  code: "empty" | "line_break" | "too_long" | "unknown_fill" | "stray_brace" | "cannot_print" | "lender_words";
  /** The count ("61/60"), the token, the character, or the phrase. */
  detail: string;
  /** Words to show the agent. */
  message: string;
}

export interface WordCheck {
  ok: boolean;
  /** The sanitised words: what Rello saves and Report-Engine draws (before fills). */
  text: string;
  problems: WordProblem[];
}

const FIELD_NAME = { headline: "a headline", note: "a note" } as const;

export function checkWordsWith(
  entry: DesignEntry,
  field: "headline" | "note",
  text: string,
  tokens: Tokens,
  fonts: Fonts,
): WordCheck {
  const layer = [...entry.front.layers, ...entry.back.layers].find(
    (l): l is TextLayer => l.type === "text" && l.slot === field,
  );
  if (!layer || layer.maxChars === undefined) throw new Error(`${entry.id}@${entry.version} has no ${field} slot`);
  const clean = sanitizeWith(typeof text === "string" ? text : "", tokens.words);
  if (clean === "") {
    return { ok: false, text: clean, problems: [{ code: "empty", detail: "", message: `Write ${FIELD_NAME[field]}, or use the suggested words.` }] };
  }
  const problems: WordProblem[] = [];

  // A headline is one line as typed (KA 14:45Z, §4.3): a typed line break is refused there. In a note it is a space.
  if (field === "headline" && [...(typeof text === "string" ? text : "")].some((ch) => inRanges(ch.codePointAt(0)!, tokens.words.lineBreaks))) {
    problems.push({ code: "line_break", detail: "", message: "A headline is one line: please remove the line break." });
  }

  const n = countChars(clean);
  if (n > layer.maxChars) {
    problems.push({ code: "too_long", detail: `${n}/${layer.maxChars}`, message: `That's ${n} characters; ${FIELD_NAME[field]} can have ${layer.maxChars}.` });
  }

  const fills = tokens.words.fills.map((f) => f.token);
  const seenTokens = new Set<string>();
  for (const m of clean.matchAll(/\{[^{}]*\}/g)) {
    const tok = m[0];
    if (fills.includes(tok) || seenTokens.has(tok)) continue;
    seenTokens.add(tok);
    problems.push({ code: "unknown_fill", detail: tok, message: `${tok} isn't a fill: use ${fills.join(", ").replace(/, ([^,]*)$/, " or $1")}.` });
  }

  // A { or } that is not part of a whole {…} is refused (KA 14:45Z, 4d): "{foo{zip}}", "{zip", "zip}", "{{zip}}".
  const seenBraces = new Set<string>();
  for (const ch of clean.replace(/\{[^{}]*\}/g, "")) {
    if ((ch !== "{" && ch !== "}") || seenBraces.has(ch)) continue;
    seenBraces.add(ch);
    problems.push({ code: "stray_brace", detail: ch, message: `A ${ch} can only be part of a fill: ${fills.join(", ").replace(/, ([^,]*)$/, " or $1")}.` });
  }

  const advances = fonts.fonts[layer.font].advances;
  const seenChars = new Set<string>();
  for (const ch of clean) {
    if (advances[String(ch.codePointAt(0))] !== undefined || seenChars.has(ch)) continue;
    seenChars.add(ch);
    problems.push({ code: "cannot_print", detail: ch, message: `The ${ch} can't be printed; please remove it.` });
  }

  const folded = lenderFoldWith(clean, tokens.words.lenderFold);
  for (const phrase of tokens.words.lenderPhrases) {
    if (folded.includes(phrase)) {
      problems.push({ code: "lender_words", detail: phrase, message: `A card from an agent can't use lender words like "${phrase}".` });
    }
  }

  return { ok: problems.length === 0, text: clean, problems };
}

/**
 * The fills, with the mockup's drop-out rule (vectors/fill.json says it in full). A value that is missing, empty after
 * sanitising, longer than its cap or off its pattern is no value, and its token drops out with its joining space and a
 * comma that only served it. Present tokens are replaced in one pass, so a value is never read again for fills. The card
 * is never held for a missing value.
 */
type Fill = Tokens["words"]["fills"][number];

/** A fill's value for one home, sanitised; null when it is no value (missing, empty, over its cap, off its pattern). */
function fillValue(values: FillValues | null | undefined, f: Fill, words: Tokens["words"]): string | null {
  const raw = values !== null && typeof values === "object" ? values[f.key] : undefined;
  const v = typeof raw === "string" ? sanitizeWith(raw, words) : "";
  return v !== "" && countChars(v) <= f.maxChars && (f.pattern === undefined || new RegExp(f.pattern).test(v)) ? v : null;
}

export function fillWordsWith(text: string, values: FillValues, words: Tokens["words"]): string {
  let out = sanitizeWith(typeof text === "string" ? text : "", words);
  const present = new Map<string, string>();
  for (const f of words.fills) {
    const v = fillValue(values, f, words);
    if (v !== null) {
      present.set(f.token, v);
      continue;
    }
    const k = f.token;
    out = out.split(", " + k).join("").split(" " + k).join("").split(k + " ").join("").split(k).join("");
  }
  if (present.size > 0) {
    const alternatives = [...present.keys()].map((k) => k.replace(/[{}]/g, "\\$&")).join("|");
    out = out.replace(new RegExp(alternatives, "g"), (k) => present.get(k)!);
  }
  return out
    .replace(/ +([,.!?;:])/g, "$1")
    .replace(/, *,/g, ",")
    .replace(/ {2,}/g, " ")
    .replace(/^ +| +$/g, "")
    .replace(/^[,;:]+ */, "");
}

export interface PrintedWords {
  /** The words printed in the slot. */
  text: string;
  pt: number;
  lines: string[];
  /** Report-Engine's render fact: the agent's words (with fills), or the entry's default. */
  words: "as_sent" | "default_used";
  /** Why the default was used: the words were refused by checkWords, were empty after the fills, or fit at no size. */
  why: null | "refused" | "empty" | "does_not_fit";
  /** Fills in the words whose value could not print in this slot, dropped as if missing (rule 2), in tokens order. */
  dropped: Array<{ key: FillKey; reason: "cannot_print" | "too_wide" }>;
}

/**
 * The final-fallback rule (HA-3758, KA 1300; vectors/final.json states it in full): what a slot prints for one home.
 *   1. The words are checked (checkWords). Refused words print the default (rule 3).
 *   2. Each fill whose token is in the words and whose value is a value (fillWords' own rule) is tested in the slot's font:
 *      a value with a code point the font lacks ("cannot_print"), or with a word wider than the slot at minPt
 *      ("too_wide"), is dropped as if missing, and the fill rule re-reads the sentence without it.
 *   3. Words empty after the fills (a field that is only a token, rule 4), or that fit at no size, print the entry's
 *      default for the mailing's kind with every fill missing. The validator proves that is not empty and fits.
 * Nothing here holds a card: there is always something to print.
 */
export function printedWordsWith(
  entry: DesignEntry,
  kind: "farm" | "sphere",
  field: "headline" | "note",
  text: string,
  values: FillValues,
  tokens: Tokens,
  fonts: Fonts,
): PrintedWords {
  if (kind !== "farm" && kind !== "sphere") throw new Error(`printedWords: kind must be farm or sphere, not ${JSON.stringify(kind)}`);
  const layer = [...entry.front.layers, ...entry.back.layers].find((l): l is TextLayer => l.type === "text" && l.slot === field);
  if (!layer) throw new Error(`${entry.id}@${entry.version} has no ${String(field)} slot`);
  const face = fonts.fonts[layer.font];
  const dropped: PrintedWords["dropped"] = [];

  const fallback = (why: "refused" | "empty" | "does_not_fit"): PrintedWords => {
    const t = fillWordsWith(entry.defaults[kind][field], {}, tokens.words);
    const f = fitTextWith(layer, t, fonts);
    // loadCatalogue's validator makes this impossible for a catalogue entry; an entry edited by a caller can reach it.
    if (t === "" || !f.fits) throw new Error(`${entry.id}@${entry.version} defaults.${kind}.${field} is empty or does not fit with every fill missing: not a valid catalogue entry`);
    return { text: t, pt: f.pt!, lines: f.lines, words: "default_used", why, dropped };
  };

  const check = checkWordsWith(entry, field, text, tokens, fonts);
  if (!check.ok) return fallback("refused");

  const usable: FillValues = {};
  for (const f of tokens.words.fills) {
    if (!check.text.includes(f.token)) continue;
    const v = fillValue(values, f, tokens.words);
    if (v === null) continue;
    if (unitsOf(face.advances, v) === null) dropped.push({ key: f.key, reason: "cannot_print" });
    else if (v.split(" ").some((w) => unitsOf(face.advances, w)! * layer.minPt > layer.rect.w * face.unitsPerEm)) dropped.push({ key: f.key, reason: "too_wide" });
    else usable[f.key] = v;
  }

  const filled = fillWordsWith(check.text, usable, tokens.words);
  if (filled === "") return fallback("empty");
  const fit = fitTextWith(layer, filled, fonts);
  if (!fit.fits) return fallback("does_not_fit");
  return { text: filled, pt: fit.pt!, lines: fit.lines, words: "as_sent", why: null, dropped };
}

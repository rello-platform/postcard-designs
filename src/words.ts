// The agent's words (RE-36 §4.3). One rule for the counter on screen, the save in Rello and the render in Report-Engine,
// pinned by vectors/fill.json and vectors/sanitize.json. Every character class comes from tokens.words, so a port reads
// the same ranges instead of re-typing them.

import { fitTextWith, unitsOf } from "./fit.js";
import type { DesignEntry, Fill, FillKey, FillValues, Fonts, TextLayer, Tokens } from "./types.js";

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

/** The agent's fields: the picture side's headline, the message side's note, and the message side's legal words (RO-5). */
export type WordField = "headline" | "note" | "legal";

const FIELD_NAME = { headline: "a headline", note: "a note", legal: "the legal words" } as const;

/** The fills a field may use: the agent's in the legal words, the home's in the headline and the note. */
export function fillsFor(field: WordField, words: Tokens["words"]): Fill[] {
  return field === "legal" ? words.legalFills : words.fills;
}

function slotOf(entry: DesignEntry, field: WordField): TextLayer {
  if (field !== "headline" && field !== "note" && field !== "legal") throw new Error(`field must be headline, note or legal, not ${JSON.stringify(field)}`);
  const layer = [...entry.front.layers, ...entry.back.layers].find((l): l is TextLayer => l.type === "text" && l.slot === field);
  if (!layer || (field !== "legal" && layer.maxChars === undefined)) throw new Error(`${entry.id}@${entry.version} has no ${field} slot`);
  return layer;
}

/**
 * Checks an agent's words for a slot. The legal words (RO-5, RE-37) are checked as the note is, except: cleared words are
 * valid (they print no legal line); the limit is tokens.words.legalMaxChars; the fills are the agent's; and words are never
 * refused for what they say (no lender-words check).
 */
export function checkWordsWith(
  entry: DesignEntry,
  field: WordField,
  text: string,
  tokens: Tokens,
  fonts: Fonts,
): WordCheck {
  const layer = slotOf(entry, field);
  const legal = field === "legal";
  const maxChars = legal ? tokens.words.legalMaxChars : layer.maxChars!;
  const clean = sanitizeWith(typeof text === "string" ? text : "", tokens.words);
  if (clean === "") {
    if (legal) return { ok: true, text: clean, problems: [] };
    return { ok: false, text: clean, problems: [{ code: "empty", detail: "", message: `Write ${FIELD_NAME[field]}, or use the suggested words.` }] };
  }
  const problems: WordProblem[] = [];

  // A headline is one line as typed (KA 14:45Z, §4.3): a typed line break is refused there. In a note it is a space.
  if (field === "headline" && [...(typeof text === "string" ? text : "")].some((ch) => inRanges(ch.codePointAt(0)!, tokens.words.lineBreaks))) {
    problems.push({ code: "line_break", detail: "", message: "A headline is one line: please remove the line break." });
  }

  const n = countChars(clean);
  if (n > maxChars) {
    problems.push({ code: "too_long", detail: `${n}/${maxChars}`, message: `That's ${n} characters; ${FIELD_NAME[field]} can have ${maxChars}.` });
  }

  const fillList = fillsFor(field, tokens.words);
  const fills = fillList.map((f) => f.token);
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

  // Lender words (not in the legal words: RO-5). HA-3772: the words are read as typed and as the fill rule would print them
  // with every subset of their fills missing, so words that become a lender phrase when a fill drops out are refused now.
  if (!legal) {
    const present = fillList.filter((f) => clean.includes(f.token));
    const variants = [clean];
    for (let mask = 1; mask < 1 << present.length; mask++) {
      variants.push(applyFills(clean, present.filter((_, i) => mask & (1 << i)), new Map(), tokens.words.dropPairs));
    }
    const folded = variants.map((v) => lenderFoldWith(v, tokens.words.lenderFold));
    for (const phrase of tokens.words.lenderPhrases) {
      if (folded.some((f) => f.includes(phrase))) {
        problems.push({ code: "lender_words", detail: phrase, message: `A card from an agent can't use lender words like "${phrase}".` });
      }
    }
  }

  return { ok: problems.length === 0, text: clean, problems };
}

/** Whether the words, folded by tokens.words.lenderFold, hold a lender phrase. */
function hasLenderWords(text: string, words: Tokens["words"]): boolean {
  const folded = lenderFoldWith(text, words.lenderFold);
  return words.lenderPhrases.some((p) => folded.includes(p));
}

/**
 * The fills, with the mockup's drop-out rule (vectors/fill.json says it in full). A value that is missing, empty after
 * sanitising, longer than its cap or off its pattern is no value, and its token drops out with its joining space and a
 * comma that only served it. Present tokens are replaced in one pass, so a value is never read again for fills. The card
 * is never held for a missing value.
 */
/** A fill's value for one home, sanitised; null when it is no value (missing, empty, over its cap, off its pattern). */
function fillValue(values: FillValues | null | undefined, f: Fill, words: Tokens["words"]): string | null {
  const raw = values !== null && typeof values === "object" ? values[f.key] : undefined;
  const v = typeof raw === "string" ? sanitizeWith(raw, words) : "";
  return v !== "" && countChars(v) <= f.maxChars && (f.pattern === undefined || new RegExp(f.pattern).test(v)) ? v : null;
}

export function fillWordsWith(text: string, values: FillValues, words: Tokens["words"], fills: Fill[] = words.fills): string {
  const clean = sanitizeWith(typeof text === "string" ? text : "", words);
  const missing: Fill[] = [];
  const present = new Map<string, string>();
  for (const f of fills) {
    const v = fillValue(values, f, words);
    if (v !== null) present.set(f.token, v);
    else missing.push(f);
  }
  return applyFills(clean, missing, present, words.dropPairs);
}

/** A drop's place while the fill rule runs: sanitising removes U+0000, so typed words never hold one. */
const DROP = "\u0000";
/** A sentence's own closing run of . ! ? while the drop tidy runs: sanitising removes U+0001 too. */
const END = "\u0001";
const TERMINATORS = ".!?";
const JOINERS = ",;:";
const isPunctuation = (ch: string) => /^\p{P}$/u.test(ch);

/**
 * AUDIT 120 P5 (KA 1349's ruling on §7): the bracket and quote pairs of tokens.words.dropPairs that the open/close rules
 * match in the sanitised words (one paragraph: sanitising makes every whitespace a space), as [open, close] code-point
 * indexes. Each pair keeps its own stack. A closing character closes the latest open one of its pair; a straight quote
 * (both characters the same, also an apostrophe) closes only before the end, a space or punctuation, and opens only at the
 * start, after a space or after an opening character; one that may do both and has a character other than a space after
 * it leans on what follows, so it opens ('()!' is a quote around "()!", never the close of an earlier stray quote). A
 * character that closes nothing and may open, opens. An opening character that never closes (a typed stray "(", an
 * apostrophe) is in no pair.
 */
function matchedPairs(cps: string[], pairs: Array<[string, string]>): Array<[number, number]> {
  const openers = new Set(pairs.filter(([o, c]) => o !== c).map(([o]) => o));
  const stacks = pairs.map(() => [] as number[]);
  const out: Array<[number, number]> = [];
  for (let i = 0; i < cps.length; i++) {
    const ch = cps[i]!;
    const prev = cps[i - 1];
    const next = cps[i + 1];
    const p = pairs.findIndex(([, c]) => c === ch);
    const q = pairs.findIndex(([o]) => o === ch);
    const mayOpen = q >= 0 && (pairs[q]![0] !== pairs[q]![1] || prev === undefined || prev === " " || openers.has(prev));
    let mayClose = p >= 0 && (pairs[p]![0] !== pairs[p]![1] || next === undefined || next === " " || isPunctuation(next));
    if (mayOpen && mayClose && p === q && next !== undefined && next !== " ") mayClose = false; // leans on what follows: opens
    if (mayClose && stacks[p]!.length > 0) {
      out.push([stacks[p]!.pop()!, i]);
      continue;
    }
    if (mayOpen) stacks[q]!.push(i);
  }
  return out;
}

/**
 * AUDIT 120 P4-P5 (KA 1349): the sentences of the sanitised words, cut before anything drops. A sentence ends after a run of
 * . ! ? and any closing characters of tokens.words.dropPairs right after it, where a space or the end follows, and only at
 * pair depth 0: a . ! ? inside a pair that `matchedPairs` matches (opened before the end and closed at or after it) does
 * not end a sentence; a pair that never closes suppresses nothing. The space before a sentence is its separator. Code
 * points, as the Python reference reads them.
 */
function sentencesOf(s: string, pairs: Array<[string, string]>): Array<{ sep: string; body: string }> {
  const closers = new Set(pairs.map(([, c]) => c));
  const cps = [...s];
  const n = cps.length;
  const spans = matchedPairs(cps, pairs);
  const parts: string[] = [];
  let start = 0;
  let i = 0;
  while (i < n) {
    if (!TERMINATORS.includes(cps[i]!)) {
      i += 1;
      continue;
    }
    let j = i;
    while (j < n && TERMINATORS.includes(cps[j]!)) j += 1;
    let k = j;
    while (k < n && closers.has(cps[k]!)) k += 1;
    if ((k === n || cps[k] === " ") && !spans.some(([o, c]) => o < k && k <= c)) {
      parts.push(cps.slice(start, k).join(""));
      start = k;
      i = k;
    } else i = j;
  }
  if (start < n) parts.push(cps.slice(start).join(""));
  return parts.map((p) => (p.startsWith(" ") ? { sep: " ", body: p.slice(1) } : { sep: "", body: p }));
}

/** A drop of text t: every ", "+t, then " "+t, then t+" ", then t becomes a drop mark (the token's own rule, the mockup's). */
const dropText = (s: string, t: string) => s.split(", " + t).join(DROP).split(" " + t).join(DROP).split(t + " ").join(DROP).split(t).join(DROP);

/**
 * One sentence's drops (KA 1349 rulings 1-3), or null when the sentence is removed whole. Nothing is re-cased; nothing
 * outside the sentence is read or changed; a sentence with no drop is only filled.
 */
function dropInSentence(body: string, missing: Fill[], present: Map<string, string>, pairs: Array<[string, string]>): string | null {
  const closers = new Set(pairs.map(([, c]) => c));
  const openers = new Set(pairs.filter(([o, c]) => o !== c).map(([o]) => o));
  const b = [...body];
  let k = b.length;
  while (k > 0 && closers.has(b[k - 1]!)) k -= 1;
  let t = k;
  while (t > 0 && TERMINATORS.includes(b[t - 1]!)) t -= 1;
  const end = b.slice(t, k).join("");
  let s = end === "" ? body : b.slice(0, t).join("") + END + b.slice(k).join("");
  for (const f of missing) {
    // Phrases longest first (code points; equal lengths in list order), so a whole phrase goes before a part.
    const phrases = [...(f.phrases ?? [])].sort((x, y) => [...y.text].length - [...x.text].length);
    for (const p of phrases) {
      if (p.replace !== undefined) {
        // Ruling 1: the default's own casing lives in data, and applies only where the sentence starts with the phrase.
        if (s.startsWith(p.text)) s = DROP + p.replace + s.slice(p.text.length);
      } else s = dropText(s, p.text);
    }
    s = dropText(s, f.token);
  }
  const fill = (x: string) => {
    if (present.size === 0) return x;
    const alternatives = [...present.keys()].map((key) => key.replace(/[{}]/g, "\\$&")).join("|");
    return x.replace(new RegExp(alternatives, "g"), (key) => present.get(key)!);
  };
  if (!s.includes(DROP)) return fill(s).split(END).join(end);

  // Ruling 3: a pair a drop left holding only drop marks, the end mark, spaces and punctuation goes, with what it holds.
  const cps = [...s];
  for (let changed = true; changed; ) {
    changed = false;
    for (let j = 0; j < cps.length && !changed; j++) {
      const pair = pairs.find(([, c]) => c === cps[j]);
      if (!pair) continue;
      const [o, c] = pair;
      // A straight quote (both characters the same, also an apostrophe) closes only before the end, a space, a drop or
      // punctuation, and opens only at the start, after a space, a drop or an opening character.
      const next = cps[j + 1];
      if (o === c && !(next === undefined || next === " " || next === END || next === DROP || isPunctuation(next))) continue;
      let depth = 0;
      let drop = false;
      let holdsEnd = false;
      let i = j - 1;
      for (; i >= 0; i--) {
        const ch = cps[i]!;
        if (ch === o && depth === 0) {
          if (o === c && !(i === 0 || cps[i - 1] === " " || cps[i - 1] === DROP || openers.has(cps[i - 1]!))) i = -1;
          break;
        }
        if (ch === o) depth -= 1;
        else if (ch === c) depth += 1;
        else if (ch === DROP) drop = true;
        else if (ch === END) holdsEnd = true;
        else if (!(ch === " " || isPunctuation(ch))) {
          i = -1;
          break;
        }
      }
      if (i >= 0 && drop) {
        cps.splice(i, j - i + 1, ...(holdsEnd ? [DROP, END] : [DROP]));
        changed = true;
      }
    }
  }
  // HA-3774: a sentence a drop left only punctuation is removed whole, with its separator.
  if (cps.every((ch) => ch === DROP || ch === END || ch === " " || isPunctuation(ch))) return null;

  // Ruling 2: each run of drop marks takes at most one adjoining space (and a , ; : it left at a start), nothing else.
  const endsSentence = (out: string[]) => {
    let i = out.length - 1;
    while (i >= 0 && closers.has(out[i]!)) i -= 1;
    return i >= 0 && TERMINATORS.includes(out[i]!);
  };
  const out: string[] = [];
  for (let i = 0; i < cps.length; ) {
    if (cps[i] !== DROP) {
      out.push(cps[i]!);
      i += 1;
      continue;
    }
    let j = i;
    while (j < cps.length && cps[j] === DROP) j += 1;
    const L = out.length > 0 ? out[out.length - 1] : undefined;
    const R = j < cps.length ? cps[j] : undefined;
    const atStart = L === undefined || openers.has(L);
    if (atStart && R !== undefined && JOINERS.includes(R)) {
      while (j < cps.length && JOINERS.includes(cps[j]!)) j += 1;
      if (cps[j] === " ") j += 1;
    } else if (atStart && R === " ") j += 1;
    else if (R === " " && endsSentence(out)) j += 1;
    else if (L === " " && (R === undefined || R === " " || R === END || ",;:.!?".includes(R) || closers.has(R))) out.pop();
    i = j;
  }
  return fill(out.join("")).split(END).join(end);
}

/**
 * The fill rule on sanitised words (vectors/fill.json states it in full). Each sentence is read on its own: each fill in
 * `missing`, in order, drops out (its phrases longest first, then its token with a comma or space that joined it); a pair
 * the drop emptied goes; a sentence the drop left only punctuation goes; each drop takes at most one adjoining space; each
 * token in `present` is replaced by its value in one pass; any other token stays as typed. No letter is re-cased, and a
 * sentence no drop touched prints byte for byte (AUDIT 120 P4, KA 1349).
 */
function applyFills(clean: string, missing: Fill[], present: Map<string, string>, pairs: Array<[string, string]>): string {
  const kept: Array<{ sep: string; text: string }> = [];
  for (const { sep, body } of sentencesOf(clean, pairs)) {
    const text = dropInSentence(body, missing, present, pairs);
    if (text) kept.push({ sep, text });
  }
  return kept.map((x, n) => (n === 0 ? "" : x.sep) + x.text).join("");
}

export interface PrintedWords {
  /** The words printed in the slot; "" only for cleared legal words, which print no legal line. */
  text: string;
  /** null only when nothing prints (cleared legal words). */
  pt: number | null;
  lines: string[];
  /** Report-Engine's render fact: the agent's words (with fills), or the entry's default. */
  words: "as_sent" | "default_used";
  /**
   * Why the default was used: the words were refused by checkWords, were empty after the fills, held lender words after the
   * fills (HA-3772; not in the legal words), or fit at no size.
   */
  why: null | "refused" | "empty" | "lender_words" | "does_not_fit";
  /** Fills in the words whose value could not print in this slot, dropped as if missing (rule 2), in tokens order. */
  dropped: Array<{ key: FillKey; reason: "cannot_print" | "too_wide" }>;
}

/**
 * The final-fallback rule (HA-3758, KA 1300; vectors/final.json states it in full): what a slot prints for one home.
 *   1. The words are checked (checkWords). Refused words print the default (rule 3).
 *   2. Each fill whose token is in the words and whose value is a value (fillWords' own rule) is tested in the slot's font:
 *      a value with a code point the font lacks ("cannot_print"), or with a word wider than the slot at minPt
 *      ("too_wide"), is dropped as if missing, and the fill rule re-reads the sentence without it.
 *   3. Words empty after the fills (a field that is only a token, rule 4), that hold lender words after the fills (HA-3772),
 *      or that fit at no size, print the entry's default for the mailing's kind with every fill missing. The validator
 *      proves that is not empty and fits.
 * The legal words (RO-5, RE-37) differ in three ways: cleared words print nothing (text "", pt null, no lines); there is
 * no lender-words check; and their default is tokens.words.legalDefault, filled by steps 2-3 with the same values (the
 * agent's name and licence stay), or with every fill missing if that does not fit (the validator proves this one fits).
 * Nothing here holds a card: there is always something to print.
 */
export function printedWordsWith(
  entry: DesignEntry,
  kind: "farm" | "sphere",
  field: WordField,
  text: string,
  values: FillValues,
  tokens: Tokens,
  fonts: Fonts,
): PrintedWords {
  if (kind !== "farm" && kind !== "sphere") throw new Error(`printedWords: kind must be farm or sphere, not ${JSON.stringify(kind)}`);
  const layer = slotOf(entry, field);
  const legal = field === "legal";
  const fills = fillsFor(field, tokens.words);
  const face = fonts.fonts[layer.font];

  /** Step 2 for the sanitised words: the values that can print, and the fills dropped because they can't. */
  const usableFor = (clean: string) => {
    const usable: FillValues = {};
    const dropped: PrintedWords["dropped"] = [];
    for (const f of fills) {
      if (!clean.includes(f.token)) continue;
      const v = fillValue(values, f, tokens.words);
      if (v === null) continue;
      if (unitsOf(face.advances, v) === null) dropped.push({ key: f.key, reason: "cannot_print" });
      else if (v.split(" ").some((w) => unitsOf(face.advances, w)! * layer.minPt > layer.rect.w * face.unitsPerEm)) dropped.push({ key: f.key, reason: "too_wide" });
      else usable[f.key] = v;
    }
    return { usable, dropped };
  };

  const floor = (words: string, why: NonNullable<PrintedWords["why"]>, dropped: PrintedWords["dropped"]): PrintedWords => {
    const t = fillWordsWith(words, {}, tokens.words, fills);
    const f = fitTextWith(layer, t, fonts);
    // loadCatalogue's validator makes this impossible for a catalogue entry; an entry edited by a caller can reach it.
    if (t === "" || !f.fits) throw new Error(`${entry.id}@${entry.version} default ${field} is empty or does not fit with every fill missing: not a valid catalogue entry`);
    return { text: t, pt: f.pt!, lines: f.lines, words: "default_used", why, dropped };
  };

  const fallback = (why: NonNullable<PrintedWords["why"]>, droppedSoFar: PrintedWords["dropped"]): PrintedWords => {
    if (!legal) return floor(entry.defaults[kind][field as "headline" | "note"], why, droppedSoFar);
    const words = tokens.words.legalDefault;
    const { usable, dropped } = usableFor(sanitizeWith(words, tokens.words));
    const t = fillWordsWith(words, usable, tokens.words, fills);
    const f = fitTextWith(layer, t, fonts);
    if (t !== "" && f.fits) return { text: t, pt: f.pt!, lines: f.lines, words: "default_used", why, dropped };
    return floor(words, why, dropped);
  };

  const check = checkWordsWith(entry, field, text, tokens, fonts);
  if (!check.ok) return fallback("refused", []);
  if (legal && check.text === "") return { text: "", pt: null, lines: [], words: "as_sent", why: null, dropped: [] };

  const { usable, dropped } = usableFor(check.text);
  const filled = fillWordsWith(check.text, usable, tokens.words, fills);
  if (filled === "") return fallback("empty", dropped);
  if (!legal && hasLenderWords(filled, tokens.words)) return fallback("lender_words", dropped);
  const fit = fitTextWith(layer, filled, fonts);
  if (!fit.fits) return fallback("does_not_fit", dropped);
  return { text: filled, pt: fit.pt!, lines: fit.lines, words: "as_sent", why: null, dropped };
}

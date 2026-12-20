// The agent's words (RE-36 §4.3). One rule for the counter on screen, the save in Rello and the render in Report-Engine,
// pinned by vectors/fill.json and vectors/sanitize.json. Every character class comes from tokens.words, so a port reads
// the same ranges instead of re-typing them.

import { caseWith, fitTextWith, unitsOf, wordWiderWith } from "./fit.js";
import type { DesignEntry, Fill, FillKey, FillValues, Fonts, Layer, TextLayer, Tokens } from "./types.js";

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
  code: "empty" | "line_break" | "too_long" | "unknown_fill" | "stray_brace" | "cannot_print" | "lender_words" | "zip_low";
  /** The count ("61/60"), the token, the character, the phrase, or the ZIP ("{zip}" or its five digits). */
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

/**
 * The agent's fields: the picture side's headline, the message side's note, the message side's legal words (RO-5), and
 * (entry schema 2) each `words` layer's field, by its name.
 */
export type WordField = "headline" | "note" | "legal" | (string & {});

const FIELD_NAME: Record<string, string> = { headline: "a headline", note: "a note", legal: "the legal words" };
const fieldName = (field: string) => FIELD_NAME[field] ?? "these words";

/** The fills a field may use: the agent's in the legal words, the home's in the headline and the note. */
export function fillsFor(field: WordField, words: Tokens["words"]): Fill[] {
  return field === "legal" ? words.legalFills : words.fills;
}

/** The text layer a field is set in: the headline, note or legal slot, or (schema 2) the `words` layer of that field. */
export function slotOf(entry: DesignEntry, field: WordField): TextLayer {
  if (typeof field !== "string" || field === "" || field === "credit" || field === "words") throw new Error(`field must be headline, note, legal or a words field of the entry, not ${JSON.stringify(field)}`);
  const own = field === "headline" || field === "note" || field === "legal";
  const layer = [...entry.front.layers, ...entry.back.layers].find(
    (l): l is TextLayer => l.type === "text" && (own ? l.slot === field : l.slot === "words" && l.field === field),
  );
  if (!layer || (field !== "legal" && layer.maxChars === undefined)) throw new Error(`${entry.id}@${entry.version} has no ${field} slot`);
  return layer;
}


/**
 * USPS (KA 1494): a message-side slot reaching below the entry's own tokens' zipRule line. checkWords refuses a typed ZIP in
 * it, and printedWords refuses one a fill brings in (AUDIT 160 HA-4154): one predicate for both, so they cannot drift.
 */
export function lowSlot(entry: DesignEntry, layer: Layer, tokens: Tokens): boolean {
  const rule = tokens.zipRule;
  return rule !== undefined && entry.back.layers.includes(layer) && "rect" in layer && layer.rect.y + layer.rect.h > rule.belowY;
}

/** USPS state, district, territory and military codes (Publication 28, appendix B), for zipAfterFills rule 2. */
export const USPS_STATES: readonly string[] = Object.freeze([
  "AL", "AK", "AZ", "AR", "CA", "CO", "CT", "DE", "DC", "FL", "GA", "HI", "ID", "IL", "IN", "IA", "KS", "KY", "LA", "ME", "MD",
  "MA", "MI", "MN", "MS", "MO", "MT", "NE", "NV", "NH", "NJ", "NM", "NY", "NC", "ND", "OH", "OK", "OR", "PA", "RI", "SC", "SD",
  "TN", "TX", "UT", "VT", "VA", "WA", "WV", "WI", "WY", "AS", "GU", "MP", "PR", "VI", "FM", "MH", "PW", "AA", "AE", "AP",
]);

/** The state codes in either case, ASCII letters only: "UT" -> "[Uu][Tt]" (HA-4165). */
const STATE_EITHER_CASE = USPS_STATES.map((st) => [...st].map((ch) => `[${ch}${ch.toLowerCase()}]`).join("")).join("|");

/**
 * AUDIT 160 HA-4154 (KA 1524 ruling, shape (b)), corrected by HA-4165 (the governing wording): does text, exactly as it
 * prints (the fills put in and the layer's case transform applied: printedWords passes it so), carry a ZIP? Yes when one of
 * these is a whole token (no ASCII letter or digit touching it on either side):
 *   1. the mailing's own ZIP fill (`zip`, five digits), when one is supplied and is a value the fill rule takes;
 *   2. a USPS state code in either case ("UT", "ut", "Ut"), one space, five digits, optionally -four ("UT 84070",
 *      "ut 84070-1234");
 *   3. any five digits, a hyphen, four digits ("84070-1234").
 * A bare five-digit run on its own (a house or unit number: "14820 S 2700 W") is not one. This reads only what fills bring in:
 * checkWords' rule for typed words (every five-digit run) is unchanged. "Either case" is spelled out letter by letter as
 * ASCII classes ([Uu][Tt]), never a regex case-blind flag: Python's re.IGNORECASE also matches the long s and the dotless i to
 * ASCII letters and JavaScript's /i does not, so the two ports would disagree on those.
 */
export function zipAfterFills(text: string, values: FillValues | null | undefined, words: Tokens["words"]): boolean {
  const edge = (core: string) => new RegExp(`(?<![0-9A-Za-z])(?:${core})(?![0-9A-Za-z])`);
  const zipFill = words.fills.find((f) => f.key === "zip");
  const own = zipFill ? fillValue(values, zipFill, words) : null;
  if (own !== null && /^[0-9]{5}$/.test(own) && edge(own).test(text)) return true;
  if (edge(`(?:${STATE_EITHER_CASE}) [0-9]{5}(?:-[0-9]{4})?`).test(text)) return true;
  return edge("[0-9]{5}-[0-9]{4}").test(text);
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
    return { ok: false, text: clean, problems: [{ code: "empty", detail: "", message: `Write ${fieldName(field)}, or use the suggested words.` }] };
  }
  const problems: WordProblem[] = [];

  // A headline is one line as typed (KA 14:45Z, §4.3): a typed line break is refused there. In a note it is a space.
  if (field === "headline" && [...(typeof text === "string" ? text : "")].some((ch) => inRanges(ch.codePointAt(0)!, tokens.words.lineBreaks))) {
    problems.push({ code: "line_break", detail: "", message: "A headline is one line: please remove the line break." });
  }

  const n = countChars(clean);
  if (n > maxChars) {
    problems.push({ code: "too_long", detail: `${n}/${maxChars}`, message: `That's ${n} characters; ${fieldName(field)} can have ${maxChars}.` });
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

  const advances = fonts.fonts[layer.font]!.advances;
  const seenChars = new Set<string>();
  // A character prints as typed, or (schema 2, case "upper") as its capital: both must be in the font.
  for (const ch of clean) {
    if ((advances[String(ch.codePointAt(0))] !== undefined && advances[String(caseWith(ch, layer, tokens.type.upperMap).codePointAt(0))] !== undefined) || seenChars.has(ch)) continue;
    seenChars.add(ch);
    problems.push({ code: "cannot_print", detail: ch, message: `The ${ch} can't be printed; please remove it.` });
  }

  // The words as typed, and as the fill rule would print them with every subset of their fills missing (HA-3772). Words
  // that become a lender phrase, or a ZIP, when a fill drops out are refused now.
  const present = fillList.filter((f) => clean.includes(f.token));
  const variants = [clean];
  for (let mask = 1; mask < 1 << present.length; mask++) {
    variants.push(applyFills(clean, present.filter((_, i) => mask & (1 << i)), new Map(), tokens.words.dropPairs));
  }

  // Lender words (not in the legal words: RO-5).
  if (!legal) {
    const folded = variants.map((v) => lenderFoldWith(v, tokens.words.lenderFold));
    for (const phrase of tokens.words.lenderPhrases) {
      if (folded.some((f) => f.includes(phrase))) {
        problems.push({ code: "lender_words", detail: phrase, message: `A card from an agent can't use lender words like "${phrase}".` });
      }
    }
  }

  // USPS (KA 1494): a message-side slot reaching below tokens.zipRule.belowY may not carry {zip}, a typed 5-digit ZIP or "XX 12345".
  // Read from the slot's own rect and the tokens' line, so it is data, never per design. A words check like the length check:
  // it refuses at save and nothing holds a send (printedWords prints the default for refused words).
  const rule = tokens.zipRule;
  if (rule && lowSlot(entry, layer, tokens)) {
    const seen = new Set<string>();
    const refuse = (detail: string) => {
      if (seen.has(detail)) return;
      seen.add(detail);
      problems.push({ code: "zip_low", detail, message: rule.message });
    };
    if (clean.includes("{zip}")) refuse("{zip}");
    for (const v of variants) for (const run of v.match(/[0-9]+/g) ?? []) if (run.length === 5) refuse(run);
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

const TERMINATORS = ".!?";
/** U+2019: the closer of ‘…’, and the curly apostrophe; between two letters it is always the apostrophe (1316j). */
const CURLY_APOSTROPHE = "\u2019";
const JOINERS = ",;:";
/**
 * AUDIT 132 HA-3934 (KA 1440): the greetings, any ASCII letter case. A comma after one of these, with only the greeting
 * between it and the start of its piece, is the greeting's own comma, never a list separator (HA-3909 b): "Hi {first name},
 * {street} is ready." with no name prints "Hi, 12 Main St. is ready.". The same list is kept beside the rule in the Python
 * reference (GREETINGS). A word that only starts or ends like one ("Hiking", "Chi") is not one.
 */
const GREETINGS = ["hi", "hello", "hey", "dear", "good morning", "good afternoon", "good evening", "thanks", "thank you", "congratulations", "congrats", "welcome", "welcome back"];
/** ASCII-only case folding, so the two ports cannot differ on a letter that folds oddly (Kelvin sign, dotted I). */
const foldAscii = (ch: string) => (ch >= "A" && ch <= "Z" ? ch.toLowerCase() : ch);
const isPunctuation = (ch: string) => /^\p{P}$/u.test(ch);
/** A letter or a digit, Unicode-aware (\p{L}\p{N}, not ASCII \w): what a word boundary is between (HA-3830, HA-3831). */
const isWordChar = (ch: string | undefined) => ch !== undefined && /^[\p{L}\p{N}]$/u.test(ch);
const isLetter = (ch: string | undefined) => ch !== undefined && /^\p{L}$/u.test(ch);
type Span = [number, number];

/**
 * AUDIT 120 P5 (KA 1349's ruling on §7): the bracket and quote pairs of tokens.words.dropPairs that the open/close rules
 * match in the sanitised words (one paragraph: sanitising makes every whitespace a space), as [open, close] code-point
 * indexes. Each pair keeps its own stack. A closing character closes the latest open one of its pair. A straight quote
 * (both characters the same) between two letters is an apostrophe ("what's", "O'Neil"), never a quote character (Q3,
 * 1316h), and so is a curly ’ between two letters ("O’Neil"), never the close of a ‘…’ pair (1316j). Otherwise a straight quote closes only before the end, a space or punctuation, and opens only at the start, after
 * a space or after an opening character; one that may do both and has a character other than a space after it leans on
 * what follows, so it opens ('()!' is a quote around "()!", never the close of an earlier stray quote). A character that
 * closes nothing and may open, opens. An opening character that never closes (a typed stray "(") is in no pair.
 */
function matchedPairs(cps: string[], pairs: Array<[string, string]>): Span[] {
  const openers = new Set(pairs.filter(([o, c]) => o !== c).map(([o]) => o));
  const stacks = pairs.map(() => [] as number[]);
  const out: Span[] = [];
  for (let i = 0; i < cps.length; i++) {
    const ch = cps[i]!;
    const prev = cps[i - 1];
    const next = cps[i + 1];
    const p = pairs.findIndex(([, c]) => c === ch);
    const q = pairs.findIndex(([o]) => o === ch);
    if (p >= 0 && (p === q || ch === CURLY_APOSTROPHE) && isLetter(prev) && isLetter(next)) continue; // Q3, 1316j: an apostrophe between two letters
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
 * THE boundary (HA-3832, 1316h): the one function the splitter and every cleanup step call. Position k ends a piece of the
 * stretch lo..hi (the whole words, or the inside of a matched pair) when a run of . ! ? and then any closing characters of
 * tokens.words.dropPairs ends at k, a space or the stretch's end follows, and no pair that opens inside the stretch is
 * open at k (opened before k and closed at or after it). A pair that never closes suppresses nothing. The words' pieces are
 * their sentences; a pair's pieces are the sentences inside it ("First." and "Last." in "(First. Last.)").
 */
function boundaryAt(cps: string[], k: number, spans: Span[], lo: number, hi: number, closers: Set<string>): boolean {
  if (k <= lo || k > hi || (k < hi && cps[k] !== " ")) return false;
  let t = k;
  while (t > lo && closers.has(cps[t - 1]!)) t -= 1;
  if (t === lo || !TERMINATORS.includes(cps[t - 1]!)) return false;
  return !spans.some(([o, c]) => o >= lo && o < k && k <= c);
}

/** The pieces of the stretch lo..hi, cut by `boundaryAt`, as [start, end) code-point ranges; a piece's leading space is its separator. */
function piecesOf(cps: string[], spans: Span[], lo: number, hi: number, closers: Set<string>): Span[] {
  const out: Span[] = [];
  let start = lo;
  for (let k = lo + 1; k < hi; k++) {
    if (boundaryAt(cps, k, spans, lo, hi, closers)) {
      out.push([start, k]);
      start = k;
    }
  }
  if (start < hi) out.push([start, hi]);
  return out;
}

/**
 * One code point of a sentence while its drops are worked out. Cells keep the typed indexes, so the pairs and boundaries
 * read on the typed sentence are the ones every step uses. kind: "t" prints, "d" is dropped (one span with any "d" it
 * touches), "x" is a space, joiner or end mark the tidy took. end: part of the sentence's own closing . ! ? run. fill: a
 * present fill: its token's first cell holds the value's own characters, the token's other cells are "x" (1316l: no step
 * reads a present token's braces). ins: a phrase's replacement text, standing in this cell. comma: the ", " a drop took
 * with it. opens: this position opens a matched pair, or holds an opening character no pair matched (HA-3883).
 */
interface Cell {
  ch: string;
  kind: "t" | "d" | "x";
  end: boolean;
  fill: boolean;
  ins: boolean;
  comma: boolean;
  opens: boolean;
}

/**
 * One sentence's drops (KA 1349 rulings 1-3, AUDIT 120 P5 1316h), or null when the sentence is removed whole. `b` is the
 * typed sentence as code points and `spans` its matched pairs (the splitter's). Nothing is re-cased; nothing outside the
 * sentence is read or changed; a sentence with no drop is only filled; no typed letter, digit or space between words goes.
 */
function dropInSentence(b: string[], spans: Span[], missing: Fill[], present: Map<string, string>, pairs: Array<[string, string]>): string | null {
  const closers = new Set(pairs.map(([, c]) => c));
  const openers = new Set(pairs.filter(([o, c]) => o !== c).map(([o]) => o));
  const n = b.length;
  // AUDIT 132 HA-3883: what opens is decided by the pairs matched in the typed words, never by the character alone, so a
  // straight quote opens as a curly one does, and a closing quote or an apostrophe never does. A typed stray "(" still does.
  const opensAt = (i: number) => spans.some(([o]) => o === i) || (openers.has(b[i]!) && !spans.some(([, c]) => c === i));
  const cells: Cell[] = b.map((ch, i) => ({ ch, kind: "t", end: false, fill: false, ins: false, comma: false, opens: opensAt(i) }));
  let k = n;
  while (k > 0 && closers.has(b[k - 1]!)) k -= 1;
  let t = k;
  while (t > 0 && TERMINATORS.includes(b[t - 1]!)) t -= 1;
  for (let i = t; i < k; i++) cells[i]!.end = true;

  const at = (i: number, text: string[]) => i + text.length <= n && text.every((ch, j) => cells[i + j]!.kind === "t" && !cells[i + j]!.ins && !cells[i + j]!.fill && cells[i + j]!.ch === ch);
  // HA-3830: a phrase that starts (ends) with a letter or digit matches only where the typed character before (after) it is
  // not one. A token starts with "{" and ends with "}", so a bare token still fills or drops inside a word.
  const bounded = (i: number, text: string[]) =>
    !(isWordChar(text[0]) && isWordChar(b[i - 1])) && !(isWordChar(text[text.length - 1]) && isWordChar(b[i + text.length]));
  const dropAll = (text: string) => {
    const t1 = [...text];
    for (const [lead, pat] of [[2, [",", " ", ...t1]], [0, t1]] as const) {
      for (let i = 0; i + pat.length <= n; ) {
        if (at(i, [...pat]) && bounded(i + lead, t1)) {
          for (let j = i; j < i + pat.length; j++) Object.assign(cells[j]!, { kind: "d", comma: j < i + lead });
          i += pat.length;
        } else i += 1;
      }
    }
  };
  for (const f of missing) {
    // Phrases longest first (code points; equal lengths in list order), so a whole phrase goes before a part.
    const phrases = [...(f.phrases ?? [])].sort((x, y) => [...y.text].length - [...x.text].length);
    for (const p of phrases) {
      if (p.replace !== undefined) {
        // Ruling 1: the default's own casing lives in data, and applies only where the sentence starts with the phrase.
        const t1 = [...p.text];
        if (at(0, t1) && bounded(0, t1)) {
          cells[0] = { ch: p.replace, kind: "t", end: false, fill: false, ins: true, comma: false, opens: false };
          for (let j = 1; j < t1.length; j++) cells[j]!.kind = "d";
        }
      } else dropAll(p.text);
    }
    dropAll(f.token);
  }
  // AUDIT 132 HA-3881 (1316l): every present fill becomes its value here, after the drops are marked (a value is never read
  // for fills or phrases) and before any tidy reads a neighbor, so each rule below sees the text as it will print.
  for (const [token, value] of present) {
    const t1 = [...token];
    for (let i = 0; i + t1.length <= n; i++) {
      if (!at(i, t1)) continue;
      Object.assign(cells[i]!, { ch: value, fill: true });
      for (let j = i + 1; j < i + t1.length; j++) Object.assign(cells[j]!, { kind: "x", fill: true });
    }
  }
  /** A typed character of one of these, not a value (a value that is one character is still a value). */
  const typedIn = (c: Cell | undefined, set: string) => c !== undefined && !c.fill && c.ch.length === 1 && set.includes(c.ch);
  const terminal = (c: Cell | undefined) => typedIn(c, TERMINATORS);
  /**
   * HA-3881 (KA 1387, widened): a value that ends in . ! or ?, with exactly that one mark typed against it, prints one mark:
   * the typed one goes ("12 Main St." + "." -> "12 Main St.", "Summit Realty Inc.."  never prints). Any other run stays
   * ("St.?", "St..."). Then the sentence's text.
   */
  const text = () => {
    const shown = cells.filter((c) => c.kind === "t");
    for (let i = 0; i < shown.length; i++) {
      if (!shown[i]!.fill) continue;
      const last = shown[i]!.ch.slice(-1);
      if (TERMINATORS.includes(last) && terminal(shown[i + 1]) && shown[i + 1]!.ch === last && !terminal(shown[i + 2])) shown[i + 1]!.kind = "x";
    }
    return cells.map((c) => (c.kind === "t" ? c.ch : "")).join("");
  };
  if (!cells.some((c) => c.kind === "d")) return text();

  // A stretch a drop touched that holds only drops, the end, spaces and punctuation.
  const emptied = (from: number, to: number) => {
    let drop = false;
    for (let i = from; i < to; i++) {
      const c = cells[i]!;
      if (c.kind === "d") drop = true;
      else if (c.kind !== "x" && (c.fill || !(c.end || c.ch === " " || isPunctuation(c.ch)))) return false;
    }
    return drop;
  };
  const gone = (from: number, to: number, keepEnd: boolean) => {
    for (let i = from; i < to; i++) if (cells[i]!.kind === "t" && !(keepEnd && cells[i]!.end)) cells[i]!.kind = "d";
  };
  // AUDIT 132 HA-3882: whether an end mark already prints where k's piece would end the sentence: the last thing standing
  // before k, past spaces and opening and closing characters, is a typed . ! or ?. A mark with words after it ends an inner
  // piece, not the sentence.
  const endsBefore = (k: number) => {
    for (let i = k - 1; i >= 0; i--) {
      const c = cells[i]!;
      if (c.kind !== "t" || (!c.fill && (c.ch === " " || c.opens || closers.has(c.ch)))) continue;
      return terminal(c);
    }
    return false;
  };
  // Inner pairs first. Q3: a piece inside a pair that a drop left only punctuation goes, with its separator, as a sentence
  // does. The sentence's own end stays through every removal; whether it then goes is decided once, below (HA-3882).
  // Ruling 3: a pair a drop left holding only drops, the end, spaces and punctuation goes, with what it holds.
  const removedPairs: Span[] = [];
  let endEmptied = false;
  for (const [o, c] of [...spans].sort((x, y) => x[1] - x[0] - (y[1] - y[0]))) {
    if (cells[o]!.kind !== "t" || cells[c]!.kind !== "t") continue;
    for (const [ps, pe] of piecesOf(b, spans, o + 1, c, closers)) {
      const bs = b[ps] === " " ? ps + 1 : ps;
      if (!emptied(bs, pe)) continue;
      endEmptied ||= pe > t && bs < k;
      gone(bs, pe, true);
    }
    if (emptied(o + 1, c)) {
      gone(o, c + 1, true);
      removedPairs.push([o, c]);
    }
  }
  // HA-3882: the piece holding the sentence's end went. The end stays unless an end mark still prints before it, read now,
  // after every removal: an earlier pair's mark may have gone with its pair ("Hi ({first name}!) ({zip}.)" -> "Hi.").
  if (endEmptied && endsBefore(t)) gone(t, k, false);
  // HA-3774: a sentence a drop left only punctuation is removed whole, with its separator.
  if (emptied(0, n)) return null;

  // HA-3831: drops that touch are one span, and it takes at most one adjoining space, only one with no letter, digit or fill
  // on its other side: at a piece's start (nothing before it in the sentence, an opening character, or a piece end by THE
  // boundary) the space or the , ; : (and its space) after it; else the space before it, where the end, a space, a , ; : .
  // ! ? or a closing character follows. Each case reads a space or the end on both sides, so a span that a letter, digit or
  // fill touches keeps every space ("Hi {first name}{zip} today." with the zip only: "Hi 84121 today.").
  const containerOf = (a: number): [number, number] => {
    let lo = 0;
    let hi = n;
    for (const [o, c] of spans) if (o < a && a < c && o + 1 > lo) [lo, hi] = [o + 1, c];
    return [lo, hi];
  };
  const startsPiece = (a: number) => {
    const [lo, hi] = containerOf(a);
    return a > 0 && b[a - 1] === " " && boundaryAt(b, a - 1, spans, lo, hi, closers);
  };
  const wordSide = (c: Cell | undefined, last: boolean) => {
    if (c === undefined) return false;
    const cps = [...c.ch];
    return c.fill || isWordChar(last ? cps[cps.length - 1] : cps[0]);
  };
  /** A detail that prints: a present value's first cell. */
  const detail = (c: Cell | undefined) => c !== undefined && c.kind === "t" && c.fill;
  /** HA-3934: a piece starts at the start of the sentence (a sentence starts at the start of the text or after an end mark),
   *  after a typed colon, after an opening character, or after an end mark inside a pair; its space does not count. */
  const pieceStartsAt = (s: number) => {
    let m = s - 1;
    if (m >= 0 && out[m]!.ch === " " && !out[m]!.fill) m -= 1;
    const p = m >= 0 ? out[m] : undefined;
    if (p === undefined) return true;
    if (p.opens || typedIn(p, ":")) return true;
    if (s - 1 === m) return false; // no space between: only an opening character or a colon starts a piece
    let e = m;
    while (e >= 0 && !out[e]!.fill && closers.has(out[e]!.ch)) e -= 1;
    return e >= 0 && terminal(out[e]);
  };
  /** HA-3934: the printed cells before out[m] (the space after the greeting) are a greeting and nothing else of its piece. */
  const greetingBefore = (m: number) =>
    GREETINGS.some((g) => {
      const cps = [...g];
      const s = m - cps.length;
      return s >= 0 && cps.every((ch, q) => !out[s + q]!.fill && foldAscii(out[s + q]!.ch) === ch) && pieceStartsAt(s);
    });
  /** Something a label still introduces at k: not the sentence's end, an end mark or a closing character. A straight quote
   *  typed after a space, or before a word, opens what follows even when no pair matched it. */
  const goesOn = (k: number) => {
    const c = cells[k];
    if (c === undefined) return false;
    if (c.fill || !(terminal(c) || closers.has(c.ch))) return true;
    return (c.ch === '"' || c.ch === "'") && (cells[k - 1]!.ch === " " || wordSide(cells[k + 1], false));
  };
  const out: Cell[] = [];
  for (let i = 0; i < n; ) {
    const cell = cells[i]!;
    if (cell.kind !== "d") {
      if (cell.kind === "t") out.push(cell);
      i += 1;
      continue;
    }
    let j = i;
    while (j < n && cells[j]!.kind === "d") j += 1;
    const R = j < n ? cells[j] : undefined;
    // A ", " that a drop in the span took served what follows the span too when a letter, digit or fill touches it, or when
    // taking it would join two runs of . ! ? ("84121!, Jane!" -> "!, !", never "!!"): it stays where it was typed, and the
    // span takes no space. AUDIT 132 HA-3852: at most one comes back, the first outside every pair the drop removed, and
    // only between surviving words (what prints before the span is not a space or an opening character): punctuation inside
    // a removed pair goes with the pair ("Hi ({zip}, {first name})today." -> "Hi today."; "Hi, {zip}, {first name}today." ->
    // "Hi, today."; "today {street}, {street}{zip}", no street -> "today 84121").
    const before = out[out.length - 1];
    const outsideRemoved = (m: number) => !removedPairs.some(([o, c]) => o < m && m < c);
    let first = i;
    while (first < j && !(cells[first]!.comma && outsideRemoved(first))) first += 1;
    const wordBefore = before !== undefined && before.ch !== " " && !before.opens;
    const keepComma = first < j && wordBefore && (wordSide(R, false) || (terminal(before) && terminal(R)));
    if (keepComma) {
      for (let m = first; m < j && cells[m]!.comma; m++) {
        cells[m]!.kind = "t";
        out.push(cells[m]!);
      }
    }
    const L = out[out.length - 1];
    if (!keepComma) {
      const atStart = L === undefined || L.opens || startsPiece(i);
      if (terminal(L) && terminal(R)) {
        // AUDIT 132 HA-3851 (KA 1387, the whole text, no exception): where a drop leaves two runs of . ! ? touching, the first
        // stays and the emptied piece goes with its own end, even the sentence's last one, so no printed run joins two typed
        // runs ("Wow!{zip}!Really." -> "Wow!Really.", "Wow!{zip}." -> "Wow!", "Wow!{zip}! Really." -> "Wow! Really.").
        while (j < n && cells[j]!.kind === "t" && terminal(cells[j])) cells[j++]!.kind = "x";
      } else if (atStart && typedIn(R, JOINERS)) {
        while (j < n && cells[j]!.kind === "t" && typedIn(cells[j], JOINERS)) cells[j++]!.kind = "x";
        if (j < n && cells[j]!.kind === "t" && cells[j]!.ch === " ") cells[j++]!.kind = "x";
      } else if (L !== undefined && (typedIn(L, ":") || (L.ch === " " && typedIn(out[out.length - 2], ":"))) && typedIn(R, JOINERS)) {
        // AUDIT 132 HA-3909 a: a typed colon before a missing detail starts a piece: the label and its space stay, the comma
        // goes ("Your address: {street}, Salt Lake City" -> "Your address: Salt Lake City"). Typed with no space after the
        // colon, the space after the comma stays. Where nothing follows the comma, the label's space goes too
        // ("Lot 84121: {first name}," -> "Lot 84121:").
        while (j < n && cells[j]!.kind === "t" && typedIn(cells[j], JOINERS)) cells[j++]!.kind = "x";
        if (L.ch === " ") {
          const space = j < n && cells[j]!.kind === "t" && cells[j]!.ch === " ";
          if (!goesOn(space ? j + 1 : j)) out.pop()!.kind = "x";
          if (space) cells[j++]!.kind = "x";
        }
      } else if (L !== undefined && L.ch === " " && typedIn(R, ",") && detail(cells[j + 1]?.ch === " " ? cells[j + 2] : cells[j + 1]) && !greetingBefore(out.length - 1)) {
        // HA-3909 b: a comma between two details is a list separator and goes with the missing one; the next one prints.
        // HA-3934: not after a greeting alone ("Hi {first name}, {street} is ready." keeps the greeting's comma).
        cells[j++]!.kind = "x";
        if (cells[j]!.ch === " ") cells[j++]!.kind = "x";
      } else if (typedIn(L, ",") && detail(out[out.length - 2]) && !wordSide(R, false)) {
        // HA-3909 b, the other side, typed with no space ("{agent name},{brokerage}."): the comma before goes.
        out.pop()!.kind = "x";
      } else if (atStart && R !== undefined && R.ch === " ") cells[j++]!.kind = "x";
      else if (L !== undefined && L.ch === " " && (R === undefined || R.ch === " " || R.end || typedIn(R, ",;:.!?") || (!R.fill && closers.has(R.ch)))) {
        out.pop()!.kind = "x";
        // HA-3851 again: taking that space must not join two runs of . ! ? either ("Hi!, {zip} {first name}!, today." ->
        // "Hi!, today."): the piece the drop emptied goes with its end.
        if (terminal(out[out.length - 1]) && terminal(R)) while (j < n && cells[j]!.kind === "t" && terminal(cells[j])) cells[j++]!.kind = "x";
      }
    }
    i = j;
  }
  return text();
}

/**
 * The fill rule on sanitised words (vectors/fill.json states it in full). The words are cut into sentences by `boundaryAt`,
 * and each is read on its own: each fill in `missing`, in order, drops out (its phrases longest first, at word boundaries,
 * then its token, with a ", " that only served it: one a letter, digit or fill after the drop needs too stays); a piece inside a pair, or a pair, the drop left only punctuation goes;
 * after a typed colon a dropped fill starts a piece, and a comma between a dropped fill and a printed one goes (HA-3909);
 * a sentence the drop left only punctuation goes; each span of touching drops takes at most one adjoining space, and none
 * beside a letter, digit or fill; each token in `present` is replaced by its value in one pass; any other token stays as
 * typed. No letter is re-cased, and a sentence no drop touched prints byte for byte (AUDIT 120 P4-P5, KA 1349).
 */
function applyFills(clean: string, missing: Fill[], present: Map<string, string>, pairs: Array<[string, string]>): string {
  const cps = [...clean];
  const closers = new Set(pairs.map(([, c]) => c));
  const spans = matchedPairs(cps, pairs);
  const kept: Array<{ sep: string; text: string }> = [];
  for (const [a, e] of piecesOf(cps, spans, 0, cps.length, closers)) {
    const s = cps[a] === " " ? a + 1 : a;
    const own = spans.filter(([o, c]) => o >= s && c < e).map(([o, c]): Span => [o - s, c - s]);
    const text = dropInSentence(cps.slice(s, e), own, missing, present, pairs);
    if (text) kept.push({ sep: s > a ? " " : "", text });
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
   * Why the default was used: the words were refused by checkWords (or, in a low slot, carried a ZIP a fill brought in:
   * zipAfterFills, HA-4154), were empty after the fills, held lender words after the fills (HA-3772; not in the legal words),
   * or fit at no size.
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
 *      that carry a ZIP a fill brought into a low slot (AUDIT 160 HA-4154, zipAfterFills: why "refused"), or that fit at no
 *      size, print the entry's default for the mailing's kind with every fill missing. The validator proves that is not
 *      empty and fits.
 * The legal words (RO-5, RE-37) differ in three ways: cleared words print nothing (text "", pt null, no lines); there is
 * no lender-words check; and their default is tokens.words.legalDefault, filled by steps 2-3 with the same values (the
 * agent's name and licence stay), or with every fill missing if that does not fit or carries a ZIP a fill brought into the
 * low slot (the validator proves this one fits).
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
  const face = fonts.fonts[layer.font]!;
  const upperMap = tokens.type.upperMap;

  /** Step 2 for the sanitised words: the values that can print, and the fills dropped because they can't. */
  const usableFor = (clean: string) => {
    const usable: FillValues = {};
    const dropped: PrintedWords["dropped"] = [];
    for (const f of fills) {
      if (!clean.includes(f.token)) continue;
      const v = fillValue(values, f, tokens.words);
      if (v === null) continue;
      if (unitsOf(face.advances, v) === null || unitsOf(face.advances, caseWith(v, layer, upperMap)) === null) dropped.push({ key: f.key, reason: "cannot_print" });
      else if (v.split(" ").some((w) => wordWiderWith(layer, w, layer.minPt, fonts, upperMap) === true)) dropped.push({ key: f.key, reason: "too_wide" });
      else usable[f.key] = v;
    }
    return { usable, dropped };
  };

  const floor = (words: string, why: NonNullable<PrintedWords["why"]>, dropped: PrintedWords["dropped"]): PrintedWords => {
    const t = fillWordsWith(words, {}, tokens.words, fills);
    const f = fitTextWith(layer, t, fonts, upperMap);
    // loadCatalogue's validator makes this impossible for a catalogue entry; an entry edited by a caller can reach it.
    if (t === "" || !f.fits) throw new Error(`${entry.id}@${entry.version} default ${field} is empty or does not fit with every fill missing: not a valid catalogue entry`);
    return { text: t, pt: f.pt!, lines: f.lines, words: "default_used", why, dropped };
  };

  // AUDIT 160 HA-4154: in a low slot, the words as they print (fills put in) carry no ZIP a fill brought in (zipAfterFills).
  const low = lowSlot(entry, layer, tokens);
  // HA-4165: the words exactly as they print, after the fills and the layer's case transform.
  const zipped = (t: string) => low && zipAfterFills(caseWith(t, layer, upperMap), values, tokens.words);

  const fallback = (why: NonNullable<PrintedWords["why"]>, droppedSoFar: PrintedWords["dropped"]): PrintedWords => {
    if (!legal) return floor(entry.defaults[kind][field]!, why, droppedSoFar);
    const words = tokens.words.legalDefault;
    const { usable, dropped } = usableFor(sanitizeWith(words, tokens.words));
    const t = fillWordsWith(words, usable, tokens.words, fills);
    const f = fitTextWith(layer, t, fonts, upperMap);
    if (t !== "" && f.fits && !zipped(t)) return { text: t, pt: f.pt!, lines: f.lines, words: "default_used", why, dropped };
    return floor(words, why, dropped);
  };

  const check = checkWordsWith(entry, field, text, tokens, fonts);
  if (!check.ok) return fallback("refused", []);
  if (legal && check.text === "") return { text: "", pt: null, lines: [], words: "as_sent", why: null, dropped: [] };

  const { usable, dropped } = usableFor(check.text);
  const filled = fillWordsWith(check.text, usable, tokens.words, fills);
  if (filled === "") return fallback("empty", dropped);
  if (!legal && hasLenderWords(filled, tokens.words)) return fallback("lender_words", dropped);
  if (zipped(filled)) return fallback("refused", dropped);
  const fit = fitTextWith(layer, filled, fonts, upperMap);
  if (!fit.fits) return fallback("does_not_fit", dropped);
  return { text: filled, pt: fit.pt!, lines: fit.lines, words: "as_sent", why: null, dropped };
}

// The agent's words (RE-36 §4.3). One rule for the counter on screen, the save in Rello and the render in Report-Engine,
// pinned by vectors/fill.json and vectors/sanitize.json. Every character class comes from tokens.words, so a port reads
// the same ranges instead of re-typing them.

import type { DesignEntry, FillValues, Fonts, TextLayer, Tokens } from "./types.js";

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

/** Lower-case ASCII letters only (and ſ → s), so a port folds exactly the same characters. */
function foldForLender(text: string): string {
  return text.replace(/[A-Z]/g, (c) => c.toLowerCase()).replace(/\u017f/g, "s");
}

export interface WordProblem {
  code: "empty" | "too_long" | "unknown_fill" | "cannot_print" | "lender_words";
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

  const advances = fonts.fonts[layer.font].advances;
  const seenChars = new Set<string>();
  for (const ch of clean) {
    if (advances[String(ch.codePointAt(0))] !== undefined || seenChars.has(ch)) continue;
    seenChars.add(ch);
    problems.push({ code: "cannot_print", detail: ch, message: `The ${ch} can't be printed; please remove it.` });
  }

  const folded = foldForLender(clean);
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
export function fillWordsWith(text: string, values: FillValues, words: Tokens["words"]): string {
  let out = sanitizeWith(typeof text === "string" ? text : "", words);
  const present = new Map<string, string>();
  for (const f of words.fills) {
    const raw = values[f.key];
    const v = typeof raw === "string" ? sanitizeWith(raw, words) : "";
    const ok = v !== "" && countChars(v) <= f.maxChars && (f.pattern === undefined || new RegExp(f.pattern).test(v));
    if (ok) {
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

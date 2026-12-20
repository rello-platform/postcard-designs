// @rello-platform/postcard-designs — the postcard design catalogue (RE-36). README.md says how it is versioned and released.

import { canonicalJson } from "./canonical.js";
import { entry as entryOf, fontsForTokens, internals, tokensForVersion, uploadZonesForVersion } from "./catalogue.js";
import { fitTextWith, type Fit } from "./fit.js";
import { TOKENS_JSON } from "./generated/data.js";
import { layoutWith, type Layout, type LayoutOptions } from "./layout.js";
import { sha256Hex } from "./sha256.js";
import {
  checkWordsWith,
  fillsFor,
  fillWordsWith,
  lenderFoldWith,
  printedWordsWith,
  sanitizeWith,
  type PrintedWords,
  type WordCheck,
  type WordField,
} from "./words.js";
import type { DataLayer, DesignEntry, FillValues, SenderLayer, TextLayer, Tokens, UploadZones } from "./types.js";

export type * from "./types.js";
export type { Fit, Layout, LayoutOptions, PrintedWords, WordCheck, WordField };
export type { ResolvedLayer } from "./layout.js";
export type { WordProblem } from "./words.js";
export { CatalogueError, loadCatalogue } from "./catalogue.js";
export { canonicalJson, prettyJson } from "./canonical.js";
export { sha256Hex } from "./sha256.js";
export { countChars } from "./words.js";
export { contrastRatio, insideRounded, lockHistoryProblems, lockProblems, publishedFiles, rectOf, retiredHistoryProblems, retiredProblems, uploadZonesProblems, validateEntry } from "./validate.js";
export { CARD_TYPES, DATA_CHART, DATA_IMAGE, DATA_TEXT, DATA_WITH_ZIP } from "./validate.js";

// The words data is the same in every tokens file (tests/14-usps-zones.test.ts checks), so v1's is the package's one.
const LEGAL_TOKENS = (JSON.parse(TOKENS_JSON) as Tokens).words;

/**
 * The one limit on an agent's legal words (RO-5, RE-37), in countChars: the largest count whose worst-case string fits every
 * entry's legal slot at 6 pt or more (vectors/fit.json shows it fits, and that one more does not). Rello counts against it
 * live on screen and on save.
 */
export const LEGAL_MAX_CHARS: number = LEGAL_TOKENS.legalMaxChars;

/** The legal words a new agent starts with (RO-5, Kelly 2026-12-18), with the agent's fills. The agent may change or clear them. */
export const LEGAL_DEFAULT: string = LEGAL_TOKENS.legalDefault;

/** The tokens file for a `cardTokens` number (a copy), or null when this catalogue holds none. An entry uses `tokensFor(entry.cardTokens)`. */
export function tokensFor(cardTokens: number): Tokens | null {
  return tokensForVersion(cardTokens);
}

/** The tokens an entry is drawn, checked and worded with: its own `cardTokens`. A caller's entry naming none is an error, never a guess. */
function ownTokens(e: DesignEntry, who: string): Tokens {
  const t = internals().tokenSets[e.cardTokens];
  if (!t) throw new Error(`${who}: ${e.id}@${e.version} is drawn with cardTokens ${e.cardTokens}; this catalogue holds tokens v${Object.keys(internals().tokenSets).join(", v")}`);
  return t;
}

/** One published entry, or null when this catalogue has no (id, version). */
export function entry(id: string, version: number): DesignEntry | null {
  return entryOf(id, version);
}

/** The words fields an entry's agent can edit, in drawing order: "headline", "note", then (schema 2) each words field. */
export function wordFields(e: DesignEntry): string[] {
  const extra = [...e.front.layers, ...e.back.layers].flatMap((l) => (l.type === "text" && l.slot === "words" && l.field ? [l.field] : []));
  return ["headline", "note", ...extra];
}

/**
 * Whether the picker offers this entry: it is not in catalogue/retired.v1.json (4a, KA 14:45Z). Retirement lives outside
 * the hashed entry, so a retired version keeps its sha and an approved mailing pinned to it still prints. `retired`
 * defaults to this catalogue's list.
 */
export function isSelectable(e: DesignEntry, retired?: readonly string[]): boolean {
  const list = retired ?? internals().retired;
  return !list.includes(`${e.id}@${e.version}`);
}

/** sha256 (hex) of the entry's canonical JSON: what an approved mailing pins and published.lock.json records. */
export function entrySha256(e: DesignEntry): string {
  return sha256Hex(canonicalJson(e));
}

/** The sanitising rule (§4.3): what Rello saves and Report-Engine draws. */
export function sanitize(text: string): string {
  return sanitizeWith(text, internals().tokens.words);
}

/**
 * Check an agent's headline, note or legal words for an entry's slot (§4.3, RO-5). Refuses only: empty (not the legal words,
 * which may be cleared), a line break in a headline, too long, an unknown fill, a stray brace, a character the font can't
 * print, lender words (not in the legal words; HA-3772: also as the words would print with any of their fills missing).
 */
export function checkWords(e: DesignEntry, field: WordField, text: string): WordCheck {
  const t = ownTokens(e, "checkWords");
  return checkWordsWith(e, field, text, t, fontsForTokens(t));
}

/**
 * Apply the fills; a fill with no value drops out (§4.3), with its phrases. The headline and note take the home's fills
 * (the default); the legal words take the agent's (`field` "legal": {agent name}, {brokerage}, {number}).
 */
export function fillWords(text: string, values: FillValues, field: WordField = "note"): string {
  const words = internals().tokens.words;
  return fillWordsWith(text, values, words, fillsFor(field, words));
}

/** The lender words' case-fold (tokens.words.lenderFold): what checkWords matches lenderPhrases against, after sanitising. */
export function lenderFold(text: string): string {
  return lenderFoldWith(text, internals().tokens.words.lenderFold);
}

/**
 * What a slot prints for one home (§4.3 at render, HA-3758): the agent's words with the fills that can print, or the entry's
 * default for the mailing's kind with every fill missing. Never refuses a card; `words` is Report-Engine's render fact.
 */
export function printedWords(e: DesignEntry, kind: "farm" | "sphere", field: WordField, text: string, values: FillValues): PrintedWords {
  const t = ownTokens(e, "printedWords");
  return printedWordsWith(e, kind, field, text, values, t, fontsForTokens(t));
}

/**
 * The largest size from maxPt down to minPt (0.5 pt steps) at which the words fit the layer, and its lines, as printed
 * (schema 2: `case: "upper"` applied, `tracking` counted). Never throws on words: a glyph the font lacks is
 * { fits: false, reason: "cannot_print" }. Measured with the latest fonts, which hold every face unchanged.
 */
export function fitText(layer: TextLayer | SenderLayer | DataLayer | { type: string }, text: string): Fit {
  if (layer.type !== "text" && layer.type !== "sender" && layer.type !== "data") throw new Error(`fitText: a ${layer.type} layer holds no words`);
  const { fonts, tokens } = internals();
  return fitTextWith(layer as TextLayer | SenderLayer | DataLayer, text, fonts, tokens.type.upperMap);
}

/**
 * The entry resolved for drawing with a colour set (the first when none is named); `{ equalHousingLogo: false }` leaves the
 * mark out; `{ data: {...} }` (schema 2) leaves out the data layers this card has no data for, with their `onlyWith` layers.
 */
export function layoutPoints(e: DesignEntry, colourSetId?: string, options?: LayoutOptions): Layout {
  return layoutWith(e, colourSetId, ownTokens(e, "layoutPoints"), options);
}

/**
 * The zones printed over an agent's own uploaded design (RE-36 U-11, "Your own design"): the postal zones painted white on the
 * message side (Stannp's address box and the USPS barcode strip, from the tokens file it names), the strip the sender's legal
 * line prints in, the labels the preview shows on each, and what an uploaded file must be. A copy; the latest version when
 * none is named, null for a version this catalogue does not hold. Rects are on the trim, as every rect in this package.
 */
export function uploadZones(version?: number): UploadZones | null {
  return uploadZonesForVersion(version);
}

import { type Fit } from "./fit.js";
import { type Layout, type LayoutOptions } from "./layout.js";
import { type PrintedWords, type WordCheck, type WordField } from "./words.js";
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
/**
 * The one limit on an agent's legal words (RO-5, RE-37), in countChars: the largest count whose worst-case string fits every
 * entry's legal slot at 6 pt or more (vectors/fit.json shows it fits, and that one more does not). Rello counts against it
 * live on screen and on save.
 */
export declare const LEGAL_MAX_CHARS: number;
/** The legal words a new agent starts with (RO-5, Kelly 2026-12-18), with the agent's fills. The agent may change or clear them. */
export declare const LEGAL_DEFAULT: string;
/** The tokens file for a `cardTokens` number (a copy), or null when this catalogue holds none. An entry uses `tokensFor(entry.cardTokens)`. */
export declare function tokensFor(cardTokens: number): Tokens | null;
/** One published entry, or null when this catalogue has no (id, version). */
export declare function entry(id: string, version: number): DesignEntry | null;
/** The words fields an entry's agent can edit, in drawing order: "headline", "note", then (schema 2) each words field. */
export declare function wordFields(e: DesignEntry): string[];
/**
 * Whether the picker offers this entry: it is not in catalogue/retired.v1.json (4a, KA 14:45Z). Retirement lives outside
 * the hashed entry, so a retired version keeps its sha and an approved mailing pinned to it still prints. `retired`
 * defaults to this catalogue's list.
 */
export declare function isSelectable(e: DesignEntry, retired?: readonly string[]): boolean;
/** sha256 (hex) of the entry's canonical JSON: what an approved mailing pins and published.lock.json records. */
export declare function entrySha256(e: DesignEntry): string;
/** The sanitising rule (§4.3): what Rello saves and Report-Engine draws. */
export declare function sanitize(text: string): string;
/**
 * Check an agent's headline, note or legal words for an entry's slot (§4.3, RO-5). Refuses only: empty (not the legal words,
 * which may be cleared), a line break in a headline, too long, an unknown fill, a stray brace, a character the font can't
 * print, lender words (not in the legal words; HA-3772: also as the words would print with any of their fills missing).
 */
export declare function checkWords(e: DesignEntry, field: WordField, text: string): WordCheck;
/**
 * Apply the fills; a fill with no value drops out (§4.3), with its phrases. The headline and note take the home's fills
 * (the default); the legal words take the agent's (`field` "legal": {agent name}, {brokerage}, {number}).
 */
export declare function fillWords(text: string, values: FillValues, field?: WordField): string;
/** The lender words' case-fold (tokens.words.lenderFold): what checkWords matches lenderPhrases against, after sanitising. */
export declare function lenderFold(text: string): string;
/**
 * What a slot prints for one home (§4.3 at render, HA-3758): the agent's words with the fills that can print, or the entry's
 * default for the mailing's kind with every fill missing. Never refuses a card; `words` is Report-Engine's render fact.
 */
export declare function printedWords(e: DesignEntry, kind: "farm" | "sphere", field: WordField, text: string, values: FillValues): PrintedWords;
/**
 * The largest size from maxPt down to minPt (0.5 pt steps) at which the words fit the layer, and its lines, as printed
 * (schema 2: `case: "upper"` applied, `tracking` counted). Never throws on words: a glyph the font lacks is
 * { fits: false, reason: "cannot_print" }. Measured with the latest fonts, which hold every face unchanged.
 */
export declare function fitText(layer: TextLayer | SenderLayer | DataLayer | {
    type: string;
}, text: string): Fit;
/**
 * The entry resolved for drawing with a colour set (the first when none is named); `{ equalHousingLogo: false }` leaves the
 * mark out; `{ data: {...} }` (schema 2) leaves out the data layers this card has no data for, with their `onlyWith` layers.
 */
export declare function layoutPoints(e: DesignEntry, colourSetId?: string, options?: LayoutOptions): Layout;
/**
 * The zones printed over an agent's own uploaded design (RE-36 U-11, "Your own design"): the postal zones painted white on the
 * message side (Stannp's address box and the USPS barcode strip, from the tokens file it names), the strip the sender's legal
 * line prints in, the labels the preview shows on each, and what an uploaded file must be. A copy; the latest version when
 * none is named, null for a version this catalogue does not hold. Rects are on the trim, as every rect in this package.
 */
export declare function uploadZones(version?: number): UploadZones | null;
//# sourceMappingURL=index.d.ts.map
import { type Fit } from "./fit.js";
import { type Layout } from "./layout.js";
import { type WordCheck } from "./words.js";
import type { DesignEntry, FillValues, SenderLayer, TextLayer } from "./types.js";
export type * from "./types.js";
export type { Fit, Layout, WordCheck };
export type { ResolvedLayer } from "./layout.js";
export type { WordProblem } from "./words.js";
export { CatalogueError, loadCatalogue } from "./catalogue.js";
export { canonicalJson, prettyJson } from "./canonical.js";
export { sha256Hex } from "./sha256.js";
export { countChars } from "./words.js";
export { contrastRatio, lockHistoryProblems, lockProblems, validateEntry } from "./validate.js";
/** One published entry, or null when this catalogue has no (id, version). */
export declare function entry(id: string, version: number): DesignEntry | null;
/** sha256 (hex) of the entry's canonical JSON: what an approved mailing pins and published.lock.json records. */
export declare function entrySha256(e: DesignEntry): string;
/** The sanitising rule (§4.3): what Rello saves and Report-Engine draws. */
export declare function sanitize(text: string): string;
/** Check an agent's headline or note for an entry's slot (§4.3). Refuses only: empty, too long, an unknown fill, a character the font can't print, lender words. */
export declare function checkWords(e: DesignEntry, field: "headline" | "note", text: string): WordCheck;
/** Apply the fills for one home; a fill with no value drops out (§4.3). */
export declare function fillWords(text: string, values: FillValues): string;
/** The largest size from maxPt down to minPt (0.5 pt steps) at which the words fit the layer, and its lines. */
export declare function fitText(layer: TextLayer | SenderLayer | {
    type: string;
}, text: string): Fit;
/** The entry resolved for drawing with a colour set (the first when none is named). */
export declare function layoutPoints(e: DesignEntry, colourSetId?: string): Layout;
//# sourceMappingURL=index.d.ts.map
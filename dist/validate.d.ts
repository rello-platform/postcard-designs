import type { CardType, ColourSet, DataChartSlot, DataImageSlot, DataTextSlot, DesignEntry, Fonts, Layer, Problem, Rect, Tokens, UploadZones } from "./types.js";
export declare const intersects: (a: Rect, b: Rect) => boolean;
export declare const covers: (o: Rect, i: Rect) => boolean;
/**
 * Rect i lies inside rect o with its corners rounded by radius (0 <= radius <= half o's short side), corner arcs included
 * (HA-3757). The rounded rect is every point within `radius` of the rect of the arc centres, and it is convex, so i is
 * inside when its four corners are. A millionth of a point is allowed for floating-point rounding at the boundary.
 */
export declare function insideRounded(o: Rect, radius: number, i: Rect): boolean;
export declare function resolveColour(c: string, set: ColourSet): string;
/** WCAG 2 contrast ratio of two "#RRGGBB" colours. */
export declare function contrastRatio(a: string, b: string): number;
export declare const DATA_TEXT: readonly DataTextSlot[];
export declare const DATA_IMAGE: readonly DataImageSlot[];
export declare const DATA_CHART: readonly DataChartSlot[];
/** The data slots whose printed words can hold a ZIP (homePlace: "City, ST 84121"): never below tokens.zipRule.belowY on the back. */
export declare const DATA_WITH_ZIP: readonly DataTextSlot[];
export declare const CARD_TYPES: readonly CardType[];
/** The rect a layer marks on the card: a QR code's tile, a stroke's box (its points, half its width, its arrowhead), an image with its ring. */
export declare function rectOf(l: Layer): Rect;
export declare function validateEntry(e: unknown, tokens: Tokens, fonts: Fonts): Problem[];
/** The published files an entry is drawn with, keyed by their lock path (H-2665). */
export declare function publishedFiles(f: PublishedFileSet): Record<string, unknown>;
/** The files the lock pins besides entries: every tokens and fonts file, and (RE-36 U-11) every upload-zones file. */
export interface PublishedFileSet {
    tokens: Tokens | Tokens[];
    fonts: Fonts | Fonts[];
    uploadZones?: UploadZones | UploadZones[];
}
/**
 * Every entry has a lock line holding the sha256 of its canonical JSON, and every lock line has its entry. The same for the
 * tokens and fonts files (H-2665): each has a line holding the sha256 of its canonical JSON, and every files line names a
 * file given here. Tokens must name the fonts version they draw with.
 */
export declare function lockProblems(designs: DesignEntry[], lock: unknown, files: PublishedFileSet): Problem[];
/** An older lock's every line, entries and files, is in the newer lock, unchanged. */
export declare function lockHistoryProblems(older: unknown, newer: unknown, label: string): Problem[];
/** Every retired name is a published entry of this catalogue, named once. */
export declare function retiredProblems(retired: unknown, designs: DesignEntry[]): Problem[];
/** The retired list only grows: every name in an older list is still in the newer one. Adding a name is allowed. */
export declare function retiredHistoryProblems(older: unknown, newer: unknown, label: string): Problem[];
/**
 * An upload-zones file (RE-36 U-11) against the tokens it names, that tokens' fonts and the catalogue's entries:
 *   - only upload-zones v1 is checked as v1: any other uploadZonesVersion is refused (upload_version), never held to v1's rules;
 *   - the strict v1 shape first (upload_shape): every key present and of its type, every number finite, no other key. Nothing
 *     below runs on a file that fails it, so no rule compares a missing number (AUDIT 171 HA-4329);
 *   - the v1 values: the knock-out white, no zone on the front (the picture side is uncovered), a PDF of one page, the kinds
 *     PDF/PNG/JPEG, 20 MB, 1 % of aspect, 300 ppi best, the legal words black; the minimum ppi the catalogue's one
 *     photoSlot.minEffectivePpi at the zones' tokens (HA-4330..4332); and, on its own, bestPpi never below minEffectivePpi
 *     (HA-4347), whatever that minimum is;
 *   - its geometry is the tokens' geometry, its page the trim plus the bleed on every side, and the accepted size that page in
 *     inches, the pixel sizes that size at minEffectivePpi and bestPpi;
 *   - the message side's cover zones are the tokens' noArtZones.back, rect for rect, so the postal rule has one source;
 *   - the legal strip lies inside the safe area, below the ZIP line (zipRule.belowY: the legal line carries no ZIP), and
 *     touches no cover zone; its holdsLines is the whole lines at minPt in the inset rect, and both its measured worst
 *     sentence and the legal words' own limit (legalMaxChars' worst case, as every entry's legal slot) fit in those lines;
 *   - every zone has a label word.
 */
export declare function uploadZonesProblems(file: unknown, tokens: Tokens, fonts: Fonts, designs: readonly DesignEntry[]): Problem[];
//# sourceMappingURL=validate.d.ts.map
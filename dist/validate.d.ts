import type { CardType, ColourSet, DataChartSlot, DataImageSlot, DataTextSlot, DesignEntry, Fonts, Layer, Problem, Rect, Tokens } from "./types.js";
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
export declare function publishedFiles(f: {
    tokens: Tokens | Tokens[];
    fonts: Fonts | Fonts[];
}): Record<string, unknown>;
/**
 * Every entry has a lock line holding the sha256 of its canonical JSON, and every lock line has its entry. The same for the
 * tokens and fonts files (H-2665): each has a line holding the sha256 of its canonical JSON, and every files line names a
 * file given here. Tokens must name the fonts version they draw with.
 */
export declare function lockProblems(designs: DesignEntry[], lock: unknown, files: {
    tokens: Tokens | Tokens[];
    fonts: Fonts | Fonts[];
}): Problem[];
/** An older lock's every line, entries and files, is in the newer lock, unchanged. */
export declare function lockHistoryProblems(older: unknown, newer: unknown, label: string): Problem[];
/** Every retired name is a published entry of this catalogue, named once. */
export declare function retiredProblems(retired: unknown, designs: DesignEntry[]): Problem[];
/** The retired list only grows: every name in an older list is still in the newer one. Adding a name is allowed. */
export declare function retiredHistoryProblems(older: unknown, newer: unknown, label: string): Problem[];
//# sourceMappingURL=validate.d.ts.map
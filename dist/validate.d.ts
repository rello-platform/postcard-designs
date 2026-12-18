import type { ColourSet, DesignEntry, Fonts, Problem, Rect, Tokens } from "./types.js";
export declare const intersects: (a: Rect, b: Rect) => boolean;
export declare const covers: (o: Rect, i: Rect) => boolean;
export declare function resolveColour(c: string, set: ColourSet): string;
/** WCAG 2 contrast ratio of two "#RRGGBB" colours. */
export declare function contrastRatio(a: string, b: string): number;
export declare function validateEntry(e: unknown, tokens: Tokens, fonts: Fonts): Problem[];
/** Every entry has a lock line holding the sha256 of its canonical JSON; every lock line has its entry. */
export declare function lockProblems(designs: DesignEntry[], lock: unknown): Problem[];
/** An older lock's every line is in the newer lock, unchanged. */
export declare function lockHistoryProblems(older: unknown, newer: unknown, label: string): Problem[];
//# sourceMappingURL=validate.d.ts.map
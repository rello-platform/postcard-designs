import type { DataLayer, Fonts, LabelLayer, SenderLayer, TextLayer, TextSetting, Tokens } from "./types.js";
export interface Fit {
    fits: boolean;
    /** The largest size that fits, or null. */
    pt: number | null;
    lines: string[];
    /** null when the words fit; otherwise why not. */
    reason: null | "cannot_print" | "does_not_fit";
}
type Sized = Pick<TextLayer | SenderLayer | DataLayer, "rect" | "font" | "maxPt" | "minPt" | "lineHeight" | "maxLines"> & Pick<TextSetting, "case" | "tracking">;
type UpperMap = NonNullable<Tokens["type"]["upperMap"]>;
/**
 * Schema 2's `case: "upper"` (tokens v3 on): each code point in a [lo, hi, to] range of tokens.type.upperMap becomes
 * to + (c - lo); every other code point prints as typed. Data, so every port sets the same capitals. Without "upper" the
 * text is returned as it is.
 */
export declare function caseWith(text: string, setting: Pick<TextSetting, "case">, upperMap: UpperMap | undefined): string;
/**
 * Whether one word, as printed in the layer (its case and tracking), is wider than the layer at `pt`: true or false, or
 * null when the font cannot print it. Measured as fitTextWith measures the same layer (a layer with neither setting exactly
 * as schema 1 always has).
 */
export declare function wordWiderWith(layer: Sized, word: string, pt: number, fonts: Fonts, upperMap?: UpperMap): boolean | null;
/** A label (schema 2): its fixed words on one line at its pt, as printed (case, tracking), fit its rect's width, and the rect holds the line (pt x 1.25). */
export declare function labelFitsWith(l: LabelLayer, fonts: Fonts, upperMap?: UpperMap): boolean;
/**
 * The worst-case words of n characters for a limit (vectors/fit.json, as the note's 320 is shown): the first n characters
 * of "Mmm wow Mmm wow ...", with a final space made "M", so countChars is exactly n.
 */
export declare function worstCaseText(n: number): string;
/** The width of s in font units, or null if the font has no glyph for one of its code points. */
export declare function unitsOf(advances: Record<string, number>, s: string): number | null;
export declare function fitTextWith(layer: Sized, text: string, fonts: Fonts, upperMap?: UpperMap): Fit;
export {};
//# sourceMappingURL=fit.d.ts.map
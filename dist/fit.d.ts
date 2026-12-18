import type { Fonts, SenderLayer, TextLayer } from "./types.js";
export interface Fit {
    fits: boolean;
    /** The largest size that fits, or null. */
    pt: number | null;
    lines: string[];
    /** null when the words fit; otherwise why not. */
    reason: null | "cannot_print" | "does_not_fit";
}
type Sized = Pick<TextLayer | SenderLayer, "rect" | "font" | "maxPt" | "minPt" | "lineHeight" | "maxLines">;
/** The width of s in font units, or null if the font has no glyph for one of its code points. */
export declare function unitsOf(advances: Record<string, number>, s: string): number | null;
export declare function fitTextWith(layer: Sized, text: string, fonts: Fonts): Fit;
export {};
//# sourceMappingURL=fit.d.ts.map
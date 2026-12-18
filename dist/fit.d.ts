import type { Fonts, SenderLayer, TextLayer } from "./types.js";
export interface Fit {
    fits: boolean;
    /** The largest size that fits, or null. */
    pt: number | null;
    lines: string[];
}
type Sized = Pick<TextLayer | SenderLayer, "rect" | "font" | "maxPt" | "minPt" | "lineHeight" | "maxLines">;
export declare function fitTextWith(layer: Sized, text: string, fonts: Fonts): Fit;
export {};
//# sourceMappingURL=fit.d.ts.map
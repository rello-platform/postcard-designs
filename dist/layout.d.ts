import type { ColourSet, DesignEntry, Layer, Rect, Tokens } from "./types.js";
export type ResolvedLayer = Layer & {
    /** The rect to draw: the layer's rect, with each edge on the trim edge pushed out to the bleed edge when bleed is true. */
    drawRect: Rect;
    /** Fill, text, sender and mark: the colour with any @reference resolved. */
    colour?: string;
    /** Photo: the colour printed when the photo is left out. */
    fallbackColour?: string;
};
export interface Layout {
    units: "pt";
    trim: {
        w: number;
        h: number;
    };
    bleed: number;
    safe: Rect;
    colourSet: ColourSet;
    front: ResolvedLayer[];
    back: ResolvedLayer[];
    noArtZones: {
        back: Rect[];
    };
}
/** The agent's layout choices. `equalHousingLogo` (default true): false leaves the Equal Housing mark out; nothing else moves. */
export interface LayoutOptions {
    equalHousingLogo?: boolean;
}
export declare function layoutWith(e: DesignEntry, colourSetId: string | undefined, tokens: Tokens, options?: LayoutOptions): Layout;
//# sourceMappingURL=layout.d.ts.map
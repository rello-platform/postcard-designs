import type { ColourSet, DesignEntry, Layer, Rect, Tokens } from "./types.js";
export type ResolvedLayer = Layer & {
    /** The rect to draw: the layer's rect, with each edge on the trim edge pushed out to the bleed edge when bleed is true. */
    drawRect: Rect;
    /** Fill, text and sender: the colour with any @reference resolved. */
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
export declare function layoutWith(e: DesignEntry, colourSetId: string | undefined, tokens: Tokens): Layout;
//# sourceMappingURL=layout.d.ts.map
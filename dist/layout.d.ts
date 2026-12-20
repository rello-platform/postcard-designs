import type { ColourSet, DataSlot, DesignEntry, Layer, Rect, Tokens } from "./types.js";
export type ResolvedLayer = Layer & {
    /**
     * The rect to draw: the layer's rect, with each edge on the trim edge pushed out to the bleed edge when bleed is true.
     * A QR code's tile; a stroke's box (its points, half its width, its arrowhead).
     */
    drawRect: Rect;
    /** Every layer with a colour (fill, text, sender, mark, label, data, frame, stroke, chart): the colour with any @reference resolved. */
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
/**
 * The agent's layout choices. `equalHousingLogo` (default true): false leaves the Equal Housing mark out; nothing else moves.
 * `data` (schema 2): which data slots this card has. Given, a data, image or chart layer whose slot is not `true` is left
 * out, and so is every layer whose `onlyWith` names such a slot; the rest of the card prints and nothing moves (KA 1494: no
 * gate, no invented value). Not given (the designer's preview with sample data), every layer is drawn.
 */
export interface LayoutOptions {
    equalHousingLogo?: boolean;
    data?: Partial<Record<DataSlot, boolean>>;
}
export declare function layoutWith(e: DesignEntry, colourSetId: string | undefined, tokens: Tokens, options?: LayoutOptions): Layout;
//# sourceMappingURL=layout.d.ts.map
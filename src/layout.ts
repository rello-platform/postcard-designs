// layoutPoints: an entry resolved for drawing (the designer's preview; Report-Engine draws from the same numbers).

import { resolveColour } from "./validate.js";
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
  trim: { w: number; h: number };
  bleed: number;
  safe: Rect;
  colourSet: ColourSet;
  front: ResolvedLayer[];
  back: ResolvedLayer[];
  noArtZones: { back: Rect[] };
}

/** The agent's layout choices. `equalHousingLogo` (default true): false leaves the Equal Housing mark out; nothing else moves. */
export interface LayoutOptions {
  equalHousingLogo?: boolean;
}

export function layoutWith(e: DesignEntry, colourSetId: string | undefined, tokens: Tokens, options: LayoutOptions = {}): Layout {
  const eho = options.equalHousingLogo;
  if (eho !== undefined && typeof eho !== "boolean") throw new Error(`layoutPoints: equalHousingLogo must be true or false, not ${JSON.stringify(eho)}`);
  const shown = (l: Layer) => !(l.type === "mark" && eho === false);
  const set = colourSetId === undefined ? e.colourSets[0] : e.colourSets.find((c) => c.id === colourSetId);
  if (!set) throw new Error(`${e.id}@${e.version} has no colour set ${JSON.stringify(colourSetId)} (it has ${e.colourSets.map((c) => c.id).join(", ")})`);
  const g = tokens.geometry;
  const extend = (r: Rect, bleed: boolean): Rect => {
    if (!bleed) return { ...r };
    const left = r.x === 0 ? g.bleed : 0, top = r.y === 0 ? g.bleed : 0;
    const right = r.x + r.w === g.trimW ? g.bleed : 0, bottom = r.y + r.h === g.trimH ? g.bleed : 0;
    return { x: r.x - left, y: r.y - top, w: r.w + left + right, h: r.h + top + bottom };
  };
  const resolve = (l: Layer): ResolvedLayer => {
    const copy = JSON.parse(JSON.stringify(l)) as ResolvedLayer;
    if (copy.type === "qr") {
      copy.drawRect = { ...copy.tile.rect };
      copy.tile.colour = resolveColour(copy.tile.colour, set);
      copy.caption.colour = resolveColour(copy.caption.colour, set);
      return copy;
    }
    copy.drawRect = extend(copy.rect, "bleed" in copy ? copy.bleed : false);
    if (copy.type === "fill" || copy.type === "text" || copy.type === "sender" || copy.type === "mark") copy.colour = resolveColour(copy.colour, set);
    if (copy.type === "photo" && e.photoSlot.mode !== "none") copy.fallbackColour = resolveColour(e.photoSlot.fallbackColour, set);
    return copy;
  };
  return {
    units: "pt",
    trim: { w: g.trimW, h: g.trimH },
    bleed: g.bleed,
    safe: { x: g.safeInset, y: g.safeInset, w: g.trimW - 2 * g.safeInset, h: g.trimH - 2 * g.safeInset },
    colourSet: { ...set },
    front: e.front.layers.filter(shown).map(resolve),
    back: e.back.layers.filter(shown).map(resolve),
    noArtZones: { back: tokens.noArtZones.back.map((z) => ({ ...z.rect })) },
  };
}

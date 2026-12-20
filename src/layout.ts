// layoutPoints: an entry resolved for drawing (the designer's preview; Report-Engine draws from the same numbers).

import { DATA_CHART, DATA_IMAGE, DATA_TEXT, rectOf, resolveColour } from "./validate.js";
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
  trim: { w: number; h: number };
  bleed: number;
  safe: Rect;
  colourSet: ColourSet;
  front: ResolvedLayer[];
  back: ResolvedLayer[];
  noArtZones: { back: Rect[] };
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

const DATA_SLOTS: readonly string[] = [...DATA_TEXT, ...DATA_IMAGE, ...DATA_CHART];

export function layoutWith(e: DesignEntry, colourSetId: string | undefined, tokens: Tokens, options: LayoutOptions = {}): Layout {
  const eho = options.equalHousingLogo;
  if (eho !== undefined && typeof eho !== "boolean") throw new Error(`layoutPoints: equalHousingLogo must be true or false, not ${JSON.stringify(eho)}`);
  const data = options.data;
  if (data !== undefined) {
    if (data === null || typeof data !== "object" || Array.isArray(data)) throw new Error(`layoutPoints: data must be an object of data slot -> true/false, not ${JSON.stringify(data)}`);
    for (const [k, v] of Object.entries(data)) {
      if (!DATA_SLOTS.includes(k)) throw new Error(`layoutPoints: ${JSON.stringify(k)} is not a data slot (${DATA_SLOTS.join(", ")})`);
      if (typeof v !== "boolean") throw new Error(`layoutPoints: data.${k} must be true or false, not ${JSON.stringify(v)}`);
    }
  }
  const has = (slot: DataSlot) => data === undefined || data[slot] === true;
  const shown = (l: Layer) => {
    if (l.type === "mark" && eho === false) return false;
    if ((l.type === "data" || l.type === "image" || l.type === "chart") && !has(l.data)) return false;
    if ("onlyWith" in l && l.onlyWith !== undefined && !has(l.onlyWith)) return false;
    return true;
  };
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
      if (copy.caption) copy.caption.colour = resolveColour(copy.caption.colour, set);
      return copy;
    }
    if (copy.type === "stroke") {
      copy.drawRect = { ...rectOf(copy) };
      copy.colour = resolveColour(copy.colour, set);
      return copy;
    }
    copy.drawRect = extend(copy.rect, "bleed" in copy ? copy.bleed === true : false);
    if (copy.type === "chart") copy.highlight = resolveColour(copy.highlight, set);
    if (copy.type === "image" && copy.ring) copy.ring.colour = resolveColour(copy.ring.colour, set);
    if ("colour" in copy && typeof copy.colour === "string") copy.colour = resolveColour(copy.colour, set);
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

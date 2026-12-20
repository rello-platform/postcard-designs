// layoutPoints: an entry resolved for drawing (the designer's preview; Report-Engine draws from the same numbers).
import { DATA_CHART, DATA_IMAGE, DATA_TEXT, rectOf, resolveColour } from "./validate.js";
const DATA_SLOTS = [...DATA_TEXT, ...DATA_IMAGE, ...DATA_CHART];
export function layoutWith(e, colourSetId, tokens, options = {}) {
    const eho = options.equalHousingLogo;
    if (eho !== undefined && typeof eho !== "boolean")
        throw new Error(`layoutPoints: equalHousingLogo must be true or false, not ${JSON.stringify(eho)}`);
    const data = options.data;
    if (data !== undefined) {
        if (data === null || typeof data !== "object" || Array.isArray(data))
            throw new Error(`layoutPoints: data must be an object of data slot -> true/false, not ${JSON.stringify(data)}`);
        for (const [k, v] of Object.entries(data)) {
            if (!DATA_SLOTS.includes(k))
                throw new Error(`layoutPoints: ${JSON.stringify(k)} is not a data slot (${DATA_SLOTS.join(", ")})`);
            if (typeof v !== "boolean")
                throw new Error(`layoutPoints: data.${k} must be true or false, not ${JSON.stringify(v)}`);
        }
    }
    const has = (slot) => data === undefined || data[slot] === true;
    const shown = (l) => {
        if (l.type === "mark" && eho === false)
            return false;
        if ((l.type === "data" || l.type === "image" || l.type === "chart") && !has(l.data))
            return false;
        if ("onlyWith" in l && l.onlyWith !== undefined && !has(l.onlyWith))
            return false;
        return true;
    };
    const set = colourSetId === undefined ? e.colourSets[0] : e.colourSets.find((c) => c.id === colourSetId);
    if (!set)
        throw new Error(`${e.id}@${e.version} has no colour set ${JSON.stringify(colourSetId)} (it has ${e.colourSets.map((c) => c.id).join(", ")})`);
    const g = tokens.geometry;
    const extend = (r, bleed) => {
        if (!bleed)
            return { ...r };
        const left = r.x === 0 ? g.bleed : 0, top = r.y === 0 ? g.bleed : 0;
        const right = r.x + r.w === g.trimW ? g.bleed : 0, bottom = r.y + r.h === g.trimH ? g.bleed : 0;
        return { x: r.x - left, y: r.y - top, w: r.w + left + right, h: r.h + top + bottom };
    };
    const resolve = (l) => {
        const copy = JSON.parse(JSON.stringify(l));
        if (copy.type === "qr") {
            copy.drawRect = { ...copy.tile.rect };
            copy.tile.colour = resolveColour(copy.tile.colour, set);
            if (copy.caption)
                copy.caption.colour = resolveColour(copy.caption.colour, set);
            return copy;
        }
        if (copy.type === "stroke") {
            copy.drawRect = { ...rectOf(copy) };
            copy.colour = resolveColour(copy.colour, set);
            return copy;
        }
        copy.drawRect = extend(copy.rect, "bleed" in copy ? copy.bleed === true : false);
        if (copy.type === "chart")
            copy.highlight = resolveColour(copy.highlight, set);
        if (copy.type === "image" && copy.ring)
            copy.ring.colour = resolveColour(copy.ring.colour, set);
        if ("colour" in copy && typeof copy.colour === "string")
            copy.colour = resolveColour(copy.colour, set);
        if (copy.type === "photo" && e.photoSlot.mode !== "none")
            copy.fallbackColour = resolveColour(e.photoSlot.fallbackColour, set);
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

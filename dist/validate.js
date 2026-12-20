// The catalogue's rules (RE-36 §4.1, §6 U-1 tests 1-7). loadCatalogue() runs every one of them, so no consumer can load a
// catalogue that breaks one; the tests run them on the catalogue and on broken fixtures.
import { canonicalJson } from "./canonical.js";
import { caseWith, fitTextWith, labelFitsWith, worstCaseText } from "./fit.js";
import { sha256Hex } from "./sha256.js";
import { checkWordsWith, fillWordsWith, lenderFoldWith, sanitizeWith, slotOf } from "./words.js";
// ── small helpers ──────────────────────────────────────────────────────────────────────────────────────────────────
const HEX = /^#[0-9A-F]{6}$/;
const REF = /^@(bg|ink|accent)$/;
const isObj = (v) => typeof v === "object" && v !== null && !Array.isArray(v);
const isNum = (v) => typeof v === "number" && Number.isFinite(v);
const isPosInt = (v) => Number.isInteger(v) && v > 0;
const isHalf = (v) => isNum(v) && v > 0 && Number.isInteger(v * 2);
const isText = (v) => typeof v === "string" && v.trim() !== "";
export const intersects = (a, b) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
export const covers = (o, i) => o.x <= i.x && o.y <= i.y && o.x + o.w >= i.x + i.w && o.y + o.h >= i.y + i.h;
/**
 * Rect i lies inside rect o with its corners rounded by radius (0 <= radius <= half o's short side), corner arcs included
 * (HA-3757). The rounded rect is every point within `radius` of the rect of the arc centres, and it is convex, so i is
 * inside when its four corners are. A millionth of a point is allowed for floating-point rounding at the boundary.
 */
export function insideRounded(o, radius, i) {
    if (!covers(o, i))
        return false;
    if (radius <= 0)
        return true;
    for (const [x, y] of [[i.x, i.y], [i.x + i.w, i.y], [i.x, i.y + i.h], [i.x + i.w, i.y + i.h]]) {
        const cx = Math.min(Math.max(x, o.x + radius), o.x + o.w - radius);
        const cy = Math.min(Math.max(y, o.y + radius), o.y + o.h - radius);
        if ((x - cx) ** 2 + (y - cy) ** 2 > radius * radius + 1e-6)
            return false;
    }
    return true;
}
export function resolveColour(c, set) {
    if (c === "@bg")
        return set.bg;
    if (c === "@ink")
        return set.ink;
    if (c === "@accent")
        return set.accent;
    return c;
}
/** WCAG 2 contrast ratio of two "#RRGGBB" colours. */
export function contrastRatio(a, b) {
    const lum = (hex) => {
        const ch = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);
        const lin = ch.map((c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
        return 0.2126 * lin[0] + 0.7152 * lin[1] + 0.0722 * lin[2];
    };
    const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p);
    return (x + 0.05) / (y + 0.05);
}
// ── the schema (test 1): every key known, every required key present, every value the right type ───────────────────
/** Schema 1: the seven kinds v1/v2 entries use (schema 2 is LAYER_KEYS_2). */
const LAYER_KEYS = {
    fill: { required: ["type", "id", "rect", "colour", "bleed"], optional: ["radius"] },
    photo: { required: ["type", "id", "rect", "bleed"], optional: [] },
    fade: { required: ["type", "id", "rect", "edge", "bleed"], optional: [] },
    text: { required: ["type", "id", "slot", "rect", "font", "colour", "maxPt", "minPt", "lineHeight", "maxLines"], optional: ["maxChars", "template"] },
    qr: { required: ["type", "id", "rect", "tile", "caption"], optional: [] },
    sender: { required: ["type", "id", "content", "rect", "font", "colour", "maxPt", "minPt", "lineHeight", "maxLines"], optional: [] },
    mark: { required: ["type", "id", "mark", "rect", "colour"], optional: [] },
};
const ENTRY_KEYS = ["id", "key", "name", "version", "cardTokens", "description", "photoSlot", "colourSets", "front", "back", "defaults"];
const FONTS = ["display", "text", "textBold"];
function schema(e, where) {
    const out = [];
    const keys = (o, path, required, optional = []) => {
        for (const k of required)
            if (!(k in o))
                out.push(`${path}.${k} is missing`);
        for (const k of Object.keys(o))
            if (!required.includes(k) && !optional.includes(k))
                out.push(`${path}.${k} is not a known key`);
    };
    const rect = (r, path) => {
        if (!isObj(r))
            return out.push(`${path} must be a rect {x, y, w, h}`);
        keys(r, path, ["x", "y", "w", "h"]);
        for (const k of ["x", "y"])
            if (k in r && !isNum(r[k]))
                out.push(`${path}.${k} must be a number`);
        for (const k of ["w", "h"])
            if (k in r && !(isNum(r[k]) && r[k] > 0))
                out.push(`${path}.${k} must be a positive number`);
    };
    const colour = (c, path) => {
        if (typeof c !== "string" || !(HEX.test(c) || REF.test(c)))
            out.push(`${path} must be "#RRGGBB" (upper case) or @bg, @ink, @accent`);
    };
    const sized = (l, path) => {
        if (!FONTS.includes(l.font))
            out.push(`${path}.font must be one of ${FONTS.join(", ")}`);
        colour(l.colour, `${path}.colour`);
        for (const k of ["maxPt", "minPt"])
            if (k in l && !(isNum(l[k]) && l[k] > 0))
                out.push(`${path}.${k} must be a positive number`);
        if (isNum(l.maxPt) && isNum(l.minPt) && l.minPt > l.maxPt)
            out.push(`${path}.minPt is above maxPt`);
        if ("lineHeight" in l && !(isNum(l.lineHeight) && l.lineHeight > 0))
            out.push(`${path}.lineHeight must be a positive number`);
        if ("maxLines" in l && !isPosInt(l.maxLines))
            out.push(`${path}.maxLines must be a positive integer`);
    };
    if (!isObj(e))
        return [`${where}: an entry must be an object`];
    keys(e, "entry", ENTRY_KEYS);
    if ("id" in e && !(typeof e.id === "string" && /^[A-Z]$/.test(e.id)))
        out.push("entry.id must be one capital letter");
    if ("key" in e && !(typeof e.key === "string" && /^[a-z][a-z0-9-]*$/.test(e.key)))
        out.push("entry.key must be lower-case letters, digits and hyphens");
    if ("name" in e && !isText(e.name))
        out.push("entry.name must be words");
    if ("version" in e && !isPosInt(e.version))
        out.push("entry.version must be a positive integer");
    if ("cardTokens" in e && !isPosInt(e.cardTokens))
        out.push("entry.cardTokens must be a positive integer (the tokens version the entry is drawn with)");
    if ("description" in e && !isText(e.description))
        out.push("entry.description must be words");
    const ps = e.photoSlot;
    let photoMode;
    if ("photoSlot" in e) {
        if (!isObj(ps) || !["required", "optional", "none"].includes(ps.mode))
            out.push("entry.photoSlot.mode must be required, optional or none");
        else {
            photoMode = ps.mode;
            if (photoMode === "none")
                keys(ps, "entry.photoSlot", ["mode"]);
            else {
                keys(ps, "entry.photoSlot", ["mode", "fallbackColour", "minEffectivePpi"]);
                if ("fallbackColour" in ps)
                    colour(ps.fallbackColour, "entry.photoSlot.fallbackColour");
                if ("minEffectivePpi" in ps && !isPosInt(ps.minEffectivePpi))
                    out.push("entry.photoSlot.minEffectivePpi must be a positive integer");
            }
        }
    }
    if ("colourSets" in e) {
        if (!Array.isArray(e.colourSets) || e.colourSets.length === 0)
            out.push("entry.colourSets must be a list of at least one");
        else {
            const seen = new Set();
            e.colourSets.forEach((c, i) => {
                const p = `entry.colourSets[${i}]`;
                if (!isObj(c))
                    return out.push(`${p} must be an object`);
                keys(c, p, ["id", "name", "bg", "ink", "accent"]);
                if (!(typeof c.id === "string" && /^[a-z][a-z0-9-]*$/.test(c.id)))
                    out.push(`${p}.id must be lower-case letters, digits and hyphens`);
                else if (seen.has(c.id))
                    out.push(`${p}.id ${c.id} is used twice`);
                else
                    seen.add(c.id);
                if (!isText(c.name))
                    out.push(`${p}.name must be words`);
                for (const k of ["bg", "ink", "accent"])
                    if (!(typeof c[k] === "string" && HEX.test(c[k])))
                        out.push(`${p}.${k} must be "#RRGGBB" (upper case)`);
            });
        }
    }
    if ("defaults" in e) {
        const d = e.defaults;
        if (!isObj(d))
            out.push("entry.defaults must be an object");
        else {
            keys(d, "defaults", ["farm", "sphere"]);
            for (const kind of ["farm", "sphere"]) {
                const w = d[kind];
                if (!(kind in d))
                    continue;
                if (!isObj(w)) {
                    out.push(`defaults.${kind} must be an object`);
                    continue;
                }
                keys(w, `defaults.${kind}`, ["headline", "note"]);
                for (const f of ["headline", "note"])
                    if (f in w && !isText(w[f]))
                        out.push(`defaults.${kind}.${f} must be words`);
            }
        }
    }
    const ids = new Set();
    const sides = {};
    for (const side of ["front", "back"]) {
        if (!(side in e))
            continue;
        const s = e[side];
        if (!isObj(s)) {
            out.push(`entry.${side} must be an object`);
            continue;
        }
        keys(s, `entry.${side}`, ["layers"]);
        if (!Array.isArray(s.layers) || s.layers.length === 0) {
            out.push(`entry.${side}.layers must be a list of at least one`);
            continue;
        }
        sides[side] = [];
        s.layers.forEach((l, i) => {
            const p = `${side}.layers[${i}]`;
            if (!isObj(l) || !(typeof l.type === "string" && l.type in LAYER_KEYS))
                return out.push(`${p}.type must be one of ${Object.keys(LAYER_KEYS).join(", ")}`);
            const t = l.type;
            keys(l, `${p} (${String(l.id)})`, LAYER_KEYS[t].required, LAYER_KEYS[t].optional);
            if (!(typeof l.id === "string" && /^[a-zA-Z][a-zA-Z0-9]*$/.test(l.id)))
                out.push(`${p}.id must be letters and digits`);
            else if (ids.has(l.id))
                out.push(`${p}.id ${l.id} is used twice in this entry`);
            else
                ids.add(l.id);
            if ("rect" in l)
                rect(l.rect, `${p}.rect`);
            if ("bleed" in l && typeof l.bleed !== "boolean")
                out.push(`${p}.bleed must be true or false`);
            if (t === "fill") {
                colour(l.colour, `${p}.colour`);
                if ("radius" in l && !(isNum(l.radius) && l.radius >= 0))
                    out.push(`${p}.radius must be a number >= 0`);
                else if ("radius" in l && isObj(l.rect) && isNum(l.rect.w) && isNum(l.rect.h) && l.radius > Math.min(l.rect.w, l.rect.h) / 2)
                    out.push(`${p}.radius must be at most half the rect's short side`);
            }
            if (t === "fade" && !["top", "bottom"].includes(l.edge))
                out.push(`${p}.edge must be top or bottom`);
            if (t === "text") {
                sized(l, p);
                if (!["headline", "note", "credit", "legal"].includes(l.slot))
                    out.push(`${p}.slot must be headline, note, credit or legal`);
                const words = l.slot === "headline" || l.slot === "note";
                if (words && !isPosInt(l.maxChars))
                    out.push(`${p} (${String(l.slot)}) needs maxChars, a positive integer`);
                if (!words && "maxChars" in l)
                    out.push(`${p} (${String(l.slot)}) takes no maxChars`);
                if (l.slot === "credit" && !(typeof l.template === "string" && l.template.includes("{photographer}")))
                    out.push(`${p} (credit) needs a template with {photographer}`);
                if (l.slot !== "credit" && "template" in l)
                    out.push(`${p} (${String(l.slot)}) takes no template`);
            }
            if (t === "mark") {
                if (l.mark !== "equalHousing")
                    out.push(`${p}.mark must be equalHousing`);
                colour(l.colour, `${p}.colour`);
            }
            if (t === "sender") {
                sized(l, p);
                if (!["nameAndBrokerage", "contact"].includes(l.content))
                    out.push(`${p}.content must be nameAndBrokerage or contact`);
            }
            if (t === "qr") {
                const tile = l.tile, cap = l.caption;
                if (!isObj(tile))
                    out.push(`${p}.tile must be an object`);
                else {
                    keys(tile, `${p}.tile`, ["rect", "colour", "radius"]);
                    rect(tile.rect, `${p}.tile.rect`);
                    colour(tile.colour, `${p}.tile.colour`);
                    if (!(isNum(tile.radius) && tile.radius >= 0))
                        out.push(`${p}.tile.radius must be a number >= 0`);
                    else if (isObj(tile.rect) && isNum(tile.rect.w) && isNum(tile.rect.h) && tile.radius > Math.min(tile.rect.w, tile.rect.h) / 2)
                        out.push(`${p}.tile.radius must be at most half the tile's short side`);
                }
                if (!isObj(cap))
                    out.push(`${p}.caption must be an object`);
                else {
                    keys(cap, `${p}.caption`, ["text", "rect", "font", "pt", "colour"]);
                    if (!isText(cap.text))
                        out.push(`${p}.caption.text must be words`);
                    rect(cap.rect, `${p}.caption.rect`);
                    if (!FONTS.includes(cap.font))
                        out.push(`${p}.caption.font must be one of ${FONTS.join(", ")}`);
                    if (!(isNum(cap.pt) && cap.pt > 0))
                        out.push(`${p}.caption.pt must be a positive number`);
                    colour(cap.colour, `${p}.caption.colour`);
                }
            }
            sides[side].push(l);
        });
    }
    // What each side must hold.
    const count = (side, pred) => (sides[side] ?? []).filter(pred).length;
    const exactly = (side, label, n, pred) => {
        if (!sides[side])
            return;
        const c = count(side, pred);
        if (c !== n)
            out.push(`${side} needs exactly ${n} ${label} (found ${c})`);
    };
    const slot = (s) => (l) => l.type === "text" && l.slot === s;
    exactly("front", "headline text layer", 1, slot("headline"));
    exactly("front", "qr layer", 1, (l) => l.type === "qr");
    exactly("front", "nameAndBrokerage sender layer", 1, (l) => l.type === "sender" && l.content === "nameAndBrokerage");
    for (const s of ["note", "credit", "legal"])
        exactly("front", `${s} text layer`, 0, slot(s));
    exactly("front", "contact sender layer", 0, (l) => l.type === "sender" && l.content === "contact");
    // The Equal Housing mark (RO-5): on the message side only. Every entry says where it goes; the agent may turn it off.
    exactly("front", "equalHousing mark layer", 0, (l) => l.type === "mark");
    exactly("back", "equalHousing mark layer", 1, (l) => l.type === "mark");
    exactly("back", "note text layer", 1, slot("note"));
    exactly("back", "legal text layer", 1, slot("legal"));
    exactly("back", "contact sender layer", 1, (l) => l.type === "sender" && l.content === "contact");
    exactly("back", "headline text layer", 0, slot("headline"));
    exactly("back", "qr layer", 0, (l) => l.type === "qr");
    exactly("back", "nameAndBrokerage sender layer", 0, (l) => l.type === "sender" && l.content === "nameAndBrokerage");
    exactly("back", "photo or fade layer", 0, (l) => l.type === "photo" || l.type === "fade");
    if (photoMode !== undefined) {
        const has = photoMode !== "none" ? 1 : 0;
        exactly("front", `photo layer (photoSlot.mode ${photoMode})`, has, (l) => l.type === "photo");
        exactly("back", `credit text layer (photoSlot.mode ${photoMode})`, has, slot("credit"));
    }
    return out;
}
// ── entry schema 2 (tokens v3 on: the v2 design language, KA 1494) ──────────────────────────────────────────────────
// Schema 1 above is unchanged, so every v1/v2 entry validates exactly as it did. Schema 2 adds layer kinds (label, data,
// image, chart, frame, stroke), the agent's further words (slot "words" + field), the text settings (case, tracking,
// align, valign), photo clips, optional QR captions, a per-entry cardType and the data slots (absent = left out).
// Frozen: a caller cannot change the catalogue's lists (as every function hands out copies).
export const DATA_TEXT = Object.freeze(["homeStreet", "homePlace", "homeValue", "lastSale", "taxBill", "agentEmail", "listingStreet", "listingPlace", "listingFacts", "listingPrice"]);
export const DATA_IMAGE = Object.freeze(["agentPortrait", "agentLogo", "listingPhoto1", "listingPhoto2"]);
export const DATA_CHART = Object.freeze(["salesByMonth"]);
const DATA_ALL = [...DATA_TEXT, ...DATA_IMAGE, ...DATA_CHART];
/** The data slots whose printed words can hold a ZIP (homePlace: "City, ST 84121"): never below tokens.zipRule.belowY on the back. */
export const DATA_WITH_ZIP = Object.freeze(["homePlace", "listingPlace"]);
export const CARD_TYPES = Object.freeze(["homeValues", "justListed", "neighbourIntro"]);
/** The fields that are not "words" fields: the request's own two, and the engine's two. */
const RESERVED_FIELDS = ["headline", "note", "legal", "credit"];
const SETTING = ["case", "tracking", "align", "valign"];
const SIZED = ["rect", "font", "colour", "maxPt", "minPt", "lineHeight", "maxLines"];
const LAYER_KEYS_2 = {
    fill: { required: ["type", "id", "rect", "colour", "bleed"], optional: ["radius", "onlyWith"] },
    photo: { required: ["type", "id", "rect", "bleed"], optional: ["clip", "mono"] },
    fade: { required: ["type", "id", "rect", "edge", "bleed"], optional: [] },
    text: { required: ["type", "id", "slot", ...SIZED], optional: ["maxChars", "template", "field", "onlyWith", ...SETTING] },
    qr: { required: ["type", "id", "rect", "tile"], optional: ["caption"] },
    sender: { required: ["type", "id", "content", ...SIZED], optional: SETTING },
    mark: { required: ["type", "id", "mark", "rect", "colour"], optional: [] },
    label: { required: ["type", "id", "text", "rect", "font", "pt", "colour"], optional: [...SETTING, "onlyWith"] },
    data: { required: ["type", "id", "data", ...SIZED], optional: [...SETTING, "blur"] },
    image: { required: ["type", "id", "data", "rect", "fit", "shape"], optional: ["align", "ring", "bleed"] },
    chart: { required: ["type", "id", "data", "rect", "bars", "gap", "colour", "highlight", "radius"], optional: [] },
    frame: { required: ["type", "id", "rect", "shape", "colour", "width", "bleed"], optional: ["onlyWith"] },
    stroke: { required: ["type", "id", "start", "segments", "colour", "width"], optional: ["dash", "head", "onlyWith"] },
};
/** Schema 2's sender contents: schema 1's two, and the name, the phone, the brokerage, and "{brokerage} · {phone}" alone. */
const SENDER_2 = ["nameAndBrokerage", "contact", "name", "phone", "brokerage", "brokerageAndPhone"];
const isPoint = (v) => Array.isArray(v) && v.length === 2 && v.every(isNum);
function schema2(e, fonts) {
    const out = [];
    const fontKeys = Object.keys(fonts.fonts);
    const keys = (o, path, required, optional = []) => {
        for (const k of required)
            if (!(k in o))
                out.push(`${path}.${k} is missing`);
        for (const k of Object.keys(o))
            if (!required.includes(k) && !optional.includes(k))
                out.push(`${path}.${k} is not a known key`);
    };
    const rect = (r, path) => {
        if (!isObj(r))
            return out.push(`${path} must be a rect {x, y, w, h}`);
        keys(r, path, ["x", "y", "w", "h"]);
        for (const k of ["x", "y"])
            if (k in r && !isNum(r[k]))
                out.push(`${path}.${k} must be a number`);
        for (const k of ["w", "h"])
            if (k in r && !(isNum(r[k]) && r[k] > 0))
                out.push(`${path}.${k} must be a positive number`);
    };
    const colour = (c, path) => {
        if (typeof c !== "string" || !(HEX.test(c) || REF.test(c)))
            out.push(`${path} must be "#RRGGBB" (upper case) or @bg, @ink, @accent`);
    };
    const font = (f, path) => {
        if (!(typeof f === "string" && fontKeys.includes(f)))
            out.push(`${path} must be one of ${fontKeys.join(", ")}`);
    };
    const setting = (l, path) => {
        if ("case" in l && l.case !== "upper")
            out.push(`${path}.case must be upper`);
        if ("tracking" in l && !(Number.isInteger(l.tracking) && l.tracking >= 0 && l.tracking <= 1000))
            out.push(`${path}.tracking must be an integer 0-1000 (1/1000 em)`);
        if ("align" in l && !["left", "center", "right"].includes(l.align))
            out.push(`${path}.align must be left, center or right`);
        if ("valign" in l && !["top", "bottom"].includes(l.valign))
            out.push(`${path}.valign must be top or bottom`);
    };
    const sized = (l, path) => {
        font(l.font, `${path}.font`);
        colour(l.colour, `${path}.colour`);
        for (const k of ["maxPt", "minPt"])
            if (k in l && !(isNum(l[k]) && l[k] > 0))
                out.push(`${path}.${k} must be a positive number`);
        if (isNum(l.maxPt) && isNum(l.minPt) && l.minPt > l.maxPt)
            out.push(`${path}.minPt is above maxPt`);
        if ("lineHeight" in l && !(isNum(l.lineHeight) && l.lineHeight > 0))
            out.push(`${path}.lineHeight must be a positive number`);
        if ("maxLines" in l && !isPosInt(l.maxLines))
            out.push(`${path}.maxLines must be a positive integer`);
        setting(l, path);
    };
    const onlyWith = (l, path) => {
        if ("onlyWith" in l && !DATA_ALL.includes(l.onlyWith))
            out.push(`${path}.onlyWith must be a data slot: ${DATA_ALL.join(", ")}`);
    };
    if (!isObj(e))
        return ["an entry must be an object"];
    keys(e, "entry", [...ENTRY_KEYS, "cardType"]);
    if ("id" in e && !(typeof e.id === "string" && /^[A-Z]$/.test(e.id)))
        out.push("entry.id must be one capital letter");
    if ("key" in e && !(typeof e.key === "string" && /^[a-z][a-z0-9-]*$/.test(e.key)))
        out.push("entry.key must be lower-case letters, digits and hyphens");
    if ("name" in e && !isText(e.name))
        out.push("entry.name must be words");
    if ("version" in e && !isPosInt(e.version))
        out.push("entry.version must be a positive integer");
    if ("cardTokens" in e && !isPosInt(e.cardTokens))
        out.push("entry.cardTokens must be a positive integer (the tokens version the entry is drawn with)");
    if ("cardType" in e && !CARD_TYPES.includes(e.cardType))
        out.push(`entry.cardType must be ${CARD_TYPES.join(", ")}`);
    if ("description" in e && !isText(e.description))
        out.push("entry.description must be words");
    const ps = e.photoSlot;
    let photoMode;
    if ("photoSlot" in e) {
        if (!isObj(ps) || !["required", "optional", "none"].includes(ps.mode))
            out.push("entry.photoSlot.mode must be required, optional or none");
        else {
            photoMode = ps.mode;
            if (photoMode === "none")
                keys(ps, "entry.photoSlot", ["mode"]);
            else {
                keys(ps, "entry.photoSlot", ["mode", "fallbackColour", "minEffectivePpi"]);
                if ("fallbackColour" in ps)
                    colour(ps.fallbackColour, "entry.photoSlot.fallbackColour");
                if ("minEffectivePpi" in ps && !isPosInt(ps.minEffectivePpi))
                    out.push("entry.photoSlot.minEffectivePpi must be a positive integer");
            }
        }
    }
    if ("colourSets" in e) {
        if (!Array.isArray(e.colourSets) || e.colourSets.length === 0)
            out.push("entry.colourSets must be a list of at least one");
        else {
            const seen = new Set();
            e.colourSets.forEach((c, i) => {
                const p = `entry.colourSets[${i}]`;
                if (!isObj(c))
                    return out.push(`${p} must be an object`);
                keys(c, p, ["id", "name", "bg", "ink", "accent"]);
                if (!(typeof c.id === "string" && /^[a-z][a-z0-9-]*$/.test(c.id)))
                    out.push(`${p}.id must be lower-case letters, digits and hyphens`);
                else if (seen.has(c.id))
                    out.push(`${p}.id ${c.id} is used twice`);
                else
                    seen.add(c.id);
                if (!isText(c.name))
                    out.push(`${p}.name must be words`);
                for (const k of ["bg", "ink", "accent"])
                    if (!(typeof c[k] === "string" && HEX.test(c[k])))
                        out.push(`${p}.${k} must be "#RRGGBB" (upper case)`);
            });
        }
    }
    const ids = new Set();
    const fields = new Set();
    const sides = {};
    for (const side of ["front", "back"]) {
        if (!(side in e))
            continue;
        const s = e[side];
        if (!isObj(s)) {
            out.push(`entry.${side} must be an object`);
            continue;
        }
        keys(s, `entry.${side}`, ["layers"]);
        if (!Array.isArray(s.layers) || s.layers.length === 0) {
            out.push(`entry.${side}.layers must be a list of at least one`);
            continue;
        }
        sides[side] = [];
        s.layers.forEach((l, i) => {
            const p = `${side}.layers[${i}]`;
            if (!isObj(l) || !(typeof l.type === "string" && l.type in LAYER_KEYS_2))
                return out.push(`${p}.type must be one of ${Object.keys(LAYER_KEYS_2).join(", ")}`);
            const t = l.type;
            keys(l, `${p} (${String(l.id)})`, LAYER_KEYS_2[t].required, LAYER_KEYS_2[t].optional);
            if (!(typeof l.id === "string" && /^[a-zA-Z][a-zA-Z0-9]*$/.test(l.id)))
                out.push(`${p}.id must be letters and digits`);
            else if (ids.has(l.id))
                out.push(`${p}.id ${l.id} is used twice in this entry`);
            else
                ids.add(l.id);
            if ("rect" in l)
                rect(l.rect, `${p}.rect`);
            if ("bleed" in l && typeof l.bleed !== "boolean")
                out.push(`${p}.bleed must be true or false`);
            onlyWith(l, p);
            if (t === "fill") {
                colour(l.colour, `${p}.colour`);
                if ("radius" in l && !(isNum(l.radius) && l.radius >= 0))
                    out.push(`${p}.radius must be a number >= 0`);
                else if ("radius" in l && isObj(l.rect) && isNum(l.rect.w) && isNum(l.rect.h) && l.radius > Math.min(l.rect.w, l.rect.h) / 2)
                    out.push(`${p}.radius must be at most half the rect's short side`);
            }
            if (t === "photo") {
                if ("mono" in l && l.mono !== true)
                    out.push(`${p}.mono must be true when given`);
                if ("clip" in l) {
                    const c = l.clip;
                    if (!isObj(c))
                        out.push(`${p}.clip must be {radius, corners}`);
                    else {
                        keys(c, `${p}.clip`, ["radius", "corners"]);
                        if (!["all", "top"].includes(c.corners))
                            out.push(`${p}.clip.corners must be all or top`);
                        if (!(isNum(c.radius) && c.radius > 0))
                            out.push(`${p}.clip.radius must be a positive number`);
                        else if (isObj(l.rect) && isNum(l.rect.w) && isNum(l.rect.h) && c.radius > Math.min(l.rect.w, l.rect.h) / 2)
                            out.push(`${p}.clip.radius must be at most half the rect's short side`);
                    }
                }
            }
            if (t === "fade" && !["top", "bottom"].includes(l.edge))
                out.push(`${p}.edge must be top or bottom`);
            if (t === "text") {
                sized(l, p);
                if (!["headline", "note", "credit", "legal", "words"].includes(l.slot))
                    out.push(`${p}.slot must be headline, note, credit, legal or words`);
                const agents = l.slot === "headline" || l.slot === "note" || l.slot === "words";
                if (agents && !isPosInt(l.maxChars))
                    out.push(`${p} (${String(l.slot)}) needs maxChars, a positive integer`);
                if (!agents && "maxChars" in l)
                    out.push(`${p} (${String(l.slot)}) takes no maxChars`);
                if (l.slot === "credit" && !(typeof l.template === "string" && l.template.includes("{photographer}")))
                    out.push(`${p} (credit) needs a template with {photographer}`);
                if (l.slot !== "credit" && "template" in l)
                    out.push(`${p} (${String(l.slot)}) takes no template`);
                if (l.slot === "words") {
                    if (!(typeof l.field === "string" && /^[a-z][a-zA-Z0-9]*$/.test(l.field)) || RESERVED_FIELDS.includes(l.field))
                        out.push(`${p}.field must be lower camel case and not ${RESERVED_FIELDS.join(", ")}`);
                    else if (fields.has(l.field))
                        out.push(`${p}.field ${l.field} is used twice in this entry`);
                    else
                        fields.add(l.field);
                }
                else if ("field" in l)
                    out.push(`${p} (${String(l.slot)}) takes no field`);
                if ("onlyWith" in l && l.slot !== "words")
                    out.push(`${p} (${String(l.slot)}) takes no onlyWith: only a words layer may print only with a data slot`);
            }
            if (t === "mark") {
                if (l.mark !== "equalHousing")
                    out.push(`${p}.mark must be equalHousing`);
                colour(l.colour, `${p}.colour`);
            }
            if (t === "sender") {
                sized(l, p);
                if (!SENDER_2.includes(l.content))
                    out.push(`${p}.content must be ${SENDER_2.join(", ")}`);
            }
            if (t === "label") {
                if (!isText(l.text))
                    out.push(`${p}.text must be words`);
                font(l.font, `${p}.font`);
                colour(l.colour, `${p}.colour`);
                if (!(isNum(l.pt) && l.pt > 0))
                    out.push(`${p}.pt must be a positive number`);
                setting(l, p);
                if ("valign" in l)
                    out.push(`${p}.valign: a label is one line`);
            }
            if (t === "data") {
                sized(l, p);
                if (!DATA_TEXT.includes(l.data))
                    out.push(`${p}.data must be one of ${DATA_TEXT.join(", ")}`);
                if ("blur" in l && l.blur !== true)
                    out.push(`${p}.blur must be true when given`);
            }
            if (t === "image") {
                if (!DATA_IMAGE.includes(l.data))
                    out.push(`${p}.data must be one of ${DATA_IMAGE.join(", ")}`);
                if (!["cover", "contain"].includes(l.fit))
                    out.push(`${p}.fit must be cover or contain`);
                if (!["rect", "circle"].includes(l.shape))
                    out.push(`${p}.shape must be rect or circle`);
                if ("align" in l && (l.fit !== "contain" || !["left", "center", "right"].includes(l.align)))
                    out.push(`${p}.align is left, center or right, for fit contain only`);
                if (l.shape === "circle" && isObj(l.rect) && l.rect.w !== l.rect.h)
                    out.push(`${p}: a circle's rect is square`);
                if ("ring" in l) {
                    const r = l.ring;
                    if (!isObj(r))
                        out.push(`${p}.ring must be {colour, width, gap}`);
                    else {
                        keys(r, `${p}.ring`, ["colour", "width", "gap"]);
                        colour(r.colour, `${p}.ring.colour`);
                        if (!(isNum(r.width) && r.width > 0))
                            out.push(`${p}.ring.width must be a positive number`);
                        if (!(isNum(r.gap) && r.gap >= 0))
                            out.push(`${p}.ring.gap must be a number >= 0`);
                        if (l.shape !== "circle")
                            out.push(`${p}.ring: only a circle takes a ring`);
                    }
                }
            }
            if (t === "chart") {
                if (!DATA_CHART.includes(l.data))
                    out.push(`${p}.data must be one of ${DATA_CHART.join(", ")}`);
                if (!(Number.isInteger(l.bars) && l.bars >= 2 && l.bars <= 24))
                    out.push(`${p}.bars must be an integer 2-24`);
                for (const k of ["gap", "radius"])
                    if (!(isNum(l[k]) && l[k] >= 0))
                        out.push(`${p}.${k} must be a number >= 0`);
                colour(l.colour, `${p}.colour`);
                colour(l.highlight, `${p}.highlight`);
            }
            if (t === "frame") {
                if (!["rect", "ellipse", "arch"].includes(l.shape))
                    out.push(`${p}.shape must be rect, ellipse or arch`);
                colour(l.colour, `${p}.colour`);
                if (!(isNum(l.width) && l.width > 0))
                    out.push(`${p}.width must be a positive number`);
            }
            if (t === "stroke") {
                if (!isPoint(l.start))
                    out.push(`${p}.start must be [x, y]`);
                if (!(Array.isArray(l.segments) && l.segments.length > 0 && l.segments.every((g) => Array.isArray(g) && (g.length === 2 || g.length === 6) && g.every(isNum))))
                    out.push(`${p}.segments must be a list of [x, y] or [c1x, c1y, c2x, c2y, x, y]`);
                colour(l.colour, `${p}.colour`);
                if (!(isNum(l.width) && l.width > 0))
                    out.push(`${p}.width must be a positive number`);
                if ("dash" in l && !(isPoint(l.dash) && l.dash[0] > 0 && l.dash[1] > 0))
                    out.push(`${p}.dash must be [on, off], both > 0`);
                if ("head" in l && l.head !== true)
                    out.push(`${p}.head must be true when given`);
            }
            if (t === "qr") {
                const tile = l.tile, cap = l.caption;
                if (!isObj(tile))
                    out.push(`${p}.tile must be an object`);
                else {
                    keys(tile, `${p}.tile`, ["rect", "colour", "radius"]);
                    rect(tile.rect, `${p}.tile.rect`);
                    colour(tile.colour, `${p}.tile.colour`);
                    if (!(isNum(tile.radius) && tile.radius >= 0))
                        out.push(`${p}.tile.radius must be a number >= 0`);
                    else if (isObj(tile.rect) && isNum(tile.rect.w) && isNum(tile.rect.h) && tile.radius > Math.min(tile.rect.w, tile.rect.h) / 2)
                        out.push(`${p}.tile.radius must be at most half the tile's short side`);
                }
                if ("caption" in l) {
                    if (!isObj(cap))
                        out.push(`${p}.caption must be an object`);
                    else {
                        keys(cap, `${p}.caption`, ["text", "rect", "font", "pt", "colour"]);
                        if (!isText(cap.text))
                            out.push(`${p}.caption.text must be words`);
                        rect(cap.rect, `${p}.caption.rect`);
                        font(cap.font, `${p}.caption.font`);
                        if (!(isNum(cap.pt) && cap.pt > 0))
                            out.push(`${p}.caption.pt must be a positive number`);
                        colour(cap.colour, `${p}.caption.colour`);
                    }
                }
            }
            sides[side].push(l);
        });
    }
    if ("defaults" in e) {
        const d = e.defaults;
        if (!isObj(d))
            out.push("entry.defaults must be an object");
        else {
            keys(d, "defaults", ["farm", "sphere"]);
            const want = ["headline", "note", ...fields];
            for (const kind of ["farm", "sphere"]) {
                const w = d[kind];
                if (!(kind in d))
                    continue;
                if (!isObj(w)) {
                    out.push(`defaults.${kind} must be an object`);
                    continue;
                }
                keys(w, `defaults.${kind}`, want);
                for (const f of want)
                    if (f in w && !isText(w[f]))
                        out.push(`defaults.${kind}.${f} must be words`);
            }
        }
    }
    // What each side must hold.
    const count = (side, pred) => (sides[side] ?? []).filter(pred).length;
    const exactly = (side, label, n, pred) => {
        if (!sides[side])
            return;
        const c = count(side, pred);
        if (c !== n)
            out.push(`${side} needs exactly ${n} ${label} (found ${c})`);
    };
    const slot = (s) => (l) => l.type === "text" && l.slot === s;
    const named = (l) => l.type === "sender" && ["name", "contact", "nameAndBrokerage"].includes(l.content);
    exactly("front", "headline text layer", 1, slot("headline"));
    for (const s of ["note", "credit", "legal"])
        exactly("front", `${s} text layer`, 0, slot(s));
    exactly("front", "equalHousing mark layer", 0, (l) => l.type === "mark");
    exactly("back", "equalHousing mark layer", 1, (l) => l.type === "mark");
    exactly("back", "note text layer", 1, slot("note"));
    exactly("back", "legal text layer", 1, slot("legal"));
    exactly("back", "headline text layer", 0, slot("headline"));
    exactly("back", "photo or fade layer", 0, (l) => l.type === "photo" || l.type === "fade");
    if (sides.back && count("back", named) < 1)
        out.push("back needs a sender layer with the agent's name (name, contact or nameAndBrokerage)");
    if (sides.front && sides.back && count("front", (l) => l.type === "qr") + count("back", (l) => l.type === "qr") < 1)
        out.push("the card needs at least one qr layer (the home's page)");
    if (photoMode !== undefined) {
        const has = photoMode !== "none" ? 1 : 0;
        exactly("front", `photo layer (photoSlot.mode ${photoMode})`, has, (l) => l.type === "photo");
        exactly("back", `credit text layer (photoSlot.mode ${photoMode})`, has, slot("credit"));
    }
    return out;
}
// ── the rules (tests 3-7), on an entry the schema accepted ─────────────────────────────────────────────────────────
/** The rect a layer marks on the card: a QR code's tile, a stroke's box (its points, half its width, its arrowhead), an image with its ring. */
export function rectOf(l) {
    if (l.type === "qr")
        return l.tile.rect;
    if (l.type === "stroke") {
        const pts = [l.start];
        for (const g of l.segments)
            for (let k = 0; k + 1 < g.length; k += 2)
                pts.push([g[k], g[k + 1]]);
        const pad = l.width / 2 + (l.head ? 6 : 0);
        const xs = pts.map((p) => p[0]), ys = pts.map((p) => p[1]);
        const x = Math.min(...xs) - pad, y = Math.min(...ys) - pad;
        return { x, y, w: Math.max(...xs) + pad - x, h: Math.max(...ys) + pad - y };
    }
    if (l.type === "image" && l.ring) {
        const g = l.ring.gap + l.ring.width;
        return { x: l.rect.x - g, y: l.rect.y - g, w: l.rect.w + 2 * g, h: l.rect.h + 2 * g };
    }
    return l.rect;
}
/** Layers that print words: the agent's, the engine's, a label, a figure. */
const isWords = (l) => l.type === "text" || l.type === "sender" || l.type === "label" || l.type === "data";
function rules(e, tokens, fonts) {
    const out = [];
    const tag = `${e.id}@${e.version}`;
    const add = (code, where, message) => out.push({ code, where: `${tag} ${where}`, message });
    if (e.cardTokens !== tokens.cardTokens) {
        add("card_tokens_unknown", "cardTokens", `${tag} is drawn with cardTokens ${e.cardTokens}; this catalogue holds tokens v${tokens.cardTokens}`);
    }
    const schema2 = (tokens.entrySchema ?? 1) >= 2;
    const upperMap = tokens.type.upperMap;
    const g = tokens.geometry;
    const safe = { x: g.safeInset, y: g.safeInset, w: g.trimW - 2 * g.safeInset, h: g.trimH - 2 * g.safeInset };
    const trim = { x: 0, y: 0, w: g.trimW, h: g.trimH };
    for (const [side, layers] of [["front", e.front.layers], ["back", e.back.layers]]) {
        layers.forEach((l, i) => {
            const w = `${side} ${l.id}`;
            // (3) words over a photo sit over a fade drawn after the photo and covering the words; in schema 2, or over an
            // opaque fill drawn after the photo that covers them (a band or a tab across the photo).
            if (isWords(l)) {
                const lr = rectOf(l);
                const photoIdx = layers.findIndex((p, j) => j < i && p.type === "photo" && intersects(p.rect, lr));
                if (photoIdx >= 0) {
                    const fade = layers.some((f, j) => j > photoIdx && j < i && f.type === "fade" && covers(f.rect, lr));
                    const band = schema2 && layers.some((f, j) => j > photoIdx && j < i && f.type === "fill" && f.onlyWith === undefined && insideRounded(f.rect, f.radius ?? 0, lr));
                    if (!fade && !band)
                        add("fade_missing", w, `${w} is drawn over the photo with no fade${schema2 ? " or covering fill" : ""} between them that covers it`);
                }
            }
            // Sizes sit on a 0.5 pt grid, so fitting is exact arithmetic in every port (vectors/fit.json).
            if ((l.type === "text" || l.type === "sender" || l.type === "data") && !(isHalf(l.maxPt) && isHalf(l.minPt))) {
                add("size_grid", w, `${w} sizes ${l.maxPt}/${l.minPt} pt must be multiples of 0.5 pt`);
            }
            // (4) no printed text below tokens.type.minPt.
            if ((l.type === "text" || l.type === "sender" || l.type === "data") && l.minPt < tokens.type.minPt) {
                add("text_too_small", w, `${w} may print at ${l.minPt} pt; nothing prints below ${tokens.type.minPt} pt`);
            }
            if (l.type === "label" && l.pt < tokens.type.minPt)
                add("text_too_small", w, `${w} prints at ${l.pt} pt; nothing prints below ${tokens.type.minPt} pt`);
            if (l.type === "qr" && l.caption && l.caption.pt < tokens.type.minPt) {
                add("text_too_small", `${w} caption`, `${w} caption prints at ${l.caption.pt} pt; nothing prints below ${tokens.type.minPt} pt`);
            }
            // A label's fixed words: printable in its font, on one line at its pt, and never lender words.
            if (l.type === "label") {
                const face = fonts.fonts[l.font];
                const printed = caseWith(l.text, l, upperMap);
                if (sanitizeWith(l.text, tokens.words) !== l.text)
                    add("label_words", w, `${w} words must be sanitised words (one space between words, no control characters)`);
                else if ([...printed].some((ch) => face.advances[String(ch.codePointAt(0))] === undefined))
                    add("label_words", w, `${w} has a character its font can't print`);
                else if (!labelFitsWith(l, fonts, upperMap))
                    add("label_fit", w, `${w} does not fit its rect on one line at ${l.pt} pt`);
                if (tokens.words.lenderPhrases.some((ph) => lenderFoldWith(l.text, tokens.words.lenderFold).includes(ph)))
                    add("label_words", w, `${w} holds lender words`);
            }
            // A data slot that can print a ZIP sits wholly above the ZIP line on the message side (tokens.zipRule, USPS).
            if (side === "back" && l.type === "data" && DATA_WITH_ZIP.includes(l.data) && tokens.zipRule && l.rect.y + l.rect.h > tokens.zipRule.belowY) {
                add("zip_low", w, `${w} prints ${l.data}, which holds a ZIP, below the ZIP line (y ${tokens.zipRule.belowY})`);
            }
            // (5) the QR code.
            if (l.type === "qr")
                qr(l, i, layers, w, add, tokens);
            // The Equal Housing mark never sits on words (RO-5): with it on, the legal words and the rest print around it; with
            // it off, nothing moves. It is no background for any rule, so the layout without it is valid whenever this one is.
            // Schema 2: nor does a picture the agent supplies (portrait, logo, listing photo) or a chart.
            if (l.type === "mark" || l.type === "image" || l.type === "chart") {
                for (const o of layers) {
                    if (o === l || !(o.type === "qr" || isWords(o)))
                        continue;
                    if (intersects(rectOf(l), rectOf(o)))
                        add(l.type === "mark" ? "mark_on_words" : "picture_on_words", w, `${w} overlaps ${side} ${o.id}: ${l.type === "mark" ? "the mark" : "a picture"} never sits on words`);
                }
            }
            // (6) the safe inset, the trim, the no-art zones.
            const r = rectOf(l);
            const bleed = "bleed" in l && l.bleed;
            if (bleed && !covers(trim, r))
                add("outside_trim", w, `${w} runs off the trim; a bleed layer's rect stays on the trim and is extended when drawn`);
            if (!bleed && !covers(safe, r))
                add("outside_safe", w, `${w} leaves the safe inset (${g.safeInset} pt from the trim)`);
            if (side === "back") {
                for (const z of tokens.noArtZones.back)
                    if (intersects(r, z.rect))
                        add("in_no_art_zone", w, `${w} is on ${z.name}, which the mail vendor prints`);
            }
        });
    }
    // (7) contrast.
    for (const set of e.colourSets) {
        if (contrastRatio(set.ink, set.bg) < tokens.contrast.minRatio) {
            out.push({ code: "contrast", where: `${tag} colour set ${set.id}`, message: `${set.ink} on ${set.bg} is ${contrastRatio(set.ink, set.bg).toFixed(2)}:1; ${tokens.contrast.minRatio}:1 is needed` });
        }
        for (const [side, layers] of [["front", e.front.layers], ["back", e.back.layers]]) {
            layers.forEach((l, i) => {
                if (l.type === "qr") {
                    if (!l.caption)
                        return;
                    const c = resolveColour(l.caption.colour, set), bg = resolveColour(l.tile.colour, set);
                    if (contrastRatio(c, bg) < tokens.contrast.minRatio)
                        add("contrast", `${side} ${l.id} caption (${set.id})`, `the caption ${c} on its tile ${bg} is below ${tokens.contrast.minRatio}:1`);
                    return;
                }
                if (!isWords(l) && l.type !== "mark")
                    return;
                const ink = resolveColour(l.colour, set);
                const cond = l.type === "data" ? l.data : "onlyWith" in l ? l.onlyWith : undefined;
                for (const bg of backgroundsUnder(e, layers, i, rectOf(l), set, tokens, cond)) {
                    const ratio = contrastRatio(ink, bg);
                    if (ratio < tokens.contrast.minRatio)
                        add("contrast", `${side} ${l.id} (${set.id})`, `${ink} on ${bg} is ${ratio.toFixed(2)}:1; ${tokens.contrast.minRatio}:1 is needed`);
                }
            });
        }
    }
    // The legal words (RO-5, RE-37): LEGAL_MAX_CHARS fits this entry's legal slot in the worst case, and the legal default is
    // valid and fits with every fill missing (the floor of printedWords' legal fallback).
    const legalSlot = [...e.front.layers, ...e.back.layers].find((l) => l.type === "text" && l.slot === "legal");
    if (legalSlot) {
        const n = tokens.words.legalMaxChars;
        const f = fitTextWith(legalSlot, worstCaseText(n), fonts, upperMap);
        if (!(isPosInt(n) && f.fits && f.pt >= tokens.type.minPt)) {
            add("legal_max_chars", "legal", `legal words of ${n} characters (the worst case) do not fit this entry's legal slot at ${tokens.type.minPt} pt or more`);
        }
        const r = checkWordsWith(e, "legal", tokens.words.legalDefault, tokens, fonts);
        const bare = fillWordsWith(tokens.words.legalDefault, {}, tokens.words, tokens.words.legalFills);
        if (!r.ok)
            add("default_words", "legal", r.problems.map((p) => p.message).join(" "));
        else if (bare === "" || !fitTextWith(legalSlot, bare, fonts, upperMap).fits)
            add("default_words", "legal", "the default legal words are empty or do not fit with every fill missing");
    }
    // Each entry's default words pass the word rules and fit their slots (with every fill dropped out): the headline, the
    // note, and (schema 2) every words field.
    const wordFields = ["headline", "note", ...[...e.front.layers, ...e.back.layers].flatMap((l) => (l.type === "text" && l.slot === "words" && l.field ? [l.field] : []))];
    for (const kind of ["farm", "sphere"]) {
        for (const field of wordFields) {
            const words = e.defaults[kind][field];
            const r = checkWordsWith(e, field, words, tokens, fonts);
            if (!r.ok)
                add("default_words", `defaults.${kind}.${field}`, r.problems.map((p) => p.message).join(" "));
            const layer = slotOf(e, field);
            // The final fallback prints this with every fill missing (HA-3758 rule 3): it must have words, and fit.
            const bare = fillWordsWith(words, {}, tokens.words);
            if (r.ok && bare === "")
                add("default_words", `defaults.${kind}.${field}`, `the default ${field} is empty with every fill missing`);
            else if (r.ok && !fitTextWith(layer, bare, fonts, upperMap).fits) {
                add("default_words", `defaults.${kind}.${field}`, `the default ${field} does not fit its slot`);
            }
        }
    }
    return out;
}
/**
 * The solid colours words at layers[i] can be drawn on: each fill or photo (its fallback colour) under it, down to the
 * first that covers it; the card stock if none does. A fill drawn only with a data slot (schema 2 `onlyWith`) may be
 * absent, so it ends the search only for words printed with that same slot (`cond`: the words' own data slot or
 * onlyWith); for any other words the colours under it count too.
 */
function backgroundsUnder(e, layers, i, r, set, tokens, cond) {
    const out = [];
    for (let j = i - 1; j >= 0; j--) {
        const b = layers[j];
        if (b.type !== "fill" && b.type !== "photo")
            continue;
        if (!intersects(b.rect, r))
            continue;
        if (b.type === "fill")
            out.push(resolveColour(b.colour, set));
        else if (e.photoSlot.mode !== "none")
            out.push(resolveColour(e.photoSlot.fallbackColour, set));
        if (b.type === "fill" && b.onlyWith !== undefined && b.onlyWith !== cond)
            continue;
        if (insideRounded(b.rect, b.type === "fill" ? (b.radius ?? 0) : (b.clip?.radius ?? 0), r))
            return out;
    }
    out.push(tokens.contrast.cardStock);
    return out;
}
function qr(l, i, layers, w, add, tokens) {
    const r = l.rect, t = l.tile.rect, cap = l.caption?.rect;
    if (r.w !== r.h)
        add("qr_not_square", w, `${w} is ${r.w} x ${r.h} pt; a QR code is square`);
    const min = tokens.qr.minIn * 72;
    if (Math.min(r.w, r.h) < min)
        add("qr_too_small", w, `${w} is ${Math.min(r.w, r.h)} pt; at least ${tokens.qr.minIn} in (${min} pt)`);
    // The largest module: the code's side over the fewest modules a QR code has (version 1, 21). The quiet square is the
    // code grown by quietZoneModules of them on every side; it lies inside the tile's ROUNDED white shape (HA-3757), and
    // the caption sits below it, also inside that shape.
    const qz = (tokens.qr.quietZoneModules * Math.max(r.w, r.h)) / tokens.qr.fewestModules;
    const quiet = { x: r.x - qz, y: r.y - qz, w: r.w + 2 * qz, h: r.h + 2 * qz };
    const rad = l.tile.radius;
    if (!insideRounded(t, rad, quiet)) {
        const left = r.x - t.x, top = r.y - t.y, right = t.x + t.w - (r.x + r.w);
        add("qr_quiet_zone", w, `${w}'s quiet zone (${tokens.qr.quietZoneModules} modules, ${qz.toFixed(2)} pt on every side) is not inside its tile with ${rad} pt rounded corners (margins left ${left.toFixed(2)}, top ${top.toFixed(2)}, right ${right.toFixed(2)} pt)`);
    }
    if (cap && cap.y < quiet.y + quiet.h)
        add("qr_quiet_zone", w, `${w} caption starts ${(cap.y - (r.y + r.h)).toFixed(2)} pt below the code; ${tokens.qr.quietZoneModules} modules is ${qz.toFixed(2)} pt`);
    if (cap && !insideRounded(t, rad, cap))
        add("qr_quiet_zone", w, `${w} caption is not inside its tile with ${rad} pt rounded corners`);
    if (l.tile.colour !== tokens.qr.tileColour)
        add("qr_not_white", w, `${w} tile is ${l.tile.colour}; a QR code is printed on ${tokens.qr.tileColour}`);
    for (let j = i + 1; j < layers.length; j++) {
        const o = layers[j];
        if (intersects(rectOf(o), t))
            add("qr_covered", w, `${o.id} is drawn over ${w}`);
    }
}
// ── public ─────────────────────────────────────────────────────────────────────────────────────────────────────────
export function validateEntry(e, tokens, fonts) {
    const where = isObj(e) && typeof e.id === "string" ? `${e.id}@${String(e.version)}` : "entry";
    const s = (tokens.entrySchema ?? 1) >= 2 ? schema2(e, fonts) : schema(e, where);
    if (s.length > 0)
        return s.map((message) => ({ code: "schema", where, message: `${where}: ${message}` }));
    return rules(e, tokens, fonts);
}
const LOCK_KEY = /^[A-Z]@[1-9][0-9]*$/;
const FILE_KEY = /^catalogue\/(tokens|fonts|upload-zones)\.v[1-9][0-9]*\.json$/;
const SHA = /^[0-9a-f]{64}$/;
function lockShape(lock) {
    if (!isObj(lock) || lock.lockVersion !== 1 || !isObj(lock.entries) || !isObj(lock.files) || Object.keys(lock).length !== 3) {
        return [{ code: "lock_schema", where: "published.lock.json", message: "published.lock.json must be {lockVersion: 1, entries: {\"<id>@<version>\": \"<sha256>\"}, files: {\"catalogue/<tokens|fonts|upload-zones>.v<n>.json\": \"<sha256>\"}}" }];
    }
    const out = [];
    for (const [k, v] of Object.entries(lock.entries)) {
        if (!LOCK_KEY.test(k) || typeof v !== "string" || !SHA.test(v))
            out.push({ code: "lock_schema", where: `published.lock.json ${k}`, message: `${k}: a key is "<id>@<version>", a value is a lower-case sha256` });
    }
    for (const [k, v] of Object.entries(lock.files)) {
        if (!FILE_KEY.test(k) || typeof v !== "string" || !SHA.test(v))
            out.push({ code: "lock_schema", where: `published.lock.json ${k}`, message: `${k}: a files key is "catalogue/tokens.v<n>.json", "catalogue/fonts.v<n>.json" or "catalogue/upload-zones.v<n>.json", a value is a lower-case sha256` });
    }
    return out;
}
/** The published files an entry is drawn with, keyed by their lock path (H-2665). */
export function publishedFiles(f) {
    const out = {};
    for (const t of Array.isArray(f.tokens) ? f.tokens : [f.tokens])
        out[`catalogue/tokens.v${t.cardTokens}.json`] = t;
    for (const g of Array.isArray(f.fonts) ? f.fonts : [f.fonts])
        out[`catalogue/fonts.v${g.fontsVersion}.json`] = g;
    const zones = f.uploadZones === undefined ? [] : Array.isArray(f.uploadZones) ? f.uploadZones : [f.uploadZones];
    for (const z of zones)
        out[`catalogue/upload-zones.v${z.uploadZonesVersion}.json`] = z;
    return out;
}
/**
 * Every entry has a lock line holding the sha256 of its canonical JSON, and every lock line has its entry. The same for the
 * tokens and fonts files (H-2665): each has a line holding the sha256 of its canonical JSON, and every files line names a
 * file given here. Tokens must name the fonts version they draw with.
 */
export function lockProblems(designs, lock, files) {
    const shape = lockShape(lock);
    if (shape.length > 0)
        return shape;
    const { entries, files: fileLines } = lock;
    const out = [];
    const seen = new Set();
    for (const d of designs) {
        const k = `${d.id}@${d.version}`;
        if (seen.has(k)) {
            out.push({ code: "duplicate_entry", where: k, message: `${k} appears twice in designs.json` });
            continue;
        }
        seen.add(k);
        const want = entries[k];
        if (want === undefined)
            out.push({ code: "lock_unpublished", where: k, message: `${k} has no line in published.lock.json; publishing an entry adds its line (npm run emit)` });
        else if (sha256Hex(canonicalJson(d)) !== want)
            out.push({ code: "lock_mismatch", where: k, message: `${k} is not the published entry: a published entry never changes; publish a new version instead` });
    }
    for (const k of Object.keys(entries)) {
        if (!seen.has(k))
            out.push({ code: "lock_entry_missing", where: k, message: `${k} is published and is gone from designs.json; a published entry is never removed` });
    }
    const given = publishedFiles(files);
    for (const [path, sha] of Object.entries(fileLines)) {
        if (!(path in given))
            out.push({ code: "lock_file_missing", where: path, message: `${path} is published and is not the file this catalogue loads; a published file is never removed` });
        else if (sha256Hex(canonicalJson(given[path])) !== sha)
            out.push({ code: "lock_file_mismatch", where: path, message: `${path} is not the published file: published tokens and fonts never change; publish a new version file instead` });
    }
    for (const path of Object.keys(given)) {
        if (!(path in fileLines))
            out.push({ code: "lock_file_unpublished", where: path, message: `${path} has no line in published.lock.json; publishing it adds its line (npm run emit)` });
    }
    const fontVersions = (Array.isArray(files.fonts) ? files.fonts : [files.fonts]).map((g) => g.fontsVersion);
    for (const t of Array.isArray(files.tokens) ? files.tokens : [files.tokens]) {
        if (!fontVersions.includes(t.fontsVersion)) {
            out.push({ code: "fonts_version", where: `catalogue/tokens.v${t.cardTokens}.json`, message: `tokens draw with fonts v${t.fontsVersion}; the catalogue loads fonts v${fontVersions.join(", v")}` });
        }
    }
    return out;
}
/** An older lock's every line, entries and files, is in the newer lock, unchanged. */
export function lockHistoryProblems(older, newer, label) {
    const shape = [...lockShape(older), ...lockShape(newer)];
    if (shape.length > 0)
        return shape;
    const o = older, n = newer;
    const out = [];
    for (const part of ["entries", "files"]) {
        for (const [k, v] of Object.entries(o[part])) {
            if (!(k in n[part]))
                out.push({ code: "lock_history_dropped", where: k, message: `${k} was published at ${label} and its lock line is gone` });
            else if (n[part][k] !== v)
                out.push({ code: "lock_history_changed", where: k, message: `${k}'s lock line changed since ${label}` });
        }
    }
    return out;
}
// ── the retired list (4a, KA 14:45Z): retirement lives outside the hashed entries ─────────────────────────────────────
const RETIRED_FILE = "catalogue/retired.v1.json";
function retiredShape(r) {
    if (!isObj(r) || !Array.isArray(r.retired) || Object.keys(r).length !== 1 || !r.retired.every((n) => typeof n === "string" && LOCK_KEY.test(n))) {
        return [{ code: "retired_schema", where: RETIRED_FILE, message: `${RETIRED_FILE} must be {retired: ["<id>@<version>", ...]}` }];
    }
    return [];
}
/** Every retired name is a published entry of this catalogue, named once. */
export function retiredProblems(retired, designs) {
    const shape = retiredShape(retired);
    if (shape.length > 0)
        return shape;
    const have = new Set(designs.map((d) => `${d.id}@${d.version}`));
    const out = [];
    const seen = new Set();
    for (const n of retired.retired) {
        if (seen.has(n))
            out.push({ code: "retired_duplicate", where: n, message: `${n} is retired twice in ${RETIRED_FILE}` });
        else if (!have.has(n))
            out.push({ code: "retired_unknown", where: n, message: `${n} is retired in ${RETIRED_FILE} and is not an entry of this catalogue` });
        seen.add(n);
    }
    return out;
}
/** The retired list only grows: every name in an older list is still in the newer one. Adding a name is allowed. */
export function retiredHistoryProblems(older, newer, label) {
    const shape = [...retiredShape(older), ...retiredShape(newer)];
    if (shape.length > 0)
        return shape;
    const n = new Set(newer.retired);
    return older.retired
        .filter((k) => !n.has(k))
        .map((k) => ({ code: "retired_history_dropped", where: k, message: `${k} was retired at ${label} and is gone from ${RETIRED_FILE}: a retired version is never brought back` }));
}
const overlaps = (a, b) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
const sameRect = (a, b) => a.x === b.x && a.y === b.y && a.w === b.w && a.h === b.h;
const RECT_V1 = { x: "num", y: "num", w: "num", h: "num" };
const PX_V1 = { w: "int", h: "int" };
const COVER_V1 = { name: "str", rect: RECT_V1, knockOut: { is: "zone" }, label: { is: "postal" } };
const UPLOAD_ZONES_V1 = {
    uploadZonesVersion: "int",
    cardTokens: "int",
    units: { is: "pt" },
    geometry: { trimW: "num", trimH: "num", bleed: "num", safeInset: "num" },
    page: { w: "num", h: "num" },
    accept: {
        kinds: ["str"], maxBytes: "int", pdfPages: "int", sizeIn: { w: "num", h: "num" }, aspectTolerance: "num",
        minEffectivePpi: "int", bestPpi: "int", minPx: PX_V1, bestPx: PX_V1, source: "str",
    },
    front: { cover: [COVER_V1] },
    back: {
        cover: [COVER_V1],
        coverSource: "str",
        legal: {
            rect: RECT_V1, inset: "num", font: "str", colour: "str", minPt: "num", maxPt: "num", lineHeight: "num", holdsLines: "int",
            knockOut: { is: "text" }, label: { is: "legal" }, source: "str", worstCase: { sentence: { is: "agent" }, lines: "int", source: "str" },
        },
    },
    knockOutColour: "str",
    labels: { postal: "str", legal: "str" },
};
function shapeProblems(v, spec, at, out) {
    const here = at || "the file";
    if (spec === "num" || spec === "int") {
        if (!isNum(v) || (spec === "int" && !Number.isInteger(v)))
            out.push(`${here} is ${JSON.stringify(v) ?? String(v)}; it must be a finite ${spec === "int" ? "whole number" : "number"}`);
    }
    else if (spec === "str") {
        if (typeof v !== "string")
            out.push(`${here} must be a string`);
    }
    else if (Array.isArray(spec)) {
        if (!Array.isArray(v))
            out.push(`${here} must be a list`);
        else
            v.forEach((x, i) => shapeProblems(x, spec[0], `${at}[${i}]`, out));
    }
    else if (typeof spec.is === "string" && Object.keys(spec).length === 1) {
        if (v !== spec.is)
            out.push(`${here} must be "${spec.is}"`);
    }
    else if (!isObj(v)) {
        out.push(`${here} must be an object`);
    }
    else {
        const keys = spec;
        for (const k of Object.keys(keys)) {
            if (!Object.prototype.hasOwnProperty.call(v, k))
                out.push(`${at ? `${at}.` : ""}${k} is missing`);
            else
                shapeProblems(v[k], keys[k], at ? `${at}.${k}` : k, out);
        }
        for (const k of Object.keys(v))
            if (!Object.prototype.hasOwnProperty.call(keys, k))
                out.push(`${at ? `${at}.` : ""}${k} is not a key of upload zones v1`);
    }
}
/**
 * The v1 rules that are values, not arithmetic (KA 1547's rulings OD-1/2/3, the PD-11 white rule; AUDIT 171 HA-4330/4331/4332).
 * A file that needs another value is upload-zones v2, with its own rules.
 */
const UPLOAD_V1 = {
    knockOutColour: "#FFFFFF",
    legalColour: "#000000",
    accept: { kinds: ["pdf", "png", "jpeg"], maxBytes: 20 * 1024 * 1024, pdfPages: 1, aspectTolerance: 0.01, bestPpi: 300 },
};
/**
 * The catalogue's one photo minimum for a tokens file: the photoSlot.minEffectivePpi of every entry drawn with those tokens
 * that has a photo. The tokens hold no ppi; each entry's photoSlot does. null when the entries hold none, or disagree.
 */
function photoMinPpi(designs, cardTokens) {
    const found = [...new Set(designs.filter((d) => d.cardTokens === cardTokens && d.photoSlot.mode !== "none").map((d) => d.photoSlot.minEffectivePpi))];
    return { ppi: found.length === 1 ? found[0] : null, found };
}
/**
 * An upload-zones file (RE-36 U-11) against the tokens it names, that tokens' fonts and the catalogue's entries:
 *   - only upload-zones v1 is checked as v1: any other uploadZonesVersion is refused (upload_version), never held to v1's rules;
 *   - the strict v1 shape first (upload_shape): every key present and of its type, every number finite, no other key. Nothing
 *     below runs on a file that fails it, so no rule compares a missing number (AUDIT 171 HA-4329);
 *   - the v1 values: the knock-out white, no zone on the front (the picture side is uncovered), a PDF of one page, the kinds
 *     PDF/PNG/JPEG, 20 MB, 1 % of aspect, 300 ppi best, the legal words black; the minimum ppi the catalogue's one
 *     photoSlot.minEffectivePpi at the zones' tokens (HA-4330..4332); and, on its own, bestPpi never below minEffectivePpi
 *     (HA-4347), whatever that minimum is;
 *   - its geometry is the tokens' geometry, its page the trim plus the bleed on every side, and the accepted size that page in
 *     inches, the pixel sizes that size at minEffectivePpi and bestPpi;
 *   - the message side's cover zones are the tokens' noArtZones.back, rect for rect, so the postal rule has one source;
 *   - the legal strip lies inside the safe area, below the ZIP line (zipRule.belowY: the legal line carries no ZIP), and
 *     touches no cover zone; its holdsLines is the whole lines at minPt in the inset rect, and both its measured worst
 *     sentence and the legal words' own limit (legalMaxChars' worst case, as every entry's legal slot) fit in those lines;
 *   - every zone has a label word.
 */
export function uploadZonesProblems(file, tokens, fonts, designs) {
    const version = isObj(file) ? file.uploadZonesVersion : undefined;
    const where = isPosInt(version) ? `catalogue/upload-zones.v${version}.json` : "catalogue/upload-zones";
    if (isNum(version) && version !== 1) {
        return [{ code: "upload_version", where, message: `uploadZonesVersion is ${JSON.stringify(version)}; this package holds the rules of upload zones v1 only, and a new version brings its own` }];
    }
    const shape = [];
    shapeProblems(file, UPLOAD_ZONES_V1, "", shape);
    if (shape.length > 0)
        return shape.map((message) => ({ code: "upload_shape", where, message }));
    const z = file;
    const out = [];
    const bad = (code, message) => out.push({ code, where, message });
    const g = tokens.geometry;
    for (const k of ["trimW", "trimH", "bleed", "safeInset"]) {
        if (z.geometry[k] !== g[k])
            bad("upload_geometry", `geometry.${k} is ${z.geometry[k]}; tokens v${tokens.cardTokens} say ${g[k]}`);
    }
    const pageW = g.trimW + 2 * g.bleed, pageH = g.trimH + 2 * g.bleed;
    if (Math.abs(z.page.w - pageW) > 1e-9 || Math.abs(z.page.h - pageH) > 1e-9)
        bad("upload_page", `page is ${z.page.w} x ${z.page.h} pt; the trim plus the bleed is ${pageW} x ${pageH}`);
    const a = z.accept;
    const inW = Math.round((pageW / 72) * 100) / 100, inH = Math.round((pageH / 72) * 100) / 100;
    if (a.sizeIn.w !== inW || a.sizeIn.h !== inH)
        bad("upload_size", `accept.sizeIn is ${a.sizeIn.w} x ${a.sizeIn.h} in; the page is ${inW} x ${inH} in`);
    for (const [k, ppi] of [["minPx", a.minEffectivePpi], ["bestPx", a.bestPpi]]) {
        const want = { w: Math.round(inW * ppi), h: Math.round(inH * ppi) };
        if (a[k].w !== want.w || a[k].h !== want.h)
            bad("upload_pixels", `accept.${k} is ${a[k].w} x ${a[k].h}; ${inW} x ${inH} in at ${ppi} ppi is ${want.w} x ${want.h}`);
    }
    const v1 = UPLOAD_V1.accept;
    if (a.kinds.length !== v1.kinds.length || a.kinds.some((k, i) => k !== v1.kinds[i]))
        bad("upload_accept", `accept.kinds is ${JSON.stringify(a.kinds)}; v1 is ${JSON.stringify(v1.kinds)}`);
    for (const k of ["maxBytes", "pdfPages", "aspectTolerance", "bestPpi"]) {
        if (a[k] !== v1[k])
            bad("upload_accept", `accept.${k} is ${a[k]}; v1 is ${v1[k]}`);
    }
    // The order, on its own (AUDIT 171 P2 HA-4347): independent of both pins, so it holds whatever the catalogue's minimum is.
    if (a.bestPpi < a.minEffectivePpi)
        bad("upload_ppi", `accept.bestPpi ${a.bestPpi} is below accept.minEffectivePpi ${a.minEffectivePpi}: the best is never below the minimum`);
    const photo = photoMinPpi(designs, z.cardTokens);
    if (photo.ppi === null)
        bad("upload_ppi", `the entries drawn with tokens v${z.cardTokens} hold no one photoSlot.minEffectivePpi (${photo.found.length === 0 ? "none" : photo.found.join(", ")}): the upload minimum has nothing to be`);
    else if (a.minEffectivePpi !== photo.ppi)
        bad("upload_ppi", `accept.minEffectivePpi is ${a.minEffectivePpi}; the catalogue's photoSlot.minEffectivePpi at tokens v${z.cardTokens} is ${photo.ppi}`);
    if (z.knockOutColour !== UPLOAD_V1.knockOutColour)
        bad("upload_colour", `knockOutColour is ${z.knockOutColour}; v1 paints its zones ${UPLOAD_V1.knockOutColour}`);
    if (z.front.cover.length !== 0)
        bad("upload_front", `front.cover has ${z.front.cover.length} zone(s); v1 covers nothing on the picture side`);
    const labelOf = (key) => (Object.prototype.hasOwnProperty.call(z.labels, key) ? z.labels[key] : undefined);
    const zones = tokens.noArtZones.back;
    const cover = z.back.cover;
    if (cover.length !== zones.length || cover.some((c, i) => c.name !== zones[i].name || !sameRect(c.rect, zones[i].rect))) {
        bad("upload_cover", `back.cover must be tokens v${tokens.cardTokens}'s noArtZones.back, rect for rect (${zones.map((x) => x.name).join(", ")})`);
    }
    for (const c of cover) {
        const word = labelOf(c.label);
        if (typeof word !== "string" || word.trim() === "")
            bad("upload_label", `${c.name} has no label word (labels.${c.label})`);
    }
    const L = z.back.legal;
    const word = labelOf(L.label);
    if (typeof word !== "string" || word.trim() === "")
        bad("upload_label", `the legal strip has no label word (labels.${L.label})`);
    if (L.colour !== UPLOAD_V1.legalColour)
        bad("upload_legal_colour", `back.legal.colour is ${L.colour}; v1 prints the legal words ${UPLOAD_V1.legalColour} on the white panel`);
    const r = L.rect, s = g.safeInset;
    if (r.x < s || r.y < s || r.x + r.w > g.trimW - s || r.y + r.h > g.trimH - s)
        bad("upload_legal_safe", `the legal strip ${JSON.stringify(r)} leaves the safe area (${s} pt inside the trim)`);
    const below = tokens.zipRule?.belowY;
    if (below === undefined)
        bad("upload_legal_zip", `tokens v${tokens.cardTokens} have no zipRule: the legal strip's place cannot be checked`);
    else if (r.y < below)
        bad("upload_legal_zip", `the legal strip starts at y ${r.y}, above the ZIP line (zipRule.belowY ${below})`);
    for (const c of cover)
        if (overlaps(r, c.rect))
            bad("upload_legal_cover", `the legal strip touches ${c.name}`);
    if (!fonts.fonts[L.font])
        bad("upload_legal_font", `font ${L.font} is not in fonts v${fonts.fontsVersion}`);
    if (!(L.minPt >= tokens.type.minPt && L.maxPt >= L.minPt && L.lineHeight >= 1))
        bad("upload_legal_type", `minPt ${L.minPt}, maxPt ${L.maxPt}, lineHeight ${L.lineHeight}: minPt at least ${tokens.type.minPt}, maxPt at least minPt, lineHeight at least 1`);
    if (!(L.inset >= 0 && 2 * L.inset < Math.min(r.w, r.h)))
        bad("upload_legal_inset", `inset ${L.inset} does not leave room in the strip`);
    const inner = { x: r.x + L.inset, y: r.y + L.inset, w: r.w - 2 * L.inset, h: r.h - 2 * L.inset };
    const holds = Math.floor(inner.h / (L.minPt * L.lineHeight) + 1e-9);
    if (L.holdsLines !== holds)
        bad("upload_legal_lines", `holdsLines is ${L.holdsLines}; the inset strip holds ${holds} lines at ${L.minPt} pt x ${L.lineHeight}`);
    if (!(L.worstCase.lines >= 1 && L.worstCase.lines <= holds))
        bad("upload_legal_worst", `the measured worst sentence takes ${L.worstCase.lines} lines; the strip holds ${holds}`);
    if (fonts.fonts[L.font]) {
        const max = tokens.words.legalMaxChars;
        const fit = fitTextWith({ rect: inner, font: L.font, maxPt: L.maxPt, minPt: L.minPt, lineHeight: L.lineHeight, maxLines: holds }, worstCaseText(max), fonts);
        if (!fit.fits)
            bad("upload_legal_words", `the legal words' limit (legalMaxChars ${max}, its worst case) does not fit the strip at ${L.minPt} pt or more`);
    }
    return out;
}

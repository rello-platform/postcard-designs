// The catalogue's rules (RE-36 §4.1, §6 U-1 tests 1-7). loadCatalogue() runs every one of them, so no consumer can load a
// catalogue that breaks one; the tests run them on the catalogue and on broken fixtures.
import { canonicalJson } from "./canonical.js";
import { fitTextWith, worstCaseText } from "./fit.js";
import { sha256Hex } from "./sha256.js";
import { checkWordsWith, fillWordsWith } from "./words.js";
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
// ── the rules (tests 3-7), on an entry the schema accepted ─────────────────────────────────────────────────────────
function rules(e, tokens, fonts) {
    const out = [];
    const tag = `${e.id}@${e.version}`;
    const add = (code, where, message) => out.push({ code, where: `${tag} ${where}`, message });
    if (e.cardTokens !== tokens.cardTokens) {
        add("card_tokens_unknown", "cardTokens", `${tag} is drawn with cardTokens ${e.cardTokens}; this catalogue holds tokens v${tokens.cardTokens}`);
    }
    const g = tokens.geometry;
    const safe = { x: g.safeInset, y: g.safeInset, w: g.trimW - 2 * g.safeInset, h: g.trimH - 2 * g.safeInset };
    const trim = { x: 0, y: 0, w: g.trimW, h: g.trimH };
    for (const [side, layers] of [["front", e.front.layers], ["back", e.back.layers]]) {
        layers.forEach((l, i) => {
            const w = `${side} ${l.id}`;
            // (3) words over a photo sit over a fade drawn after the photo and covering the words.
            if (l.type === "text" || l.type === "sender") {
                const photoIdx = layers.findIndex((p, j) => j < i && p.type === "photo" && intersects(p.rect, l.rect));
                if (photoIdx >= 0) {
                    const fade = layers.some((f, j) => j > photoIdx && j < i && f.type === "fade" && covers(f.rect, l.rect));
                    if (!fade)
                        add("fade_missing", w, `${w} is drawn over the photo with no fade between them that covers it`);
                }
            }
            // Sizes sit on a 0.5 pt grid, so fitting is exact arithmetic in every port (vectors/fit.json).
            if ((l.type === "text" || l.type === "sender") && !(isHalf(l.maxPt) && isHalf(l.minPt))) {
                add("size_grid", w, `${w} sizes ${l.maxPt}/${l.minPt} pt must be multiples of 0.5 pt`);
            }
            // (4) no printed text below tokens.type.minPt.
            if ((l.type === "text" || l.type === "sender") && l.minPt < tokens.type.minPt) {
                add("text_too_small", w, `${w} may print at ${l.minPt} pt; nothing prints below ${tokens.type.minPt} pt`);
            }
            if (l.type === "qr" && l.caption.pt < tokens.type.minPt) {
                add("text_too_small", `${w} caption`, `${w} caption prints at ${l.caption.pt} pt; nothing prints below ${tokens.type.minPt} pt`);
            }
            // (5) the QR code.
            if (l.type === "qr")
                qr(l, i, layers, w, add, tokens);
            // The Equal Housing mark never sits on words (RO-5): with it on, the legal words and the rest print around it; with
            // it off, nothing moves. It is no background for any rule, so the layout without it is valid whenever this one is.
            if (l.type === "mark") {
                for (const o of layers) {
                    const r = o.type === "qr" ? o.tile.rect : o.type === "text" || o.type === "sender" ? o.rect : null;
                    if (r && intersects(l.rect, r))
                        add("mark_on_words", w, `${w} overlaps ${side} ${o.id}: the mark never sits on words`);
                }
            }
            // (6) the safe inset, the trim, the no-art zones.
            const r = l.type === "qr" ? l.tile.rect : l.rect;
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
                    const c = resolveColour(l.caption.colour, set), bg = resolveColour(l.tile.colour, set);
                    if (contrastRatio(c, bg) < tokens.contrast.minRatio)
                        add("contrast", `${side} ${l.id} caption (${set.id})`, `the caption ${c} on its tile ${bg} is below ${tokens.contrast.minRatio}:1`);
                    return;
                }
                if (l.type !== "text" && l.type !== "sender" && l.type !== "mark")
                    return;
                const ink = resolveColour(l.colour, set);
                for (const bg of backgroundsUnder(e, layers, i, l.rect, set, tokens)) {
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
        const f = fitTextWith(legalSlot, worstCaseText(n), fonts);
        if (!(isPosInt(n) && f.fits && f.pt >= tokens.type.minPt)) {
            add("legal_max_chars", "legal", `legal words of ${n} characters (the worst case) do not fit this entry's legal slot at ${tokens.type.minPt} pt or more`);
        }
        const r = checkWordsWith(e, "legal", tokens.words.legalDefault, tokens, fonts);
        const bare = fillWordsWith(tokens.words.legalDefault, {}, tokens.words, tokens.words.legalFills);
        if (!r.ok)
            add("default_words", "legal", r.problems.map((p) => p.message).join(" "));
        else if (bare === "" || !fitTextWith(legalSlot, bare, fonts).fits)
            add("default_words", "legal", "the default legal words are empty or do not fit with every fill missing");
    }
    // Each entry's default words pass the word rules and fit their slots (with every fill dropped out).
    for (const kind of ["farm", "sphere"]) {
        for (const field of ["headline", "note"]) {
            const words = e.defaults[kind][field];
            const r = checkWordsWith(e, field, words, tokens, fonts);
            if (!r.ok)
                add("default_words", `defaults.${kind}.${field}`, r.problems.map((p) => p.message).join(" "));
            const layer = [...e.front.layers, ...e.back.layers].find((l) => l.type === "text" && l.slot === field);
            // The final fallback prints this with every fill missing (HA-3758 rule 3): it must have words, and fit.
            const bare = fillWordsWith(words, {}, tokens.words);
            if (r.ok && bare === "")
                add("default_words", `defaults.${kind}.${field}`, `the default ${field} is empty with every fill missing`);
            else if (r.ok && !fitTextWith(layer, bare, fonts).fits) {
                add("default_words", `defaults.${kind}.${field}`, `the default ${field} does not fit its slot`);
            }
        }
    }
    return out;
}
/** The solid colours words at layers[i] can be drawn on: each fill or photo (its fallback colour) under it, down to the first that covers it; the card stock if none does. */
function backgroundsUnder(e, layers, i, r, set, tokens) {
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
        if (insideRounded(b.rect, b.type === "fill" ? (b.radius ?? 0) : 0, r))
            return out;
    }
    out.push(tokens.contrast.cardStock);
    return out;
}
function qr(l, i, layers, w, add, tokens) {
    const r = l.rect, t = l.tile.rect, cap = l.caption.rect;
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
    if (cap.y < quiet.y + quiet.h)
        add("qr_quiet_zone", w, `${w} caption starts ${(cap.y - (r.y + r.h)).toFixed(2)} pt below the code; ${tokens.qr.quietZoneModules} modules is ${qz.toFixed(2)} pt`);
    if (!insideRounded(t, rad, cap))
        add("qr_quiet_zone", w, `${w} caption is not inside its tile with ${rad} pt rounded corners`);
    if (l.tile.colour !== tokens.qr.tileColour)
        add("qr_not_white", w, `${w} tile is ${l.tile.colour}; a QR code is printed on ${tokens.qr.tileColour}`);
    for (let j = i + 1; j < layers.length; j++) {
        const o = layers[j];
        const orect = o.type === "qr" ? o.tile.rect : o.rect;
        if (intersects(orect, t))
            add("qr_covered", w, `${o.id} is drawn over ${w}`);
    }
}
// ── public ─────────────────────────────────────────────────────────────────────────────────────────────────────────
export function validateEntry(e, tokens, fonts) {
    const where = isObj(e) && typeof e.id === "string" ? `${e.id}@${String(e.version)}` : "entry";
    const s = schema(e, where);
    if (s.length > 0)
        return s.map((message) => ({ code: "schema", where, message: `${where}: ${message}` }));
    return rules(e, tokens, fonts);
}
const LOCK_KEY = /^[A-Z]@[1-9][0-9]*$/;
const FILE_KEY = /^catalogue\/(tokens|fonts)\.v[1-9][0-9]*\.json$/;
const SHA = /^[0-9a-f]{64}$/;
function lockShape(lock) {
    if (!isObj(lock) || lock.lockVersion !== 1 || !isObj(lock.entries) || !isObj(lock.files) || Object.keys(lock).length !== 3) {
        return [{ code: "lock_schema", where: "published.lock.json", message: "published.lock.json must be {lockVersion: 1, entries: {\"<id>@<version>\": \"<sha256>\"}, files: {\"catalogue/<tokens|fonts>.v<n>.json\": \"<sha256>\"}}" }];
    }
    const out = [];
    for (const [k, v] of Object.entries(lock.entries)) {
        if (!LOCK_KEY.test(k) || typeof v !== "string" || !SHA.test(v))
            out.push({ code: "lock_schema", where: `published.lock.json ${k}`, message: `${k}: a key is "<id>@<version>", a value is a lower-case sha256` });
    }
    for (const [k, v] of Object.entries(lock.files)) {
        if (!FILE_KEY.test(k) || typeof v !== "string" || !SHA.test(v))
            out.push({ code: "lock_schema", where: `published.lock.json ${k}`, message: `${k}: a files key is "catalogue/tokens.v<n>.json" or "catalogue/fonts.v<n>.json", a value is a lower-case sha256` });
    }
    return out;
}
/** The published files an entry is drawn with, keyed by their lock path (H-2665). */
export function publishedFiles(f) {
    const out = {};
    for (const t of Array.isArray(f.tokens) ? f.tokens : [f.tokens])
        out[`catalogue/tokens.v${t.cardTokens}.json`] = t;
    out[`catalogue/fonts.v${f.fonts.fontsVersion}.json`] = f.fonts;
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
    for (const t of Array.isArray(files.tokens) ? files.tokens : [files.tokens]) {
        if (t.fontsVersion !== files.fonts.fontsVersion) {
            out.push({ code: "fonts_version", where: `catalogue/tokens.v${t.cardTokens}.json`, message: `tokens draw with fonts v${t.fontsVersion}; the catalogue loads fonts v${files.fonts.fontsVersion}` });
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

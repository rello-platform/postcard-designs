// @rello-platform/postcard-designs — the postcard design catalogue (RE-36). README.md says how it is versioned and released.
import { canonicalJson } from "./canonical.js";
import { entry as entryOf, internals } from "./catalogue.js";
import { fitTextWith } from "./fit.js";
import { layoutWith } from "./layout.js";
import { sha256Hex } from "./sha256.js";
import { checkWordsWith, fillWordsWith, lenderFoldWith, printedWordsWith, sanitizeWith } from "./words.js";
export { CatalogueError, loadCatalogue } from "./catalogue.js";
export { canonicalJson, prettyJson } from "./canonical.js";
export { sha256Hex } from "./sha256.js";
export { countChars } from "./words.js";
export { contrastRatio, insideRounded, lockHistoryProblems, lockProblems, publishedFiles, retiredHistoryProblems, retiredProblems, validateEntry } from "./validate.js";
/** One published entry, or null when this catalogue has no (id, version). */
export function entry(id, version) {
    return entryOf(id, version);
}
/**
 * Whether the picker offers this entry: it is not in catalogue/retired.v1.json (4a, KA 14:45Z). Retirement lives outside
 * the hashed entry, so a retired version keeps its sha and an approved mailing pinned to it still prints. `retired`
 * defaults to this catalogue's list.
 */
export function isSelectable(e, retired) {
    const list = retired ?? internals().retired;
    return !list.includes(`${e.id}@${e.version}`);
}
/** sha256 (hex) of the entry's canonical JSON: what an approved mailing pins and published.lock.json records. */
export function entrySha256(e) {
    return sha256Hex(canonicalJson(e));
}
/** The sanitising rule (§4.3): what Rello saves and Report-Engine draws. */
export function sanitize(text) {
    return sanitizeWith(text, internals().tokens.words);
}
/** Check an agent's headline or note for an entry's slot (§4.3). Refuses only: empty, too long, an unknown fill, a character the font can't print, lender words. */
export function checkWords(e, field, text) {
    const { tokens, fonts } = internals();
    return checkWordsWith(e, field, text, tokens, fonts);
}
/** Apply the fills for one home; a fill with no value drops out (§4.3). */
export function fillWords(text, values) {
    return fillWordsWith(text, values, internals().tokens.words);
}
/** The lender words' case-fold (tokens.words.lenderFold): what checkWords matches lenderPhrases against, after sanitising. */
export function lenderFold(text) {
    return lenderFoldWith(text, internals().tokens.words.lenderFold);
}
/**
 * What a slot prints for one home (§4.3 at render, HA-3758): the agent's words with the fills that can print, or the entry's
 * default for the mailing's kind with every fill missing. Never refuses a card; `words` is Report-Engine's render fact.
 */
export function printedWords(e, kind, field, text, values) {
    const { tokens, fonts } = internals();
    return printedWordsWith(e, kind, field, text, values, tokens, fonts);
}
/** The largest size from maxPt down to minPt (0.5 pt steps) at which the words fit the layer, and its lines. Never throws on words: a glyph the font lacks is { fits: false, reason: "cannot_print" }. */
export function fitText(layer, text) {
    if (layer.type !== "text" && layer.type !== "sender")
        throw new Error(`fitText: a ${layer.type} layer holds no words`);
    return fitTextWith(layer, text, internals().fonts);
}
/** The entry resolved for drawing with a colour set (the first when none is named). */
export function layoutPoints(e, colourSetId) {
    return layoutWith(e, colourSetId, internals().tokens);
}

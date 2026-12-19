// loadCatalogue(): the package's data, parsed and checked once. Every rule in validate.ts runs here, and every entry, the
// tokens and the fonts are checked against published.lock.json, so a consumer can never load a catalogue that breaks one.
// Callers get copies.
import { DESIGNS_JSON, FONTS_JSON, LOCK_JSON, RETIRED_JSON, TOKENS_JSON } from "./generated/data.js";
import { lockProblems, retiredProblems, validateEntry } from "./validate.js";
export class CatalogueError extends Error {
    problems;
    constructor(problems) {
        super(`the postcard design catalogue is not valid:\n${problems.map((p) => `  ${p.code} ${p.where}: ${p.message}`).join("\n")}`);
        this.problems = problems;
        this.name = "CatalogueError";
    }
}
let loaded = null;
function load() {
    if (loaded)
        return loaded;
    const tokens = JSON.parse(TOKENS_JSON);
    const fonts = JSON.parse(FONTS_JSON);
    const designs = JSON.parse(DESIGNS_JSON).designs;
    const lock = JSON.parse(LOCK_JSON);
    const retired = JSON.parse(RETIRED_JSON);
    const problems = [
        ...designs.flatMap((d) => validateEntry(d, tokens, fonts)),
        ...lockProblems(designs, lock, { tokens, fonts }),
        ...retiredProblems(retired, designs),
    ];
    if (problems.length > 0)
        throw new CatalogueError(problems);
    loaded = { tokens, fonts, designs, lock, retired: retired.retired };
    return loaded;
}
const copy = (v) => JSON.parse(JSON.stringify(v));
/** The whole catalogue (a copy). Throws CatalogueError if any rule fails, which the package's own tests prevent. */
export function loadCatalogue() {
    return copy(load());
}
/** One published entry (a copy), or null when this catalogue has no (id, version). */
export function entry(id, version) {
    const e = load().designs.find((d) => d.id === id && d.version === version);
    return e ? copy(e) : null;
}
/** The loaded tokens, fonts and retired list, uncopied, for this package's own functions. */
export function internals() {
    const c = load();
    return { tokens: c.tokens, fonts: c.fonts, retired: c.retired };
}

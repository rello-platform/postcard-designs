import type { Catalogue, DesignEntry, Fonts, Tokens } from "./types.js";
export declare class CatalogueError extends Error {
    readonly problems: Array<{
        code: string;
        where: string;
        message: string;
    }>;
    constructor(problems: Array<{
        code: string;
        where: string;
        message: string;
    }>);
}
/** The whole catalogue (a copy). Throws CatalogueError if any rule fails, which the package's own tests prevent. */
export declare function loadCatalogue(): Catalogue;
/** One published entry (a copy), or null when this catalogue has no (id, version). */
export declare function entry(id: string, version: number): DesignEntry | null;
/** The loaded tokens, fonts and retired list, uncopied, for this package's own functions. */
export declare function internals(): {
    tokens: Tokens;
    fonts: Fonts;
    retired: readonly string[];
};
//# sourceMappingURL=catalogue.d.ts.map
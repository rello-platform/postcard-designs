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
/** The loaded tokens, fonts and retired list, uncopied, for this package's own functions. `tokens` and `fonts` are the latest files. */
export declare function internals(): {
    tokens: Tokens;
    tokenSets: Record<number, Tokens>;
    fonts: Fonts;
    fontSets: Record<number, Fonts>;
    retired: readonly string[];
};
/** The fonts file a tokens file draws with (its fontsVersion), uncopied. */
export declare function fontsForTokens(t: Tokens): Fonts;
/** The tokens file for a cardTokens number (a copy), or null when this catalogue holds none. */
export declare function tokensForVersion(cardTokens: number): Tokens | null;
//# sourceMappingURL=catalogue.d.ts.map
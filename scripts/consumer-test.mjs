// Consumer test: install the PACKED package into a fresh project and load it every way a consumer does. Run by
// `npm test` (and so by .husky/pre-push, which compiles dist/ first). Copied in shape from rello-platform/slugs'
// scripts/consumer-test.mjs: unit tests (vitest, which bundles) and tsc of the source can both be green while the real
// artifact a github: install delivers is broken; only installing the tarball and loading it shows that.
//
// In a temp dir, removed in `finally`:
//   1. `npm pack` this repo (the files a git install gets) and install the tarball into a project with no "type" field;
//   2. load it with plain Node ESM, with require() from a .cjs file (Node >= 22.12), and with tsx from a .ts file;
//      each must see loadCatalogue() give A-D, every entry's sha equal its lock line, and the shipped files readable;
//   3. tsc --noEmit tiny consumers under nodenext and bundler resolution;
//   4. the tarball holds the data, fonts, licences, vectors and dist, and no tests, scripts or node_modules.
// Any failure exits 1.

import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const REPO = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const PKG = "@rello-platform/postcard-designs";
const TSC = join(REPO, "node_modules", "typescript", "bin", "tsc");
const TSX = join(REPO, "node_modules", "tsx", "dist", "cli.mjs");
const LOCK = JSON.parse(readFileSync(join(REPO, "published.lock.json"), "utf8")).entries;

const run = (cmd, args, cwd) => execFileSync(cmd, args, { cwd, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] });

const ASSERT = `
const c = m.loadCatalogue();
const ids = c.designs.map((d) => d.id + "@" + d.version).join(",");
if (ids !== "A@1,B@1,C@1,D@1,A@2,B@2,C@2,D@2,E@1,F@1,G@1,H@1,I@1,J@1,E@2,F@2,G@2,H@2,I@2,J@2,E@3,F@3,G@3,H@3,I@3,J@3") throw new Error("designs: " + ids); // E@3-J@3: v0.5.0
const lock = ${JSON.stringify(LOCK)};
for (const d of c.designs) if (m.entrySha256(d) !== lock[d.id + "@" + d.version]) throw new Error("sha " + d.id);
if (m.entry("D", 1).photoSlot.mode !== "none") throw new Error("entry()");
if (m.fillWords("Hi {first name}, your page.", {}) !== "Hi, your page.") throw new Error("fillWords");
if (!m.checkWords(m.entry("A", 1), "headline", "Your home has its own page.").ok) throw new Error("checkWords");
if (m.printedWords(m.entry("A", 1), "farm", "headline", "{street}", {}).words !== "default_used") throw new Error("printedWords");
if (m.lenderFold("LOAN OFF\u0130CER") !== "loan officer") throw new Error("lenderFold");
if (m.isSelectable(m.entry("A", 1)) || !m.isSelectable(m.entry("A", 2)) || !m.isSelectable(m.entry("A", 1), [])) throw new Error("isSelectable");
if (JSON.stringify(m.loadCatalogue().retired) !== '["A@1","B@1","C@1","D@1","E@1","F@1","G@1","H@1","I@1","J@1","E@2","F@2","G@2","H@2","I@2","J@2"]') throw new Error("retired");
// v0.4.0 (AUDIT 162 P3): E@2-J@2 replace E@1-J@1 in the picker; the legal box holds 11 lines at 6 pt
if (m.isSelectable(m.entry("E", 1)) || m.entry("G", 2).back.layers.find((l) => l.id === "legal").maxLines !== 11) throw new Error("E@2-J@2");
// v0.5.0 (AUDIT 164 HA-4235/4256): E@3-J@3 replace E@2-J@2; the legal box holds 12 lines at 6 pt
if (m.isSelectable(m.entry("E", 2)) || !m.isSelectable(m.entry("E", 3)) || m.isSelectable(m.entry("I", 2)) || !m.isSelectable(m.entry("I", 3)) || m.entry("G", 3).back.layers.find((l) => l.id === "legal").maxLines !== 12) throw new Error("E@3-J@3");
// USPS (tokens v2): each entry reads the tokens it names; the rule is on A@2-D@2 and not on A@1-D@1
if (m.tokensFor(1).noArtZones.back.length !== 1 || m.tokensFor(2).noArtZones.back.length !== 2 || m.tokensFor(3).fontsVersion !== 2 || m.tokensFor(4) !== null) throw new Error("tokensFor");
// catalogue v2 (tokens v3, fonts v2): a data slot the card lacks is left out, the rest prints; a words field prints its default
const h = m.entry("H", 1);
if (m.layoutPoints(h, undefined, { data: {} }).front.some((l) => l.type === "data" || l.type === "chart")) throw new Error("H data left out");
if (!m.layoutPoints(h, undefined, { data: { homeValue: true } }).front.some((l) => l.id === "homeValue")) throw new Error("H value printed");
if (m.printedWords(h, "farm", "kicker", "", {}).text !== h.defaults.farm.kicker) throw new Error("words field default");
if (m.loadCatalogue().fontSets[2].fonts.pinyon.reportEngineName !== "PinyonScript-Regular") throw new Error("fonts v2");
if (m.layoutPoints(m.entry("A", 1)).noArtZones.back.length !== 1 || m.layoutPoints(m.entry("A", 2)).noArtZones.back.length !== 2) throw new Error("layout zones");
if (!m.checkWords(m.entry("A", 1), "note", "see {zip}").ok) throw new Error("A@1 takes {zip}");
if (m.checkWords(m.entry("A", 2), "note", "see {zip}").problems.map((p) => p.code).join() !== "zip_low") throw new Error("A@2 refuses {zip} low");
if (!m.checkWords(m.entry("A", 2), "headline", "see {zip}").ok) throw new Error("A@2 headline takes {zip}");
// v0.6.0 (RE-36 U-11 PD-11): the zones printed over an agent's own uploaded card
const z = m.uploadZones();
if (!z || z.uploadZonesVersion !== 1 || m.uploadZones(2) !== null || z.back.cover.length !== 2 || JSON.stringify(z.back.legal.rect) !== '{"h":86,"w":253,"x":24,"y":328}' || z.labels.postal !== "Covered by postal rules" || z.labels.legal !== "Legal line" || z.accept.minPx.w !== 1848) throw new Error("uploadZones");
if (m.uploadZonesProblems(z, m.tokensFor(3), m.loadCatalogue().fontSets[2], m.loadCatalogue().designs).length !== 0) throw new Error("uploadZonesProblems");
if (m.LEGAL_MAX_CHARS !== 575 || !m.LEGAL_DEFAULT.startsWith("{agent name}, real estate agent")) throw new Error("legal constants");
if (m.printedWords(m.entry("D", 1), "farm", "legal", "", {}).pt !== null) throw new Error("cleared legal words");
if (m.layoutPoints(m.entry("D", 1), undefined, { equalHousingLogo: false }).back.some((l) => l.type === "mark")) throw new Error("mark off");
if (m.fitText(m.layoutPoints(m.entry("D", 1)).front.find((l) => l.id === "headline"), "\u6771").reason !== "cannot_print") throw new Error("fitText");
`;

const dir = mkdtempSync(join(tmpdir(), "postcard-designs-consumer-"));
let failed = false;
try {
  const packed = JSON.parse(run("npm", ["pack", "--json", "--pack-destination", dir], REPO))[0];
  const files = packed.files.map((f) => f.path).sort();
  const must = [
    "dist/index.js", "dist/index.d.ts", "catalogue/designs.json", "catalogue/tokens.v1.json", "catalogue/tokens.v2.json", "catalogue/tokens.v3.json", "catalogue/fonts.v1.json", "catalogue/fonts.v2.json", "catalogue/upload-zones.v1.json", "vectors/final.json",
    "published.lock.json", "vectors/fill.json", "vectors/sanitize.json", "vectors/fit.json",
    "fonts/DMSerifDisplay-Regular.woff2", "fonts/PublicSans-Regular.woff2", "fonts/PublicSans-Bold.woff2",
    "fonts/OFL-DMSerifDisplay.txt", "fonts/OFL-PublicSans.md", "LICENSE", "README.md", "package.json",
    // fonts v2's every file, read from fonts.v2.json itself (woff2, licence, and the TTF Report-Engine registers)
    ...Object.values(JSON.parse(readFileSync(join(REPO, "catalogue/fonts.v2.json"), "utf8")).fonts).flatMap((f) => [f.woff2, f.licence, ...(f.ttf ? [f.ttf] : [])]),
  ];
  for (const f of must) if (!files.includes(f)) throw new Error(`the tarball lacks ${f}`);
  for (const f of files) if (/^(tests|scripts|node_modules|\.husky)\//.test(f)) throw new Error(`the tarball carries ${f}`);

  const app = join(dir, "app");
  run("mkdir", ["-p", app], dir);
  writeFileSync(join(app, "package.json"), JSON.stringify({ name: "consumer", version: "0.0.0", private: true }));
  run("npm", ["install", "--no-audit", "--no-fund", "--ignore-scripts", join(dir, packed.filename)], app);

  // (a) plain Node ESM
  run("node", ["--input-type=module", "-e", `const m = await import("${PKG}");${ASSERT}`], app);
  // (b) require() from a .cjs file
  writeFileSync(join(app, "req.cjs"), `const m = require("${PKG}");${ASSERT}`);
  run("node", ["req.cjs"], app);
  // (c) tsx from a .ts file
  writeFileSync(join(app, "use.ts"), `import * as m from "${PKG}";${ASSERT}`);
  run("node", [TSX, "use.ts"], app);
  // (d) the shipped JSON and fonts resolve through the package's exports map
  run("node", ["--input-type=module", "-e", `
    import { createRequire } from "node:module"; import { readFileSync } from "node:fs";
    const req = createRequire(process.cwd() + "/x.js");
    const d = JSON.parse(readFileSync(req.resolve("${PKG}/catalogue/designs.json"), "utf8"));
    if (d.designs.length !== 26) throw new Error("designs.json"); // A-D at v1 and v2, E-J at v1 and v2 (v0.4.0) and v3 (v0.5.0)
    const w = readFileSync(req.resolve("${PKG}/fonts/PublicSans-Regular.woff2"));
    if (w.subarray(0, 4).toString("latin1") !== "wOF2") throw new Error("woff2");
    JSON.parse(readFileSync(req.resolve("${PKG}/vectors/fit.json"), "utf8"));
    if (JSON.parse(readFileSync(req.resolve("${PKG}/catalogue/upload-zones.v1.json"), "utf8")).uploadZonesVersion !== 1) throw new Error("upload-zones.v1.json");`], app);
  // (e) types under nodenext and bundler resolution
  const consumerTs = `import { loadCatalogue, type DesignEntry, type Layout, layoutPoints, uploadZones, type UploadZones } from "${PKG}";
const e: DesignEntry = loadCatalogue().designs[0]!; const l: Layout = layoutPoints(e); export const n: number = l.front.length;
const z: UploadZones | null = uploadZones(); export const y: number | undefined = z?.back.legal.rect.y;\n`;
  writeFileSync(join(app, "types.mts"), consumerTs);
  for (const [mod, res] of [["nodenext", "nodenext"], ["esnext", "bundler"]]) {
    run("node", [TSC, "--noEmit", "--strict", "--skipLibCheck", "false", "--module", mod, "--moduleResolution", res, "--target", "es2022", "types.mts"], app);
  }
  console.warn(`[consumer-test] OK: ${packed.filename}, ${files.length} files; ESM, require, tsx, exports map, tsc nodenext + bundler`);
} catch (err) {
  failed = true;
  console.error(`[consumer-test] FAILED: ${err.message}`);
  if (err.stdout) console.error(String(err.stdout));
  if (err.stderr) console.error(String(err.stderr));
} finally {
  rmSync(dir, { recursive: true, force: true });
}
process.exit(failed ? 1 : 0);

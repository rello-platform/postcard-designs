// Spec test (2): changing any published entry (one byte of its canonical JSON) fails against published.lock.json;
// removing one fails. Also: a lock line is never changed or dropped after a v* tag carries it.
import { execFileSync, spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, unlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, describe, expect, it } from "vitest";
import { canonicalJson, entrySha256, lockHistoryProblems, lockProblems, prettyJson, retiredHistoryProblems, retiredProblems, sha256Hex, validateEntry } from "../src/index.js";
import type { PublishedLock, UploadZones } from "../src/types.js";
import { codes, disk, entryFromDisk, readJson, ROOT } from "./helpers.js";

const filesOf = () => {
  const { tokenSets, fontSets } = disk();
  return { tokens: [tokenSets[1]!, tokenSets[2]!, tokenSets[3]!], fonts: [fontSets[1]!, fontSets[2]!], uploadZones: readJson<UploadZones>("catalogue/upload-zones.v1.json") };
};

describe("(2) published.lock.json", () => {
  it("every entry on disk has a lock line with its sha256, and every lock line has its entry", () => {
    const { designs, lock } = disk();
    expect(lockProblems(designs, lock, filesOf())).toEqual([]);
    expect(Object.keys(lock.entries).sort()).toEqual(designs.map((d) => `${d.id}@${d.version}`).sort());
    for (const d of designs) expect(lock.entries[`${d.id}@${d.version}`]).toBe(sha256Hex(canonicalJson(d)));
  });

  it("one changed byte in an entry is refused", () => {
    const { designs, lock } = disk();
    const a = designs.find((d) => d.id === "A")!;
    a.description = a.description.replace("photo", "phota");
    const p = lockProblems(designs, lock, filesOf());
    expect(codes(p)).toEqual(["lock_mismatch"]);
    expect(p[0]!.where).toBe("A@1");
  });

  it("a changed number is refused (45 -> 46)", () => {
    const { designs, lock } = disk();
    const d = designs.find((x) => x.id === "D")!;
    const hl = d.front.layers.find((l) => l.id === "headline") as { maxPt: number };
    hl.maxPt = 46;
    expect(codes(lockProblems(designs, lock, filesOf()))).toEqual(["lock_mismatch"]);
  });

  it("a removed entry is refused", () => {
    const { designs, lock } = disk();
    expect(codes(lockProblems(designs.filter((d) => !(d.id === "C" && d.version === 1)), lock, filesOf()))).toEqual(["lock_entry_missing"]);
  });

  it("an entry with no lock line is refused (publishing = adding its line)", () => {
    const { designs, lock } = disk();
    const extra = { ...entryFromDisk("D"), version: 3 };
    expect(codes(lockProblems([...designs, extra], lock, filesOf()))).toEqual(["lock_unpublished"]);
  });

  it("the history rule: a line changed or dropped since an older lock is refused; an added line is fine", () => {
    const files = { "catalogue/fonts.v1.json": "f".repeat(64), "catalogue/tokens.v1.json": "e".repeat(64) };
    const older: PublishedLock = { lockVersion: 1, entries: { "A@1": "a".repeat(64), "B@1": "b".repeat(64) }, files };
    expect(lockHistoryProblems(older, { ...older, entries: { ...older.entries, "C@1": "c".repeat(64) } }, "v9")).toEqual([]);
    expect(codes(lockHistoryProblems(older, { ...older, entries: { "A@1": "a".repeat(64) } }, "v9"))).toEqual(["lock_history_dropped"]);
    expect(codes(lockHistoryProblems(older, { ...older, entries: { ...older.entries, "B@1": "d".repeat(64) } }, "v9"))).toEqual(["lock_history_changed"]);
    // H-2665: the files' lines are history too.
    expect(codes(lockHistoryProblems(older, { ...older, files: { ...files, "catalogue/tokens.v1.json": "d".repeat(64) } }, "v9"))).toEqual(["lock_history_changed"]);
    expect(codes(lockHistoryProblems(older, { ...older, files: { "catalogue/fonts.v1.json": files["catalogue/fonts.v1.json"] } }, "v9"))).toEqual(["lock_history_dropped"]);
    expect(lockHistoryProblems(older, { ...older, files: { ...files, "catalogue/tokens.v2.json": "c".repeat(64) } }, "v9")).toEqual([]);
  });

  it("every lock at every v* tag in this repo is kept, line for line, by the current lock", () => {
    const tags = execFileSync("git", ["tag", "--list", "v*"], { cwd: ROOT, encoding: "utf8" }).split("\n").filter(Boolean);
    const { lock } = disk();
    for (const tag of tags) {
      const older = JSON.parse(execFileSync("git", ["show", `${tag}:published.lock.json`], { cwd: ROOT, encoding: "utf8" })) as PublishedLock;
      expect(lockHistoryProblems(older, lock, tag), tag).toEqual([]);
      const olderRetired = JSON.parse(execFileSync("git", ["show", `${tag}:catalogue/retired.v1.json`], { cwd: ROOT, encoding: "utf8" })) as unknown;
      expect(retiredHistoryProblems(olderRetired, readJson<unknown>("catalogue/retired.v1.json"), tag), tag).toEqual([]);
    }
    // Before v0.1.0 there is no tag: nothing older to keep. Said, not hidden.
    if (tags.length === 0) console.warn("[published-lock] no v* tag yet: the history rule has nothing older to compare");
  });

  it("H-2665: the lock pins every tokens file and fonts.v1.json by the sha256 of their canonical JSON (as entries are)", () => {
    const { tokenSets, fontSets, lock } = disk();
    expect(lock.files).toEqual({
      "catalogue/fonts.v1.json": sha256Hex(canonicalJson(fontSets[1])),
      "catalogue/fonts.v2.json": sha256Hex(canonicalJson(fontSets[2])),
      "catalogue/tokens.v1.json": sha256Hex(canonicalJson(tokenSets[1])),
      "catalogue/tokens.v2.json": sha256Hex(canonicalJson(tokenSets[2])),
      "catalogue/tokens.v3.json": sha256Hex(canonicalJson(tokenSets[3])),
      "catalogue/upload-zones.v1.json": sha256Hex(canonicalJson(readJson<UploadZones>("catalogue/upload-zones.v1.json"))),
    });
  });

  it("H-2665: a changed token is refused, under unchanged entry hashes", () => {
    const { designs, lock, tokens, tokenSets } = disk();
    tokens.qr.quietZoneModules = 3;
    const p = lockProblems(designs, lock, { ...filesOf(), tokens: [tokens, tokenSets[2]!, tokenSets[3]!] });
    expect(codes(p)).toEqual(["lock_file_mismatch"]);
    expect(p[0]!.where).toBe("catalogue/tokens.v1.json");
  });

  it("H-2665: a changed font metric is refused", () => {
    const { designs, lock, fonts, fontSets } = disk();
    fonts.fonts.text.advances["87"] = fonts.fonts.text.advances["87"]! + 1;
    const p = lockProblems(designs, lock, { ...filesOf(), fonts: [fonts, fontSets[2]!] });
    expect(codes(p)).toEqual(["lock_file_mismatch"]);
    expect(p[0]!.where).toBe("catalogue/fonts.v1.json");
    // fonts v2 is pinned the same way (one changed advance in one of its new faces)
    const v2 = disk().fontSets[2]!;
    v2.fonts.jost!.advances["87"] = v2.fonts.jost!.advances["87"]! + 1;
    const p2 = lockProblems(designs, lock, { ...filesOf(), fonts: [disk().fontSets[1]!, v2] });
    expect(codes(p2)).toEqual(["lock_file_mismatch"]);
    expect(p2[0]!.where).toBe("catalogue/fonts.v2.json");
  });

  it("H-2665: a tokens or fonts file with no lock line, or a line with no file, is refused", () => {
    const { designs, lock, tokens, fonts } = disk();
    const noTokens = { ...lock, files: { "catalogue/fonts.v1.json": lock.files["catalogue/fonts.v1.json"]!, "catalogue/fonts.v2.json": lock.files["catalogue/fonts.v2.json"]!, "catalogue/upload-zones.v1.json": lock.files["catalogue/upload-zones.v1.json"]! } };
    expect(codes(lockProblems(designs, noTokens, filesOf()))).toEqual(["lock_file_unpublished", "lock_file_unpublished", "lock_file_unpublished"]);
    const noV2 = { ...lock, files: { ...lock.files } };
    delete noV2.files["catalogue/tokens.v2.json"];
    expect(codes(lockProblems(designs, noV2, filesOf()))).toEqual(["lock_file_unpublished"]);
    const noFontsV2 = { ...lock, files: { ...lock.files } };
    delete noFontsV2.files["catalogue/fonts.v2.json"];
    expect(codes(lockProblems(designs, noFontsV2, filesOf()))).toEqual(["lock_file_unpublished"]);
    const v4 = { ...tokens, cardTokens: 4 };
    expect(codes(lockProblems(designs, lock, { ...filesOf(), tokens: [...filesOf().tokens, v4] }))).toEqual(["lock_file_unpublished"]);
    // a call that leaves files out is refused for each published line it no longer names
    expect(codes(lockProblems(designs, lock, { tokens, fonts }))).toEqual(["lock_file_missing", "lock_file_missing", "lock_file_missing", "lock_file_missing"]);
  });

  it("H-2665: every entry names its cardTokens version, the one the lock pins; tokens name the fonts version they draw with", () => {
    const { designs, tokenSets, fontSets, lock } = disk();
    for (const d of designs) {
      expect(tokenSets[d.cardTokens]?.cardTokens, `${d.id}@${d.version}`).toBe(d.cardTokens);
      expect(lock.files[`catalogue/tokens.v${d.cardTokens}.json`], `${d.id}@${d.version}`).toMatch(/^[0-9a-f]{64}$/);
    }
    // tokens v1/v2 draw with fonts v1 (published; never changed), tokens v3 with fonts v2 (KA 1494 ruling 1)
    expect(Object.values(tokenSets).map((t) => [t.cardTokens, t.fontsVersion])).toEqual([[1, 1], [2, 1], [3, 2]]);
    for (const t of Object.values(tokenSets)) {
      expect(fontSets[t.fontsVersion]?.fontsVersion).toBe(t.fontsVersion);
      expect(lock.files[`catalogue/fonts.v${t.fontsVersion}.json`]).toMatch(/^[0-9a-f]{64}$/);
    }
  });

  it("H-2665: an entry naming a cardTokens version the tokens it is checked with do not hold is refused", () => {
    const { tokens, fonts } = disk();
    const d = entryFromDisk("D");
    d.cardTokens = 3;
    expect(codes(validateEntry(d, tokens, fonts))).toContain("card_tokens_unknown");
  });

  it("4a: catalogue/retired.v1.json is a list of published id@version (A@1-D@1 since tokens v2: tests/14-usps-zones.test.ts; E@1-J@1 since v0.4.0: tests/19; E@2-J@2 since v0.5.0: tests/20)", () => {
    const { designs } = disk();
    const r = readJson<unknown>("catalogue/retired.v1.json");
    expect(r).toEqual({ retired: ["A@1", "B@1", "C@1", "D@1", "E@1", "F@1", "G@1", "H@1", "I@1", "J@1", "E@2", "F@2", "G@2", "H@2", "I@2", "J@2"] }); // E@1-J@1 since v0.4.0; E@2-J@2 since v0.5.0
    expect(retiredProblems(r, designs)).toEqual([]);
  });

  it("4a: a retired name the catalogue lacks, a duplicate, or a malformed file is refused", () => {
    const { designs } = disk();
    expect(codes(retiredProblems({ retired: ["Z@9"] }, designs))).toEqual(["retired_unknown"]);
    expect(codes(retiredProblems({ retired: ["A@1", "A@1"] }, designs))).toEqual(["retired_duplicate"]);
    expect(codes(retiredProblems({ retired: "A@1" }, designs))).toEqual(["retired_schema"]);
    expect(codes(retiredProblems({ retired: [], extra: 1 }, designs))).toEqual(["retired_schema"]);
    expect(retiredProblems({ retired: ["A@1", "D@1"] }, designs)).toEqual([]);
  });

  it("4a: the retired list may only grow: a removal since an older list is refused, an addition is fine", () => {
    expect(retiredHistoryProblems({ retired: ["A@1"] }, { retired: ["A@1", "B@1"] }, "v9")).toEqual([]);
    expect(codes(retiredHistoryProblems({ retired: ["A@1", "B@1"] }, { retired: ["B@1"] }, "v9"))).toEqual(["retired_history_dropped"]);
    expect(codes(retiredHistoryProblems({ retired: "x" }, { retired: [] }, "v9"))).toEqual(["retired_schema"]);
  });

  it("entrySha256 is the sha256 of the canonical JSON", () => {
    const a = entryFromDisk("A");
    expect(entrySha256(a)).toBe(sha256Hex(canonicalJson(a)));
  });
});

// Q1 (KA 1300): after the first v* tag, the pre-push hook compares the lock to the latest tag's lock (and every older tag's)
// with lockHistoryProblems: scripts/lock-history.ts. Tested against synthetic tags in a throwaway repo under the OS temp
// folder. Every git and script call here runs with the GIT_* variables removed: inside a hook git sets GIT_DIR, and a test
// that inherits it would commit and tag in this clone instead of the throwaway repo.
// Each test here spawns git and tsx several times (up to 3.6 s at machine load 50): a 60 s budget, not the 5 s default.
describe("Q1: scripts/lock-history.ts against a synthetic tag", { timeout: 60_000 }, () => {
  const env = Object.fromEntries(Object.entries(process.env).filter(([k]) => !k.startsWith("GIT_")));
  const tmps: string[] = [];
  afterAll(() => {
    for (const d of tmps) rmSync(d, { recursive: true, force: true });
  });
  const git = (cwd: string, ...args: string[]) =>
    execFileSync("git", ["-c", "core.hooksPath=/dev/null", "-c", "commit.gpgsign=false", "-c", "tag.gpgSign=false", "-c", "user.name=lock-history-test", "-c", "user.email=lock-history-test@example.invalid", ...args], { cwd, env, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] });
  const LOCK = readFileSync(join(ROOT, "published.lock.json"), "utf8");
  const repo = () => {
    const d = mkdtempSync(join(tmpdir(), "postcard-designs-lock-history-"));
    tmps.push(d);
    git(d, "init", "-q", "-b", "main");
    return d;
  };
  const DESIGNS = readFileSync(join(ROOT, "catalogue", "designs.json"), "utf8");
  const retiredText = (names: string[]) => prettyJson({ retired: names });
  const commit = (d: string, lockText: string | null, msg: string, retired: string | null = retiredText([])) => {
    if (lockText === null) unlinkSync(join(d, "published.lock.json"));
    else writeFileSync(join(d, "published.lock.json"), lockText);
    mkdirSync(join(d, "catalogue"), { recursive: true });
    writeFileSync(join(d, "catalogue", "designs.json"), DESIGNS);
    if (retired === null) rmSync(join(d, "catalogue", "retired.v1.json"), { force: true });
    else writeFileSync(join(d, "catalogue", "retired.v1.json"), retired);
    writeFileSync(join(d, "note.txt"), msg);
    git(d, "add", "-A");
    git(d, "commit", "-q", "-m", msg);
  };
  const run = (cwd: string) => {
    const r = spawnSync(join(ROOT, "node_modules", ".bin", "tsx"), [join(ROOT, "scripts", "lock-history.ts")], { cwd, env, encoding: "utf8" });
    return { status: r.status, out: `${r.stdout}${r.stderr}` };
  };
  const edit = (f: (l: PublishedLock) => void) => {
    const l = JSON.parse(LOCK) as PublishedLock;
    f(l);
    return prettyJson(l);
  };

  it("the pre-push hook runs it", () => {
    expect(readFileSync(join(ROOT, ".husky", "pre-push"), "utf8")).toMatch(/^npx tsx scripts\/lock-history\.ts$/m);
  });

  it("no v* tag yet: passes and says there is nothing older", () => {
    const d = repo();
    commit(d, LOCK, "one");
    const r = run(d);
    expect(r.status, r.out).toBe(0);
    expect(r.out).toMatch(/no v\* tag yet/);
  });

  it("an unchanged lock and an added line pass; a changed or dropped line, entry or file, fails naming the tag", () => {
    const d = repo();
    commit(d, LOCK, "release");
    git(d, "tag", "v0.1.0");
    let r = run(d);
    expect(r.status, r.out).toBe(0);
    expect(r.out).toMatch(/latest v0\.1\.0/);
    commit(d, edit((l) => { l.entries["Y@1"] = "a".repeat(64); }), "added");
    expect(run(d).status).toBe(0);
    commit(d, edit((l) => { l.entries["A@1"] = "0".repeat(64); }), "changed");
    r = run(d);
    expect(r.status, r.out).toBe(1);
    expect(r.out).toMatch(/lock_history_changed A@1.*v0\.1\.0/);
    commit(d, edit((l) => { delete l.entries["B@1"]; }), "dropped");
    r = run(d);
    expect(r.status, r.out).toBe(1);
    expect(r.out).toMatch(/lock_history_dropped B@1/);
    commit(d, edit((l) => { l.files["catalogue/tokens.v1.json"] = "0".repeat(64); }), "tokens");
    r = run(d);
    expect(r.status, r.out).toBe(1);
    expect(r.out).toMatch(/lock_history_changed catalogue\/tokens\.v1\.json/);
  });

  it("the latest tag is chosen by version (v0.10.0 after v0.9.0), and older tags are kept too", () => {
    const d = repo();
    commit(d, LOCK, "v0.9.0");
    git(d, "tag", "v0.9.0");
    const withB2 = edit((l) => { l.entries["Y@2"] = "b".repeat(64); });
    commit(d, withB2, "v0.10.0");
    git(d, "tag", "v0.10.0");
    let r = run(d);
    expect(r.status, r.out).toBe(0);
    expect(r.out).toMatch(/latest v0\.10\.0/);
    commit(d, LOCK, "drop Y@2");
    r = run(d);
    expect(r.status, r.out).toBe(1);
    expect(r.out).toMatch(/lock_history_dropped Y@2.*v0\.10\.0/);
  });

  it("a tag whose tree has no lock, or a lock that does not parse, fails (unreadable is not 'nothing to keep')", () => {
    for (const bad of [null, "not json\n"]) {
      const d = repo();
      commit(d, LOCK, "first");
      commit(d, bad, "bad lock");
      git(d, "tag", "v0.1.0");
      commit(d, LOCK, "fixed");
      const r = run(d);
      expect(r.status, `${String(bad)}: ${r.out}`).toBe(1);
      expect(r.out).toMatch(/cannot read.*v0\.1\.0/);
    }
  });

  it("4a: the retired list: an addition passes; a removal since a tag, a name not in the catalogue, or a missing list fails", () => {
    const d = repo();
    commit(d, LOCK, "release", retiredText(["A@1"]));
    git(d, "tag", "v0.1.0");
    let r = run(d);
    expect(r.status, r.out).toBe(0);
    commit(d, LOCK, "add", retiredText(["A@1", "B@1"]));
    r = run(d);
    expect(r.status, r.out).toBe(0);
    commit(d, LOCK, "remove", retiredText(["B@1"]));
    r = run(d);
    expect(r.status, r.out).toBe(1);
    expect(r.out).toMatch(/retired_history_dropped A@1.*v0\.1\.0/);
    commit(d, LOCK, "unknown", retiredText(["A@1", "Z@9"]));
    r = run(d);
    expect(r.status, r.out).toBe(1);
    expect(r.out).toMatch(/retired_unknown Z@9/);
    commit(d, LOCK, "gone", null);
    r = run(d);
    expect(r.status, r.out).toBe(1);
    expect(r.out).toMatch(/cannot read catalogue\/retired\.v1\.json/);
  });

  it("4a: a tag whose retired list cannot be read fails", () => {
    const d = repo();
    commit(d, LOCK, "first");
    commit(d, LOCK, "no list", null);
    git(d, "tag", "v0.1.0");
    commit(d, LOCK, "fixed");
    const r = run(d);
    expect(r.status, r.out).toBe(1);
    expect(r.out).toMatch(/cannot read catalogue\/retired\.v1\.json at v0\.1\.0/);
  });

  it("a shallow clone cannot verify the history, and fails", () => {
    const src = repo();
    commit(src, LOCK, "one");
    git(src, "tag", "v0.1.0");
    commit(src, LOCK, "two");
    const d = mkdtempSync(join(tmpdir(), "postcard-designs-lock-history-"));
    tmps.push(d);
    git(tmpdir(), "clone", "-q", "--depth", "1", `file://${src}`, d);
    const r = run(d);
    expect(r.status, r.out).toBe(1);
    expect(r.out).toMatch(/CANNOT VERIFY: this clone is shallow/);
  });
});

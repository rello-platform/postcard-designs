// Spec test (2): changing any published entry (one byte of its canonical JSON) fails against published.lock.json;
// removing one fails. Also: a lock line is never changed or dropped after a v* tag carries it.
import { execFileSync } from "node:child_process";
import { describe, expect, it } from "vitest";
import { canonicalJson, entrySha256, lockHistoryProblems, lockProblems, sha256Hex } from "../src/index.js";
import type { PublishedLock } from "../src/types.js";
import { codes, disk, entryFromDisk, ROOT } from "./helpers.js";

describe("(2) published.lock.json", () => {
  it("every entry on disk has a lock line with its sha256, and every lock line has its entry", () => {
    const { designs, lock } = disk();
    expect(lockProblems(designs, lock)).toEqual([]);
    expect(Object.keys(lock.entries).sort()).toEqual(designs.map((d) => `${d.id}@${d.version}`).sort());
    for (const d of designs) expect(lock.entries[`${d.id}@${d.version}`]).toBe(sha256Hex(canonicalJson(d)));
  });

  it("one changed byte in an entry is refused", () => {
    const { designs, lock } = disk();
    const a = designs.find((d) => d.id === "A")!;
    a.description = a.description.replace("photo", "phota");
    const p = lockProblems(designs, lock);
    expect(codes(p)).toEqual(["lock_mismatch"]);
    expect(p[0]!.where).toBe("A@1");
  });

  it("a changed number is refused (45 -> 46)", () => {
    const { designs, lock } = disk();
    const d = designs.find((x) => x.id === "D")!;
    const hl = d.front.layers.find((l) => l.id === "headline") as { maxPt: number };
    hl.maxPt = 46;
    expect(codes(lockProblems(designs, lock))).toEqual(["lock_mismatch"]);
  });

  it("a removed entry is refused", () => {
    const { designs, lock } = disk();
    expect(codes(lockProblems(designs.filter((d) => d.id !== "C"), lock))).toEqual(["lock_entry_missing"]);
  });

  it("an entry with no lock line is refused (publishing = adding its line)", () => {
    const { designs, lock } = disk();
    const extra = { ...entryFromDisk("D"), version: 2 };
    expect(codes(lockProblems([...designs, extra], lock))).toEqual(["lock_unpublished"]);
  });

  it("the history rule: a line changed or dropped since an older lock is refused; an added line is fine", () => {
    const older: PublishedLock = { lockVersion: 1, entries: { "A@1": "a".repeat(64), "B@1": "b".repeat(64) } };
    expect(lockHistoryProblems(older, { lockVersion: 1, entries: { ...older.entries, "C@1": "c".repeat(64) } }, "v9")).toEqual([]);
    expect(codes(lockHistoryProblems(older, { lockVersion: 1, entries: { "A@1": "a".repeat(64) } }, "v9"))).toEqual(["lock_history_dropped"]);
    expect(codes(lockHistoryProblems(older, { lockVersion: 1, entries: { ...older.entries, "B@1": "d".repeat(64) } }, "v9"))).toEqual(["lock_history_changed"]);
  });

  it("every lock at every v* tag in this repo is kept, line for line, by the current lock", () => {
    const tags = execFileSync("git", ["tag", "--list", "v*"], { cwd: ROOT, encoding: "utf8" }).split("\n").filter(Boolean);
    const { lock } = disk();
    for (const tag of tags) {
      const older = JSON.parse(execFileSync("git", ["show", `${tag}:published.lock.json`], { cwd: ROOT, encoding: "utf8" })) as PublishedLock;
      expect(lockHistoryProblems(older, lock, tag), tag).toEqual([]);
    }
    // Before v0.1.0 there is no tag: nothing older to keep. Said, not hidden.
    if (tags.length === 0) console.warn("[published-lock] no v* tag yet: the history rule has nothing older to compare");
  });

  it("entrySha256 is the sha256 of the canonical JSON", () => {
    const a = entryFromDisk("A");
    expect(entrySha256(a)).toBe(sha256Hex(canonicalJson(a)));
  });
});

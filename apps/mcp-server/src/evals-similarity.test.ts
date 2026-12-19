import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import type { AudioFeatures } from "@reaper-copilot/core";
import { FakeAnalyzer, FakeStorage, SAMPLE_AUDIO_FEATURES, FakeStems } from "@reaper-copilot/testing";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { averageRanks, evaluatePairs, formatReport, parsePairsFile, spearman } from "./evals-similarity.ts";

const pair = (id: string, rating: number, extra: Record<string, unknown> = {}): Record<string, unknown> => ({
  id,
  style: "hardstyle",
  reference: { path: "ref.wav", startSec: 0, endSec: 4 },
  render: { path: `${id}.wav` },
  rating,
  ...extra,
});
const file = (pairs: unknown[]): unknown => ({ schemaVersion: 1, pairs });

describe("spearman", () => {
  it("is 1 and -1 for monotonic data", () => {
    expect(spearman([1, 2, 3, 4], [10, 20, 30, 40])).toBeCloseTo(1);
    expect(spearman([1, 2, 3, 4], [5, 4, 3, 1])).toBeCloseTo(-1);
  });
  it("uses average ranks for ties", () => {
    expect(averageRanks([5, 1, 5, 3])).toEqual([3.5, 1, 3.5, 2]);
    // ranks x = [1, 2.5, 2.5, 4], y = [1, 2, 3, 4] -> 0.9486...
    expect(spearman([1, 2, 2, 9], [1, 2, 3, 4])).toBeCloseTo(0.9487, 3);
  });
  it("is n/a with fewer than 3 points or zero variance", () => {
    expect(spearman([1, 2], [1, 2])).toBeNull();
    expect(spearman([1, 1, 1], [1, 2, 3])).toBeNull();
  });
});

describe("pairs file", () => {
  it("accepts an empty list", () => {
    expect(parsePairsFile(file([])).pairs).toEqual([]);
  });
  it("rejects a rating of 6, a repeated id and a half segment", () => {
    expect(() => parsePairsFile(file([pair("a", 6)]))).toThrow(/rating/);
    expect(() => parsePairsFile(file([pair("a", 3), pair("a", 4)]))).toThrow(/duplicate id/);
    expect(() => parsePairsFile(file([pair("a", 3, { render: { path: "a.wav", startSec: 1 } })]))).toThrow(/go together/);
    expect(() => parsePairsFile(file([pair("a", 3, { reference: { path: "r.wav" } })]))).toThrow(/invalid pairs file/);
    expect(() => parsePairsFile(file([pair("a", 3, { style: "pop" })]))).toThrow(/style/);
  });
});

describe("evaluatePairs", () => {
  let workspace: string;
  beforeEach(async () => {
    workspace = await mkdtemp(path.join(os.tmpdir(), "evals-"));
    for (const name of ["ref.wav", "a.wav", "b.wav", "c.wav"]) await writeFile(path.join(workspace, name), name);
    await mkdir(path.join(workspace, "sub"));
  });
  afterEach(async () => {
    await rm(workspace, { recursive: true, force: true });
  });

  const withLufs = (lufs: number): AudioFeatures => ({
    ...SAMPLE_AUDIO_FEATURES,
    loudness: { ...SAMPLE_AUDIO_FEATURES.loudness, integratedLufs: lufs },
  });

  it("computes deltas per pair and prints both tables", async () => {
    const lufs: Record<string, number> = { "ref.wav": -10, "a.wav": -9, "b.wav": -12, "c.wav": -16 };
    const analyzer = new FakeAnalyzer({ resultFor: (p) => withLufs(lufs[path.basename(p)] ?? 0) });
    const results = await evaluatePairs(
      { workspaceRoot: workspace, analyzer, storage: new FakeStorage(), stems: new FakeStems(), log: () => {} },
      parsePairsFile(file([pair("a", 5), pair("b", 3, { notes: "ok" }), pair("c", 1)])),
    );
    expect(results.map((r) => r.deltas["loudness.integratedLufs"])).toEqual([1, -2, -6]);
    expect(analyzer.calls[0]?.options).toEqual({ startSec: 0, endSec: 4 });
    const report = formatReport(results);
    expect(report).toContain("a  style=hardstyle  rating=5");
    expect(report).toContain("notes: ok");
    expect(report).toMatch(/loudness\.integratedLufs\s+-1\.00/);
    expect(report).toMatch(/bands\.sub\s+n\/a/);
  });

  it("reports an empty list clearly", () => {
    expect(formatReport([])).toMatch(/No pairs yet/);
  });

  it("rejects a path outside the workspace without leaking absolute paths", async () => {
    const analyzer = new FakeAnalyzer();
    const run = evaluatePairs(
      { workspaceRoot: workspace, analyzer, storage: new FakeStorage(), stems: new FakeStems(), log: () => {} },
      parsePairsFile(file([pair("a", 3, { render: { path: "../outside.wav" } })])),
    );
    await expect(run).rejects.toMatchObject({ code: "path_outside_workspace" });
    expect(String(await run.catch((e: unknown) => (e as Error).message))).not.toContain(workspace);
    expect(analyzer.calls).toHaveLength(0);
  });
});

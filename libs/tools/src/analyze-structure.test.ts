import { mkdtemp, realpath, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { StructureSchema, type StructureAnalysis } from "@reaper-copilot/core";
import { FakeAnalyzer, FakeStorage, SAMPLE_STRUCTURE_ANALYSIS, FakeStems } from "@reaper-copilot/testing";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { analyzeStructure } from "./analyze-structure.ts";
import { ALL_TOOLS } from "./tools.ts";

let ws: string;

beforeAll(async () => {
  ws = await realpath(await mkdtemp(path.join(tmpdir(), "rca-structure-")));
  await writeFile(path.join(ws, "song.wav"), "x");
});

afterAll(async () => {
  await rm(ws, { recursive: true, force: true });
});

const run = (analyzer: FakeAnalyzer, input: { path: string; targetBpm?: number }) =>
  analyzeStructure.handler(input, { workspaceRoot: ws, analyzer, storage: new FakeStorage(), stems: new FakeStems(), log: () => {} });

const section = (role: StructureAnalysis["sections"][number]["role"], bars: number) => ({
  role,
  startBar: 1,
  bars,
  startSec: 0,
  endSec: 1,
  energyDb: 0,
  subDb: 0,
  midDb: 0,
});

describe("analyze_structure", () => {
  it("is a read tool and part of ALL_TOOLS", () => {
    expect(analyzeStructure.risk).toBe("read");
    expect(ALL_TOOLS).toContain(analyzeStructure);
  });

  it("returns a result that satisfies the output schema, with a proposal that passes StructureSchema", async () => {
    const result = await run(new FakeAnalyzer(), { path: "song.wav" });
    expect(analyzeStructure.outputSchema.safeParse(result).success).toBe(true);
    expect(StructureSchema.safeParse(result.proposal).success).toBe(true);
    expect(result.proposal.sections.map((s) => [s.name, s.bars, s.role])).toEqual([
      ["Intro", 8, "intro"],
      ["Build", 16, "build"],
      ["Drop", 16, "drop"],
      ["Outro", 16, "outro"],
    ]);
    expect(result.proposal.suggestedBpm).toBe(120);
  });

  it("numbers the names of a repeated role", async () => {
    const analyzer = new FakeAnalyzer();
    analyzer.structureResult = {
      ...SAMPLE_STRUCTURE_ANALYSIS,
      sections: [section("drop", 8), section("breakdown", 8), section("drop", 8)],
    };
    const { proposal } = await run(analyzer, { path: "song.wav" });
    expect(proposal.sections.map((s) => s.name)).toEqual(["Drop 1", "Breakdown", "Drop 2"]);
  });

  it("splits a section longer than 64 bars and rejects a track over 256 bars", async () => {
    const analyzer = new FakeAnalyzer();
    analyzer.structureResult = { ...SAMPLE_STRUCTURE_ANALYSIS, sections: [section("groove", 100)] };
    const { proposal } = await run(analyzer, { path: "song.wav" });
    expect(proposal.sections.map((s) => [s.name, s.bars])).toEqual([["Groove 1", 64], ["Groove 2", 36]]);

    analyzer.structureResult = { ...SAMPLE_STRUCTURE_ANALYSIS, sections: [section("groove", 300)] };
    await expect(run(analyzer, { path: "song.wav" })).rejects.toMatchObject({ code: "out_of_range" });
  });

  it("validates the path before analyzing", async () => {
    const analyzer = new FakeAnalyzer();
    await expect(run(analyzer, { path: "../etc/passwd" })).rejects.toMatchObject({ code: "path_outside_workspace" });
    await expect(run(analyzer, { path: "missing.wav" })).rejects.toMatchObject({ code: "file_not_found" });
    expect(analyzer.structureCalls).toEqual([]);
  });

  it("passes the resolved path and targetBpm, and omits targetBpm when absent", async () => {
    const analyzer = new FakeAnalyzer();
    await run(analyzer, { path: "song.wav", targetBpm: 190 });
    await run(analyzer, { path: "song.wav" });
    expect(analyzer.structureCalls).toEqual([
      { path: path.join(ws, "song.wav"), options: { targetBpm: 190 } },
      { path: path.join(ws, "song.wav"), options: {} },
    ]);
  });
});

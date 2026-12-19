import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { FakeAnalyzer, FakeStorage, FakeStems } from "@reaper-copilot/testing";
import { afterEach, describe, expect, it } from "vitest";
import { listStructures } from "./list-structures.ts";
import { loadStructures } from "./structures.ts";

const DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../../reaper/structures");
const valid = { id: "demo", description: "d", sections: [{ name: "A", bars: 4, role: "intro" }] };

let dir: string | undefined;
afterEach(async () => {
  if (dir) await rm(dir, { recursive: true, force: true });
  dir = undefined;
});

async function dirWith(files: Record<string, unknown>): Promise<string> {
  dir = await mkdtemp(path.join(tmpdir(), "rca-structures-"));
  for (const [name, body] of Object.entries(files)) {
    await writeFile(path.join(dir, name), typeof body === "string" ? body : JSON.stringify(body));
  }
  return dir;
}

describe("loadStructures", () => {
  it("loads newstyle-1 with 9 sections and 116 bars", async () => {
    const structures = await loadStructures(DIR);
    const ns = structures.find((s) => s.id === "newstyle-1");
    expect(ns?.styles).toEqual(["newstyle"]);
    expect(ns?.sections).toHaveLength(9);
    expect(ns?.sections.reduce((n, s) => n + s.bars, 0)).toBe(116);
    expect(ns?.suggestedBpm).toBe(170);
  });

  it.each([
    ["hardstyle-1", "hardstyle", 155, 9, 112],
    ["rawstyle-1", "rawstyle", 165, 9, 128],
    ["uptempo-1", "uptempo", 175, 8, 112],
    ["uptempo-2", "uptempo", 160, 8, 96],
  ])("loads %s for %s at %i BPM with %i sections and %i bars", async (id, style, bpm, sections, bars) => {
    const structures = await loadStructures(DIR);
    const found = structures.find((s) => s.id === id);
    expect(found?.styles).toEqual([style]);
    expect(found?.suggestedBpm).toBe(bpm);
    expect(found?.sections).toHaveLength(sections);
    expect(found?.sections.reduce((n, s) => n + s.bars, 0)).toBe(bars);
  });

  it("loads hardcore-1 with 10 sections and 100 bars", async () => {
    const structures = await loadStructures(DIR);
    const hardcore = structures.find((s) => s.id === "hardcore-1");
    expect(hardcore?.sections).toHaveLength(10);
    expect(hardcore?.sections.reduce((sum, s) => sum + s.bars, 0)).toBe(100);
    expect(hardcore?.beatsPerBar).toBe(4);
  });

  it("loads hardcore-2 with 10 sections, 151 bars and three drops", async () => {
    const structures = await loadStructures(DIR);
    const hardcore = structures.find((s) => s.id === "hardcore-2");
    expect(hardcore?.sections).toHaveLength(10);
    expect(hardcore?.sections.reduce((sum, s) => sum + s.bars, 0)).toBe(151);
    expect(hardcore?.sections.filter((s) => s.role === "drop")).toHaveLength(3);
  });

  it("loads uptempo-2 with its eight sections in order and lists it for uptempo", async () => {
    const structures = await loadStructures(DIR);
    const found = structures.find((s) => s.id === "uptempo-2");
    expect(found?.beatsPerBar).toBe(4);
    expect(found?.sections.map((s) => [s.name, s.bars, s.role])).toEqual([
      ["Intro", 20, "intro"],
      ["Build-up", 4, "build"],
      ["Drop 1", 16, "drop"],
      ["Break", 8, "breakdown"],
      ["Melody", 12, "breakdown"],
      ["Pre-drop", 4, "pre_drop"],
      ["Drop 2", 24, "drop"],
      ["Outro", 8, "outro"],
    ]);
    const ctx = { workspaceRoot: "/ws", analyzer: new FakeAnalyzer(), storage: new FakeStorage(), stems: new FakeStems(), log: () => {}, structures };
    const out = listStructures.outputSchema.parse(await listStructures.handler({ style: "uptempo" }, ctx));
    expect(out.structures.map((s) => s.id)).toEqual(["uptempo-1", "uptempo-2"]);
  });

  it("fails on an invalid file, malformed JSON or an id that differs from the file name", async () => {
    await expect(loadStructures(await dirWith({ "demo.json": { ...valid, sections: [] } }))).rejects.toThrow(/demo\.json/);
    await expect(loadStructures(await dirWith({ "demo.json": "{nope" }))).rejects.toThrow(/demo\.json/);
    await expect(loadStructures(await dirWith({ "other.json": valid }))).rejects.toMatchObject({
      message: "invalid structure file other.json",
      cause: { message: expect.stringMatching(/does not match/) },
    });
  });

  it("fails when the directory cannot be read", async () => {
    await expect(loadStructures("/nonexistent/structures")).rejects.toThrow(/cannot be read/);
  });
});

describe("list_structures", () => {
  it("summarizes the loaded structures", async () => {
    const structures = await loadStructures(DIR);
    const ctx = { workspaceRoot: "/ws", analyzer: new FakeAnalyzer(), storage: new FakeStorage(), stems: new FakeStems(), log: () => {}, structures };
    const out = listStructures.outputSchema.parse(await listStructures.handler({}, ctx));
    const hardcore = out.structures.find((s) => s.id === "hardcore-1");
    expect(hardcore).toMatchObject({ totalBars: 100, beatsPerBar: 4, suggestedBpm: 190 });
    expect(hardcore?.sections[4]).toEqual({ name: "Drop 1", bars: 16, role: "drop" });
  });

  it("filters by style and reports styles", async () => {
    const structures = await loadStructures(DIR);
    const ctx = { workspaceRoot: "/ws", analyzer: new FakeAnalyzer(), storage: new FakeStorage(), stems: new FakeStems(), log: () => {}, structures };
    const all = listStructures.outputSchema.parse(await listStructures.handler({}, ctx));
    expect(all.structures.length).toBe(structures.length);
    expect(all.structures.find((s) => s.id === "hardcore-1")?.styles).toEqual(["hardcore"]);
    const hardcore = listStructures.outputSchema.parse(await listStructures.handler({ style: "hardcore" }, ctx));
    expect(hardcore.structures.map((s) => s.id)).toEqual(expect.arrayContaining(["hardcore-1", "hardcore-2"]));
    const other = listStructures.outputSchema.parse(await listStructures.handler({ style: "newstyle" }, ctx));
    expect(other.structures.map((s) => s.id)).toEqual(["newstyle-1"]);
  });

  it("is empty without structures", async () => {
    const ctx = { workspaceRoot: "/ws", analyzer: new FakeAnalyzer(), storage: new FakeStorage(), stems: new FakeStems(), log: () => {} };
    expect(await listStructures.handler({}, ctx)).toEqual({ structures: [] });
  });
});

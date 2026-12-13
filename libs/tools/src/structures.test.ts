import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { FakeAnalyzer, FakeStorage } from "@reaper-copilot/testing";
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
    const ctx = { workspaceRoot: "/ws", analyzer: new FakeAnalyzer(), storage: new FakeStorage(), log: () => {}, structures };
    const out = listStructures.outputSchema.parse(await listStructures.handler({}, ctx));
    const hardcore = out.structures.find((s) => s.id === "hardcore-1");
    expect(hardcore).toMatchObject({ totalBars: 100, beatsPerBar: 4, suggestedBpm: 190 });
    expect(hardcore?.sections[4]).toEqual({ name: "Drop 1", bars: 16, role: "drop" });
  });

  it("is empty without structures", async () => {
    const ctx = { workspaceRoot: "/ws", analyzer: new FakeAnalyzer(), storage: new FakeStorage(), log: () => {} };
    expect(await listStructures.handler({}, ctx)).toEqual({ structures: [] });
  });
});

import path from "node:path";
import { fileURLToPath } from "node:url";
import { SectionNameSchema } from "@reaper-copilot/core";
import { FakeAnalyzer, FakeDaw, FakeStorage, FakeStems } from "@reaper-copilot/testing";
import { describe, expect, it } from "vitest";
import { createSongStructure } from "./create-song-structure.ts";
import type { ToolContext } from "./tool-definition.ts";
import { loadStructures } from "./structures.ts";
import { undoLast } from "./undo-last.ts";

const DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../../reaper/structures");

async function context(daw?: FakeDaw): Promise<ToolContext> {
  return {
    workspaceRoot: "/tmp",
    analyzer: new FakeAnalyzer(),
    storage: new FakeStorage(), stems: new FakeStems(),
    log: () => {},
    structures: await loadStructures(DIR),
    ...(daw ? { daw } : {}),
  };
}

describe("create_song_structure", () => {
  it("lays hardcore-1 out as 10 regions at the project tempo", async () => {
    const daw = new FakeDaw();
    await daw.setTempo(190);
    const out = createSongStructure.outputSchema.parse(
      await createSongStructure.handler({ structure: "hardcore-1" }, await context(daw)),
    );
    expect(out.sections).toHaveLength(10);
    expect(out.tempo).toBe(190);
    expect(out.suggestedBpm).toBe(190);
    expect(out.totalBars).toBe(100);
    const drop = out.sections.find((s) => s.name === "Drop 1");
    expect(drop?.startBar).toBe(37);
    const secPerBar = (4 * 60) / 190;
    expect(drop?.startSec).toBeCloseTo(36 * secPerBar, 6);
    const state = await daw.getProjectState();
    expect(state.regions).toHaveLength(10);
    expect(state.regions[4]?.name).toBe("Drop 1");
    // section n starts at 4 x (previous bars) quarter notes
    expect(state.regions[1]?.startSec).toBeCloseTo((8 * 4 * 60) / 190, 6);
  });

  it("rejects an unknown id without touching the project", async () => {
    const daw = new FakeDaw();
    await expect(createSongStructure.handler({ structure: "nope" }, await context(daw))).rejects.toMatchObject({
      code: "out_of_range",
    });
    expect((await daw.getProjectState()).regions).toEqual([]);
  });

  it("refuses with regions_exist when the project has regions", async () => {
    const daw = new FakeDaw();
    const ctx = await context(daw);
    await createSongStructure.handler({ structure: "hardcore-1" }, ctx);
    await expect(createSongStructure.handler({ structure: "hardcore-1" }, ctx)).rejects.toMatchObject({
      code: "regions_exist",
    });
    expect((await daw.getProjectState()).regions).toHaveLength(10);
  });

  it("can be undone with undo_last", async () => {
    const daw = new FakeDaw();
    const ctx = await context(daw);
    await createSongStructure.handler({ structure: "hardcore-1" }, ctx);
    await undoLast.handler({}, ctx);
    expect((await daw.getProjectState()).regions).toEqual([]);
  });

  it("needs a DAW and is a write tool", async () => {
    expect(createSongStructure.risk).toBe("write");
    await expect(createSongStructure.handler({ structure: "hardcore-1" }, await context())).rejects.toMatchObject({
      code: "daw_unavailable",
    });
  });
});

describe("SectionNameSchema", () => {
  it("bounds names in UTF-8 bytes, as the bridge does", () => {
    expect(SectionNameSchema.safeParse("a".repeat(40)).success).toBe(true);
    expect(SectionNameSchema.safeParse("é".repeat(21)).success).toBe(false);
    expect(SectionNameSchema.safeParse("é".repeat(20)).success).toBe(true);
  });
});

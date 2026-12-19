import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { FakeAnalyzer, FakeStorage, FakeStems } from "@reaper-copilot/testing";
import { afterEach, describe, expect, it } from "vitest";
import { listMixes } from "./list-mixes.ts";
import { loadArrangements, loadPatterns } from "./patterns.ts";
import { loadPresets } from "./presets.ts";
import { loadMixes } from "./mixes.ts";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../../reaper");
const valid = { id: "demo", description: "d", structure: "hardcore-2", levels: { Bass: -9 } };

let dir: string | undefined;
afterEach(async () => {
  if (dir) await rm(dir, { recursive: true, force: true });
  dir = undefined;
});

async function dirWith(files: Record<string, unknown>): Promise<string> {
  dir = await mkdtemp(path.join(tmpdir(), "rca-mixes-"));
  for (const [name, body] of Object.entries(files)) {
    await writeFile(path.join(dir, name), typeof body === "string" ? body : JSON.stringify(body));
  }
  return dir;
}

const presets = await loadPresets(path.join(ROOT, "presets"));

describe("loadMixes", () => {
  it("loads hardcore-2-clean: provisional, 9 levels, each one a track the arrangements create", async () => {
    const mixes = await loadMixes(path.join(ROOT, "mixes"), presets);
    const mix = mixes.find((m) => m.id === "hardcore-2-clean");
    expect(mix?.structure).toBe("hardcore-2");
    expect(Object.keys(mix?.levels ?? {})).toHaveLength(9);
    const patterns = await loadPatterns(path.join(ROOT, "patterns"));
    const arrangements = await loadArrangements(path.join(ROOT, "arrangements"), patterns, presets);
    const trackNames = new Set(arrangements.map((a) => a.trackName));
    for (const name of Object.keys(mix?.levels ?? {})) expect(trackNames.has(name), name).toBe(true);
  });

  it("loads hardcore-2-loud: louder kicks, same other levels as clean, plus the limiter_loud master", async () => {
    const mixes = await loadMixes(path.join(ROOT, "mixes"), presets);
    const clean = mixes.find((m) => m.id === "hardcore-2-clean");
    const loud = mixes.find((m) => m.id === "hardcore-2-loud");
    expect(loud?.structure).toBe("hardcore-2");
    expect(loud?.levels).toEqual({
      ...clean?.levels,
      "Kick Click": -8,
      "Kick Punch": -9,
      "Kick Tail": -3,
    });
    expect(loud?.master).toEqual({ preset: "limiter_loud", knobs: { threshold: -8, ceiling: -2.4 } });
  });

  it.each([
    ["newstyle", 30, -2.4],
    ["hardstyle", 75, -2.1],
    ["rawstyle", 75, -2.2],
  ])("loads %s-1-loud: Kick (and Lead, except newstyle) levels and a master_loud master with knobs in range", async (style, drive, ceiling) => {
    const mixes = await loadMixes(path.join(ROOT, "mixes"), presets);
    expect(mixes).toHaveLength(7);
    const mix = mixes.find((m) => m.id === `${style}-1-loud`);
    expect(mix?.styles).toEqual([style]);
    expect(mix?.structure).toBe(`${style}-1`);
    expect(mix?.levels).toEqual(style === "newstyle" ? { Kick: 0, Bass: 0 } : { Kick: 0, Lead: style === "rawstyle" ? -7 : 0 });
    expect(mix?.master).toEqual({ preset: "master_loud", knobs: { drive, threshold: -12, ceiling } });
    expect(mix?.description).toContain("Measured at");
  });

  it.each([
    ["uptempo-1", { "Kick Click": -12, "Kick Punch": -12, "Kick Sub": 3, "Kick Tail": -2, Lead: -6 }, 80],
    ["uptempo-2", { "Kick Click": -12, "Kick Punch": -12, "Kick Sub": 3, "Kick Tail": -2, Lead: -7 }, 82],
  ])("loads %s-loud: four kick layers and the lead, a master_loud master, measured description", async (structure, levels, drive) => {
    const mixes = await loadMixes(path.join(ROOT, "mixes"), presets);
    const mix = mixes.find((m) => m.id === `${structure}-loud`);
    expect(mix?.styles).toEqual(["uptempo"]);
    expect(mix?.structure).toBe(structure);
    expect(mix?.levels).toEqual(levels);
    expect(mix?.master).toEqual({ preset: "master_loud", knobs: { drive, threshold: -9, ceiling: -3 } });
    expect(mix?.description).toContain("Measured at");
  });

  it("fails on an invalid file, malformed JSON, a level out of range or an id that differs from the file name", async () => {
    await expect(loadMixes(await dirWith({ "demo.json": { ...valid, levels: {} } }), presets)).rejects.toThrow(/demo\.json/);
    await expect(loadMixes(await dirWith({ "demo.json": { ...valid, levels: { Bass: 12 } } }), presets)).rejects.toThrow(/demo\.json/);
    await expect(loadMixes(await dirWith({ "demo.json": "{nope" }), presets)).rejects.toThrow(/demo\.json/);
    await expect(loadMixes(await dirWith({ "other.json": valid }), presets)).rejects.toMatchObject({
      message: "invalid mix file other.json",
      cause: { message: expect.stringMatching(/does not match/) },
    });
  });

  it("accepts a master with a known preset and knobs, and rejects an unknown preset, knob or a knob out of range", async () => {
    const ok = { ...valid, master: { preset: "limiter_loud", knobs: { threshold: -6, ceiling: -1.5 } } };
    expect((await loadMixes(await dirWith({ "demo.json": ok }), presets))[0]?.master?.preset).toBe("limiter_loud");
    for (const master of [
      { preset: "nope" },
      { preset: "limiter_loud", knobs: { nope: 1 } },
      { preset: "limiter_loud", knobs: { threshold: -20 } },
      { preset: "limiter_loud", knobs: { ceiling: 1 } },
    ]) {
      await expect(loadMixes(await dirWith({ "demo.json": { ...valid, master } }), presets)).rejects.toThrow(/demo\.json/);
    }
  });

  it("fails when the directory cannot be read", async () => {
    await expect(loadMixes("/nonexistent-mixes-dir", presets)).rejects.toThrow(/mixes directory/);
  });
});

describe("list_mixes", () => {
  it("lists the loaded recipes and is read-only", async () => {
    const mixes = await loadMixes(path.join(ROOT, "mixes"), presets);
    const ctx = { workspaceRoot: "/ws", analyzer: new FakeAnalyzer(), storage: new FakeStorage(), stems: new FakeStems(), log: () => {}, mixes };
    const out = listMixes.outputSchema.parse(await listMixes.handler({}, ctx));
    expect(out.mixes.find((m) => m.id === "hardcore-2-clean")?.levels["Kick Click"]).toBe(-14);
    expect(out.mixes.find((m) => m.id === "hardcore-2-clean")?.master).toBeNull();
    expect(out.mixes.find((m) => m.id === "hardcore-2-loud")?.master).toEqual({
      preset: "limiter_loud",
      knobs: { threshold: -8, ceiling: -2.4 },
    });
    expect(listMixes.risk).toBe("read");
  });

  it("filters by style: tagged plus generic; no filter returns all with their styles", async () => {
    const mixes = await loadMixes(path.join(ROOT, "mixes"), presets);
    const ctx = { workspaceRoot: "/ws", analyzer: new FakeAnalyzer(), storage: new FakeStorage(), stems: new FakeStems(), log: () => {}, mixes };
    const all = listMixes.outputSchema.parse(await listMixes.handler({}, ctx));
    expect(all.mixes.map((m) => m.id)).toEqual(mixes.map((m) => m.id));
    expect(all.mixes.find((m) => m.id === "hardcore-2-loud")?.styles).toEqual(["hardcore"]);
    const hardcore = listMixes.outputSchema.parse(await listMixes.handler({ style: "hardcore" }, ctx));
    expect(hardcore.mixes.map((m) => m.id)).toEqual(["hardcore-2-clean", "hardcore-2-loud"]);
    const generic = { ...mixes[0]!, id: "generic-mix" };
    delete (generic as { styles?: unknown }).styles;
    const withGeneric = listMixes.outputSchema.parse(await listMixes.handler({ style: "uptempo" }, { ...ctx, mixes: [...mixes, generic] }));
    expect(withGeneric.mixes.map((m) => m.id)).toEqual(["uptempo-1-loud", "uptempo-2-loud", "generic-mix"]);
    expect(withGeneric.mixes[2]?.styles).toEqual([]);
  });

  it("style uptempo returns uptempo-1-loud, uptempo-2-loud and not the hardcore recipes", async () => {
    const mixes = await loadMixes(path.join(ROOT, "mixes"), presets);
    const ctx = { workspaceRoot: "/ws", analyzer: new FakeAnalyzer(), storage: new FakeStorage(), stems: new FakeStems(), log: () => {}, mixes };
    const ids = listMixes.outputSchema.parse(await listMixes.handler({ style: "uptempo" }, ctx)).mixes.map((m) => m.id);
    expect(ids).toEqual(["uptempo-1-loud", "uptempo-2-loud"]);
  });

  it("is empty without mixes", async () => {
    const ctx = { workspaceRoot: "/ws", analyzer: new FakeAnalyzer(), storage: new FakeStorage(), stems: new FakeStems(), log: () => {} };
    expect(await listMixes.handler({}, ctx)).toEqual({ mixes: [] });
  });
});

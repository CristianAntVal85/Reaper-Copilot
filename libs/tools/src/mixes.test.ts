import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { FakeAnalyzer, FakeStorage } from "@reaper-copilot/testing";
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

describe("loadMixes", () => {
  it("loads hardcore-2-clean: provisional, 9 levels, each one a track the arrangements create", async () => {
    const mixes = await loadMixes(path.join(ROOT, "mixes"));
    const mix = mixes.find((m) => m.id === "hardcore-2-clean");
    expect(mix?.structure).toBe("hardcore-2");
    expect(Object.keys(mix?.levels ?? {})).toHaveLength(9);
    const patterns = await loadPatterns(path.join(ROOT, "patterns"));
    const presets = await loadPresets(path.join(ROOT, "presets"));
    const arrangements = await loadArrangements(path.join(ROOT, "arrangements"), patterns, presets);
    const trackNames = new Set(arrangements.map((a) => a.trackName));
    for (const name of Object.keys(mix?.levels ?? {})) expect(trackNames.has(name), name).toBe(true);
  });

  it("fails on an invalid file, malformed JSON, a level out of range or an id that differs from the file name", async () => {
    await expect(loadMixes(await dirWith({ "demo.json": { ...valid, levels: {} } }))).rejects.toThrow(/demo\.json/);
    await expect(loadMixes(await dirWith({ "demo.json": { ...valid, levels: { Bass: 12 } } }))).rejects.toThrow(/demo\.json/);
    await expect(loadMixes(await dirWith({ "demo.json": "{nope" }))).rejects.toThrow(/demo\.json/);
    await expect(loadMixes(await dirWith({ "other.json": valid }))).rejects.toMatchObject({
      message: "invalid mix file other.json",
      cause: { message: expect.stringMatching(/does not match/) },
    });
  });

  it("fails when the directory cannot be read", async () => {
    await expect(loadMixes("/nonexistent-mixes-dir")).rejects.toThrow(/mixes directory/);
  });
});

describe("list_mixes", () => {
  it("lists the loaded recipes and is read-only", async () => {
    const mixes = await loadMixes(path.join(ROOT, "mixes"));
    const ctx = { workspaceRoot: "/ws", analyzer: new FakeAnalyzer(), storage: new FakeStorage(), log: () => {}, mixes };
    const out = listMixes.outputSchema.parse(await listMixes.handler({}, ctx));
    expect(out.mixes.find((m) => m.id === "hardcore-2-clean")?.levels["Kick Click"]).toBe(-14);
    expect(listMixes.risk).toBe("read");
  });

  it("is empty without mixes", async () => {
    const ctx = { workspaceRoot: "/ws", analyzer: new FakeAnalyzer(), storage: new FakeStorage(), log: () => {} };
    expect(await listMixes.handler({}, ctx)).toEqual({ mixes: [] });
  });
});

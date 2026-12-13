import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { FakeAnalyzer, FakeStorage } from "@reaper-copilot/testing";
import { afterEach, describe, expect, it } from "vitest";
import { listPatterns } from "./list-patterns.ts";
import { loadArrangements, loadPatterns } from "./patterns.ts";
import { loadPresets } from "./presets.ts";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../../reaper");
const note = { beat: 0, length: 0.5, semitones: 0, velocity: 100 };
const pattern = { id: "demo", description: "d", part: "kick", bars: 1, octave: 1, notes: [note] };
const arrangement = { id: "demo", description: "d", part: "kick", trackName: "Kick", presets: ["vital_kick"], roles: { drop: "demo" } };

let dirs: string[] = [];
afterEach(async () => {
  await Promise.all(dirs.map((d) => rm(d, { recursive: true, force: true })));
  dirs = [];
});

async function dirWith(files: Record<string, unknown>): Promise<string> {
  const dir = await mkdtemp(path.join(tmpdir(), "rca-patterns-"));
  dirs.push(dir);
  for (const [name, body] of Object.entries(files)) {
    await writeFile(path.join(dir, name), typeof body === "string" ? body : JSON.stringify(body));
  }
  return dir;
}

describe("loadPatterns", () => {
  it("loads kick-4x4 and kick-8ths", async () => {
    const patterns = await loadPatterns(path.join(ROOT, "patterns"));
    expect(patterns.map((p) => p.id)).toEqual(["kick-4x4", "kick-8ths"]);
    expect(patterns[0]?.notes).toHaveLength(4);
    expect(patterns[1]?.notes).toHaveLength(8);
  });

  it("fails on an invalid file, malformed JSON, an id that differs from the file name or a missing directory", async () => {
    await expect(loadPatterns(await dirWith({ "demo.json": { ...pattern, notes: [] } }))).rejects.toThrow(/demo\.json/);
    await expect(loadPatterns(await dirWith({ "demo.json": "{nope" }))).rejects.toThrow(/demo\.json/);
    await expect(loadPatterns(await dirWith({ "other.json": pattern }))).rejects.toMatchObject({
      cause: { message: expect.stringMatching(/does not match/) },
    });
    await expect(loadPatterns("/nonexistent/patterns")).rejects.toThrow(/cannot be read/);
  });
});

describe("loadArrangements", () => {
  it("loads hardcore-kick against the real patterns and presets", async () => {
    const patterns = await loadPatterns(path.join(ROOT, "patterns"));
    const presets = await loadPresets(path.join(ROOT, "presets"));
    const arrangements = await loadArrangements(path.join(ROOT, "arrangements"), patterns, presets);
    expect(arrangements).toHaveLength(1);
    expect(arrangements[0]).toMatchObject({ id: "hardcore-kick", trackName: "Kick", presets: ["vital_kick"] });
    expect(arrangements[0]?.roles.build).toBe("kick-8ths");
    expect(arrangements[0]?.roles.intro).toBeNull();
  });

  it("fails when it cites an unknown pattern or preset, or its first preset is not an instrument", async () => {
    const patterns = await loadPatterns(path.join(ROOT, "patterns"));
    const presets = await loadPresets(path.join(ROOT, "presets"));
    const check = async (body: unknown, message: RegExp) =>
      expect(loadArrangements(await dirWith({ "demo.json": body }), [{ ...pattern, id: "demo" } as never, ...patterns], presets)).rejects.toMatchObject({
        message: "invalid arrangement file demo.json",
        cause: { message: expect.stringMatching(message) },
      });
    await check({ ...arrangement, roles: { drop: "nope" } }, /unknown pattern "nope"/);
    await check({ ...arrangement, presets: ["nope"] }, /unknown preset "nope"/);
    await check({ ...arrangement, presets: ["eq_lowcut"] }, /not an instrument/);
    await expect(loadArrangements(await dirWith({ "demo.json": arrangement }), [pattern as never], presets)).resolves.toHaveLength(1);
  });

  it("accepts a bass pattern and arrangement, and rejects a bass arrangement citing a kick pattern", async () => {
    const presets = await loadPresets(path.join(ROOT, "presets"));
    const bassPattern = { ...pattern, id: "bass-demo", part: "bass" };
    const bassArrangement = { ...arrangement, id: "bass-demo", part: "bass", trackName: "Bass", presets: ["vital_bass"], roles: { drop: "bass-demo" } };
    const dir = await dirWith({ "bass-demo.json": bassPattern });
    await expect(loadPatterns(dir)).resolves.toHaveLength(1);
    await expect(loadArrangements(await dirWith({ "bass-demo.json": bassArrangement }), [bassPattern as never], presets)).resolves.toHaveLength(1);
    await expect(
      loadArrangements(await dirWith({ "bass-demo.json": { ...bassArrangement, roles: { drop: "demo" } } }), [pattern as never], presets),
    ).rejects.toMatchObject({ message: "invalid arrangement file bass-demo.json" });
  });
});

describe("list_patterns", () => {
  it("summarizes the loaded patterns and arrangements", async () => {
    const patterns = await loadPatterns(path.join(ROOT, "patterns"));
    const presets = await loadPresets(path.join(ROOT, "presets"));
    const arrangements = await loadArrangements(path.join(ROOT, "arrangements"), patterns, presets);
    const ctx = { workspaceRoot: "/ws", analyzer: new FakeAnalyzer(), storage: new FakeStorage(), log: () => {}, patterns, arrangements };
    const out = listPatterns.outputSchema.parse(await listPatterns.handler({}, ctx));
    expect(out.patterns).toEqual([
      expect.objectContaining({ id: "kick-4x4", part: "kick", bars: 1, octave: 1, notes: 4 }),
      expect.objectContaining({ id: "kick-8ths", notes: 8 }),
    ]);
    expect(out.arrangements[0]).toMatchObject({ id: "hardcore-kick", presets: ["vital_kick"] });
  });

  it("is empty without patterns", async () => {
    const ctx = { workspaceRoot: "/ws", analyzer: new FakeAnalyzer(), storage: new FakeStorage(), log: () => {} };
    expect(await listPatterns.handler({}, ctx)).toEqual({ patterns: [], arrangements: [] });
  });
});

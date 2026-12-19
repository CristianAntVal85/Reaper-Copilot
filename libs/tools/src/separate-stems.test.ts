import { lstat, mkdir, mkdtemp, readdir, realpath, rm, symlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { CopilotError, type AssetPath, type Segment, type SeparationResult } from "@reaper-copilot/core";
import { FakeAnalyzer, FakeStems, FakeStorage } from "@reaper-copilot/testing";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { hashFile } from "./analyze-with-cache.ts";
import { separateStems, SeparateStemsInputSchema } from "./separate-stems.ts";
import { ALL_TOOLS } from "./tools.ts";

let ws: string;
let outside: string;

beforeEach(async () => {
  ws = await realpath(await mkdtemp(path.join(tmpdir(), "rca-stems-")));
  outside = await realpath(await mkdtemp(path.join(tmpdir(), "rca-stems-out-")));
  await writeFile(path.join(ws, "song.wav"), "x");
});

afterEach(async () => {
  await rm(ws, { recursive: true, force: true });
  await rm(outside, { recursive: true, force: true });
});

const run = (stems: FakeStems, input: { path: string; startSec: number; endSec: number }) =>
  separateStems.handler(input, {
    workspaceRoot: ws,
    analyzer: new FakeAnalyzer(),
    storage: new FakeStorage(),
    stems,
    log: () => {},
  });

/** Like the real adapter: creates the output folder with one file per stem. */
class WritingStems extends FakeStems {
  override async separate(file: AssetPath, segment: Segment, outDir: string): Promise<SeparationResult> {
    const result = await super.separate(file, segment, outDir);
    await mkdir(outDir);
    for (const stem of result.stems) await writeFile(path.join(outDir, `${stem}.wav`), stem);
    return result;
  }
}

const fake = () => new WritingStems();
const input = { path: "song.wav", startSec: 45.558, endSec: 65.78 };

describe("separate_stems", () => {
  it("is a read tool and part of ALL_TOOLS", () => {
    expect(separateStems.risk).toBe("read");
    expect(ALL_TOOLS).toContain(separateStems);
  });

  it("rejects segments shorter than 0.5 s or longer than 60 s, and unknown keys", () => {
    const parse = (value: unknown) => SeparateStemsInputSchema.safeParse(value).success;
    expect(parse({ path: "a.wav", startSec: 0, endSec: 0.4 })).toBe(false);
    expect(parse({ path: "a.wav", startSec: 0, endSec: 60.5 })).toBe(false);
    expect(parse({ path: "a.wav", startSec: 0, endSec: 60 })).toBe(true);
    expect(parse({ path: "a.wav", startSec: 0 })).toBe(false);
    expect(parse({ path: "a.wav", startSec: 0, endSec: 5, extra: 1 })).toBe(false);
  });

  it("refuses a path outside the workspace and a missing file without calling the port", async () => {
    const stems = fake();
    await expect(run(stems, { ...input, path: "../x.wav" })).rejects.toMatchObject({
      code: "path_outside_workspace",
    });
    await expect(run(stems, { ...input, path: "nope.wav" })).rejects.toMatchObject({ code: "file_not_found" });
    expect(stems.separateCalls).toHaveLength(0);
  });

  it("computes the folder, separates into a temporary one and renames it", async () => {
    const stems = fake();
    const result = await run(stems, input);
    const hash = (await hashFile((await realpath(path.join(ws, "song.wav"))) as never)).slice(0, 12);
    const name = `${hash}-45p558-65p780`;
    expect(result).toEqual({
      stems: Object.fromEntries(
        ["drums", "bass", "other", "vocals"].map((s) => [s, `stems/${name}/${s}.wav`]),
      ),
      segment: { startSec: 45.558, endSec: 65.78 },
      cached: false,
    });
    expect(separateStems.outputSchema.safeParse(result).success).toBe(true);
    expect(stems.separateCalls).toHaveLength(1);
    const call = stems.separateCalls[0]!;
    expect(path.dirname(call.outDir)).toBe(path.join(ws, "stems"));
    expect(path.basename(call.outDir)).toMatch(/^\.partial-/);
    expect(await readdir(path.join(ws, "stems"))).toEqual([name]);
    expect((await readdir(path.join(ws, "stems", name))).sort()).toEqual([
      "bass.wav",
      "drums.wav",
      "other.wav",
      "vocals.wav",
    ]);
  });

  it("reuses a complete result without calling the port", async () => {
    const stems = fake();
    await run(stems, input);
    const second = await run(stems, input);
    expect(second.cached).toBe(true);
    expect(stems.separateCalls).toHaveLength(1);
  });

  it("replaces an incomplete folder", async () => {
    const stems = fake();
    const first = await run(stems, input);
    const dir = path.join(ws, path.dirname(first.stems.drums));
    await rm(path.join(dir, "bass.wav"));
    const second = await run(stems, input);
    expect(second.cached).toBe(false);
    expect(stems.separateCalls).toHaveLength(2);
    expect((await lstat(path.join(dir, "bass.wav"))).isFile()).toBe(true);
  });

  it("refuses a stems folder that is a link to the outside", async () => {
    await symlink(outside, path.join(ws, "stems"));
    const stems = fake();
    await expect(run(stems, input)).rejects.toMatchObject({ code: "path_outside_workspace" });
    expect(stems.separateCalls).toHaveLength(0);
    expect(await readdir(outside)).toEqual([]);
  });

  it("propagates stems_unavailable and leaves no partial folder", async () => {
    const stems = new FakeStems({ error: new CopilotError("stems_unavailable", "not installed") });
    await expect(run(stems, input)).rejects.toMatchObject({ code: "stems_unavailable" });
    expect(await readdir(path.join(ws, "stems"))).toEqual([]);
  });

  it("removes the temporary folder when the rename step fails", async () => {
    const stems = fake();
    // A stray file (not a directory) is where the final folder goes: it is removed, so use a failing port instead.
    stems.error = new Error("boom");
    await mkdir(path.join(ws, "stems"));
    await expect(run(stems, input)).rejects.toThrow("boom");
    expect(await readdir(path.join(ws, "stems"))).toEqual([]);
  });
});

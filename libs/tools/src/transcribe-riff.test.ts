import { mkdtemp, realpath, rm, symlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { CopilotError, PatternBodySchema } from "@reaper-copilot/core";
import { FakeAnalyzer, FakeStems, FakeStorage } from "@reaper-copilot/testing";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { transcribeRiff, TranscribeRiffInputSchema, TranscribeRiffOutputSchema } from "./transcribe-riff.ts";
import { ALL_TOOLS } from "./tools.ts";

let ws: string;
let outside: string;

beforeEach(async () => {
  ws = await realpath(await mkdtemp(path.join(tmpdir(), "rca-riff-")));
  outside = await realpath(await mkdtemp(path.join(tmpdir(), "rca-riff-out-")));
  await writeFile(path.join(ws, "other.wav"), "x");
  await writeFile(path.join(outside, "secret.wav"), "x");
});

afterEach(async () => {
  await rm(ws, { recursive: true, force: true });
  await rm(outside, { recursive: true, force: true });
});

type Input = Parameters<typeof transcribeRiff.handler>[0];
const base = { path: "other.wav", startSec: 0, endSec: 8, bpm: 120 };

function setup(stems = new FakeStems(), analyzer = new FakeAnalyzer()) {
  const run = (input: Record<string, unknown>) =>
    transcribeRiff.handler(TranscribeRiffInputSchema.parse({ ...base, ...input }) as Input, {
      workspaceRoot: ws,
      analyzer,
      storage: new FakeStorage(),
      stems,
      log: () => {},
    });
  return { run, stems, analyzer };
}

describe("transcribe_riff", () => {
  it("is a read tool and part of ALL_TOOLS", () => {
    expect(transcribeRiff.risk).toBe("read");
    expect(ALL_TOOLS).toContain(transcribeRiff);
  });

  it("uses the given root without running the analyzer", async () => {
    const { run, stems, analyzer } = setup();
    const out = await run({ root: "C" });
    expect(analyzer.calls).toHaveLength(0);
    expect(stems.transcribeCalls[0]?.segment).toEqual({ startSec: 0, endSec: 8 });
    expect(out.root).toBe("C");
    expect(out.rootSource).toBe("given");
    expect(out.section.octave).toBe(4);
    expect(out.section.notes.map((n) => n.semitones)).toEqual([9, 12, 11, 9]);
    expect(out.section.notes.map((n) => n.beat)).toEqual([0, 1, 2, 3]);
    expect(out.transcribed).toBe(4);
  });

  it("detects the root on the same path and segment when it is not given", async () => {
    const { run, analyzer } = setup();
    const out = await run({ startSec: 1, endSec: 9 });
    expect(analyzer.calls).toHaveLength(1);
    expect(analyzer.calls[0]?.options).toMatchObject({ startSec: 1, endSec: 9 });
    expect(out.root).toBe("A");
    expect(out.rootSource).toBe("detected");
    expect(out.section.notes.map((n) => n.semitones)).toEqual([0, 3, 2, 0]);
  });

  it("returns a section that fill_structure accepts and a valid output", async () => {
    const out = await setup().run({});
    expect(PatternBodySchema.safeParse(out.section).success).toBe(true);
    expect(TranscribeRiffOutputSchema.safeParse(out).success).toBe(true);
  });

  it("applies offsetBeats and bars", async () => {
    const out = await setup().run({ bars: 1, offsetBeats: 1, root: "A" });
    expect(out.section.bars).toBe(1);
    // The note at beat 0 falls before the first downbeat.
    expect(out.dropped.outsideBars).toBeGreaterThanOrEqual(1);
  });

  it("fails with out_of_range when no note is transcribed in the bars", async () => {
    const stems = new FakeStems({ transcription: { schemaVersion: 1, segment: { startSec: 0, endSec: 8 }, notes: [] } });
    await expect(setup(stems).run({ root: "A" })).rejects.toMatchObject({ code: "out_of_range" });
  });

  it("validates the input", () => {
    const ok = (value: Record<string, unknown>) => TranscribeRiffInputSchema.safeParse({ ...base, ...value }).success;
    expect(ok({})).toBe(true);
    expect(TranscribeRiffInputSchema.parse(base)).toMatchObject({ bars: 4, offsetBeats: 0 });
    expect(ok({ bars: 0 })).toBe(false);
    expect(ok({ bars: 17 })).toBe(false);
    expect(ok({ bars: 1.5 })).toBe(false);
    expect(ok({ endSec: 60.5 })).toBe(false);
    expect(ok({ endSec: 60 })).toBe(true);
    expect(ok({ endSec: 0.4 })).toBe(false);
    expect(ok({ bpm: 59 })).toBe(false);
    expect(ok({ bpm: 321 })).toBe(false);
    expect(ok({ offsetBeats: 5 })).toBe(false);
    expect(ok({ root: "H" })).toBe(false);
    expect(ok({ extra: 1 })).toBe(false);
  });

  it("rejects paths outside the workspace before transcribing", async () => {
    const { run, stems } = setup();
    await expect(run({ path: "../secret.wav", root: "A" })).rejects.toBeInstanceOf(CopilotError);
    await symlink(path.join(outside, "secret.wav"), path.join(ws, "link.wav"));
    await expect(run({ path: "link.wav", root: "A" })).rejects.toBeInstanceOf(CopilotError);
    expect(stems.transcribeCalls).toHaveLength(0);
  });

  it("propagates stems_unavailable", async () => {
    const stems = new FakeStems({ error: new CopilotError("stems_unavailable", "not installed") });
    await expect(setup(stems).run({ root: "A" })).rejects.toMatchObject({ code: "stems_unavailable" });
  });
});

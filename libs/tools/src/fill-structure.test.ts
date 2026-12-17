import path from "node:path";
import { fileURLToPath } from "node:url";
import { CopilotError } from "@reaper-copilot/core";
import { FakeAnalyzer, FakeDaw, FakeStorage } from "@reaper-copilot/testing";
import { describe, expect, it } from "vitest";
import { createSongStructure } from "./create-song-structure.ts";
import { presetChain } from "./apply-fx-chain.ts";
import { fillStructure } from "./fill-structure.ts";
import { loadArrangements, loadPatterns } from "./patterns.ts";
import { loadPresets } from "./presets.ts";
import { loadStructures } from "./structures.ts";
import type { ToolContext } from "./tool-definition.ts";
import { undoLast } from "./undo-last.ts";

const REAPER = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../../reaper");

async function setup(): Promise<{ daw: FakeDaw; ctx: ToolContext }> {
  const daw = new FakeDaw();
  await daw.setTempo(190);
  const presets = await loadPresets(path.join(REAPER, "presets"));
  const patterns = await loadPatterns(path.join(REAPER, "patterns"));
  const ctx: ToolContext = {
    workspaceRoot: "/tmp",
    analyzer: new FakeAnalyzer(),
    storage: new FakeStorage(),
    log: () => {},
    daw,
    presets,
    patterns,
    structures: await loadStructures(path.join(REAPER, "structures")),
    arrangements: await loadArrangements(path.join(REAPER, "arrangements"), patterns, presets),
  };
  return { daw, ctx };
}

const run = (input: Record<string, unknown>, ctx: ToolContext) =>
  fillStructure.handler(fillStructure.inputSchema.parse(input), ctx).then((out) => fillStructure.outputSchema.parse(out));

async function laidOut() {
  const s = await setup();
  await createSongStructure.handler({ structure: "hardcore-1" }, s.ctx);
  return s;
}

const bassPattern = { id: "bass-demo", description: "d", part: "bass", bars: 1, octave: 2, notes: [{ beat: 0.5, length: 0.5, semitones: 0, velocity: 100 }] };
const bassArrangement = {
  id: "bass-demo",
  description: "d",
  part: "bass",
  trackName: "Bass",
  presets: ["vital_bass"],
  roles: { groove: "bass-demo", drop: "bass-demo" },
};

async function withBass() {
  const s = await laidOut();
  const ctx: ToolContext = {
    ...s.ctx,
    patterns: [...(s.ctx.patterns ?? []), bassPattern as never],
    arrangements: [...(s.ctx.arrangements ?? []), bassArrangement as never],
  };
  return { daw: s.daw, ctx };
}

describe("fill_structure", () => {
  it("fills newstyle-1 with newstyle-kick in G at 170 BPM: 4 drop clips aligned, vocals silent", async () => {
    const { daw, ctx } = await setup();
    await daw.setTempo(170);
    await createSongStructure.handler({ structure: "newstyle-1" }, ctx);
    const out = await run({ structure: "newstyle-1", arrangement: "newstyle-kick", root: "G" }, ctx);
    expect(out.presets).toEqual(["vital_kick_newstyle"]);
    const state = await daw.getProjectState();
    expect(state.tracks.find((t) => t.id === out.track.id)?.items).toHaveLength(4);
    const sounding = out.sections.filter((s) => s.source !== "silent");
    expect(sounding.map((s) => s.name)).toEqual(["Drop 1", "Drop 2", "Drop 3", "Drop 4"]);
    for (const section of sounding) {
      const region = state.regions.find((r) => r.name === section.name);
      expect(section.startSec).toBeCloseTo(region?.startSec ?? -1, 6);
      expect(section.endSec).toBeCloseTo(region?.endSec ?? -1, 6);
    }
    expect(out.sections.filter((s) => s.name.startsWith("Vocal")).every((s) => s.source === "silent")).toBe(true);
  });

  it("fills newstyle-1 with newstyle-bass in G: 4 drop items aligned, first note of Drop 1 is 31 at beat 0.5", async () => {
    const { daw, ctx } = await setup();
    await daw.setTempo(170);
    await createSongStructure.handler({ structure: "newstyle-1" }, ctx);
    const out = await run({ structure: "newstyle-1", arrangement: "newstyle-bass", root: "G" }, ctx);
    expect(out.presets).toEqual(["vital_bass_newstyle"]);
    const state = await daw.getProjectState();
    expect(state.tracks.find((t) => t.id === out.track.id)?.items).toHaveLength(4);
    const sounding = out.sections.filter((s) => s.source !== "silent");
    expect(sounding.map((s) => s.name)).toEqual(["Drop 1", "Drop 2", "Drop 3", "Drop 4"]);
    for (const section of sounding) {
      const region = state.regions.find((r) => r.name === section.name);
      expect(section.startSec).toBeCloseTo(region?.startSec ?? -1, 3);
      expect(section.endSec).toBeCloseTo(region?.endSec ?? -1, 3);
    }
    const call = daw.calls.find((c) => c.method === "createMidiClips" && (c.args[0] as { name: string }).name === "Bass")?.args[0] as {
      clips: { notes: { pitch: number; beat: number }[] }[];
    };
    expect(call.clips[0]?.notes[0]).toMatchObject({ pitch: 31, beat: 0.5 });
  });

  it.each([
    ["hardstyle", 155, "D#", ["Drop 1", "Drop 2"]],
    ["rawstyle", 165, "F", ["Kick section", "Drop 1", "Drop 2", "Drop 3"]],
    ["uptempo", 175, "F", ["Drop 1", "Anti-climax", "Drop 2"]],
  ])("fills %s-1 with %s-kick: items aligned with regions", async (style, bpm, root, names) => {
    const { daw, ctx } = await setup();
    await daw.setTempo(bpm);
    await createSongStructure.handler({ structure: `${style}-1` }, ctx);
    const out = await run({ structure: `${style}-1`, arrangement: `${style}-kick`, root }, ctx);
    expect(out.presets).toEqual([`vital_kick_${style}`]);
    const state = await daw.getProjectState();
    expect(state.tracks.find((t) => t.id === out.track.id)?.items).toHaveLength(names.length);
    const sounding = out.sections.filter((s) => s.source !== "silent");
    expect(sounding.map((s) => s.name)).toEqual(names);
    for (const section of sounding) {
      const region = state.regions.find((r) => r.name === section.name);
      expect(section.startSec).toBeCloseTo(region?.startSec ?? -1, 6);
      expect(section.endSec).toBeCloseTo(region?.endSec ?? -1, 6);
    }
  });

  it("creates the bass track when a Kick track already exists", async () => {
    const { daw, ctx } = await withBass();
    await run({ structure: "hardcore-1", arrangement: "hardcore-kick" }, ctx);
    const out = await run({ structure: "hardcore-1", arrangement: "bass-demo", root: "F" }, ctx);
    expect(out.track.name).toBe("Bass");
    expect((await daw.getProjectState()).tracks.map((t) => t.name)).toEqual(["Kick", "Bass"]);
  });

  it("fails with track_exists, ignoring case and spaces, without creating anything", async () => {
    const { daw, ctx } = await withBass();
    await daw.createMidiClips({ name: " bass ", clips: [{ startQn: 0, beats: 4, notes: [{ beat: 0, length: 1, pitch: 40 }] }] });
    await expect(run({ structure: "hardcore-1", arrangement: "bass-demo" }, ctx)).rejects.toMatchObject({
      code: "track_exists",
      message: expect.stringContaining("bass"),
    });
    expect(daw.calls.filter((c) => c.method === "createMidiClips")).toHaveLength(1);
    expect((await daw.getProjectState()).tracks).toHaveLength(1);
  });

  it.each([
    ["hardstyle", 155, "D#", "vital_lead_hardstyle", ["Breakdown 1", "Drop 1", "Breakdown 2", "Drop 2"]],
    ["rawstyle", 165, "F", "vital_screech_rawstyle", ["Drop 1", "Breakdown", "Drop 2", "Break", "Drop 3"]],
    ["uptempo", 175, "F", "vital_hard_lead", ["Drop 1", "Break", "Drop 2"]],
  ])("fills %s-1 with %s-lead: one Lead item per lead section, aligned with regions", async (style, bpm, root, preset, names) => {
    const { daw, ctx } = await setup();
    await daw.setTempo(bpm);
    await createSongStructure.handler({ structure: `${style}-1` }, ctx);
    const out = await run({ structure: `${style}-1`, arrangement: `${style}-lead`, root }, ctx);
    expect(out.presets).toEqual([preset]);
    const state = await daw.getProjectState();
    const track = state.tracks.find((t) => t.id === out.track.id);
    expect(track?.name).toBe("Lead");
    expect(track?.items).toHaveLength(names.length);
    const sounding = out.sections.filter((s) => s.source !== "silent");
    expect(sounding.map((s) => s.name)).toEqual(names);
    for (const section of sounding) {
      const region = state.regions.find((r) => r.name === section.name);
      expect(section.startSec).toBeCloseTo(region?.startSec ?? -1, 3);
      expect(section.endSec).toBeCloseTo(region?.endSec ?? -1, 3);
    }
  });

  it("fills hardcore-1 with the real hardcore-bass in the same sections as the kick, first note 41 in F", async () => {
    const { daw, ctx } = await laidOut();
    const kick = await run({ structure: "hardcore-1", arrangement: "hardcore-kick", root: "F" }, ctx);
    const bass = await run({ structure: "hardcore-1", arrangement: "hardcore-bass", root: "F" }, ctx);
    const sounding = (o: typeof kick) => o.sections.filter((s) => s.source !== "silent").map((s) => [s.name, s.startSec, s.endSec]);
    expect(sounding(bass)).toHaveLength(5);
    expect(sounding(bass)).toEqual(sounding(kick));
    expect(bass.presets).toEqual(["vital_hardcore_bass"]);
    const calls = daw.calls.filter((c) => c.method === "createMidiClips");
    const clips = (calls[1]?.args[0] as { name: string; clips: { notes: { pitch: number }[] }[] });
    expect(clips.name).toBe("Bass");
    expect(clips.clips).toHaveLength(5);
    expect(clips.clips[0]?.notes[0]?.pitch).toBe(41);
  });

  it.each([
    ["uptempo-2", 160, ["Drop 1", "Drop 2", "Outro"]],
    ["uptempo-1", 175, ["Drop 1", "Anti-climax", "Drop 2", "Outro"]],
  ])("fills %s with the four uptempo kick layers: %j items aligned with the regions", async (structure, bpm, names) => {
    const { daw, ctx } = await setup();
    await daw.setTempo(bpm);
    await createSongStructure.handler({ structure }, ctx);
    for (const layer of ["click", "punch", "sub", "tail"]) {
      const out = await run({ structure, arrangement: `uptempo-kick-${layer}`, root: "F" }, ctx);
      const state = await daw.getProjectState();
      expect(state.tracks.find((t) => t.id === out.track.id)?.items).toHaveLength(names.length);
      const sounding = out.sections.filter((s) => s.source !== "silent");
      expect(sounding.map((s) => s.name)).toEqual(names);
      for (const section of sounding) {
        const region = state.regions.find((r) => r.name === section.name);
        expect(Math.abs((section.startSec ?? -9) - (region?.startSec ?? -1))).toBeLessThan(0.001);
        expect(Math.abs((section.endSec ?? -9) - (region?.endSec ?? -1))).toBeLessThan(0.001);
      }
    }
  });

  it("fills hardcore-1 with the kick: 5 clips aligned with the regions, first note 29 in F", async () => {
    const { daw, ctx } = await laidOut();
    const out = await run({ structure: "hardcore-1", arrangement: "hardcore-kick", root: "F" }, ctx);
    expect(out.undoSteps).toBe(2);
    expect(out.presets).toEqual(["vital_kick"]);
    const state = await daw.getProjectState();
    const track = state.tracks.find((t) => t.id === out.track.id);
    expect(track?.name).toBe("Kick");
    expect(track?.items).toHaveLength(5);
    const sounding = out.sections.filter((s) => s.source !== "silent");
    expect(sounding).toHaveLength(5);
    for (const section of sounding) {
      const region = state.regions.find((r) => r.name === section.name);
      expect(section.startSec).toBeCloseTo(region?.startSec ?? -1, 6);
      expect(section.endSec).toBeCloseTo(region?.endSec ?? -1, 6);
    }
    const first = daw.calls.find((c) => c.method === "createMidiClips")?.args[0] as { clips: { notes: { pitch: number }[] }[] };
    expect(first.clips[0]?.notes[0]?.pitch).toBe(29);
    expect(first.clips).toHaveLength(5);
    expect(out.sections.find((s) => s.name === "Drop 1")?.pattern).toBe("kick-4x4");
    expect(out.sections.find((s) => s.role === "build")?.pattern).toBe("kick-8ths");
  });

  it("fills hardcore-2 with the hat in the three drops and the snare in the build-up", async () => {
    const { daw, ctx } = await setup();
    await createSongStructure.handler({ structure: "hardcore-2" }, ctx);
    const hat = await run({ structure: "hardcore-2", arrangement: "hardcore-hat", root: "G#" }, ctx);
    expect(hat.sections.filter((s) => s.source !== "silent").map((s) => s.name)).toEqual(["Drop 1", "Drop 2", "Drop 3"]);
    // hat-offbeat-fill: 9 hits every 2 bars (Drop 1 and 2 are 16 bars, Drop 3 is 20).
    expect(hat.sections.filter((s) => s.source !== "silent").map((s) => s.notes)).toEqual([72, 72, 90]);
    const snare = await run({ structure: "hardcore-2", arrangement: "hardcore-snare", root: "G#" }, ctx);
    expect(snare.sections.filter((s) => s.source !== "silent").map((s) => s.name)).toEqual(["Build-up"]);
    const clips = daw.calls.filter((c) => c.method === "createMidiClips").map((c) => (c.args[0] as { clips: unknown[] }).clips.length);
    expect(clips).toEqual([3, 1]);
  });

  it("fills hardcore-2 with the lead in G#: 6 clips in region order, Drop 3 repeats and trims at beat 80", async () => {
    const { daw, ctx } = await setup();
    await createSongStructure.handler({ structure: "hardcore-2" }, ctx);
    const out = await run({ structure: "hardcore-2", arrangement: "hardcore-lead", root: "G#" }, ctx);
    const names = ["Break", "Drop 1", "Breakdown 1", "Drop 2", "Breakdown 2", "Drop 3"];
    expect(out.sections.filter((s) => s.source !== "silent").map((s) => s.name)).toEqual(names);
    expect(out.presets).toEqual(["vital_hard_lead"]);
    const call = daw.calls.find((c) => c.method === "createMidiClips")?.args[0] as {
      name: string;
      clips: { notes: { pitch: number; beat: number; length: number }[] }[];
    };
    expect(call.name).toBe("Lead");
    expect(call.clips).toHaveLength(6);
    expect(call.clips[1]?.notes[0]?.pitch).toBe(68);
    const drop3 = call.clips[5]?.notes ?? [];
    // 20 bars = 80 beats: 8 bars twice, then 4 bars of the third turn; nothing may end after beat 80.
    expect(drop3.at(-1)).toBeDefined();
    expect(Math.max(...drop3.map((n) => n.beat + n.length))).toBeLessThanOrEqual(80);
    expect(drop3.some((n) => n.beat >= 64)).toBe(true);
  });

  it("fills hardcore-1 with the lead: 3 clips (2 drops and the breakdown)", async () => {
    const { daw, ctx } = await laidOut();
    const out = await run({ structure: "hardcore-1", arrangement: "hardcore-lead", root: "G#" }, ctx);
    expect(out.sections.filter((s) => s.source !== "silent")).toHaveLength(3);
    const call = daw.calls.find((c) => c.method === "createMidiClips")?.args[0] as { clips: unknown[] };
    expect(call.clips).toHaveLength(3);
  });

  it("fills hardcore-2 with the pad in G#: 5 clips in region order, the 7-bar Outro trims at beat 28", async () => {
    const { daw, ctx } = await setup();
    await createSongStructure.handler({ structure: "hardcore-2" }, ctx);
    const out = await run({ structure: "hardcore-2", arrangement: "hardcore-pad", root: "G#" }, ctx);
    expect(out.sections.filter((s) => s.source !== "silent").map((s) => s.name)).toEqual(["Intro", "Break", "Breakdown 1", "Breakdown 2", "Outro"]);
    expect(out.presets).toEqual(["vital_pad"]);
    const call = daw.calls.find((c) => c.method === "createMidiClips")?.args[0] as {
      name: string;
      clips: { notes: { pitch: number; beat: number; length: number }[] }[];
    };
    expect(call.name).toBe("Pad");
    expect(call.clips).toHaveLength(5);
    expect(call.clips[0]?.notes.slice(0, 3).map((n) => n.pitch)).toEqual([56, 59, 63]);
    const outro = call.clips[4]?.notes ?? [];
    expect(Math.max(...outro.map((n) => n.beat + n.length))).toBeLessThanOrEqual(28);
  });

  it("fills hardcore-1 with the pad: 4 clips (2 intros, breakdown and outro)", async () => {
    const { daw, ctx } = await laidOut();
    const out = await run({ structure: "hardcore-1", arrangement: "hardcore-pad", root: "G#" }, ctx);
    expect(out.sections.filter((s) => s.source !== "silent")).toHaveLength(4);
    const call = daw.calls.find((c) => c.method === "createMidiClips")?.args[0] as { clips: unknown[] };
    expect(call.clips).toHaveLength(4);
  });

  it("fills hardcore-2 and hardcore-1 with the riser: one clip in the build-up with a 64-beat note", async () => {
    for (const structure of ["hardcore-2", "hardcore-1"]) {
      const { daw, ctx } = await setup();
      await createSongStructure.handler({ structure }, ctx);
      const out = await run({ structure, arrangement: "hardcore-riser", root: "G#" }, ctx);
      expect(out.sections.filter((s) => s.source !== "silent").map((s) => s.name)).toEqual(["Build-up"]);
      const call = daw.calls.find((c) => c.method === "createMidiClips")?.args[0] as { clips: { notes: { pitch: number; length: number }[] }[] };
      expect(call.clips).toHaveLength(1);
      expect(call.clips[0]?.notes).toHaveLength(1);
      expect(call.clips[0]?.notes[0]).toMatchObject({ pitch: 56, length: 64 });
    }
  });

  it("undoing undoSteps times leaves only the regions", async () => {
    const { daw, ctx } = await laidOut();
    const out = await run({ structure: "hardcore-1", arrangement: "hardcore-kick" }, ctx);
    expect(out.root).toBe("A");
    for (let i = 0; i < out.undoSteps; i += 1) await undoLast.handler({}, ctx);
    const state = await daw.getProjectState();
    expect(state.tracks).toEqual([]);
    expect(state.regions).toHaveLength(10);
  });

  it("overrides a section with another pattern, silence or its own notes", async () => {
    const { ctx } = await laidOut();
    const out = await run(
      {
        structure: "hardcore-1",
        arrangement: "hardcore-kick",
        sections: {
          "Drop 2": { pattern: "kick-8ths" },
          "Drop 1": { pattern: null },
          Outro: { bars: 1, octave: 1, notes: [{ beat: 0, length: 1, semitones: 0 }] },
        },
      },
      ctx,
    );
    const by = (name: string) => out.sections.find((s) => s.name === name);
    expect(by("Drop 2")).toMatchObject({ source: "pattern", pattern: "kick-8ths" });
    expect(by("Drop 1")).toMatchObject({ source: "silent", notes: 0 });
    expect(by("Drop 1")?.itemId).toBeUndefined();
    expect(by("Outro")).toMatchObject({ source: "inline", notes: expect.any(Number) });
    expect(by("Outro")?.pattern).toBeUndefined();
  });

  it("rejects a section that is not in the structure, unknown ids and an empty result", async () => {
    const { daw, ctx } = await laidOut();
    const base = { structure: "hardcore-1", arrangement: "hardcore-kick" };
    await expect(run({ ...base, sections: { Nope: { pattern: null } } }, ctx)).rejects.toMatchObject({ code: "out_of_range" });
    await expect(run({ ...base, sections: { "Drop 1": { pattern: "nope" } } }, ctx)).rejects.toMatchObject({ code: "out_of_range" });
    await expect(run({ ...base, arrangement: "nope" }, ctx)).rejects.toMatchObject({ code: "out_of_range" });
    await expect(run({ ...base, structure: "nope" }, ctx)).rejects.toMatchObject({ code: "out_of_range" });
    const names = (await daw.getProjectState()).regions.map((r) => r.name);
    await expect(run({ ...base, sections: Object.fromEntries(names.map((n) => [n, { pattern: null }])) }, ctx)).rejects.toMatchObject({
      code: "out_of_range",
    });
    expect((await daw.getProjectState()).tracks).toEqual([]);
  });

  it("fails with structure_mismatch and no changes without regions or with a moved tempo", async () => {
    const empty = await setup();
    await expect(run({ structure: "hardcore-1", arrangement: "hardcore-kick" }, empty.ctx)).rejects.toMatchObject({
      code: "structure_mismatch",
    });
    expect((await empty.daw.getProjectState()).tracks).toEqual([]);

    const moved = await laidOut();
    await moved.daw.setTempo(150);
    await expect(run({ structure: "hardcore-1", arrangement: "hardcore-kick" }, moved.ctx)).rejects.toMatchObject({
      code: "structure_mismatch",
    });
    expect((await moved.daw.getProjectState()).tracks).toEqual([]);
  });

  it("names the track with trackName and checks track_exists against that name", async () => {
    const { daw, ctx } = await laidOut();
    await run({ structure: "hardcore-1", arrangement: "hardcore-bass" }, ctx);
    const b = await run({ structure: "hardcore-1", arrangement: "hardcore-bass", trackName: "Bass B" }, ctx);
    expect(b.track.name).toBe("Bass B");
    await expect(run({ structure: "hardcore-1", arrangement: "hardcore-bass", trackName: " bass b " }, ctx)).rejects.toMatchObject({ code: "track_exists" });
    expect((await daw.getProjectState()).tracks.map((t) => t.name)).toEqual(["Bass", "Bass B"]);
  });

  it("applies knobs per preset and reports them", async () => {
    const { daw, ctx } = await laidOut();
    const knobs = { vital_hardcore_bass: { cutoff: 0, decay: 0.3 } };
    const out = await run({ structure: "hardcore-1", arrangement: "hardcore-bass", knobs }, ctx);
    expect(out.knobs).toEqual(knobs);
    const chain = daw.calls.find((c) => c.method === "applyFxChain")?.args[1] as { params: { name: string; value: number }[] }[];
    const preset = (ctx.presets ?? []).find((p) => p.id === "vital_hardcore_bass");
    expect(chain).toEqual(presetChain(preset as never, knobs.vital_hardcore_bass));
    expect(chain).not.toEqual(presetChain(preset as never, {}));
  });

  it("rejects a foreign preset, an unknown knob and an out-of-range knob without changing anything", async () => {
    const { daw, ctx } = await laidOut();
    const bad = [
      { eq_lowcut: { cutoff: 1 } },
      { vital_hardcore_bass: { nope: 1 } },
      { vital_hardcore_bass: { cutoff: 999 } },
    ];
    for (const knobs of bad) {
      await expect(run({ structure: "hardcore-1", arrangement: "hardcore-bass", knobs }, ctx)).rejects.toMatchObject({ code: "out_of_range" });
    }
    await expect(run({ structure: "hardcore-1", arrangement: "hardcore-bass", knobs: { eq_lowcut: {} } }, ctx)).rejects.toMatchObject({
      message: expect.stringContaining('the arrangement has no preset "eq_lowcut"'),
    });
    expect((await daw.getProjectState()).tracks).toEqual([]);
    expect(daw.calls.filter((c) => c.method === "createMidiClips")).toHaveLength(0);
  });

  it("without options keeps today's behaviour", async () => {
    const { ctx } = await laidOut();
    const out = await run({ structure: "hardcore-1", arrangement: "hardcore-bass" }, ctx);
    expect(out.track.name).toBe("Bass");
    expect(out.knobs).toEqual({});
    expect(out.undoSteps).toBe(2);
  });

  describe("variantOf", () => {
    const bass = { structure: "hardcore-1", arrangement: "hardcore-bass" };
    async function withOriginal(volumeDb: number) {
      const s = await laidOut();
      await run(bass, s.ctx);
      await s.daw.setTrackVolumes([{ trackId: (await s.daw.getProjectState()).tracks[0]?.id ?? "", volumeDb }]);
      return s;
    }
    const names = async (daw: FakeDaw) => (await daw.getProjectState()).tracks.map((t) => t.name);

    it("copies the fader of the original and counts the step", async () => {
      const { daw, ctx } = await withOriginal(-13);
      const out = await run({ ...bass, trackName: "Bass B", variantOf: " bass " }, ctx);
      expect(out.variantOf).toEqual({ name: "Bass", volumeDb: -13 });
      expect(out.undoSteps).toBe(1 + out.presets.length + 1);
      const tracks = (await daw.getProjectState()).tracks;
      expect(tracks.find((t) => t.name === "Bass B")?.volumeDb).toBe(-13);
      for (let i = 0; i < out.undoSteps; i += 1) await undoLast.handler({}, ctx);
      expect(await names(daw)).toEqual(["Bass"]);
      expect(tracks.find((t) => t.name === "Bass")?.volumeDb).toBe(-13);
    });

    it("adds no step when the original is at 0 dB", async () => {
      const { ctx } = await withOriginal(0);
      const out = await run({ ...bass, trackName: "Bass B", variantOf: "Bass" }, ctx);
      expect(out.variantOf).toEqual({ name: "Bass", volumeDb: 0 });
      expect(out.undoSteps).toBe(1 + out.presets.length);
    });

    it("clamps a fader at -inf to -60", async () => {
      const { daw, ctx } = await withOriginal(0);
      const real = daw.getProjectState.bind(daw);
      daw.getProjectState = async () => {
        const state = await real();
        return { ...state, tracks: state.tracks.map((t) => (t.name === "Bass" ? { ...t, volumeDb: -150 } : t)) };
      };
      const out = await run({ ...bass, trackName: "Bass B", variantOf: "Bass" }, ctx);
      expect(out.variantOf?.volumeDb).toBe(-60);
      expect((await daw.getProjectState()).tracks.find((t) => t.name === "Bass B")?.volumeDb).toBe(-60);
    });

    it("fails with out_of_range for an unknown track and creates nothing", async () => {
      const { daw, ctx } = await laidOut();
      await expect(run({ ...bass, trackName: "Bass B", variantOf: "Nada" }, ctx)).rejects.toMatchObject({ code: "out_of_range" });
      expect((await daw.getProjectState()).tracks).toEqual([]);
      expect(daw.calls.filter((c) => c.method === "createMidiClips")).toHaveLength(0);
    });

    it("undoes everything when the fader fails", async () => {
      const { daw, ctx } = await withOriginal(-13);
      daw.failures.setTrackVolumes = new CopilotError("daw_error", "boom");
      await expect(run({ ...bass, trackName: "Bass B", variantOf: "Bass" }, ctx)).rejects.toMatchObject({
        code: "daw_error",
        message: expect.stringContaining("boom"),
      });
      expect(await names(daw)).toEqual(["Bass"]);
    });

    it("is null without variantOf", async () => {
      const { ctx } = await laidOut();
      expect((await run(bass, ctx)).variantOf).toBeNull();
    });
  });

  it("undoes its own steps when a preset fails", async () => {
    const { daw, ctx } = await laidOut();
    daw.failures.applyFxChain = new CopilotError("daw_error", "boom");
    await expect(run({ structure: "hardcore-1", arrangement: "hardcore-kick" }, ctx)).rejects.toMatchObject({ code: "daw_error" });
    const state = await daw.getProjectState();
    expect(state.tracks).toEqual([]);
    expect(state.regions).toHaveLength(10);
  });

  it("rejects a structure that is not 4/4", async () => {
    const { daw, ctx } = await setup();
    const base = ctx.structures?.find((x) => x.id === "hardcore-1");
    if (!base) throw new Error("fixture");
    const waltz = { ...base, id: "waltz", beatsPerBar: 3 };
    await expect(run({ structure: "waltz", arrangement: "hardcore-kick" }, { ...ctx, structures: [waltz] })).rejects.toMatchObject({ code: "out_of_range" });
    expect((await daw.getProjectState()).tracks).toEqual([]);
  });

  it("treats a body with no notes inside the section as silent", async () => {
    const { daw, ctx } = await setup();
    const tiny = {
      id: "tiny",
      description: "two one-bar sections",
      beatsPerBar: 4,
      sections: [
        { name: "A", bars: 1, role: "drop" as const },
        { name: "B", bars: 1, role: "intro" as const },
      ],
    };
    await daw.createRegions([
      { name: "A", role: "drop", startQn: 0, endQn: 4 },
      { name: "B", role: "intro", startQn: 4, endQn: 8 },
    ]);
    const late = { bars: 2, octave: 1, notes: [{ beat: 5, length: 1, semitones: 0 }] };
    const on = { bars: 1, octave: 1, notes: [{ beat: 0, length: 1, semitones: 0 }] };
    const withTiny = { ...ctx, structures: [tiny] };
    const out = await run({ structure: "tiny", arrangement: "hardcore-kick", sections: { A: late, B: on } }, withTiny);
    expect(out.sections[0]).toMatchObject({ name: "A", source: "silent", notes: 0 });
    expect(out.sections[0]?.itemId).toBeUndefined();
    expect(out.sections[1]).toMatchObject({ name: "B", source: "inline" });
    for (let i = 0; i < out.undoSteps; i += 1) await undoLast.handler({}, ctx);
    await expect(run({ structure: "tiny", arrangement: "hardcore-kick", sections: { A: late, B: late } }, withTiny)).rejects.toMatchObject({
      code: "out_of_range",
    });
  });

  it("rejects a section longer than a clip can be before calling the port", async () => {
    const { daw, ctx } = await setup();
    const base = ctx.structures?.find((x) => x.id === "hardcore-1");
    if (!base) throw new Error("fixture");
    const long = { ...base, id: "long", sections: [{ name: "Big", bars: 65, role: "drop" as const }] };
    await daw.createRegions([{ name: "Big", role: "drop", startQn: 0, endQn: 260 }]);
    await expect(run({ structure: "long", arrangement: "hardcore-kick" }, { ...ctx, structures: [long] })).rejects.toMatchObject({ code: "out_of_range" });
    expect((await daw.getProjectState()).tracks).toEqual([]);
  });

  it("tells how many steps remain when the rollback cannot undo them", async () => {
    const { daw, ctx } = await laidOut();
    daw.failures.applyFxChain = new CopilotError("daw_error", "boom");
    daw.failures.undo = new CopilotError("daw_error", "undo broke");
    const error = await run({ structure: "hardcore-1", arrangement: "hardcore-kick" }, ctx).catch((e: unknown) => e);
    expect(error).toMatchObject({ code: "daw_error", message: expect.stringContaining("undo_last") });
    expect((error as Error).message).toContain("boom");
    expect((error as Error).message).toMatch(/1 /);
  });

  it("is a write tool that needs a DAW", async () => {
    expect(fillStructure.risk).toBe("write");
    const { ctx } = await setup();
    const noDaw: ToolContext = { ...ctx, daw: undefined as never };
    await expect(run({ structure: "hardcore-1", arrangement: "hardcore-kick" }, noDaw)).rejects.toMatchObject({ code: "daw_unavailable" });
  });
});

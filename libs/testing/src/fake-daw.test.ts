import { asAssetPath } from "@reaper-copilot/core";
import { describe, expect, it } from "vitest";
import { FAKE_MASTER_ID, FakeDaw } from "./index.ts";

const click = asAssetPath("/ws/clicks150.wav");
const SLICE = { sourceBpm: 150, startBar: 5, bars: 4, offsetSec: 0.5 };

async function imported() {
  const daw = new FakeDaw();
  daw.sourceLengths.set(click, 40);
  const { track, item } = await daw.importAudio(click);
  return { daw, track, item };
}

describe("FakeDaw", () => {
  it("slices 4 bars at 150 BPM from bar 5 with a 0.5 s offset, idempotently", async () => {
    const { daw, item } = await imported();
    for (let i = 0; i < 2; i++) {
      const sliced = await daw.sliceByBars(item.id, SLICE);
      expect(sliced.startOffsetSec).toBeCloseTo(6.9, 9);
      expect(sliced.lengthSec).toBeCloseTo(6.4, 9);
      expect(sliced.positionSec).toBe(0);
    }
  });

  it("stretches to 170 BPM to 5.647 s, idempotently", async () => {
    const { daw, item } = await imported();
    await daw.sliceByBars(item.id, SLICE);
    for (let i = 0; i < 2; i++) {
      const stretched = await daw.stretchToTempo(item.id, { sourceBpm: 150, targetBpm: 170 });
      expect(stretched.lengthSec).toBeCloseTo(5.647059, 5);
      expect(stretched.playRate).toBeCloseTo(170 / 150, 9);
    }
    await daw.sliceByBars(item.id, SLICE);
    expect((await daw.getProjectState()).tracks[0]!.items[0]!.lengthSec).toBeCloseTo(5.647059, 5);
  });

  it("rejects out-of-range slices and rates, and unknown ids", async () => {
    const { daw, item } = await imported();
    await expect(daw.sliceByBars(item.id, { ...SLICE, startBar: 40 })).rejects.toMatchObject({ code: "out_of_range" });
    await expect(daw.stretchToTempo(item.id, { sourceBpm: 60, targetBpm: 200 })).rejects.toMatchObject({ code: "out_of_range" });
    await expect(daw.sliceByBars("{00000000-0000-0000-0000-0000000000EE}", SLICE)).rejects.toMatchObject({ code: "item_not_found" });
  });

  it("reports imported items as audio and rejects slice and stretch on MIDI items", async () => {
    const { daw, item } = await imported();
    expect(item.kind).toBe("audio");
    const midi = daw.seedMidiItem();
    expect(midi.item.kind).toBe("midi");
    await expect(daw.sliceByBars(midi.item.id, SLICE)).rejects.toMatchObject({ code: "item_not_audio" });
    await expect(daw.stretchToTempo(midi.item.id, { sourceBpm: 100, targetBpm: 120 })).rejects.toMatchObject({ code: "item_not_audio" });
    expect((await daw.getProjectState()).tracks.at(-1)?.items[0]?.kind).toBe("midi");
  });

  it("renders as an async job and blocks other commands meanwhile", async () => {
    const { daw, item } = await imported();
    const jobId = await daw.render(item.id, asAssetPath("/ws/renders/a.wav"));
    expect((await daw.getJob(jobId)).status).toBe("rendering");
    await expect(daw.setTempo(170)).rejects.toMatchObject({ code: "daw_busy" });
    daw.completeJob(jobId);
    const done = await daw.getJob(jobId);
    expect(done).toMatchObject({ status: "done", output: { path: "/ws/renders/a.wav", durationSec: 40 } });
    await expect(daw.getJob("nope")).rejects.toMatchObject({ code: "job_not_found" });
    await daw.setTempo(170);
  });

  it("undoes only Copilot blocks, last first, and reports nothing_to_undo", async () => {
    const { daw, track } = await imported();
    await daw.setTempo(170);
    await daw.applyFxChain(track.id, [{ plugin: "ReaEQ (Cockos)", params: [] }]);
    await expect(daw.undo()).resolves.toEqual({ undone: "Copilot: apply_fx_chain" });
    await daw.undo();
    expect((await daw.getProjectState()).tempo).toBe(120);
    await daw.undo();
    expect((await daw.getProjectState()).tracks).toHaveLength(0);
    await expect(daw.undo()).rejects.toMatchObject({ code: "nothing_to_undo" });
  });

  it("returns the config it received, or an empty list", async () => {
    const { daw, track } = await imported();
    const applied = await daw.applyFxChain(track.id, [
      { plugin: "ReaEQ (Cockos)", params: [], config: [{ name: "BANDENABLED4", value: "1" }] },
      { plugin: "ReaLimit (Cockos)", params: [] },
    ]);
    expect(applied.fx.map((f) => f.config)).toEqual([[{ name: "BANDENABLED4", value: "1" }], []]);
  });

  it("returns the Vital state it received, or null", async () => {
    const { daw, track } = await imported();
    const state = { modulations: [{ source: "env_2" as const, destination: "filter_1_cutoff" as const }], wavetables: { osc1: "sine" as const } };
    const applied = await daw.applyFxChain(track.id, [
      { plugin: "Vital (Vital Audio)", params: [], state },
      { plugin: "ReaLimit (Cockos)", params: [] },
    ]);
    expect(applied.fx.map((f) => f.state)).toEqual([state, null]);
  });

  it("logs calls and fails on demand", async () => {
    const { daw } = await imported();
    daw.failures.setTempo = new Error("boom");
    await expect(daw.setTempo(100)).rejects.toThrow("boom");
    expect(daw.calls.map((c) => c.method)).toEqual(["importAudio", "setTempo"]);
    await expect(daw.applyFxChain("{00000000-0000-0000-0000-0000000000EE}", [])).rejects.toMatchObject({ code: "track_not_found" });
  });

  it("creates regions from quarter notes at the project tempo, refuses a second set and undoes", async () => {
    const daw = new FakeDaw();
    expect((await daw.getProjectState()).regions).toEqual([]);
    await daw.setTempo(120);
    const specs = [
      { name: "Intro", role: "intro" as const, startQn: 0, endQn: 8 },
      { name: "Drop", role: "drop" as const, startQn: 8, endQn: 16 },
    ];
    const { regions } = await daw.createRegions(specs);
    expect(regions).toEqual([
      { name: "Intro", startSec: 0, endSec: 4 },
      { name: "Drop", startSec: 4, endSec: 8 },
    ]);
    expect((await daw.getProjectState()).regions).toEqual(regions);
    await expect(daw.createRegions(specs)).rejects.toMatchObject({ code: "regions_exist" });
    await expect(daw.undo()).resolves.toEqual({ undone: "Copilot: create_regions" });
    expect((await daw.getProjectState()).regions).toEqual([]);
  });

  it("rejects overlapping regions and startQn >= endQn", async () => {
    const daw = new FakeDaw();
    await expect(
      daw.createRegions([
        { name: "A", role: "intro", startQn: 0, endQn: 4 },
        { name: "B", role: "drop", startQn: 2, endQn: 6 },
      ]),
    ).rejects.toThrow();
    await expect(daw.createRegions([{ name: "A", role: "intro", startQn: 4, endQn: 4 }])).rejects.toThrow();
    expect((await daw.getProjectState()).regions).toEqual([]);
  });

  it("creates MIDI clips from quarter notes at the project tempo, in one undo step", async () => {
    const daw = new FakeDaw();
    await daw.setTempo(190);
    const note = { beat: 0, length: 0.5, pitch: 29 };
    const { track, items } = await daw.createMidiClips({
      name: "Kick",
      clips: [
        { startQn: 64, beats: 64, notes: [note] },
        { startQn: 144, beats: 16, notes: [note, { ...note, beat: 1 }] },
      ],
    });
    expect(track.name).toBe("Kick");
    expect(items[0]?.positionSec).toBeCloseTo(20.2105, 3);
    expect(items[0]?.lengthSec).toBeCloseTo(20.2105, 3);
    expect(items[1]?.notes).toBe(2);
    const state = await daw.getProjectState();
    expect(state.tracks.find((t) => t.name === "Kick")?.items).toHaveLength(2);
    await expect(daw.undo()).resolves.toEqual({ undone: "Copilot: create_midi_clips" });
    expect((await daw.getProjectState()).tracks).toHaveLength(0);
    await expect(daw.createMidiClips({ name: "Kick", clips: [] })).rejects.toThrow();
  });

  it("sets track volumes in one undo step, starting from 0 dB", async () => {
    const daw = new FakeDaw();
    const a = daw.seedMidiItem().track;
    const b = daw.seedMidiItem().track;
    expect((await daw.getProjectState()).tracks.map((t) => t.volumeDb)).toEqual([0, 0]);
    const result = await daw.setTrackVolumes([
      { trackId: a.id, volumeDb: -6 },
      { trackId: b.id, volumeDb: -12 },
    ]);
    expect(result.tracks.map((t) => t.volumeDb)).toEqual([-6, -12]);
    expect((await daw.getProjectState()).tracks.map((t) => t.volumeDb)).toEqual([-6, -12]);
    await expect(daw.undo()).resolves.toEqual({ undone: "Copilot: set_track_volumes" });
    expect((await daw.getProjectState()).tracks.map((t) => t.volumeDb)).toEqual([0, 0]);
  });

  it("adds no undo step when no fader changes", async () => {
    const daw = new FakeDaw();
    const { track: a } = await daw.createMidiClip({ name: "A", bars: 1, beatsPerBar: 4, notes: [{ beat: 0, length: 1, pitch: 60 }] });
    expect((await daw.setTrackVolumes([{ trackId: a.id, volumeDb: 0 }])).changed).toBe(0);
    expect((await daw.setTrackVolumes([{ trackId: a.id, volumeDb: -6 }])).changed).toBe(1);
    expect((await daw.setTrackVolumes([{ trackId: a.id, volumeDb: -6 }])).changed).toBe(0);
    await expect(daw.undo()).resolves.toEqual({ undone: "Copilot: set_track_volumes" });
    await expect(daw.undo()).resolves.toEqual({ undone: "Copilot: create_midi_clip" });
  });

  it("treats the master as a track for fx chains, faders and applyMix with one undo step", async () => {
    const daw = new FakeDaw();
    const a = daw.seedMidiItem().track;
    const chain = [{ plugin: "ReaLimit (Cockos)", params: [{ name: "Threshold", value: -6 }] }];
    const applied = await daw.applyFxChain(FAKE_MASTER_ID, chain);
    expect(applied.trackId).toBe(FAKE_MASTER_ID);
    expect((await daw.getProjectState()).master.fx).toEqual(["ReaLimit (Cockos)"]);
    await expect(daw.undo()).resolves.toEqual({ undone: "Copilot: apply_fx_chain" });
    expect((await daw.getProjectState()).master.fx).toEqual([]);
    expect((await daw.setTrackVolumes([{ trackId: FAKE_MASTER_ID, volumeDb: -3 }])).changed).toBe(1);
    await daw.undo();

    const result = await daw.applyMix([{ trackId: a.id, volumeDb: -6 }], chain);
    expect(result.changed).toBe(1);
    expect(result.master?.trackId).toBe(FAKE_MASTER_ID);
    const state = await daw.getProjectState();
    expect(state.master.fx).toEqual(["ReaLimit (Cockos)"]);
    expect(state.tracks[0]?.volumeDb).toBe(-6);
    await expect(daw.undo()).resolves.toEqual({ undone: "Copilot: apply_mix" });
    const undone = await daw.getProjectState();
    expect(undone.master.fx).toEqual([]);
    expect(undone.tracks[0]?.volumeDb).toBe(0);
  });

  it("applyMix opens no undo step when nothing changes and fails without writing", async () => {
    const daw = new FakeDaw();
    const a = daw.seedMidiItem().track;
    expect(await daw.applyMix([{ trackId: a.id, volumeDb: 0 }], null)).toMatchObject({ changed: 0, master: null });
    await expect(daw.undo()).rejects.toMatchObject({ code: "nothing_to_undo" });
    await expect(
      daw.applyMix([{ trackId: a.id, volumeDb: -6 }, { trackId: "{00000000-0000-0000-0000-0000000000EE}", volumeDb: -6 }], []),
    ).rejects.toMatchObject({ code: "track_not_found" });
    expect((await daw.getProjectState()).tracks[0]?.volumeDb).toBe(0);
  });

  it("validates volumes before changing anything", async () => {
    const daw = new FakeDaw();
    const a = daw.seedMidiItem().track;
    await expect(
      daw.setTrackVolumes([{ trackId: a.id, volumeDb: -6 }, { trackId: "{00000000-0000-0000-0000-0000000000EE}", volumeDb: -6 }]),
    ).rejects.toMatchObject({ code: "track_not_found" });
    await expect(daw.setTrackVolumes([{ trackId: a.id, volumeDb: 7 }])).rejects.toThrow();
    await expect(daw.setTrackVolumes([])).rejects.toThrow();
    expect((await daw.getProjectState()).tracks[0]?.volumeDb).toBe(0);
    await expect(daw.undo()).rejects.toMatchObject({ code: "nothing_to_undo" });
  });
});

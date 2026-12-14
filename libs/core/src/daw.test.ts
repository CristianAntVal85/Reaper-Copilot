import { describe, expect, it } from "vitest";
import {
  ALLOWED_FX_CONFIG,
  AppliedFxChainSchema,
  DawItemSchema,
  FxChainSchema,
  JobStatusSchema,
  MidiClipSpecSchema,
  MidiClipsSpecSchema,
  PresetSchema,
  MixResultSchema,
  ProjectStateSchema,
  SliceSpecSchema,
  StretchSpecSchema,
  TRACK_VOLUME_DB_MAX,
  TRACK_VOLUME_DB_MIN,
  TrackVolumeSpecSchema,
  TrackVolumeSpecsSchema,
} from "./index.ts";

const GUID = "{0A1B2C3D-4E5F-6071-8293-A4B5C6D7E8F9}";

const preset = {
  id: "distortion_hard",
  description: "Hard distortion.",
  fx: [
    {
      plugin: "JS: Waveshaping Distortion",
      params: { "Distortion (%)": { knob: "drive" } },
    },
    { plugin: "ReaLimit (Cockos)", params: { Ceiling: { value: -0.3 } } },
  ],
  knobs: { drive: { description: "Amount", unit: "%", min: 0, max: 90, default: 60 } },
};

const item = {
  id: GUID,
  trackId: GUID,
  positionSec: 0,
  lengthSec: 5.6,
  startOffsetSec: 6.9,
  playRate: 1.13,
  source: "/ws/a.wav",
  kind: "audio",
};

describe("Reaper GUIDs", () => {
  it("accepts a GUID and rejects malformed or lowercase ones", () => {
    expect(DawItemSchema.safeParse(item).success).toBe(true);
    for (const bad of ["abc", GUID.toLowerCase(), GUID.slice(1, -1), "{0A1B2C3D-4E5F-6071-8293-A4B5C6D7E8F}"]) {
      expect(DawItemSchema.safeParse({ ...item, id: bad }).success).toBe(false);
    }
    expect(
      ProjectStateSchema.safeParse({
        tempo: 120,
        lengthSec: 0,
        regions: [],
        tracks: [{ id: "x", name: "t", volumeDb: 0, fx: [], items: [] }],
        master: { id: GUID, volumeDb: 0, fx: [] },
      }).success,
    ).toBe(false);
  });
});

describe("slice and stretch specs", () => {
  it("applies defaults and enforces ranges", () => {
    expect(SliceSpecSchema.parse({ sourceBpm: 150, startBar: 5, bars: 4 })).toMatchObject({
      beatsPerBar: 4,
      offsetSec: 0,
    });
    expect(SliceSpecSchema.safeParse({ sourceBpm: 150, startBar: 0, bars: 4 }).success).toBe(false);
    expect(SliceSpecSchema.safeParse({ sourceBpm: 150, startBar: 1, bars: 65 }).success).toBe(false);
    expect(StretchSpecSchema.safeParse({ sourceBpm: 59, targetBpm: 170 }).success).toBe(false);
  });
});

describe("FX size caps", () => {
  const entry = { plugin: "p", params: [] };
  const params = (n: number) => Array.from({ length: n }, (_, i) => ({ name: `a${i}`, value: 1 }));
  const config = (n: number) => Array.from({ length: n }, (_, i) => ({ name: `c${i}`, value: "1" }));
  const record = <T>(n: number, v: T) => Object.fromEntries(Array.from({ length: n }, (_, i) => [`k${i}`, v]));
  const preset = (fx: unknown[]) => ({ id: "x", description: "d", fx, knobs: {} });

  it("FxChain rejects 9 entries, 65 params, 17 config and a 65-char option", () => {
    expect(FxChainSchema.safeParse(Array.from({ length: 8 }, () => entry)).success).toBe(true);
    expect(FxChainSchema.safeParse(Array.from({ length: 9 }, () => entry)).success).toBe(false);
    expect(FxChainSchema.safeParse([{ plugin: "p", params: params(64) }]).success).toBe(true);
    expect(FxChainSchema.safeParse([{ plugin: "p", params: params(65) }]).success).toBe(false);
    expect(FxChainSchema.safeParse([{ plugin: "p", params: [], config: config(16) }]).success).toBe(true);
    expect(FxChainSchema.safeParse([{ plugin: "p", params: [], config: config(17) }]).success).toBe(false);
    expect(FxChainSchema.safeParse([{ plugin: "p", params: [{ name: "a", option: "x".repeat(64) }] }]).success).toBe(true);
    expect(FxChainSchema.safeParse([{ plugin: "p", params: [{ name: "a", option: "x".repeat(65) }] }]).success).toBe(false);
  });

  it("Preset rejects 9 fx entries, 65 params and 17 config", () => {
    const fx = (over: object) => ({ plugin: "p", params: {}, ...over });
    expect(PresetSchema.safeParse(preset(Array.from({ length: 8 }, () => fx({})))).success).toBe(true);
    expect(PresetSchema.safeParse(preset(Array.from({ length: 9 }, () => fx({})))).success).toBe(false);
    expect(PresetSchema.safeParse(preset([fx({ params: record(64, { value: 1 }) })])).success).toBe(true);
    expect(PresetSchema.safeParse(preset([fx({ params: record(65, { value: 1 }) })])).success).toBe(false);
    expect(PresetSchema.safeParse(preset([fx({ config: record(16, "1") })])).success).toBe(true);
    expect(PresetSchema.safeParse(preset([fx({ config: record(17, "1") })])).success).toBe(false);
    expect(PresetSchema.safeParse(preset([fx({ params: { a: { option: "x".repeat(65) } } })])).success).toBe(false);
  });
});

describe("FxChain and AppliedFxChain", () => {
  it("validate their shape", () => {
    expect(FxChainSchema.safeParse([{ plugin: "ReaEQ (Cockos)", params: [{ name: "a", value: 1 }] }]).success).toBe(true);
    expect(FxChainSchema.safeParse([{ plugin: "", params: [] }]).success).toBe(false);
    expect(FxChainSchema.safeParse([{ plugin: "Vital (Vital Audio)", params: [{ name: "a", option: "On" }] }]).success).toBe(true);
    expect(FxChainSchema.safeParse([{ plugin: "Vital (Vital Audio)", params: [{ name: "a", option: "" }] }]).success).toBe(false);
    expect(FxChainSchema.safeParse([{ plugin: "x", params: [{ name: "a", option: "On", value: 1 }] }]).success).toBe(false);
    expect(AppliedFxChainSchema.safeParse({ trackId: GUID, fx: [{ plugin: "p", params: [{ name: "a", text: "1.0" }], config: [], state: null }] }).success).toBe(true);
    expect(AppliedFxChainSchema.safeParse({ trackId: GUID, fx: [{ plugin: "p", params: [], config: [] }] }).success).toBe(false);
  });

  it("defaults config to an empty list and accepts name/value settings", () => {
    expect(FxChainSchema.parse([{ plugin: "ReaEQ (Cockos)", params: [] }])[0]?.config).toEqual([]);
    expect(FxChainSchema.safeParse([{ plugin: "p", params: [], config: [{ name: "BANDENABLED4", value: "1" }] }]).success).toBe(true);
    expect(FxChainSchema.safeParse([{ plugin: "p", params: [], config: [{ name: "", value: "1" }] }]).success).toBe(false);
  });

  it("lists the allowed FX config settings per plugin", () => {
    const eq = ALLOWED_FX_CONFIG["ReaEQ (Cockos)"];
    expect(eq?.key.test("BANDENABLED4")).toBe(true);
    expect(eq?.key.test("FOO")).toBe(false);
    expect(eq?.value.test("1")).toBe(true);
    expect(eq?.value.test("2")).toBe(false);
    expect(ALLOWED_FX_CONFIG["ReaLimit (Cockos)"]).toBeUndefined();
  });
});

describe("JobStatus", () => {
  it("is coherent with its status", () => {
    const ok = (v: unknown) => JobStatusSchema.safeParse(v).success;
    expect(ok({ jobId: "j", status: "rendering", output: null, errorCode: null })).toBe(true);
    expect(ok({ jobId: "j", status: "done", output: { path: "renders/a.wav", durationSec: 5.6 }, errorCode: null })).toBe(true);
    expect(ok({ jobId: "j", status: "failed", output: null, errorCode: "render_failed" })).toBe(true);
    expect(ok({ jobId: "j", status: "done", output: null, errorCode: null })).toBe(false);
    expect(ok({ jobId: "j", status: "rendering", output: { path: "a", durationSec: 1 }, errorCode: null })).toBe(false);
    expect(ok({ jobId: "j", status: "failed", output: null, errorCode: null })).toBe(false);
    expect(ok({ jobId: "j", status: "done", output: { path: "a", durationSec: 1 }, errorCode: "x" })).toBe(false);
  });
});

describe("PresetSchema", () => {
  it("accepts a valid preset", () => {
    expect(PresetSchema.safeParse(preset).success).toBe(true);
  });

  it("rejects a knob used but not defined", () => {
    expect(PresetSchema.safeParse({ ...preset, knobs: {} }).success).toBe(false);
  });

  it("rejects a knob defined but not used", () => {
    const extra = { ...preset.knobs, extra: { description: "x", unit: "", min: 0, max: 1, default: 0 } };
    expect(PresetSchema.safeParse({ ...preset, knobs: extra }).success).toBe(false);
  });

  it("rejects a default outside its range and an inverted range", () => {
    const knob = (k: object) => ({ ...preset, knobs: { drive: { ...preset.knobs.drive, ...k } } });
    expect(PresetSchema.safeParse(knob({ default: 95 })).success).toBe(false);
    expect(PresetSchema.safeParse(knob({ min: 90, max: 0, default: 50 })).success).toBe(false);
  });

  it("rejects a parameter that is both knob and value", () => {
    const bad = { ...preset, fx: [{ plugin: "p", params: { x: { knob: "drive", value: 1 } } }] };
    expect(PresetSchema.safeParse(bad).success).toBe(false);
  });
});

describe("MidiClipSpecSchema", () => {
  const note = { beat: 0, length: 1, pitch: 60 };
  const spec = { bars: 1, notes: [note] };

  it("defaults velocity to 100 and beatsPerBar to 4", () => {
    const parsed = MidiClipSpecSchema.parse(spec);
    expect(parsed.notes[0]?.velocity).toBe(100);
    expect(parsed.beatsPerBar).toBe(4);
  });

  it("rejects a note that ends after the item and accepts one that ends exactly at it", () => {
    expect(MidiClipSpecSchema.safeParse({ ...spec, notes: [{ ...note, beat: 3.5, length: 1 }] }).success).toBe(false);
    expect(MidiClipSpecSchema.safeParse({ ...spec, notes: [{ ...note, beat: 3, length: 1 }] }).success).toBe(true);
  });

  it("rejects 513 notes, pitch 128 and a track name with a control character", () => {
    const many = Array.from({ length: 513 }, () => ({ beat: 0, length: 1, pitch: 60 }));
    expect(MidiClipSpecSchema.safeParse({ ...spec, notes: many }).success).toBe(false);
    expect(MidiClipSpecSchema.safeParse({ ...spec, notes: many.slice(0, 512) }).success).toBe(true);
    expect(MidiClipSpecSchema.safeParse({ ...spec, notes: [{ ...note, pitch: 128 }] }).success).toBe(false);
    expect(MidiClipSpecSchema.safeParse({ ...spec, name: "bad\nname" }).success).toBe(false);
    expect(MidiClipSpecSchema.safeParse({ ...spec, name: "Bass" }).success).toBe(true);
  });
});

describe("preset option parameters", () => {
  const base = { id: "s", description: "d", fx: [{ plugin: "Vital (Vital Audio)", params: {} as Record<string, unknown> }], knobs: {} };
  it("accepts a fixed option and refuses an option mixed with a knob", () => {
    const ok = { ...base, fx: [{ ...base.fx[0]!, params: { a: { option: "On" } } }] };
    expect(PresetSchema.safeParse(ok).success).toBe(true);
    const bad = { ...base, fx: [{ ...base.fx[0]!, params: { a: { option: "On", knob: "k" } } }] };
    expect(PresetSchema.safeParse(bad).success).toBe(false);
  });
});

describe("Vital state", () => {
  const VITAL = "Vital (Vital Audio)";
  const mod = { source: "env_2", destination: "filter_1_cutoff" };
  const state = { modulations: [mod], wavetables: { osc1: "sine" } };
  const preset = (plugin: string, st: unknown) => ({
    id: "x",
    description: "d",
    fx: [{ plugin, params: {}, state: st }],
    knobs: {},
  });

  it("accepts state in Vital, in a preset and in a chain, and defaults its parts", () => {
    expect(PresetSchema.safeParse(preset(VITAL, state)).success).toBe(true);
    expect(FxChainSchema.safeParse([{ plugin: VITAL, params: [], state }]).success).toBe(true);
    expect(FxChainSchema.parse([{ plugin: VITAL, params: [], state: {} }])[0]?.state).toEqual({ modulations: [], wavetables: {} });
  });

  it("rejects state in another plugin, in a preset and in a chain", () => {
    expect(PresetSchema.safeParse(preset("ReaEQ (Cockos)", state)).success).toBe(false);
    expect(FxChainSchema.safeParse([{ plugin: "ReaEQ (Cockos)", params: [], state }]).success).toBe(false);
  });

  it("rejects a destination, source or wavetable outside the lists, and unknown keys", () => {
    const bad = (s: unknown) => PresetSchema.safeParse(preset(VITAL, s)).success;
    expect(bad({ modulations: [{ ...mod, destination: "master_volume" }] })).toBe(false);
    expect(bad({ modulations: [{ ...mod, source: "lfo_9" }] })).toBe(false);
    expect(bad({ wavetables: { osc1: "pwm" } })).toBe(false);
    expect(bad({ wavetables: { osc4: "sine" } })).toBe(false);
    expect(bad({ extra: 1 })).toBe(false);
  });

  it("rejects 17 connections and accepts 16", () => {
    const n = (k: number) => ({ modulations: Array.from({ length: k }, () => mod) });
    expect(PresetSchema.safeParse(preset(VITAL, n(16))).success).toBe(true);
    expect(PresetSchema.safeParse(preset(VITAL, n(17))).success).toBe(false);
    expect(FxChainSchema.safeParse([{ plugin: VITAL, params: [], state: n(17) }]).success).toBe(false);
  });

  it("applied state is nullable and strict", () => {
    const applied = (st: unknown) =>
      AppliedFxChainSchema.safeParse({ trackId: GUID, fx: [{ plugin: VITAL, params: [], config: [], state: st }] }).success;
    expect(applied(null)).toBe(true);
    expect(applied({ modulations: [mod], wavetables: { osc1: "saw" } })).toBe(true);
    expect(applied({ modulations: [{ ...mod, destination: "nope" }], wavetables: {} })).toBe(false);
  });
});

describe("MidiClipsSpecSchema", () => {
  const note = { beat: 0, length: 0.5, pitch: 29, velocity: 127 };
  const clip = (startQn: number, beats = 16, notes = [note]) => ({ startQn, beats, notes });
  const ok = (clips: unknown[], name = "Kick") => MidiClipsSpecSchema.safeParse({ name, clips }).success;

  it("accepts ordered clips and rejects overlap or disorder", () => {
    expect(ok([clip(64), clip(80), clip(200)])).toBe(true);
    expect(ok([clip(64), clip(79)])).toBe(false);
    expect(ok([clip(80), clip(0)])).toBe(false);
  });

  it("bounds clips, notes and the name", () => {
    expect(ok(Array.from({ length: 32 }, (_, i) => clip(i * 16, 16)))).toBe(true);
    expect(ok(Array.from({ length: 33 }, (_, i) => clip(i * 16, 16)))).toBe(false);
    expect(ok([])).toBe(false);
    expect(ok([clip(0, 257)])).toBe(false);
    expect(ok([clip(-1)])).toBe(false);
    expect(ok([clip(0, 16, [])])).toBe(false);
    expect(ok([clip(0, 16, [{ ...note, beat: 15.8, length: 0.5 }])])).toBe(false);
    expect(ok([clip(0)], "bad\nname")).toBe(false);
  });

  it("caps the total at 4096 notes", () => {
    const full = (start: number) => clip(start, 256, Array.from({ length: 512 }, () => note));
    expect(ok(Array.from({ length: 8 }, (_, i) => full(i * 256)))).toBe(true);
    expect(ok([...Array.from({ length: 8 }, (_, i) => full(i * 256)), clip(2048, 4)])).toBe(false);
  });
});

describe("track volumes", () => {
  const id = (n: number) => `{0A1B2C3D-4E5F-6071-8293-A4B5C6D7E8${n.toString(16).toUpperCase().padStart(2, "0")}}`;
  const spec = (n: number, volumeDb = -6) => ({ trackId: id(n), volumeDb });

  it("accepts the range limits and rejects what is outside or not finite", () => {
    expect(TrackVolumeSpecSchema.safeParse(spec(1, TRACK_VOLUME_DB_MIN)).success).toBe(true);
    expect(TrackVolumeSpecSchema.safeParse(spec(1, TRACK_VOLUME_DB_MAX)).success).toBe(true);
    for (const bad of [-60.1, 6.1, Number.NaN, Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY]) {
      expect(TrackVolumeSpecSchema.safeParse(spec(1, bad)).success).toBe(false);
    }
    expect(TrackVolumeSpecSchema.safeParse({ ...spec(1), extra: 1 }).success).toBe(false);
    expect(TrackVolumeSpecSchema.safeParse({ trackId: "x", volumeDb: 0 }).success).toBe(false);
  });

  it("the list has 1 to 64 entries without repeated tracks", () => {
    expect(TrackVolumeSpecsSchema.safeParse([]).success).toBe(false);
    expect(TrackVolumeSpecsSchema.safeParse(Array.from({ length: 64 }, (_, i) => spec(i))).success).toBe(true);
    expect(TrackVolumeSpecsSchema.safeParse(Array.from({ length: 65 }, (_, i) => spec(i))).success).toBe(false);
    expect(TrackVolumeSpecsSchema.safeParse([spec(1), spec(1, -3)]).success).toBe(false);
  });

  it("ProjectState requires volumeDb on each track", () => {
    const track = { id: id(1), name: "t", fx: [], items: [] };
    const master = { id: id(2), volumeDb: 0, fx: [] };
    const state = (t: object) => ({ tempo: 120, lengthSec: 0, regions: [], tracks: [t], master });
    expect(ProjectStateSchema.safeParse(state({ ...track, volumeDb: -150 })).success).toBe(true);
    expect(ProjectStateSchema.safeParse(state(track)).success).toBe(false);
  });

  it("ProjectState requires a strict master", () => {
    const base = { tempo: 120, lengthSec: 0, regions: [], tracks: [] };
    const master = { id: id(2), volumeDb: -3, fx: ["ReaLimit (Cockos)"] };
    expect(ProjectStateSchema.safeParse({ ...base, master }).success).toBe(true);
    expect(ProjectStateSchema.safeParse(base).success).toBe(false);
    expect(ProjectStateSchema.safeParse({ ...base, master: { ...master, name: "x" } }).success).toBe(false);
    expect(ProjectStateSchema.safeParse({ ...base, master: { ...master, id: "master" } }).success).toBe(false);
  });

  it("MixResult takes a nullable master chain and rejects extra fields", () => {
    const tracks = [{ id: id(1), name: "t", volumeDb: -3 }];
    const chain = { trackId: id(2), fx: [{ plugin: "ReaLimit (Cockos)", params: [], config: [], state: null }] };
    expect(MixResultSchema.safeParse({ tracks, changed: 1, master: null }).success).toBe(true);
    expect(MixResultSchema.safeParse({ tracks, changed: 1, master: chain }).success).toBe(true);
    expect(MixResultSchema.safeParse({ tracks, changed: 1 }).success).toBe(false);
    expect(MixResultSchema.safeParse({ tracks, changed: -1, master: null }).success).toBe(false);
    expect(MixResultSchema.safeParse({ tracks, changed: 1, master: null, extra: 1 }).success).toBe(false);
  });
});

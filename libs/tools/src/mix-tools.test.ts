import path from "node:path";
import { fileURLToPath } from "node:url";
import { type Mix, type Preset } from "@reaper-copilot/core";
import { FAKE_MASTER_ID, FakeAnalyzer, FakeDaw, FakeStorage, FakeStems } from "@reaper-copilot/testing";
import { describe, expect, it } from "vitest";
import { applyFxChain } from "./apply-fx-chain.ts";
import { applyMix } from "./apply-mix.ts";
import { getProjectState } from "./get-project-state.ts";
import { loadMixes } from "./mixes.ts";
import { loadPresets } from "./presets.ts";
import { setTrackVolume } from "./set-track-volume.ts";
import type { ToolContext } from "./tool-definition.ts";

const mix: Mix = {
  id: "demo-mix",
  description: "d",
  structure: "hardcore-2",
  levels: { Bass: -9, "Kick Click": -6, Pad: -12 },
};

const limiter: Preset = {
  id: "limiter_loud",
  description: "d",
  knobs: { threshold: { min: -12, max: 0, default: -6 } },
  fx: [{ plugin: "ReaLimit", params: { threshold: { knob: "threshold" } } }],
} as unknown as Preset;
const loudMix: Mix = { ...mix, id: "loud-mix", master: { preset: "limiter_loud", knobs: { threshold: -9 } } };

function context(daw?: FakeDaw): ToolContext {
  return {
    workspaceRoot: "/nonexistent-workspace",
    analyzer: new FakeAnalyzer(),
    storage: new FakeStorage(), stems: new FakeStems(),
    log: () => {},
    mixes: [mix, loudMix],
    presets: [limiter],
    ...(daw ? { daw } : {}),
  };
}

async function track(daw: FakeDaw, name: string): Promise<string> {
  const { track: t } = await daw.createMidiClip({ name, bars: 1, beatsPerBar: 4, notes: [{ beat: 0, length: 1, pitch: 60 }] });
  return t.id;
}

const volumes = async (daw: FakeDaw): Promise<Record<string, number>> =>
  Object.fromEntries((await daw.getProjectState()).tracks.map((t) => [t.id, t.volumeDb]));

describe("set_track_volume", () => {
  it("sets the fader, reads it back and undoes in one step", async () => {
    const daw = new FakeDaw();
    const id = await track(daw, "Bass");
    const input = setTrackVolume.inputSchema.parse({ trackId: id, volumeDb: -6 });
    const out = setTrackVolume.outputSchema.parse(await setTrackVolume.handler(input, context(daw)));
    expect(out.track).toEqual({ id, name: "Bass", volumeDb: -6 });
    expect(out.undoSteps).toBe(1);
    expect((await volumes(daw))[id]).toBe(-6);
    expect((await daw.undo()).undone).toBe("Copilot: set_track_volumes");
    expect((await volumes(daw))[id]).toBe(0);
  });

  it("needs a DAW, rejects out-of-range input and an unknown track", async () => {
    const input = setTrackVolume.inputSchema.parse({ trackId: "{00000000-0000-0000-0000-000000000000}", volumeDb: 0 });
    await expect(setTrackVolume.handler(input, context())).rejects.toMatchObject({ code: "daw_unavailable" });
    expect(setTrackVolume.inputSchema.safeParse({ trackId: "{00000000-0000-0000-0000-000000000000}", volumeDb: 7 }).success).toBe(false);
    expect(setTrackVolume.inputSchema.safeParse({ trackId: "{00000000-0000-0000-0000-000000000000}", volumeDb: -61 }).success).toBe(false);
    await expect(setTrackVolume.handler(input, context(new FakeDaw()))).rejects.toMatchObject({ code: "track_not_found" });
    expect(setTrackVolume.risk).toBe("write");
  });
});

describe("set_track_volume without a change", () => {
  it("reports undoSteps 0 and adds no undo step when the fader already has the value", async () => {
    const daw = new FakeDaw();
    const id = await track(daw, "Bass");
    const input = setTrackVolume.inputSchema.parse({ trackId: id, volumeDb: 0 });
    const out = setTrackVolume.outputSchema.parse(await setTrackVolume.handler(input, context(daw)));
    expect(out.undoSteps).toBe(0);
    expect((await daw.undo()).undone).toBe("Copilot: create_midi_clip");
  });
});

describe("apply_mix", () => {
  it("applying the same recipe twice gives undoSteps 0 the second time and adds no step", async () => {
    const daw = new FakeDaw();
    await track(daw, "Bass");
    await track(daw, "Kick Click");
    const first = applyMix.outputSchema.parse(await applyMix.handler({ mix: "demo-mix" }, context(daw)));
    const second = applyMix.outputSchema.parse(await applyMix.handler({ mix: "demo-mix" }, context(daw)));
    expect([first.undoSteps, second.undoSteps]).toEqual([1, 0]);
    expect((await daw.undo()).undone).toBe("Copilot: apply_mix");
    expect((await daw.undo()).undone).toBe("Copilot: create_midi_clip");
  });

  it("sets every matching track in one call and one undo step, and lists the missing names", async () => {
    const daw = new FakeDaw();
    const bass = await track(daw, "Bass");
    const click = await track(daw, "Kick Click");
    const other = await track(daw, "Vocals");
    const before = daw.calls.length;
    const out = applyMix.outputSchema.parse(await applyMix.handler({ mix: "demo-mix" }, context(daw)));
    expect(out).toMatchObject({ mix: "demo-mix", missing: ["Pad"], undoSteps: 1 });
    expect(out.tracks.map((t) => t.id).sort()).toEqual([bass, click].sort());
    expect(await volumes(daw)).toEqual({ [bass]: -9, [click]: -6, [other]: 0 });
    expect(daw.calls.slice(before).filter((c) => c.method === "applyMix")).toHaveLength(1);
    expect((await daw.undo()).undone).toBe("Copilot: apply_mix");
    expect(await volumes(daw)).toEqual({ [bass]: 0, [click]: 0, [other]: 0 });
  });

  it("ignores case and surrounding spaces", async () => {
    const daw = new FakeDaw();
    const id = await track(daw, "  bAsS ");
    const out = await applyMix.handler({ mix: "demo-mix" }, context(daw));
    expect(out.tracks).toHaveLength(1);
    expect((await volumes(daw))[id]).toBe(-9);
  });

  it("sets both tracks when two share a name", async () => {
    const daw = new FakeDaw();
    const a = await track(daw, "Bass");
    const b = await track(daw, "Bass");
    const out = await applyMix.handler({ mix: "demo-mix" }, context(daw));
    expect(out.tracks).toHaveLength(2);
    expect(await volumes(daw)).toEqual({ [a]: -9, [b]: -9 });
  });

  it("fails with out_of_range and changes nothing when no track matches or the id is unknown", async () => {
    const daw = new FakeDaw();
    const id = await track(daw, "Vocals");
    await expect(applyMix.handler({ mix: "demo-mix" }, context(daw))).rejects.toMatchObject({ code: "out_of_range" });
    await expect(applyMix.handler({ mix: "nope" }, context(daw))).rejects.toMatchObject({ code: "out_of_range" });
    expect(daw.calls.some((c) => c.method === "applyMix")).toBe(false);
    expect((await volumes(daw))[id]).toBe(0);
    await expect(daw.undo().then((r) => r.undone)).resolves.toBe("Copilot: create_midi_clip");
  });

  it("fails with out_of_range when more than 64 tracks match", async () => {
    const daw = new FakeDaw();
    for (let i = 0; i < 65; i++) await track(daw, "Bass");
    await expect(applyMix.handler({ mix: "demo-mix" }, context(daw))).rejects.toMatchObject({ code: "out_of_range" });
    expect(daw.calls.some((c) => c.method === "applyMix")).toBe(false);
  });

  it("without a master in the recipe returns master null and leaves the master alone", async () => {
    const daw = new FakeDaw();
    await track(daw, "Bass");
    const out = applyMix.outputSchema.parse(await applyMix.handler({ mix: "demo-mix" }, context(daw)));
    expect(out.master).toBeNull();
    expect((await daw.getProjectState()).master.fx).toEqual([]);
  });

  it("puts the master chain on the master, with the faders, in one undo step", async () => {
    const daw = new FakeDaw();
    const bass = await track(daw, "Bass");
    const out = applyMix.outputSchema.parse(await applyMix.handler({ mix: "loud-mix" }, context(daw)));
    expect(out.undoSteps).toBe(1);
    expect(out.master?.preset).toBe("limiter_loud");
    expect(out.master?.fx.map((f) => f.plugin)).toEqual(["ReaLimit"]);
    const state = await daw.getProjectState();
    expect(state.master.fx).toHaveLength(1);
    expect(state.tracks.find((t) => t.id === bass)?.volumeDb).toBe(-9);
    expect((await daw.undo()).undone).toBe("Copilot: apply_mix");
    const after = await daw.getProjectState();
    expect(after.master.fx).toEqual([]);
    expect(after.tracks.find((t) => t.id === bass)?.volumeDb).toBe(0);
  });

  it.each([
    ["uptempo-1-loud", [-12, -12, 3, -2, -6]],
    ["uptempo-2-loud", [-12, -12, 3, -2, -7]],
  ])("applies the shipped %s: four kick layers and Lead faders, a 2-FX master chain, one undo step, nothing missing", async (id, levels) => {
    const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../../reaper");
    const presets = await loadPresets(path.join(root, "presets"));
    const mixes = await loadMixes(path.join(root, "mixes"), presets);
    const daw = new FakeDaw();
    const ids = new Map<string, string>();
    for (const name of ["Kick Click", "Kick Punch", "Kick Sub", "Kick Tail", "Lead"]) ids.set(name, await track(daw, name));
    const out = applyMix.outputSchema.parse(await applyMix.handler({ mix: id }, { ...context(daw), mixes, presets }));
    expect(out).toMatchObject({ mix: id, missing: [], undoSteps: 1 });
    expect(out.master?.preset).toBe("master_loud");
    const state = await daw.getProjectState();
    expect(state.master.fx).toHaveLength(2);
    const db = (name: string) => state.tracks.find((t) => t.id === ids.get(name))?.volumeDb;
    expect([db("Kick Click"), db("Kick Punch"), db("Kick Sub"), db("Kick Tail"), db("Lead")]).toEqual(levels);
    expect((await daw.undo()).undone).toBe("Copilot: apply_mix");
    expect((await daw.getProjectState()).master.fx).toEqual([]);
  });

  it.each(["hardstyle", "rawstyle"])("applies the shipped %s-1-loud with Kick and Lead tracks: nothing missing, Lead at its level", async (style) => {
    const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../../reaper");
    const presets = await loadPresets(path.join(root, "presets"));
    const mixes = await loadMixes(path.join(root, "mixes"), presets);
    const daw = new FakeDaw();
    const kick = await track(daw, "Kick");
    const lead = await track(daw, "Lead");
    const out = applyMix.outputSchema.parse(await applyMix.handler({ mix: `${style}-1-loud` }, { ...context(daw), mixes, presets }));
    expect(out.missing).toEqual([]);
    const state = await daw.getProjectState();
    expect(state.tracks.find((t) => t.id === kick)?.volumeDb).toBe(0);
    expect(state.tracks.find((t) => t.id === lead)?.volumeDb).toBe(style === "rawstyle" ? -7 : 0);
  });

  it("applies the shipped newstyle-1-loud with Kick and Bass tracks: nothing missing", async () => {
    const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../../reaper");
    const presets = await loadPresets(path.join(root, "presets"));
    const mixes = await loadMixes(path.join(root, "mixes"), presets);
    const daw = new FakeDaw();
    const kick = await track(daw, "Kick");
    const bass = await track(daw, "Bass");
    const out = applyMix.outputSchema.parse(await applyMix.handler({ mix: "newstyle-1-loud" }, { ...context(daw), mixes, presets }));
    expect(out.missing).toEqual([]);
    const state = await daw.getProjectState();
    expect(state.tracks.find((t) => t.id === kick)?.volumeDb).toBe(0);
    expect(state.tracks.find((t) => t.id === bass)?.volumeDb).toBe(0);
  });

  it("refuses with out_of_range and changes nothing when the master already has FX", async () => {
    const daw = new FakeDaw();
    await track(daw, "Bass");
    await applyFxChain.handler({ trackId: FAKE_MASTER_ID, preset: "limiter_loud" }, context(daw));
    const before = daw.calls.length;
    await expect(applyMix.handler({ mix: "loud-mix" }, context(daw))).rejects.toMatchObject({ code: "out_of_range" });
    expect(daw.calls.slice(before).some((c) => c.method === "applyMix")).toBe(false);
    expect((await daw.getProjectState()).master.fx).toHaveLength(1);
  });

  it("needs a DAW", async () => {
    await expect(applyMix.handler({ mix: "demo-mix" }, context())).rejects.toMatchObject({ code: "daw_unavailable" });
    expect(applyMix.risk).toBe("write");
  });
});

describe("master as a track", () => {
  it("get_project_state returns the master and apply_fx_chain and set_track_volume accept its id", async () => {
    const daw = new FakeDaw();
    const state = getProjectState.outputSchema.parse(await getProjectState.handler({}, context(daw)));
    expect(state.master).toEqual({ id: FAKE_MASTER_ID, volumeDb: 0, fx: [] });
    const applied = await applyFxChain.handler({ trackId: FAKE_MASTER_ID, preset: "limiter_loud" }, context(daw));
    expect(applied.trackId).toBe(FAKE_MASTER_ID);
    expect((await daw.getProjectState()).master.fx).toHaveLength(1);
    await setTrackVolume.handler({ trackId: FAKE_MASTER_ID, volumeDb: -2 }, context(daw));
    expect((await daw.getProjectState()).master.volumeDb).toBe(-2);
  });
});

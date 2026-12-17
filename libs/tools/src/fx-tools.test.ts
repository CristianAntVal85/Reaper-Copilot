import path from "node:path";
import { fileURLToPath } from "node:url";
import type { Preset } from "@reaper-copilot/core";
import { FakeAnalyzer, FakeDaw, FakeStorage } from "@reaper-copilot/testing";
import { beforeAll, describe, expect, it } from "vitest";
import { applyFxChain } from "./apply-fx-chain.ts";
import { listPresets } from "./list-presets.ts";
import { loadPresets } from "./presets.ts";
import type { ToolContext } from "./tool-definition.ts";

const PRESET_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../../reaper/presets");

let presets: Preset[];
beforeAll(async () => {
  presets = await loadPresets(PRESET_DIR);
});

function context(daw?: FakeDaw, withPresets = true): ToolContext {
  return {
    workspaceRoot: "/tmp",
    analyzer: new FakeAnalyzer(),
    storage: new FakeStorage(),
    log: () => {},
    ...(daw ? { daw } : {}),
    ...(withPresets ? { presets } : {}),
  };
}

async function trackOf(daw: FakeDaw): Promise<string> {
  await daw.importAudio("/tmp/a.wav" as never);
  return (await daw.getProjectState()).tracks[0]!.id;
}

describe("list_presets", () => {
  it("lists ids, descriptions and knobs, and is a read tool", async () => {
    expect(listPresets.risk).toBe("read");
    const out = listPresets.outputSchema.parse(await listPresets.handler({}, context()));
    expect(out.presets.map((p) => p.id)).toContain("distortion_hard");
    expect(out.presets.find((p) => p.id === "distortion_hard")?.knobs["drive"]).toMatchObject({ min: 0, max: 90, default: 60 });
  });

  it("filters by style: tagged plus generic, nothing else", async () => {
    const all = listPresets.outputSchema.parse(await listPresets.handler({}, context()));
    expect(all.presets.length).toBe(presets.length);
    expect(all.presets.find((p) => p.id === "vital_kick")?.styles).toEqual(["hardcore"]);
    expect(all.presets.find((p) => p.id === "eq_lowcut")?.styles).toEqual([]);
    const hardcore = listPresets.outputSchema.parse(await listPresets.handler({ style: "hardcore" }, context()));
    expect(hardcore.presets.every((p) => p.styles.length === 0 || p.styles.includes("hardcore"))).toBe(true);
    expect(hardcore.presets.map((p) => p.id)).not.toContain("vital_kick_newstyle");
    const newstyle = listPresets.outputSchema.parse(await listPresets.handler({ style: "newstyle" }, context()));
    expect(newstyle.presets.length).toBeGreaterThan(0);
    expect(newstyle.presets.every((p) => p.styles.length === 0 || p.styles.includes("newstyle"))).toBe(true);
    expect(newstyle.presets.map((p) => p.id)).toContain("eq_lowcut");
    expect(newstyle.presets.map((p) => p.id)).toContain("vital_kick_newstyle");
    expect(newstyle.presets.map((p) => p.id)).toContain("vital_bass_newstyle");
    expect(newstyle.presets.map((p) => p.id)).not.toContain("vital_kick");
  });

  it("style uptempo excludes the other styles' kicks and includes its own", async () => {
    const uptempo = listPresets.outputSchema.parse(await listPresets.handler({ style: "uptempo" }, context()));
    const ids = uptempo.presets.map((p) => p.id);
    for (const other of ["vital_kick_hardstyle", "vital_kick_rawstyle", "vital_kick_newstyle", "vital_kick_tail"]) expect(ids).not.toContain(other);
    expect(ids).toContain("vital_kick_uptempo");
    for (const own of ["vital_kick_click", "vital_kick_punch_uptempo", "vital_kick_sub_uptempo", "vital_kick_tail_uptempo"]) expect(ids).toContain(own);
  });

  it("is empty without presets", async () => {
    expect(await listPresets.handler({}, context(undefined, false))).toEqual({ presets: [] });
  });
});

describe("apply_fx_chain", () => {
  it("rejects an out-of-range or unknown knob without calling the DAW", async () => {
    const daw = new FakeDaw();
    const trackId = await trackOf(daw);
    const before = daw.calls.length;
    await expect(
      applyFxChain.handler({ trackId, preset: "distortion_hard", knobs: { drive: 95 } }, context(daw)),
    ).rejects.toMatchObject({ code: "out_of_range" });
    await expect(
      applyFxChain.handler({ trackId, preset: "distortion_hard", knobs: { nope: 1 } }, context(daw)),
    ).rejects.toMatchObject({ code: "out_of_range" });
    expect(daw.calls.length).toBe(before);
  });

  it("reports an unknown preset and a missing DAW", async () => {
    const daw = new FakeDaw();
    const trackId = await trackOf(daw);
    await expect(applyFxChain.handler({ trackId, preset: "nope" }, context(daw))).rejects.toMatchObject({
      code: "preset_not_found",
    });
    await expect(applyFxChain.handler({ trackId, preset: "nope" }, context())).rejects.toMatchObject({
      code: "daw_unavailable",
    });
  });

  it("passes an option parameter to the chain as { name, option }", async () => {
    const daw = new FakeDaw();
    const trackId = await trackOf(daw);
    const preset: Preset = {
      id: "synth",
      description: "d",
      fx: [{ plugin: "Vital (Vital Audio)", params: { "Filter 1 On": { option: "On" }, Level: { value: 0.5 } } }],
      knobs: {},
    };
    const out = applyFxChain.outputSchema.parse(
      await applyFxChain.handler({ trackId, preset: "synth" }, { ...context(daw), presets: [preset] }),
    );
    expect(daw.calls.at(-1)?.args[1]).toMatchObject([
      { plugin: "Vital (Vital Audio)", params: [{ name: "Filter 1 On", option: "On" }, { name: "Level", value: 0.5 }] },
    ]);
    expect(out.fx[0]?.params[0]).toEqual({ name: "Filter 1 On", text: "On" });
  });

  it("passes a Vital preset's state to the chain and returns the state read back; other FX give null", async () => {
    const daw = new FakeDaw();
    const trackId = await trackOf(daw);
    const state = { modulations: [{ source: "env_2" as const, destination: "filter_1_cutoff" as const }], wavetables: { osc1: "sine" as const } };
    const preset: Preset = {
      id: "synth",
      description: "d",
      fx: [
        { plugin: "Vital (Vital Audio)", params: {}, state },
        { plugin: "ReaLimit (Cockos)", params: { Ceiling: { value: -1 } } },
      ],
      knobs: {},
    };
    const out = applyFxChain.outputSchema.parse(
      await applyFxChain.handler({ trackId, preset: "synth" }, { ...context(daw), presets: [preset] }),
    );
    expect(daw.calls.at(-1)?.args[1]).toMatchObject([{ plugin: "Vital (Vital Audio)", state }, { plugin: "ReaLimit (Cockos)" }]);
    expect((daw.calls.at(-1)?.args[1] as { state?: unknown }[])[1]).not.toHaveProperty("state");
    expect(out.fx.map((f) => f.state)).toEqual([state, null]);
  });

  it("resolves knobs and defaults into a concrete chain", async () => {
    const daw = new FakeDaw();
    const trackId = await trackOf(daw);
    const out = applyFxChain.outputSchema.parse(
      await applyFxChain.handler({ trackId, preset: "distortion_hard", knobs: { drive: 80 } }, context(daw)),
    );
    expect(out.preset).toBe("distortion_hard");
    const call = daw.calls.at(-1);
    expect(call?.method).toBe("applyFxChain");
    expect(call?.args[1]).toEqual([
      { plugin: "JS: Waveshaping Distortion", params: [{ name: "Distortion (%)", value: 80 }], config: [] },
      {
        plugin: "ReaLimit (Cockos)",
        params: [
          { name: "Threshold", value: -6 },
          { name: "Ceiling", value: -0.3 },
        ],
        config: [],
      },
    ]);
    expect(applyFxChain.risk).toBe("write");
  });

  it("sends the preset config to the DAW and returns it", async () => {
    const daw = new FakeDaw();
    const trackId = await trackOf(daw);
    const out = applyFxChain.outputSchema.parse(await applyFxChain.handler({ trackId, preset: "eq_lowcut" }, context(daw)));
    expect((daw.calls.at(-1)?.args[1] as { config: unknown }[])[0]?.config).toEqual([{ name: "BANDENABLED4", value: "1" }]);
    expect(out.fx[0]?.config).toEqual([{ name: "BANDENABLED4", value: "1" }]);
  });
});

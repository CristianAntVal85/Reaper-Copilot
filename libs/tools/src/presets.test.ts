import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, describe, expect, it } from "vitest";
import { loadPresets } from "./presets.ts";

const PRESET_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../../reaper/presets");

const valid = {
  id: "demo",
  description: "d",
  fx: [{ plugin: "ReaLimit (Cockos)", params: { Threshold: { knob: "t" } } }],
  knobs: { t: { description: "t", unit: "dB", min: -12, max: 0, default: -6 } },
};

let dir: string | undefined;
afterEach(async () => {
  if (dir) await rm(dir, { recursive: true, force: true });
  dir = undefined;
});

async function dirWith(files: Record<string, unknown>): Promise<string> {
  dir = await mkdtemp(path.join(tmpdir(), "rca-presets-"));
  for (const [name, body] of Object.entries(files)) {
    await writeFile(path.join(dir, name), typeof body === "string" ? body : JSON.stringify(body));
  }
  return dir;
}

describe("loadPresets", () => {
  it("loads the shipped presets", async () => {
    const presets = await loadPresets(PRESET_DIR);
    expect(presets.map((p) => p.id)).toEqual([
      "distortion_hard",
      "eq_high_boost",
      "eq_lowcut",
      "eq_sub_boost",
      "limiter_loud",
      "master_loud",
      "reasynth_basic",
      "vital_bass",
      "vital_bass_newstyle",
      "vital_hard_lead",
      "vital_hard_lead_uptempo",
      "vital_hardcore_bass",
      "vital_hat_open",
      "vital_kick",
      "vital_kick_click",
      "vital_kick_hardstyle",
      "vital_kick_newstyle",
      "vital_kick_punch",
      "vital_kick_punch_uptempo",
      "vital_kick_rawstyle",
      "vital_kick_sub_uptempo",
      "vital_kick_tail",
      "vital_kick_tail_uptempo",
      "vital_lead",
      "vital_lead_hardstyle",
      "vital_pad",
      "vital_pluck",
      "vital_reese",
      "vital_riser",
      "vital_screech_rawstyle",
      "vital_snare",
      "vital_sub",
      "vital_wobble",
    ]);
  });

  it("loads master_loud: generic, waveshaper then limiter, three knobs", async () => {
    const preset = (await loadPresets(PRESET_DIR)).find((p) => p.id === "master_loud");
    expect(preset?.styles).toBeUndefined();
    expect(preset?.fx.map((f) => f.plugin)).toEqual(["JS: Waveshaping Distortion", "ReaLimit (Cockos)"]);
    expect(Object.keys(preset?.knobs ?? {})).toEqual(["drive", "threshold", "ceiling"]);
    expect(preset?.description).toContain("Measured on");
  });

  it("loads the style leads with their knobs and style filters; uptempo has its brighter vital_hard_lead_uptempo", async () => {
    const presets = await loadPresets(PRESET_DIR);
    const get = (id: string) => presets.find((p) => p.id === id);
    expect(get("vital_lead_hardstyle")).toMatchObject({ styles: ["hardstyle"] });
    expect(Object.keys(get("vital_lead_hardstyle")?.knobs ?? {})).toEqual(["detune", "cutoff", "drive", "release"]);
    for (const id of ["vital_lead_hardstyle", "vital_screech_rawstyle"]) {
      expect(get(id)?.description).toContain("Measured with the defaults");
      expect(get(id)?.description).not.toContain("Provisional");
    }
    expect(get("vital_screech_rawstyle")).toMatchObject({ styles: ["rawstyle"] });
    expect(Object.keys(get("vital_screech_rawstyle")?.knobs ?? {})).toEqual(["drive", "cutoff", "resonance", "wobble"]);
    expect(get("vital_screech_rawstyle")?.fx[0]?.state?.modulations).toEqual([{ source: "lfo_1", destination: "filter_1_cutoff" }]);
    expect(get("vital_hard_lead")?.styles).toEqual(["hardcore"]);
    expect(get("vital_hard_lead_uptempo")).toMatchObject({ styles: ["uptempo"], knobs: { cutoff: { default: 60 }, drive: { default: 14 } } });
    const forStyle = (style: string) => presets.filter((p) => p.styles?.includes(style as never)).map((p) => p.id);
    expect(forStyle("hardstyle")).toContain("vital_lead_hardstyle");
    expect(forStyle("rawstyle")).toContain("vital_screech_rawstyle");
    expect(forStyle("uptempo")).toContain("vital_hard_lead_uptempo");
    expect(forStyle("uptempo")).not.toContain("vital_hard_lead");
    expect(forStyle("newstyle")).not.toContain("vital_hard_lead");
  });

  it("loads a valid file", async () => {
    expect((await loadPresets(await dirWith({ "demo.json": valid }))).map((p) => p.id)).toEqual(["demo"]);
  });

  it("fails on a knob that is used but not defined", async () => {
    await expect(loadPresets(await dirWith({ "demo.json": { ...valid, knobs: {} } }))).rejects.toThrow(/demo\.json/);
  });

  it("fails on a plugin outside the allowed list", async () => {
    const bad = { ...valid, fx: [{ plugin: "C:\\evil\\x.dll", params: { Threshold: { knob: "t" } } }] };
    await expect(loadPresets(await dirWith({ "demo.json": bad }))).rejects.toThrow(/demo\.json/);
  });

  it("accepts an allowed config and rejects a key, plugin or value outside the list", async () => {
    const eq = (config: Record<string, string>, plugin = "ReaEQ (Cockos)") => ({
      ...valid,
      fx: [{ plugin, params: { Threshold: { knob: "t" } }, config }],
    });
    await expect(loadPresets(await dirWith({ "demo.json": eq({ BANDENABLED4: "1" }) }))).resolves.toHaveLength(1);
    await expect(loadPresets(await dirWith({ "demo.json": eq({ FOO: "1" }) }))).rejects.toThrow(/demo\.json/);
    await expect(loadPresets(await dirWith({ "demo.json": eq({ BANDENABLED4: "2" }) }))).rejects.toThrow(/demo\.json/);
    await expect(loadPresets(await dirWith({ "demo.json": eq({ BANDENABLED4: "1" }, "ReaLimit (Cockos)") }))).rejects.toThrow(
      /demo\.json/,
    );
  });

  it("accepts Vital state and rejects it elsewhere or outside the lists", async () => {
    const fx = (plugin: string, state: unknown) => ({ ...valid, fx: [{ plugin, params: {}, state }], knobs: {} });
    const ok = { modulations: [{ source: "env_2", destination: "filter_1_cutoff" }], wavetables: { osc1: "sine" } };
    expect((await loadPresets(await dirWith({ "demo.json": fx("Vital (Vital Audio)", ok) })))[0]?.fx[0]?.state).toEqual(ok);
    await expect(loadPresets(await dirWith({ "demo.json": fx("ReaEQ (Cockos)", ok) }))).rejects.toThrow(/demo\.json/);
    const far = { modulations: [{ source: "env_2", destination: "nope" }] };
    await expect(loadPresets(await dirWith({ "demo.json": fx("Vital (Vital Audio)", far) }))).rejects.toThrow(/demo\.json/);
  });

  it("fails when the id differs from the file name", async () => {
    await expect(loadPresets(await dirWith({ "other.json": valid }))).rejects.toThrow(/other\.json/);
  });

  it("fails on malformed JSON and on a missing directory", async () => {
    await expect(loadPresets(await dirWith({ "demo.json": "{" }))).rejects.toThrow(/demo\.json/);
    await expect(loadPresets(path.join(tmpdir(), "rca-no-such-dir"))).rejects.toThrow();
  });
});

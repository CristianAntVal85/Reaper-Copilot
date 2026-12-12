import { readFileSync } from "node:fs";
import {
  ALLOWED_FX_PLUGINS,
  FX_CHAIN_MAX,
  FX_CONFIG_MAX,
  FX_PARAMS_MAX,
  VITAL_MOD_DESTINATIONS,
  VITAL_MOD_SOURCES,
  VITAL_MODULATIONS_MAX,
  REGIONS_MAX,
  MIDI_CLIPS_MAX,
  MIDI_CLIP_NOTES_MAX,
  MIDI_CLIPS_NOTES_TOTAL_MAX,
  MIDI_CLIP_BEATS_MAX,
  MIDI_CLIP_START_QN_MAX,
  REGIONS_LIST_MAX,
  REGION_NAME_READ_MAX,
  STRUCTURE_MAX_BARS,
  SECTION_ROLES,
  VITAL_WAVETABLES,
} from "@reaper-copilot/core";
import { describe, expect, it } from "vitest";
import { BRIDGE_PROTOCOL_VERSION } from "./protocol.ts";

const bridgeUrl = new URL("../../../../reaper/bridge/bridge.lua", import.meta.url);

/** Keys of the FX_ALLOWED table in bridge.lua. */
function bridgeAllowedPlugins(lua: string): string[] {
  const block = /local FX_ALLOWED = \{([\s\S]*?)\n\}/.exec(lua);
  if (!block?.[1]) throw new Error("FX_ALLOWED not found in bridge.lua");
  return [...block[1].matchAll(/\["([^"]+)"\]\s*=\s*true/g)].map((m) => m[1] as string);
}

describe("bridge FX_ALLOWED parity", () => {
  it("matches ALLOWED_FX_PLUGINS", () => {
    const lua = bridgeAllowedPlugins(readFileSync(bridgeUrl, "utf8"));
    expect([...lua].sort()).toEqual([...ALLOWED_FX_PLUGINS].sort());
  });

  it("detects a plugin removed on one side", () => {
    const lua = readFileSync(bridgeUrl, "utf8").replace(/\s*\["ReaEQ \(Cockos\)"\] = true,/, "");
    expect([...bridgeAllowedPlugins(lua)].sort()).not.toEqual([...ALLOWED_FX_PLUGINS].sort());
  });
});

describe("bridge FX size caps parity", () => {
  it("matches the core constants", () => {
    const lua = readFileSync(bridgeUrl, "utf8");
    const read = (name: string) => Number(new RegExp(`local ${name} = (\\d+)`).exec(lua)?.[1]);
    expect(read("FX_CHAIN_MAX")).toBe(FX_CHAIN_MAX);
    expect(read("FX_PARAMS_MAX")).toBe(FX_PARAMS_MAX);
    expect(read("FX_CONFIG_MAX")).toBe(FX_CONFIG_MAX);
    expect(read("FX_OPTION_MAX")).toBe(64);
  });

  it("enforces the caps in apply_fx_chain", () => {
    const lua = readFileSync(bridgeUrl, "utf8");
    expect(lua).toMatch(/#chain > FX_CHAIN_MAX/);
    expect(lua).toMatch(/#entry\.params > FX_PARAMS_MAX/);
    expect(lua).toMatch(/#entry\.config > FX_CONFIG_MAX/);
    expect(lua).toMatch(/#p\.option > FX_OPTION_MAX/);
  });
});

/** Names of a `local <name> = { "a", "b" }` list in bridge.lua. */
function bridgeList(lua: string, name: string): string[] {
  const block = new RegExp(`local ${name} = \\{([\\s\\S]*?)\\}`).exec(lua);
  if (!block?.[1]) throw new Error(`${name} not found in bridge.lua`);
  return [...block[1].matchAll(/"([^"]+)"/g)].map((m) => m[1] as string);
}

const vitalLists = [
  ["VITAL_SOURCES", VITAL_MOD_SOURCES],
  ["VITAL_DESTINATIONS", VITAL_MOD_DESTINATIONS],
  ["VITAL_WAVETABLES", VITAL_WAVETABLES],
] as const;

describe("bridge Vital lists parity", () => {
  it.each(vitalLists)("%s matches core", (name, list) => {
    const lua = readFileSync(bridgeUrl, "utf8");
    expect(bridgeList(lua, name)).toEqual([...list]);
  });

  it.each(vitalLists)("%s detects a name removed on one side", (name, list) => {
    const first = list[0];
    const lua = readFileSync(bridgeUrl, "utf8").replace(new RegExp(`(local ${name} = \\{\\s*)"${first}",\\s*`), "$1");
    expect(bridgeList(lua, name)).not.toEqual([...list]);
  });

  it("matches the modulation cap", () => {
    const lua = readFileSync(bridgeUrl, "utf8");
    expect(Number(/local VITAL_MODULATIONS_MAX = (\d+)/.exec(lua)?.[1])).toBe(VITAL_MODULATIONS_MAX);
  });
});

describe("bridge section roles parity", () => {
  it("matches SECTION_ROLES and REGIONS_MAX", () => {
    const lua = readFileSync(bridgeUrl, "utf8");
    expect(bridgeList(lua, "SECTION_ROLES")).toEqual([...SECTION_ROLES]);
    expect(Number(/local REGIONS_MAX = (\d+)/.exec(lua)?.[1])).toBe(REGIONS_MAX);
    expect(Number(/local REGIONS_LIST_MAX = (\d+)/.exec(lua)?.[1])).toBe(REGIONS_LIST_MAX);
    expect(Number(/local REGION_NAME_READ_MAX = (\d+)/.exec(lua)?.[1])).toBe(REGION_NAME_READ_MAX);
    expect(Number(/local REGION_QN_MAX = (\d+)/.exec(lua)?.[1])).toBe(STRUCTURE_MAX_BARS * 12);
  });

  it("has a colour for every role", () => {
    const lua = readFileSync(bridgeUrl, "utf8");
    const block = /local ROLE_COLORS = \{([\s\S]*?)\n\}/.exec(lua)?.[1] ?? "";
    for (const role of SECTION_ROLES) expect(block).toMatch(new RegExp(`\\b${role} = \\{`));
  });

  it("detects a role removed on one side", () => {
    const lua = readFileSync(bridgeUrl, "utf8").replace(/"intro",\s*/, "");
    expect(bridgeList(lua, "SECTION_ROLES")).not.toEqual([...SECTION_ROLES]);
  });
});

describe("bridge protocol parity", () => {
  it("matches BRIDGE_PROTOCOL_VERSION", () => {
    const lua = readFileSync(bridgeUrl, "utf8");
    expect(Number(/local PROTOCOL = (\d+)/.exec(lua)?.[1])).toBe(BRIDGE_PROTOCOL_VERSION);
  });
});

describe("bridge MIDI clip caps parity", () => {
  it("matches the core constants", () => {
    const lua = readFileSync(bridgeUrl, "utf8");
    const read = (name: string) => Number(new RegExp(`local ${name} = (\\d+)`).exec(lua)?.[1]);
    expect(read("MIDI_CLIPS_MAX")).toBe(MIDI_CLIPS_MAX);
    expect(read("MIDI_CLIP_NOTES_MAX")).toBe(MIDI_CLIP_NOTES_MAX);
    expect(read("MIDI_CLIPS_NOTES_TOTAL_MAX")).toBe(MIDI_CLIPS_NOTES_TOTAL_MAX);
    expect(read("MIDI_CLIP_BEATS_MAX")).toBe(MIDI_CLIP_BEATS_MAX);
    expect(read("MIDI_CLIP_START_QN_MAX")).toBe(MIDI_CLIP_START_QN_MAX);
  });

  it("enforces the caps before touching the project", () => {
    const lua = readFileSync(bridgeUrl, "utf8");
    const body = /function methods\.create_midi_clips[\s\S]*?\nend\n/.exec(lua)?.[0] ?? "";
    expect(body).toMatch(/number_param\(c, "startQn", 0, MIDI_CLIP_START_QN_MAX\)/);
    expect(body).toMatch(/#clips > MIDI_CLIPS_MAX/);
    expect(body).toMatch(/#notes > MIDI_CLIP_NOTES_MAX/);
    expect(body).toMatch(/total > MIDI_CLIPS_NOTES_TOTAL_MAX/);
    expect(body.indexOf("total > MIDI_CLIPS_NOTES_TOTAL_MAX")).toBeLessThan(body.indexOf("InsertTrackAtIndex"));
  });
});

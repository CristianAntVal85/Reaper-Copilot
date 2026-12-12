import { readFileSync } from "node:fs";
import { ALLOWED_FX_PLUGINS, FX_CHAIN_MAX, FX_CONFIG_MAX, FX_PARAMS_MAX } from "@reaper-copilot/core";
import { describe, expect, it } from "vitest";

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

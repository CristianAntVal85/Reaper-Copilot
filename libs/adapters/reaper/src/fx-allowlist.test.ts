import { readFileSync } from "node:fs";
import { ALLOWED_FX_PLUGINS } from "@reaper-copilot/core";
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

import type { Preset } from "@reaper-copilot/core";
import { describe, expect, it } from "vitest";
import { validateKnobs } from "./apply-fx-chain.ts";

const preset = { id: "p", knobs: { drive: { min: 0, max: 90, default: 60 } }, fx: [] } as unknown as Preset;

function code(fn: () => void): unknown {
  try {
    fn();
  } catch (e) {
    return (e as { code?: unknown }).code;
  }
  return undefined;
}

describe("validateKnobs", () => {
  it("accepts known knobs within range, including the limits", () => {
    expect(() => validateKnobs(preset, { drive: 0 })).not.toThrow();
    expect(() => validateKnobs(preset, { drive: 90 })).not.toThrow();
    expect(() => validateKnobs(preset, {})).not.toThrow();
  });

  it("rejects an unknown knob", () => {
    expect(code(() => validateKnobs(preset, { nope: 1 }))).toBe("out_of_range");
  });

  it("rejects a value out of range", () => {
    expect(code(() => validateKnobs(preset, { drive: 91 }))).toBe("out_of_range");
    expect(code(() => validateKnobs(preset, { drive: -1 }))).toBe("out_of_range");
  });

  it("rejects prototype-style keys", () => {
    const knobs = JSON.parse('{"__proto__": 1}') as Record<string, number>;
    expect(code(() => validateKnobs(preset, knobs))).toBe("out_of_range");
    expect(code(() => validateKnobs(preset, { constructor: 1 }))).toBe("out_of_range");
  });
});

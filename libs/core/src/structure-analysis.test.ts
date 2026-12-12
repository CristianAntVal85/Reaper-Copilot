import { describe, expect, it } from "vitest";
import { StructureAnalysisSchema } from "./structure-analysis.ts";

const section = { role: "drop", startBar: 1, bars: 4, startSec: 0, endSec: 5, energyDb: 1, subDb: 2, midDb: -3 };
const base = {
  schemaVersion: 1,
  file: { sha256: "a".repeat(64), durationSec: 5 },
  bpm: 190,
  beatsPerBar: 4,
  firstDownbeatSec: 0.1,
  sections: [section],
};

describe("StructureAnalysisSchema", () => {
  it("accepts a valid analysis", () => {
    expect(StructureAnalysisSchema.safeParse(base).success).toBe(true);
  });

  it("rejects an unknown role, a zero-bar section, 33 sections and non-finite numbers", () => {
    const bad = (patch: object) => StructureAnalysisSchema.safeParse({ ...base, ...patch }).success;
    expect(bad({ sections: [{ ...section, role: "chorus" }] })).toBe(false);
    expect(bad({ sections: [{ ...section, bars: 0 }] })).toBe(false);
    expect(bad({ sections: Array.from({ length: 33 }, () => section) })).toBe(false);
    expect(bad({ sections: Array.from({ length: 32 }, () => section) })).toBe(true);
    expect(bad({ bpm: Number.NaN })).toBe(false);
    expect(bad({ beatsPerBar: 3 })).toBe(false);
    expect(bad({ extra: 1 })).toBe(false);
  });
});

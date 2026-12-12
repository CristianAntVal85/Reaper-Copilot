import { describe, expect, it } from "vitest";
import { StructureSchema } from "./structure.ts";

const section = { name: "Intro", bars: 8, role: "intro" };
const base = { id: "demo", description: "d", sections: [section] };

describe("StructureSchema", () => {
  it("defaults beatsPerBar to 4", () => {
    expect(StructureSchema.parse(base).beatsPerBar).toBe(4);
  });

  it("rejects a section of 65 bars", () => {
    expect(StructureSchema.safeParse({ ...base, sections: [{ ...section, bars: 65 }] }).success).toBe(false);
    expect(StructureSchema.safeParse({ ...base, sections: [{ ...section, bars: 64 }] }).success).toBe(true);
  });

  it("rejects 33 sections", () => {
    const sections = Array.from({ length: 33 }, () => ({ ...section, bars: 1 }));
    expect(StructureSchema.safeParse({ ...base, sections }).success).toBe(false);
    expect(StructureSchema.safeParse({ ...base, sections: sections.slice(0, 32) }).success).toBe(true);
  });

  it("rejects 257 bars in total and accepts 256", () => {
    const sections = (last: number) => [
      { ...section, bars: 64 },
      { ...section, bars: 64 },
      { ...section, bars: 64 },
      { ...section, bars: 64 },
      { ...section, bars: last },
    ];
    expect(StructureSchema.safeParse({ ...base, sections: sections(1) }).success).toBe(false);
    expect(StructureSchema.safeParse({ ...base, sections: sections(0) }).success).toBe(false); // bars >= 1
    expect(StructureSchema.safeParse({ ...base, sections: sections(1).slice(0, 4) }).success).toBe(true);
  });

  it("rejects an unknown role", () => {
    expect(StructureSchema.safeParse({ ...base, sections: [{ ...section, role: "solo" }] }).success).toBe(false);
  });

  it("rejects a name with a control character", () => {
    expect(StructureSchema.safeParse({ ...base, sections: [{ ...section, name: "In\ntro" }] }).success).toBe(false);
    expect(StructureSchema.safeParse({ ...base, sections: [{ ...section, name: "" }] }).success).toBe(false);
  });

  it("rejects unknown keys", () => {
    expect(StructureSchema.safeParse({ ...base, sections: [{ ...section, sound: "kick" }] }).success).toBe(false);
  });
});

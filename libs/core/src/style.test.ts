import { describe, expect, it } from "vitest";
import { ArrangementSchema } from "./pattern.ts";
import { PresetSchema } from "./daw.ts";
import { StructureSchema } from "./structure.ts";
import { StylesSchema } from "./style.ts";

const fx = { plugin: "p", params: {} };
const bases = {
  preset: { schema: PresetSchema, value: { id: "x", description: "d", fx: [fx], knobs: {} } },
  arrangement: {
    schema: ArrangementSchema,
    value: { id: "demo", description: "d", part: "kick", trackName: "Kick", presets: ["vital_kick"], roles: { drop: "demo" } },
  },
  structure: { schema: StructureSchema, value: { id: "demo", description: "d", sections: [{ name: "Intro", bars: 8, role: "intro" }] } },
};

describe("StylesSchema", () => {
  it("accepts 1 to 5 distinct known styles", () => {
    expect(StylesSchema.safeParse(["newstyle"]).success).toBe(true);
    expect(StylesSchema.safeParse(["hardcore", "hardstyle", "rawstyle", "uptempo", "newstyle"]).success).toBe(true);
  });

  it("rejects an empty list, repeats and unknown styles", () => {
    expect(StylesSchema.safeParse([]).success).toBe(false);
    expect(StylesSchema.safeParse(["hardcore", "hardcore"]).success).toBe(false);
    expect(StylesSchema.safeParse(["techno"]).success).toBe(false);
  });
});

describe.each(Object.entries(bases))("styles on %s", (_name, { schema, value }) => {
  it("is optional", () => {
    expect(schema.safeParse(value).success).toBe(true);
  });

  it("accepts valid styles", () => {
    expect(schema.safeParse({ ...value, styles: ["hardcore", "newstyle"] }).success).toBe(true);
  });

  it("rejects an unknown style, a repeat and an empty list", () => {
    expect(schema.safeParse({ ...value, styles: ["techno"] }).success).toBe(false);
    expect(schema.safeParse({ ...value, styles: ["rawstyle", "rawstyle"] }).success).toBe(false);
    expect(schema.safeParse({ ...value, styles: [] }).success).toBe(false);
  });
});

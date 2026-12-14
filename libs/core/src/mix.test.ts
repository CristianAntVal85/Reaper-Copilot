import { describe, expect, it } from "vitest";
import { MixSchema } from "./mix.ts";

const mix = { id: "hardcore-2-clean", description: "d", structure: "hardcore-2", levels: { Kick: -3, "Lead 1": 0 } };

describe("MixSchema", () => {
  it("accepts a mix", () => {
    expect(MixSchema.safeParse(mix).success).toBe(true);
  });

  it("accepts a mix with and without master, and rejects extra master fields", () => {
    const master = { preset: "limiter_loud", knobs: { threshold: -6 } };
    expect(MixSchema.safeParse({ ...mix, master }).success).toBe(true);
    expect(MixSchema.safeParse({ ...mix, master: { preset: "limiter_loud" } }).success).toBe(true);
    expect(MixSchema.safeParse({ ...mix, master: { knobs: {} } }).success).toBe(false);
    expect(MixSchema.safeParse({ ...mix, master: { ...master, extra: 1 } }).success).toBe(false);
    expect(MixSchema.safeParse({ ...mix, master: { preset: "p", knobs: { a: Infinity } } }).success).toBe(false);
  });

  it("rejects an empty mix and more than 64 levels", () => {
    expect(MixSchema.safeParse({ ...mix, levels: {} }).success).toBe(false);
    const many = (n: number) => Object.fromEntries(Array.from({ length: n }, (_, i) => [`t${i}`, 0]));
    expect(MixSchema.safeParse({ ...mix, levels: many(64) }).success).toBe(true);
    expect(MixSchema.safeParse({ ...mix, levels: many(65) }).success).toBe(false);
  });

  it("rejects levels out of range or not finite, and bad track names", () => {
    for (const bad of [-60.5, 6.5, Number.NaN, Number.POSITIVE_INFINITY]) {
      expect(MixSchema.safeParse({ ...mix, levels: { Kick: bad } }).success).toBe(false);
    }
    expect(MixSchema.safeParse({ ...mix, levels: { Kick: -60, Lead: 6 } }).success).toBe(true);
    expect(MixSchema.safeParse({ ...mix, levels: { "": 0 } }).success).toBe(false);
    expect(MixSchema.safeParse({ ...mix, levels: { "a\nb": 0 } }).success).toBe(false);
    expect(MixSchema.safeParse({ ...mix, levels: { ["x".repeat(41)]: 0 } }).success).toBe(false);
  });

  it("rejects a bad id, an empty description and unknown keys", () => {
    expect(MixSchema.safeParse({ ...mix, id: "Bad Id" }).success).toBe(false);
    expect(MixSchema.safeParse({ ...mix, description: "" }).success).toBe(false);
    expect(MixSchema.safeParse({ ...mix, extra: 1 }).success).toBe(false);
  });

  it("accepts optional styles and rejects unknown, repeated or empty ones", () => {
    expect(MixSchema.safeParse({ ...mix, styles: ["hardcore", "uptempo"] }).success).toBe(true);
    expect(MixSchema.safeParse({ ...mix, styles: ["techno"] }).success).toBe(false);
    expect(MixSchema.safeParse({ ...mix, styles: ["hardcore", "hardcore"] }).success).toBe(false);
    expect(MixSchema.safeParse({ ...mix, styles: [] }).success).toBe(false);
  });
});

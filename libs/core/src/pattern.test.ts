import { describe, expect, it } from "vitest";
import { ArrangementSchema, PatternBodySchema, PatternSchema } from "./pattern.ts";

const note = { beat: 0, length: 0.5, semitones: 0, velocity: 127 };
const pattern = { id: "demo", description: "d", part: "kick", bars: 1, octave: 1, notes: [note] };
const arrangement = { id: "demo", description: "d", part: "kick", trackName: "Kick", presets: ["vital_kick"], roles: { drop: "demo", intro: null } };

describe("PatternSchema", () => {
  it("accepts a valid pattern and defaults the velocity to 100", () => {
    expect(PatternSchema.safeParse(pattern).success).toBe(true);
    const bare = { beat: 0, length: 0.5, semitones: 0 };
    expect(PatternSchema.parse({ ...pattern, notes: [bare] }).notes[0]?.velocity).toBe(100);
  });

  it("rejects a note that ends outside the bars, and accepts one that ends exactly at the end", () => {
    expect(PatternSchema.safeParse({ ...pattern, notes: [{ ...note, beat: 3.75 }] }).success).toBe(false);
    expect(PatternSchema.safeParse({ ...pattern, notes: [{ ...note, beat: 3.5 }] }).success).toBe(true);
    expect(PatternBodySchema.safeParse({ bars: 1, octave: 1, notes: [{ ...note, beat: 4 }] }).success).toBe(false);
  });

  it("accepts 16 bars and rejects a note ending after 64 quarter notes", () => {
    expect(PatternSchema.safeParse({ ...pattern, bars: 16 }).success).toBe(true);
    expect(PatternSchema.safeParse({ ...pattern, bars: 16, notes: [{ ...note, beat: 0, length: 64 }] }).success).toBe(true);
    expect(PatternSchema.safeParse({ ...pattern, bars: 16, notes: [{ ...note, beat: 0, length: 64.5 }] }).success).toBe(false);
  });

  it("rejects 129 notes and accepts 128", () => {
    const notes = (n: number) => Array.from({ length: n }, () => ({ ...note, beat: 0, length: 0.1 }));
    expect(PatternSchema.safeParse({ ...pattern, bars: 4, notes: notes(129) }).success).toBe(false);
    expect(PatternSchema.safeParse({ ...pattern, bars: 4, notes: notes(128) }).success).toBe(true);
  });

  it("rejects an unknown part, unknown keys and bad ranges", () => {
    expect(PatternSchema.safeParse({ ...pattern, part: "vocal" }).success).toBe(false);
    expect(PatternSchema.safeParse({ ...pattern, sound: "x" }).success).toBe(false);
    expect(PatternSchema.safeParse({ ...pattern, bars: 17 }).success).toBe(false);
    expect(PatternSchema.safeParse({ ...pattern, notes: [{ ...note, semitones: 25 }] }).success).toBe(false);
    expect(PatternSchema.safeParse({ ...pattern, notes: [{ ...note, length: 0 }] }).success).toBe(false);
  });
});

describe("ArrangementSchema", () => {
  it("accepts the bass part in patterns and arrangements", () => {
    expect(PatternSchema.safeParse({ ...pattern, part: "bass" }).success).toBe(true);
    expect(ArrangementSchema.safeParse({ ...arrangement, part: "bass", trackName: "Bass" }).success).toBe(true);
  });

  it("accepts the hat and snare parts in patterns and arrangements", () => {
    for (const part of ["hat", "snare"]) {
      expect(PatternSchema.safeParse({ ...pattern, part }).success).toBe(true);
      expect(ArrangementSchema.safeParse({ ...arrangement, part, trackName: part }).success).toBe(true);
    }
  });

  it("accepts the fx part in patterns and arrangements", () => {
    expect(PatternSchema.safeParse({ ...pattern, part: "fx" }).success).toBe(true);
    expect(ArrangementSchema.safeParse({ ...arrangement, part: "fx", trackName: "Riser" }).success).toBe(true);
  });

  it("accepts the lead part in patterns and arrangements", () => {
    expect(PatternSchema.safeParse({ ...pattern, part: "lead" }).success).toBe(true);
    expect(ArrangementSchema.safeParse({ ...arrangement, part: "lead", trackName: "Lead" }).success).toBe(true);
  });

  it("accepts the pad part in patterns and arrangements", () => {
    expect(PatternSchema.safeParse({ ...pattern, part: "pad" }).success).toBe(true);
    expect(ArrangementSchema.safeParse({ ...arrangement, part: "pad", trackName: "Pad" }).success).toBe(true);
  });

  it("accepts a valid arrangement, with null as silence", () => {
    expect(ArrangementSchema.safeParse(arrangement).success).toBe(true);
  });

  it("rejects a track name with a control character or empty, and an unknown role", () => {
    expect(ArrangementSchema.safeParse({ ...arrangement, trackName: "Ki\nck" }).success).toBe(false);
    expect(ArrangementSchema.safeParse({ ...arrangement, trackName: "" }).success).toBe(false);
    expect(ArrangementSchema.safeParse({ ...arrangement, roles: { solo: "demo" } }).success).toBe(false);
  });

  it("rejects an unknown part, no presets, more than 4 presets and extra keys", () => {
    expect(ArrangementSchema.safeParse({ ...arrangement, part: "vocal" }).success).toBe(false);
    expect(ArrangementSchema.safeParse({ ...arrangement, presets: [] }).success).toBe(false);
    expect(ArrangementSchema.safeParse({ ...arrangement, presets: ["a", "b", "c", "d", "e"] }).success).toBe(false);
    expect(ArrangementSchema.safeParse({ ...arrangement, extra: 1 }).success).toBe(false);
  });
});

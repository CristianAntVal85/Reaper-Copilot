import { CopilotError, PatternBodySchema } from "@reaper-copilot/core";
import { describe, expect, it } from "vitest";
import { expandPattern } from "./expand-pattern.ts";

const four = PatternBodySchema.parse({
  bars: 1,
  octave: 1,
  notes: [0, 1, 2, 3].map((beat) => ({ beat, length: 0.5, semitones: 0 })),
});

describe("expandPattern", () => {
  it("repeats the pattern: 16 bars of a four-on-the-floor give 64 notes", () => {
    const notes = expandPattern(four, 16, "F");
    expect(notes).toHaveLength(64);
    expect(notes[0]).toEqual({ beat: 0, length: 0.5, pitch: 29, velocity: 100 });
    expect(notes[63]?.beat).toBe(63);
  });

  it("keeps a 64-quarter-note note whole in a 16-bar section and trims it in an 8-bar one", () => {
    const body = PatternBodySchema.parse({ bars: 16, octave: 3, notes: [{ beat: 0, length: 64, semitones: 0 }] });
    expect(expandPattern(body, 16, "G#")).toEqual([{ beat: 0, length: 64, pitch: 56, velocity: 100 }]);
    expect(expandPattern(body, 8, "G#")).toEqual([{ beat: 0, length: 32, pitch: 56, velocity: 100 }]);
  });

  it("maps roots to MIDI: F1 = 29, A1 = 33", () => {
    expect(expandPattern(four, 1, "F")[0]?.pitch).toBe(29);
    expect(expandPattern(four, 1, "A")[0]?.pitch).toBe(33);
  });

  it("adds semitones and keeps velocity", () => {
    const body = PatternBodySchema.parse({ bars: 1, octave: 1, notes: [{ beat: 0, length: 1, semitones: 12, velocity: 80 }] });
    expect(expandPattern(body, 1, "A")[0]).toMatchObject({ pitch: 45, velocity: 80 });
  });

  it("drops notes after the section end and trims the one that crosses it", () => {
    const body = PatternBodySchema.parse({
      bars: 2,
      octave: 1,
      notes: [{ beat: 0, length: 1, semitones: 0 }, { beat: 3, length: 4, semitones: 0 }, { beat: 6, length: 1, semitones: 0 }],
    });
    const notes = expandPattern(body, 1, "A");
    expect(notes).toEqual([
      { beat: 0, length: 1, pitch: 33, velocity: 100 },
      { beat: 3, length: 1, pitch: 33, velocity: 100 },
    ]);
  });

  it("uses a pattern longer than the section without repeating it", () => {
    const body = PatternBodySchema.parse({ bars: 4, octave: 1, notes: [{ beat: 8, length: 1, semitones: 0 }] });
    expect(expandPattern(body, 2, "A")).toEqual([]);
    expect(expandPattern(body, 8, "A").map((n) => n.beat)).toEqual([8, 24]);
  });

  it("rejects a pitch outside 0..127 with out_of_range", () => {
    const low = PatternBodySchema.parse({ bars: 1, octave: 0, notes: [{ beat: 0, length: 1, semitones: -24 }] });
    const high = PatternBodySchema.parse({ bars: 1, octave: 8, notes: [{ beat: 0, length: 1, semitones: 24 }] });
    for (const body of [low, high]) {
      expect(() => expandPattern(body, 1, "A")).toThrow(CopilotError);
      try {
        expandPattern(body, 1, "A");
      } catch (error) {
        expect((error as CopilotError).code).toBe("out_of_range");
      }
    }
  });
});

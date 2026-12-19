import { describe, expect, it } from "vitest";
import { PatternBodySchema } from "./pattern.ts";
import {
  riffToSections,
  SegmentSchema,
  SeparationResultSchema,
  STEM_NAMES,
  STEMS_MAX_SEGMENT_SEC,
  TranscriptionResultSchema,
  type RawNote,
} from "./stems.ts";

const segment = { startSec: 10, endSec: 30 };

// At 120 BPM one beat lasts 0.5 s.
function note(beat: number, lengthBeats: number, pitch: number, amplitude = 0.5): RawNote {
  return { startSec: beat * 0.5, endSec: (beat + lengthBeats) * 0.5, pitch, amplitude };
}
const base = { bpm: 120, bars: 4, rootPitchClass: 9 };

describe("SegmentSchema", () => {
  it("accepts 0.5 s to 60 s", () => {
    expect(SegmentSchema.safeParse({ startSec: 0, endSec: 0.5 }).success).toBe(true);
    expect(SegmentSchema.safeParse({ startSec: 5, endSec: 5 + STEMS_MAX_SEGMENT_SEC }).success).toBe(true);
  });
  it("rejects too short, too long, negative and extra keys", () => {
    expect(SegmentSchema.safeParse({ startSec: 0, endSec: 0.4 }).success).toBe(false);
    expect(SegmentSchema.safeParse({ startSec: 0, endSec: 61 }).success).toBe(false);
    expect(SegmentSchema.safeParse({ startSec: -1, endSec: 5 }).success).toBe(false);
    expect(SegmentSchema.safeParse({ startSec: 0, endSec: 5, x: 1 }).success).toBe(false);
  });
});

describe("SeparationResultSchema", () => {
  const valid = { schemaVersion: 1, model: "htdemucs", segment, stems: [...STEM_NAMES], sampleRate: 44100 };
  it("accepts the Python output", () => {
    expect(SeparationResultSchema.safeParse(valid).success).toBe(true);
  });
  it("rejects a wrong version, stem list or extra key", () => {
    expect(SeparationResultSchema.safeParse({ ...valid, schemaVersion: 2 }).success).toBe(false);
    expect(SeparationResultSchema.safeParse({ ...valid, stems: ["drums", "bass"] }).success).toBe(false);
    expect(SeparationResultSchema.safeParse({ ...valid, stems: ["bass", "drums", "other", "vocals"] }).success).toBe(false);
    expect(SeparationResultSchema.safeParse({ ...valid, extra: 1 }).success).toBe(false);
  });
});

describe("TranscriptionResultSchema", () => {
  const valid = {
    schemaVersion: 1,
    segment,
    notes: [{ startSec: 0.5, endSec: 0.7, pitch: 70, amplitude: 0.6 }],
  };
  it("accepts valid notes", () => {
    expect(TranscriptionResultSchema.safeParse(valid).success).toBe(true);
  });
  it("rejects bad notes", () => {
    const bad = (n: object) =>
      TranscriptionResultSchema.safeParse({ ...valid, notes: [{ ...valid.notes[0], ...n }] }).success;
    expect(bad({ pitch: 128 })).toBe(false);
    expect(bad({ pitch: 60.5 })).toBe(false);
    expect(bad({ amplitude: 1.1 })).toBe(false);
    expect(bad({ startSec: -0.1 })).toBe(false);
    expect(bad({ endSec: 0.5 })).toBe(false);
    expect(bad({ extra: 1 })).toBe(false);
  });
  it("rejects more than 1024 notes and a wrong version", () => {
    const many = Array.from({ length: 1025 }, () => valid.notes[0]);
    expect(TranscriptionResultSchema.safeParse({ ...valid, notes: many }).success).toBe(false);
    expect(TranscriptionResultSchema.safeParse({ ...valid, schemaVersion: 2 }).success).toBe(false);
  });
});

describe("riffToSections", () => {
  it("quantizes starts and lengths to the grid", () => {
    // start 0.1 beats -> 0, length 0.9 -> 1; start 1.3 -> 1.25; length 0.05 -> min one step
    const { section, dropped } = riffToSections([note(0.1, 0.9, 69), note(1.3, 0.05, 69)], base);
    expect(section?.notes.map((n) => [n.beat, n.length])).toEqual([
      [0, 1],
      [1.25, 0.25],
    ]);
    expect(dropped).toEqual({ outsideBars: 0, overlapped: 0, outOfRange: 0, overLimit: 0 });
  });

  it("keeps the highest note of a chord", () => {
    const { section, dropped } = riffToSections([note(0, 1, 69), note(0, 1, 76), note(0, 1, 72)], base);
    expect(section?.notes).toHaveLength(1);
    expect(section?.notes[0]?.semitones).toBe(76 - (12 * (section!.octave + 1) + 9));
    expect(dropped.overlapped).toBe(2);
  });

  it("cuts a note at the start of the next one", () => {
    const { section } = riffToSections([note(0, 4, 69), note(1, 1, 71)], base);
    expect(section?.notes.map((n) => [n.beat, n.length])).toEqual([
      [0, 1],
      [1, 1],
    ]);
  });

  it("computes octave and semitones from the median and the root", () => {
    // median 69 -> octave 4 (A4); root A -> rootMidi 69
    const { section } = riffToSections([note(0, 1, 69), note(1, 1, 72), note(2, 1, 65)], base);
    expect(section?.octave).toBe(4);
    expect(section?.notes.map((n) => n.semitones)).toEqual([0, 3, -4]);
  });

  it("maps amplitude to velocity", () => {
    const { section } = riffToSections([note(0, 1, 69, 0), note(1, 1, 69, 1), note(2, 1, 69, 0.5)], base);
    expect(section?.notes.map((n) => n.velocity)).toEqual([1, 127, 64]);
  });

  it("drops notes more than two octaves from the root", () => {
    const { section, dropped } = riffToSections(
      [note(0, 1, 69), note(1, 1, 69), note(2, 1, 69), note(3, 1, 100)],
      base,
    );
    expect(section?.notes).toHaveLength(3);
    expect(dropped.outOfRange).toBe(1);
  });

  it("drops notes that start outside the bars and truncates the last one", () => {
    const { section, dropped } = riffToSections(
      [note(-1, 1, 69), note(15, 4, 69), note(16, 1, 69), note(40, 1, 69)],
      base,
    );
    expect(dropped.outsideBars).toBe(3);
    expect(section?.notes).toEqual([{ beat: 15, length: 1, semitones: 0, velocity: 64 }]);
  });

  it("shifts by offsetBeats", () => {
    const { section } = riffToSections([note(1, 1, 69), note(2, 1, 69)], { ...base, offsetBeats: 1 });
    expect(section?.notes.map((n) => n.beat)).toEqual([0, 1]);
  });

  it("keeps the first 128 notes", () => {
    const notes = Array.from({ length: 150 }, (_, i) => note(i * 0.25, 0.25, 69));
    const { section, dropped } = riffToSections(notes, { ...base, bars: 16 });
    expect(section?.notes).toHaveLength(128);
    expect(dropped.overLimit).toBe(22);
    expect(section?.notes[127]?.beat).toBe(127 * 0.25);
  });

  it("returns a null section when nothing survives", () => {
    expect(riffToSections([], base)).toEqual({
      section: null,
      dropped: { outsideBars: 0, overlapped: 0, outOfRange: 0, overLimit: 0 },
    });
    expect(riffToSections([note(99, 1, 69)], base).section).toBeNull();
  });

  it("produces a body that PatternBodySchema accepts", () => {
    const notes = [note(0, 2, 69), note(0, 2, 76), note(2, 6, 72), note(14, 4, 74), note(8.1, 0.3, 81)];
    const { section } = riffToSections(notes, base);
    expect(section).not.toBeNull();
    expect(PatternBodySchema.safeParse(section).success).toBe(true);
  });

  it("rejects invalid options", () => {
    expect(() => riffToSections([], { ...base, bars: 17 })).toThrow(RangeError);
    expect(() => riffToSections([], { ...base, rootPitchClass: 12 })).toThrow(RangeError);
  });
});

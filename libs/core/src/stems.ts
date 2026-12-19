import { z } from "zod";
import { PATTERN_NOTES_MAX, type PatternNote } from "./pattern.ts";

/** The longest span that can be separated or transcribed. */
export const STEMS_MAX_SEGMENT_SEC = 60;
export const STEMS_MIN_SEGMENT_SEC = 0.5;
export const STEMS_SCHEMA_VERSION = 1;
export const TRANSCRIPTION_NOTES_MAX = 1024;

export const STEM_NAMES = ["drums", "bass", "other", "vocals"] as const;
export type StemName = (typeof STEM_NAMES)[number];

const finite = z.number().finite();

/** A span of a file in seconds: at least 0.5 s and at most 60 s. */
export const SegmentSchema = z
  .strictObject({ startSec: finite.min(0), endSec: finite.positive() })
  .refine((s) => s.endSec - s.startSec >= STEMS_MIN_SEGMENT_SEC - 1e-9, {
    message: `the segment must last at least ${STEMS_MIN_SEGMENT_SEC} s`,
  })
  .refine((s) => s.endSec - s.startSec <= STEMS_MAX_SEGMENT_SEC + 1e-9, {
    message: `the segment must last at most ${STEMS_MAX_SEGMENT_SEC} s`,
  });
export type Segment = z.infer<typeof SegmentSchema>;

export const SeparationResultSchema = z.strictObject({
  schemaVersion: z.literal(STEMS_SCHEMA_VERSION),
  model: z.string().min(1).max(40),
  segment: SegmentSchema,
  stems: z.tuple([z.literal("drums"), z.literal("bass"), z.literal("other"), z.literal("vocals")]),
  sampleRate: z.number().int().positive(),
});
export type SeparationResult = z.infer<typeof SeparationResultSchema>;

export const RawNoteSchema = z
  .strictObject({
    /** Seconds from the start of the segment. */
    startSec: finite.min(0),
    endSec: finite,
    pitch: z.number().int().min(0).max(127),
    amplitude: finite.min(0).max(1),
  })
  .refine((n) => n.endSec > n.startSec, { message: "endSec must be above startSec" });
export type RawNote = z.infer<typeof RawNoteSchema>;

export const TranscriptionResultSchema = z.strictObject({
  schemaVersion: z.literal(STEMS_SCHEMA_VERSION),
  segment: SegmentSchema,
  notes: z.array(RawNoteSchema).max(TRANSCRIPTION_NOTES_MAX),
});
export type TranscriptionResult = z.infer<typeof TranscriptionResultSchema>;

export interface RiffOptions {
  bpm: number;
  /** 1-16. */
  bars: number;
  /** 0 = C ... 11 = B. */
  rootPitchClass: number;
  /** Quarter notes per grid step. */
  grid?: number;
  /** Quarter notes the segment start is before the first downbeat. */
  offsetBeats?: number;
}

export interface RiffSection {
  bars: number;
  octave: number;
  notes: Required<PatternNote>[];
}

export interface RiffDropped {
  outsideBars: number;
  overlapped: number;
  outOfRange: number;
  overLimit: number;
}

export interface RiffResult {
  section: RiffSection | null;
  dropped: RiffDropped;
}

/**
 * Turns raw polyphonic notes (seconds, relative to a segment that starts on a downbeat)
 * into the single quantized line of a `sections` entry of `fill_structure`.
 * `section` is `null` when no note survives.
 */
export function riffToSections(notes: readonly RawNote[], options: RiffOptions): RiffResult {
  const { bpm, bars, rootPitchClass } = options;
  const grid = options.grid ?? 0.25;
  const offsetBeats = options.offsetBeats ?? 0;
  if (!(bpm > 0) || !Number.isInteger(bars) || bars < 1 || bars > 16) throw new RangeError("invalid bpm or bars");
  if (!Number.isInteger(rootPitchClass) || rootPitchClass < 0 || rootPitchClass > 11) throw new RangeError("invalid root");
  if (!(grid > 0)) throw new RangeError("invalid grid");

  const dropped: RiffDropped = { outsideBars: 0, overlapped: 0, outOfRange: 0, overLimit: 0 };
  const totalBeats = bars * 4;
  const endStep = Math.floor(totalBeats / grid + 1e-9);

  interface Step {
    start: number;
    length: number;
    pitch: number;
    amplitude: number;
  }
  const quantized: Step[] = [];
  for (const note of notes) {
    const beat = (note.startSec * bpm) / 60 - offsetBeats;
    if (beat < 0 || beat >= totalBeats) {
      dropped.outsideBars += 1;
      continue;
    }
    const start = Math.round(beat / grid);
    if (start >= endStep) {
      dropped.outsideBars += 1;
      continue;
    }
    const lengthBeats = ((note.endSec - note.startSec) * bpm) / 60;
    const length = Math.min(Math.max(1, Math.round(lengthBeats / grid)), endStep - start);
    quantized.push({ start, length, pitch: note.pitch, amplitude: note.amplitude });
  }

  // One note per start: the highest.
  const byStart = new Map<number, Step>();
  for (const step of quantized) {
    const current = byStart.get(step.start);
    if (current === undefined) byStart.set(step.start, step);
    else {
      dropped.overlapped += 1;
      if (step.pitch > current.pitch) byStart.set(step.start, step);
    }
  }
  const line = [...byStart.values()].sort((a, b) => a.start - b.start);

  // A later note cuts the previous one.
  const mono: Step[] = [];
  line.forEach((step, index) => {
    const next = line[index + 1];
    const length = next !== undefined ? Math.min(step.length, next.start - step.start) : step.length;
    if (length <= 0) dropped.overlapped += 1;
    else mono.push({ ...step, length });
  });

  if (mono.length === 0) return { section: null, dropped };

  const sorted = mono.map((s) => s.pitch).sort((a, b) => a - b);
  const median = sorted[Math.floor(sorted.length / 2)] as number;
  const octave = Math.min(8, Math.max(0, Math.floor(median / 12) - 1));
  const rootMidi = 12 * (octave + 1) + rootPitchClass;

  const result: Required<PatternNote>[] = [];
  for (const step of mono) {
    const semitones = step.pitch - rootMidi;
    if (semitones < -24 || semitones > 24) {
      dropped.outOfRange += 1;
      continue;
    }
    result.push({
      beat: step.start * grid,
      length: step.length * grid,
      semitones,
      velocity: Math.round(1 + 126 * step.amplitude),
    });
  }
  if (result.length > PATTERN_NOTES_MAX) {
    dropped.overLimit = result.length - PATTERN_NOTES_MAX;
    result.length = PATTERN_NOTES_MAX;
  }
  if (result.length === 0) return { section: null, dropped };
  return { section: { bars, octave, notes: result }, dropped };
}

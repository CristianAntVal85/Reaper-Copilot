import { z } from "zod";
import { StylesSchema } from "./style.ts";
import { SECTION_ROLES } from "./structure.ts";

export const PATTERN_PARTS = ["kick", "bass", "hat", "snare", "fx", "lead", "pad"] as const;
export type PatternPart = (typeof PATTERN_PARTS)[number];

export const NOTE_NAMES = ["C", "C#", "D", "D#", "E", "F", "F#", "G", "G#", "A", "A#", "B"] as const;
export type NoteName = (typeof NOTE_NAMES)[number];
export const NoteNameSchema = z.enum(NOTE_NAMES);

export const PATTERN_NOTES_MAX = 128;

export const PatternNoteSchema = z.strictObject({
  /** Quarter notes from the pattern start. */
  beat: z.number().min(0),
  length: z.number().positive(),
  /** Semitones above the root. */
  semitones: z.number().int().min(-24).max(24),
  velocity: z.number().int().min(1).max(127).default(100),
});
export type PatternNote = z.infer<typeof PatternNoteSchema>;

const bodyShape = {
  bars: z.number().int().min(1).max(16),
  /** Octave of the root; F1 = MIDI 29 (C4 = 60). */
  octave: z.number().int().min(0).max(8),
  notes: z.array(PatternNoteSchema).min(1).max(PATTERN_NOTES_MAX),
};

function checkNotesWithinBars(body: { bars: number; notes: readonly PatternNote[] }, ctx: z.RefinementCtx): void {
  const end = body.bars * 4;
  body.notes.forEach((note, index) => {
    if (note.beat + note.length > end) {
      ctx.addIssue({ code: "custom", message: `the note ends after the ${body.bars} bars of the pattern`, path: ["notes", index] });
    }
  });
}

export const PatternBodySchema = z.strictObject(bodyShape).superRefine(checkNotesWithinBars);
export type PatternBody = z.infer<typeof PatternBodySchema>;

const patternId = z
  .string()
  .regex(/^[a-z][a-z0-9-]*$/)
  .max(40);
const description = z.string().min(1).max(300);

// `.extend` is not available once a schema is refined, so the shape is shared instead.
export const PatternSchema = z
  .strictObject({ id: patternId, description, part: z.enum(PATTERN_PARTS), ...bodyShape })
  .superRefine(checkNotesWithinBars);
export type Pattern = z.infer<typeof PatternSchema>;

/** Track name: stored as data, bounded and free of control characters (constitution 14). */
export const TrackNameSchema = z.string().min(1).max(40).regex(/^[^\p{Cc}]*$/u);

export const ArrangementSchema = z.strictObject({
  id: patternId,
  description,
  part: z.enum(PATTERN_PARTS),
  trackName: TrackNameSchema,
  /** The first one must be an instrument preset (checked when loading, against the presets). */
  presets: z.array(z.string().regex(/^[a-z][a-z0-9_]*$/)).min(1).max(4),
  /** A role that is missing or null is silent. */
  roles: z.partialRecord(z.enum(SECTION_ROLES), patternId.nullable()),
  /** Missing means generic. */
  styles: StylesSchema.optional(),
});
export type Arrangement = z.infer<typeof ArrangementSchema>;

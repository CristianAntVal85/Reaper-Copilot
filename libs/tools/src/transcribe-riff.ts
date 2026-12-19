import {
  CopilotError,
  NOTE_NAMES,
  NoteNameSchema,
  riffToSections,
  STEMS_MAX_SEGMENT_SEC,
  STEMS_MIN_SEGMENT_SEC,
} from "@reaper-copilot/core";
import { z } from "zod";
import { analyzeWithCache } from "./analyze-with-cache.ts";
import { resolveAssetPath } from "./resolve-asset-path.ts";
import { defineTool } from "./tool-definition.ts";

export const TranscribeRiffInputSchema = z
  .strictObject({
    path: z.string().min(1),
    startSec: z.number().finite().min(0),
    endSec: z.number().finite(),
    bpm: z.number().finite().min(60).max(320),
    bars: z.number().int().min(1).max(16).default(4),
    root: NoteNameSchema.optional(),
    offsetBeats: z.number().finite().min(-4).max(4).default(0),
  })
  .superRefine((value, ctx) => {
    const length = value.endSec - value.startSec;
    if (length < STEMS_MIN_SEGMENT_SEC) {
      ctx.addIssue({ code: "custom", message: `the segment must last at least ${STEMS_MIN_SEGMENT_SEC} s` });
    } else if (length > STEMS_MAX_SEGMENT_SEC) {
      ctx.addIssue({ code: "custom", message: `the segment must last at most ${STEMS_MAX_SEGMENT_SEC} s` });
    }
  });

const dropped = z.number().int().min(0);

export const TranscribeRiffOutputSchema = z.strictObject({
  root: NoteNameSchema,
  rootSource: z.enum(["given", "detected"]),
  bpm: z.number(),
  section: z.strictObject({
    bars: z.number().int().min(1).max(16),
    octave: z.number().int().min(0).max(8),
    notes: z
      .array(
        z.strictObject({
          beat: z.number(),
          length: z.number(),
          semitones: z.number().int(),
          velocity: z.number().int(),
        }),
      )
      .min(1),
  }),
  dropped: z.strictObject({
    outsideBars: dropped,
    overlapped: dropped,
    outOfRange: dropped,
    overLimit: dropped,
  }),
  transcribed: dropped,
});

export const transcribeRiff = defineTool({
  name: "transcribe_riff",
  description:
    "Transcribe the melodic riff of a segment of an audio file into a pattern that fill_structure can play: one line of notes (the highest note at each step, 1/16 grid) over `bars` bars. " +
    "Typical chain: analyze_structure (bpm and the startSec/endSec of the drop) -> separate_stems (that segment of the reference) -> transcribe_riff on the `other` stem -> fill_structure with `sections: { \"<Section name>\": section }` and `root` equal to the root returned here. " +
    "path is relative to the workspace. For a stem from separate_stems the stem file is already cropped: its segment is relative to the stem file, so pass startSec 0 and endSec the stem length, and the stem starts on the downbeat of the reference section. " +
    "startSec and endSec are mandatory (seconds, between 0.5 and 60 s apart). bpm (60-320) comes from analyze_structure. " +
    "bars (1-16, default 4): how many bars from the start are kept; riffs usually repeat, and in fill_structure the pattern repeats until the end of the section. " +
    "root (C, C#, ... B) is the note the semitones count from; without it the key is detected by analyzing the same path and segment (cached) and rootSource says which was used. " +
    "offsetBeats (-4..4, default 0) is how many quarter notes the segment start is before the first downbeat: use it to shift the notes if the first downbeat is off. " +
    "Returns {root, rootSource, bpm, section: {bars, octave, notes: [{beat, length, semitones, velocity}]}, dropped: {outsideBars, overlapped, outOfRange, overLimit}, transcribed}: transcribed is the number of raw notes detected and dropped counts those discarded when reducing to one line. " +
    "The transcription is monophonic, so chords and harmonics are reduced to their highest note, and a very distorted lead may come out an octave high. " +
    "Errors: out_of_range if no note falls in the requested bars or the segment is outside the audio; stems_unavailable if the separation environment is not installed (the user must run `pnpm stems:setup`). " +
    "It takes some seconds. It only reads: the Reaper project is not touched.",
  risk: "read",
  inputSchema: TranscribeRiffInputSchema,
  outputSchema: TranscribeRiffOutputSchema,
  handler: async ({ path: input, startSec, endSec, bpm, bars, root, offsetBeats }, ctx) => {
    const source = await resolveAssetPath(ctx.workspaceRoot, input);
    const segment = { startSec, endSec };

    const transcription = await ctx.stems.transcribe(source, segment);

    let rootName = root;
    if (rootName === undefined) {
      const { features } = await analyzeWithCache(ctx, source, { startSec, endSec });
      rootName = features.key.tonic;
    }

    const { section, dropped: lost } = riffToSections(transcription.notes, {
      bpm,
      bars,
      rootPitchClass: NOTE_NAMES.indexOf(rootName),
      offsetBeats,
    });
    if (section === null) {
      throw new CopilotError("out_of_range", "no notes were transcribed in the requested bars");
    }
    return {
      root: rootName,
      rootSource: root === undefined ? ("detected" as const) : ("given" as const),
      bpm,
      section,
      dropped: lost,
      transcribed: transcription.notes.length,
    };
  },
});

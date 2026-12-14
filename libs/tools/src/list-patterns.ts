import { MUSIC_STYLES, MusicStyleSchema, PATTERN_PARTS, SECTION_ROLES } from "@reaper-copilot/core";
import { z } from "zod";
import { defineTool } from "./tool-definition.ts";

export const listPatterns = defineTool({
  name: "list_patterns",
  description:
    "List the note patterns and the arrangements available to fill a song structure. A pattern (id, description, part, bars, octave, " +
    "notes count) is a short set of notes that repeats; the notes are stored as semitones above a root chosen when filling. " +
    "An arrangement (id, description, part, trackName, presets and roles) says which pattern plays in each section role " +
    "(null or missing is silence) and which presets give the sound. Read it before choosing an arrangement id. " +
    "Optional filters: part restricts patterns and arrangements to that part; " +
    `style (${MUSIC_STYLES.join(", ")}) returns the arrangements tagged with that style and the generic ones (no style, valid for every style). ` +
    "Patterns have no style, so style does not filter them. Each arrangement reports its styles ([] if generic).",
  risk: "read",
  inputSchema: z.strictObject({ part: z.enum(PATTERN_PARTS).optional(), style: MusicStyleSchema.optional() }),
  outputSchema: z.strictObject({
    patterns: z.array(
      z.strictObject({
        id: z.string(),
        description: z.string(),
        part: z.enum(PATTERN_PARTS),
        bars: z.number(),
        octave: z.number(),
        notes: z.number(),
      }),
    ),
    arrangements: z.array(
      z.strictObject({
        id: z.string(),
        description: z.string(),
        part: z.enum(PATTERN_PARTS),
        styles: z.array(z.string()),
        trackName: z.string(),
        presets: z.array(z.string()),
        roles: z.partialRecord(z.enum(SECTION_ROLES), z.string().nullable()),
      }),
    ),
  }),
  handler: async ({ part: wantedPart, style }, ctx) => ({
    patterns: (ctx.patterns ?? [])
      .filter((p) => wantedPart === undefined || p.part === wantedPart)
      .map(({ id, description, part, bars, octave, notes }) => ({
      id,
      description,
      part,
      bars,
      octave,
      notes: notes.length,
    })),
    arrangements: (ctx.arrangements ?? [])
      .filter((a) => wantedPart === undefined || a.part === wantedPart)
      .filter((a) => style === undefined || a.styles === undefined || a.styles.includes(style))
      .map(({ id, description, part, styles, trackName, presets, roles }) => ({
      id,
      description,
      part,
      styles: [...(styles ?? [])],
      trackName,
      presets: [...presets],
      roles,
    })),
  }),
});

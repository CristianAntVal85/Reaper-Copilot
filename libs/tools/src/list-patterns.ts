import { PATTERN_PARTS, SECTION_ROLES } from "@reaper-copilot/core";
import { z } from "zod";
import { defineTool } from "./tool-definition.ts";

export const listPatterns = defineTool({
  name: "list_patterns",
  description:
    "List the note patterns and the arrangements available to fill a song structure. A pattern (id, description, part, bars, octave, " +
    "notes count) is a short set of notes that repeats; the notes are stored as semitones above a root chosen when filling. " +
    "An arrangement (id, description, part, trackName, presets and roles) says which pattern plays in each section role " +
    "(null or missing is silence) and which presets give the sound. Read it before choosing an arrangement id.",
  risk: "read",
  inputSchema: z.strictObject({}),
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
        trackName: z.string(),
        presets: z.array(z.string()),
        roles: z.partialRecord(z.enum(SECTION_ROLES), z.string().nullable()),
      }),
    ),
  }),
  handler: async (_input, ctx) => ({
    patterns: (ctx.patterns ?? []).map(({ id, description, part, bars, octave, notes }) => ({
      id,
      description,
      part,
      bars,
      octave,
      notes: notes.length,
    })),
    arrangements: (ctx.arrangements ?? []).map(({ id, description, part, trackName, presets, roles }) => ({
      id,
      description,
      part,
      trackName,
      presets: [...presets],
      roles,
    })),
  }),
});

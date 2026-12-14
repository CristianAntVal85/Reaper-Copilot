import { MUSIC_STYLES, MusicStyleSchema, SECTION_ROLES } from "@reaper-copilot/core";
import { z } from "zod";
import { defineTool } from "./tool-definition.ts";

export const listStructures = defineTool({
  name: "list_structures",
  description:
    "List the song structures that create_song_structure can lay out as regions in Reaper. Each structure has an id, a description, " +
    "beatsPerBar, an informative suggestedBpm, totalBars and its sections (name, bars and role). Read it before create_song_structure to choose an id. " +
    `Optional style filter (${MUSIC_STYLES.join(", ")}): returns the structures tagged with that style and the generic ones (no style, valid for every style). ` +
    "Each structure reports its styles ([] if generic).",
  risk: "read",
  inputSchema: z.strictObject({ style: MusicStyleSchema.optional() }),
  outputSchema: z.strictObject({
    structures: z.array(
      z.strictObject({
        id: z.string(),
        description: z.string(),
        styles: z.array(z.string()),
        beatsPerBar: z.number(),
        suggestedBpm: z.number().optional(),
        totalBars: z.number(),
        sections: z.array(z.strictObject({ name: z.string(), bars: z.number(), role: z.enum(SECTION_ROLES) })),
      }),
    ),
  }),
  handler: async ({ style }, ctx) => ({
    structures: (ctx.structures ?? [])
      .filter((s) => style === undefined || s.styles === undefined || s.styles.includes(style))
      .map(({ id, description, styles, beatsPerBar, suggestedBpm, sections }) => ({
      id,
      description,
      styles: [...(styles ?? [])],
      beatsPerBar,
      ...(suggestedBpm === undefined ? {} : { suggestedBpm }),
      totalBars: sections.reduce((sum, section) => sum + section.bars, 0),
      sections: sections.map(({ name, bars, role }) => ({ name, bars, role })),
    })),
  }),
});

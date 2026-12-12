import { SECTION_ROLES } from "@reaper-copilot/core";
import { z } from "zod";
import { defineTool } from "./tool-definition.ts";

export const listStructures = defineTool({
  name: "list_structures",
  description:
    "List the song structures that create_song_structure can lay out as regions in Reaper. Each structure has an id, a description, " +
    "beatsPerBar, an informative suggestedBpm, totalBars and its sections (name, bars and role). Read it before create_song_structure to choose an id.",
  risk: "read",
  inputSchema: z.strictObject({}),
  outputSchema: z.strictObject({
    structures: z.array(
      z.strictObject({
        id: z.string(),
        description: z.string(),
        beatsPerBar: z.number(),
        suggestedBpm: z.number().optional(),
        totalBars: z.number(),
        sections: z.array(z.strictObject({ name: z.string(), bars: z.number(), role: z.enum(SECTION_ROLES) })),
      }),
    ),
  }),
  handler: async (_input, ctx) => ({
    structures: (ctx.structures ?? []).map(({ id, description, beatsPerBar, suggestedBpm, sections }) => ({
      id,
      description,
      beatsPerBar,
      ...(suggestedBpm === undefined ? {} : { suggestedBpm }),
      totalBars: sections.reduce((sum, section) => sum + section.bars, 0),
      sections: sections.map(({ name, bars, role }) => ({ name, bars, role })),
    })),
  }),
});

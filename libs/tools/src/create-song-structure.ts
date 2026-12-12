import { CopilotError, SECTION_ROLES, type RegionSpec } from "@reaper-copilot/core";
import { z } from "zod";
import { defineTool } from "./tool-definition.ts";

export const createSongStructure = defineTool({
  name: "create_song_structure",
  description:
    "Lay out a song structure from list_structures as named regions on the Reaper timeline, from the project start, using the project tempo " +
    "(suggestedBpm is informative: call set_tempo first if you want it). Each section becomes one region with its name. " +
    "Returns {structure, tempo, suggestedBpm?, beatsPerBar, totalBars, sections} where each section has name, role, bars, startBar (1-based), startSec and endSec. " +
    "An unknown id fails with out_of_range. If the project already has regions it fails with regions_exist and changes nothing. It can be undone with undo_last.",
  risk: "write",
  inputSchema: z.strictObject({ structure: z.string().min(1).max(40) }),
  outputSchema: z.strictObject({
    structure: z.string(),
    tempo: z.number(),
    suggestedBpm: z.number().optional(),
    beatsPerBar: z.number(),
    totalBars: z.number(),
    sections: z.array(
      z.strictObject({
        name: z.string(),
        role: z.enum(SECTION_ROLES),
        bars: z.number(),
        startBar: z.number(),
        startSec: z.number(),
        endSec: z.number(),
      }),
    ),
  }),
  handler: async ({ structure: id }, ctx) => {
    if (!ctx.daw) throw new CopilotError("daw_unavailable", "no Reaper connection is configured");
    const structure = (ctx.structures ?? []).find((candidate) => candidate.id === id);
    if (!structure) throw new CopilotError("out_of_range", `unknown structure "${id}"; see list_structures`);

    let bar = 0;
    const specs: RegionSpec[] = structure.sections.map((section) => {
      const spec = {
        name: section.name,
        role: section.role,
        startQn: bar * structure.beatsPerBar,
        endQn: (bar + section.bars) * structure.beatsPerBar,
      };
      bar += section.bars;
      return spec;
    });

    const { tempo } = await ctx.daw.getProjectState();
    const { regions } = await ctx.daw.createRegions(specs);
    let startBar = 1;
    return {
      structure: structure.id,
      tempo,
      ...(structure.suggestedBpm === undefined ? {} : { suggestedBpm: structure.suggestedBpm }),
      beatsPerBar: structure.beatsPerBar,
      totalBars: bar,
      sections: structure.sections.map((section, index) => {
        const region = regions[index];
        const out = {
          name: section.name,
          role: section.role,
          bars: section.bars,
          startBar,
          startSec: region?.startSec ?? 0,
          endSec: region?.endSec ?? 0,
        };
        startBar += section.bars;
        return out;
      }),
    };
  },
});

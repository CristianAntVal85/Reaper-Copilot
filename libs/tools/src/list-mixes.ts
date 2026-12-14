import { z } from "zod";
import { defineTool } from "./tool-definition.ts";

export const listMixes = defineTool({
  name: "list_mixes",
  description:
    "List the mix recipes that apply_mix can set. Each recipe has an id, a description, the structure it was made for " +
    "its levels (the fader in dB for each track name) and master: the preset and knobs apply_mix puts on the master track, or null. " +
    "Read it before apply_mix to choose an id.",
  risk: "read",
  inputSchema: z.strictObject({}),
  outputSchema: z.strictObject({
    mixes: z.array(
      z.strictObject({
        id: z.string(),
        description: z.string(),
        structure: z.string(),
        levels: z.record(z.string(), z.number()),
        master: z
          .strictObject({ preset: z.string(), knobs: z.record(z.string(), z.number()) })
          .nullable(),
      }),
    ),
  }),
  handler: async (_input, ctx) => ({
    mixes: (ctx.mixes ?? []).map(({ id, description, structure, levels, master }) => ({
      id,
      description,
      structure,
      levels: { ...levels },
      master: master ? { preset: master.preset, knobs: { ...master.knobs } } : null,
    })),
  }),
});

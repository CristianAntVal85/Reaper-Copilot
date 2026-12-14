import { MUSIC_STYLES, MusicStyleSchema } from "@reaper-copilot/core";
import { z } from "zod";
import { defineTool } from "./tool-definition.ts";

export const listMixes = defineTool({
  name: "list_mixes",
  description:
    "List the mix recipes that apply_mix can set. Each recipe has an id, a description, the structure it was made for " +
    "its levels (the fader in dB for each track name) and master: the preset and knobs apply_mix puts on the master track, or null. " +
    "Read it before apply_mix to choose an id. " +
    `Optional style filter (${MUSIC_STYLES.join(", ")}): returns the recipes tagged with that style and the generic ones (no style, valid for every style). ` +
    "Each recipe reports its styles ([] if generic).",
  risk: "read",
  inputSchema: z.strictObject({ style: MusicStyleSchema.optional() }),
  outputSchema: z.strictObject({
    mixes: z.array(
      z.strictObject({
        id: z.string(),
        description: z.string(),
        styles: z.array(z.string()),
        structure: z.string(),
        levels: z.record(z.string(), z.number()),
        master: z
          .strictObject({ preset: z.string(), knobs: z.record(z.string(), z.number()) })
          .nullable(),
      }),
    ),
  }),
  handler: async ({ style }, ctx) => ({
    mixes: (ctx.mixes ?? [])
      .filter((m) => style === undefined || m.styles === undefined || m.styles.includes(style))
      .map(({ id, description, styles, structure, levels, master }) => ({
        id,
        description,
        styles: [...(styles ?? [])],
        structure,
        levels: { ...levels },
        master: master ? { preset: master.preset, knobs: { ...master.knobs } } : null,
      })),
  }),
});

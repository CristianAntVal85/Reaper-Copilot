import { MUSIC_STYLES, MusicStyleSchema } from "@reaper-copilot/core";
import { z } from "zod";
import { defineTool } from "./tool-definition.ts";

const KnobOutputSchema = z.strictObject({
  description: z.string(),
  unit: z.string(),
  min: z.number(),
  max: z.number(),
  default: z.number(),
});

export const listPresets = defineTool({
  name: "list_presets",
  description:
    "List the FX presets that apply_fx_chain can add to a track. Each preset has an id, a description and its knobs: " +
    "adjustable values with a description, unit, min, max and default. Read it before apply_fx_chain to choose a preset and valid knob values. " +
    `Optional style filter (${MUSIC_STYLES.join(", ")}): returns the presets tagged with that style and the generic ones (no style, valid for every style). ` +
    "Each preset reports its styles ([] if generic).",
  risk: "read",
  inputSchema: z.strictObject({ style: MusicStyleSchema.optional() }),
  outputSchema: z.strictObject({
    presets: z.array(z.strictObject({ id: z.string(), description: z.string(), styles: z.array(z.string()), knobs: z.record(z.string(), KnobOutputSchema) })),
  }),
  handler: async ({ style }, ctx) => ({
    presets: (ctx.presets ?? [])
      .filter((p) => style === undefined || p.styles === undefined || p.styles.includes(style))
      .map(({ id, description, styles, knobs }) => ({ id, description, styles: [...(styles ?? [])], knobs })),
  }),
});

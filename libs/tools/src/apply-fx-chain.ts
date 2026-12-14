import { AppliedVitalStateSchema, CopilotError, type FxChain, type Preset, TrackIdSchema } from "@reaper-copilot/core";
import { z } from "zod";
import { defineTool } from "./tool-definition.ts";

/** Builds the FX chain of a preset; omitted knobs use their default. */
export function presetChain(preset: Preset, knobs: Readonly<Record<string, number>>): FxChain {
  return preset.fx.map((fx) => ({
    plugin: fx.plugin,
    params: Object.entries(fx.params).map(([name, param]) => {
      if ("value" in param) return { name, value: param.value };
      if ("option" in param) return { name, option: param.option };
      const knob = preset.knobs[param.knob];
      if (!knob) throw new CopilotError("preset_not_found", "the preset is inconsistent");
      return { name, value: Object.hasOwn(knobs, param.knob) ? (knobs[param.knob] as number) : knob.default };
    }),
    config: Object.entries(fx.config ?? {}).map(([name, value]) => ({ name, value })),
    ...(fx.state ? { state: fx.state } : {}),
  }));
}

/** Rejects unknown knobs and values outside each knob's range, with out_of_range. */
export function validateKnobs(preset: Preset, knobs: Readonly<Record<string, number>>): void {
  for (const [name, value] of Object.entries(knobs)) {
    const knob = Object.hasOwn(preset.knobs, name) ? preset.knobs[name] : undefined;
    if (!knob) throw new CopilotError("out_of_range", `the preset has no knob "${name}"`);
    if (value < knob.min || value > knob.max) {
      throw new CopilotError("out_of_range", `knob "${name}" must lie within [${knob.min}, ${knob.max}]`);
    }
  }
}

export const applyFxChain = defineTool({
  name: "apply_fx_chain",
  description:
    "Add a preset's FX chain at the end of a track's FX list (existing FX are kept). trackId comes from get_project_state (a track id, or master.id for the master track); " +
    "preset is an id from list_presets; knobs (optional) maps knob names to numbers within each knob's min and max; " +
    "omitted knobs use their default. An unknown knob or a value out of range fails with out_of_range and changes nothing. " +
    "Returns {trackId, preset, fx: [{plugin, params: [{name, text}], config: [{name, value}], state}]} where text is the value the plugin displays, config lists the plugin settings read back after setting them, and state is the Vital modulation connections and wavetables read back from the plugin (null for other plugins). " +
    "To readjust, call undo_last and apply again.",
  risk: "write",
  inputSchema: z.strictObject({
    trackId: TrackIdSchema,
    preset: z.string().min(1),
    knobs: z.record(z.string(), z.number().finite()).optional(),
  }),
  outputSchema: z.strictObject({
    trackId: z.string(),
    preset: z.string(),
    fx: z.array(
      z.strictObject({
        plugin: z.string(),
        params: z.array(z.strictObject({ name: z.string(), text: z.string() })),
        config: z.array(z.strictObject({ name: z.string(), value: z.string() })),
        state: AppliedVitalStateSchema.nullable(),
      }),
    ),
  }),
  handler: async ({ trackId, preset: presetId, knobs = {} }, ctx) => {
    if (!ctx.daw) throw new CopilotError("daw_unavailable", "no Reaper connection is configured");
    const preset = (ctx.presets ?? []).find((p) => p.id === presetId);
    if (!preset) throw new CopilotError("preset_not_found", "no preset with that id");

    validateKnobs(preset, knobs);

    const chain = presetChain(preset, knobs);

    const applied = await ctx.daw.applyFxChain(trackId, chain);
    return { trackId: applied.trackId, preset: preset.id, fx: applied.fx };
  },
});

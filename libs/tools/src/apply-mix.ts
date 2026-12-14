import { AppliedFxChainSchema, CopilotError, type FxChain, TRACK_VOLUMES_MAX, TrackIdSchema } from "@reaper-copilot/core";
import { z } from "zod";
import { presetChain } from "./apply-fx-chain.ts";
import { defineTool } from "./tool-definition.ts";

const normalize = (name: string): string => name.trim().toLowerCase();

export const applyMix = defineTool({
  name: "apply_mix",
  description:
    "Set the faders of the project's tracks from a mix recipe (see list_mixes) and, if the recipe has a master, add its limiter chain to the master track, all in one undo step (none if nothing changes). " +
    "Tracks are matched by name, ignoring case and surrounding spaces; the names are the track names the arrangements create (fill_structure), " +
    "so fill the structure first. If two tracks share a name, both are set. " +
    `Fails with out_of_range, changing nothing, if the mix id is unknown, no track matches, more than ${TRACK_VOLUMES_MAX} tracks match or the recipe has a master and the master already has FX (undo_last or remove them first). ` +
    "Returns {mix, tracks: [{id, name, volumeDb}], missing, master, undoSteps}; missing lists the recipe's track names that have no track; " +
    "master is {preset, fx} with the FX added to the master (as apply_fx_chain returns them), or null if the recipe has no master. " +
    "undoSteps is 1 if any fader changed or a master chain was added (a single undo_last restores them all) and 0 if nothing changed: " +
    "undoSteps 0 means nothing changed: do not call undo_last for it.",
  risk: "write",
  inputSchema: z.strictObject({ mix: z.string().min(1).max(40) }),
  outputSchema: z.strictObject({
    mix: z.string(),
    tracks: z.array(z.strictObject({ id: TrackIdSchema, name: z.string(), volumeDb: z.number() })),
    missing: z.array(z.string()),
    master: z.strictObject({ preset: z.string(), fx: AppliedFxChainSchema.shape.fx }).nullable(),
    undoSteps: z.union([z.literal(0), z.literal(1)]),
  }),
  handler: async ({ mix: mixId }, ctx) => {
    const daw = ctx.daw;
    if (!daw) throw new CopilotError("daw_unavailable", "no Reaper connection is configured");
    const mix = (ctx.mixes ?? []).find((m) => m.id === mixId);
    if (!mix) throw new CopilotError("out_of_range", `unknown mix "${mixId}"; see list_mixes`);

    const levels = new Map<string, number>();
    for (const [name, db] of Object.entries(mix.levels)) levels.set(normalize(name), db);
    const state = await daw.getProjectState();
    const { tracks } = state;
    const matched = tracks.flatMap((t) => {
      const volumeDb = levels.get(normalize(t.name));
      return volumeDb === undefined ? [] : [{ trackId: t.id, volumeDb, key: normalize(t.name) }];
    });
    if (matched.length === 0) {
      throw new CopilotError("out_of_range", `no track of the project matches mix "${mixId}"; fill the structure first`);
    }
    if (matched.length > TRACK_VOLUMES_MAX) {
      throw new CopilotError("out_of_range", `${matched.length} tracks match; the limit is ${TRACK_VOLUMES_MAX}`);
    }
    const found = new Set(matched.map((m) => m.key));
    const missing = Object.keys(mix.levels).filter((name) => !found.has(normalize(name)));
    let chain: FxChain | null = null;
    let masterPreset = "";
    if (mix.master) {
      if (state.master.fx.length > 0) {
        throw new CopilotError("out_of_range", "the master already has FX; undo_last or remove them first");
      }
      const preset = (ctx.presets ?? []).find((p) => p.id === mix.master?.preset);
      if (!preset) throw new CopilotError("preset_not_found", "the master preset of the mix is not loaded");
      masterPreset = preset.id;
      chain = presetChain(preset, mix.master.knobs ?? {});
    }
    const result = await daw.applyMix(
      matched.map(({ trackId, volumeDb }) => ({ trackId, volumeDb })),
      chain,
    );
    return {
      mix: mix.id,
      tracks: result.tracks,
      missing,
      master: result.master ? { preset: masterPreset, fx: result.master.fx } : null,
      undoSteps: result.changed > 0 || result.master ? (1 as const) : (0 as const),
    };
  },
});

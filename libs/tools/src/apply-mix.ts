import { CopilotError, TRACK_VOLUMES_MAX, TrackIdSchema } from "@reaper-copilot/core";
import { z } from "zod";
import { defineTool } from "./tool-definition.ts";

const normalize = (name: string): string => name.trim().toLowerCase();

export const applyMix = defineTool({
  name: "apply_mix",
  description:
    "Set the faders of the project's tracks from a mix recipe (see list_mixes), in one undo step (none if nothing changes). " +
    "Tracks are matched by name, ignoring case and surrounding spaces; the names are the track names the arrangements create (fill_structure), " +
    "so fill the structure first. If two tracks share a name, both are set. " +
    `Fails with out_of_range, changing nothing, if the mix id is unknown, no track matches or more than ${TRACK_VOLUMES_MAX} tracks match. ` +
    "Returns {mix, tracks: [{id, name, volumeDb}], missing, undoSteps}; missing lists the recipe's track names that have no track. " +
    "undoSteps is 1 if any fader changed (a single undo_last restores them all) and 0 if every fader already had its level: " +
    "undoSteps 0 means nothing changed: do not call undo_last for it.",
  risk: "write",
  inputSchema: z.strictObject({ mix: z.string().min(1).max(40) }),
  outputSchema: z.strictObject({
    mix: z.string(),
    tracks: z.array(z.strictObject({ id: TrackIdSchema, name: z.string(), volumeDb: z.number() })),
    missing: z.array(z.string()),
    undoSteps: z.union([z.literal(0), z.literal(1)]),
  }),
  handler: async ({ mix: mixId }, ctx) => {
    const daw = ctx.daw;
    if (!daw) throw new CopilotError("daw_unavailable", "no Reaper connection is configured");
    const mix = (ctx.mixes ?? []).find((m) => m.id === mixId);
    if (!mix) throw new CopilotError("out_of_range", `unknown mix "${mixId}"; see list_mixes`);

    const levels = new Map<string, number>();
    for (const [name, db] of Object.entries(mix.levels)) levels.set(normalize(name), db);
    const { tracks } = await daw.getProjectState();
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
    const result = await daw.setTrackVolumes(matched.map(({ trackId, volumeDb }) => ({ trackId, volumeDb })));
    return { mix: mix.id, tracks: result.tracks, missing, undoSteps: result.changed > 0 ? (1 as const) : (0 as const) };
  },
});

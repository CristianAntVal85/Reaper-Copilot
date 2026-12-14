import { CopilotError, TRACK_VOLUME_DB_MAX, TRACK_VOLUME_DB_MIN, TrackIdSchema } from "@reaper-copilot/core";
import { z } from "zod";
import { defineTool } from "./tool-definition.ts";

export const setTrackVolume = defineTool({
  name: "set_track_volume",
  description:
    `Set the fader (track volume) of one Reaper track in dB, from ${TRACK_VOLUME_DB_MIN} to +${TRACK_VOLUME_DB_MAX} (0 is unity gain). ` +
    "The fader comes after the track's effects, so it changes the level, not the sound. Use the track id from get_project_state (or master.id for the master track). " +
    "Returns {track: {id, name, volumeDb}, undoSteps}. undoSteps is 1 if the fader changed (undo_last restores it) and 0 if it already had that value: " +
    "undoSteps 0 means nothing changed: do not call undo_last for it.",
  risk: "write",
  inputSchema: z.strictObject({
    trackId: TrackIdSchema,
    volumeDb: z.number().finite().min(TRACK_VOLUME_DB_MIN).max(TRACK_VOLUME_DB_MAX),
  }),
  outputSchema: z.strictObject({
    track: z.strictObject({ id: TrackIdSchema, name: z.string(), volumeDb: z.number() }),
    undoSteps: z.union([z.literal(0), z.literal(1)]),
  }),
  handler: async ({ trackId, volumeDb }, ctx) => {
    if (!ctx.daw) throw new CopilotError("daw_unavailable", "no Reaper connection is configured");
    const result = await ctx.daw.setTrackVolumes([{ trackId, volumeDb }]);
    const track = result.tracks[0];
    if (!track) throw new CopilotError("invalid_daw_output", "Reaper returned no track");
    return { track, undoSteps: result.changed > 0 ? (1 as const) : (0 as const) };
  },
});

import { CopilotError, TRACK_VOLUME_DB_MAX, TRACK_VOLUME_DB_MIN, TrackIdSchema } from "@reaper-copilot/core";
import { z } from "zod";
import { defineTool } from "./tool-definition.ts";

export const setTrackVolume = defineTool({
  name: "set_track_volume",
  description:
    `Set the fader (track volume) of one Reaper track in dB, from ${TRACK_VOLUME_DB_MIN} to +${TRACK_VOLUME_DB_MAX} (0 is unity gain). ` +
    "The fader comes after the track's effects, so it changes the level, not the sound. Use the track id from get_project_state. " +
    "Returns {track: {id, name, volumeDb}}. It can be undone with undo_last.",
  risk: "write",
  inputSchema: z.strictObject({
    trackId: TrackIdSchema,
    volumeDb: z.number().finite().min(TRACK_VOLUME_DB_MIN).max(TRACK_VOLUME_DB_MAX),
  }),
  outputSchema: z.strictObject({
    track: z.strictObject({ id: TrackIdSchema, name: z.string(), volumeDb: z.number() }),
  }),
  handler: async ({ trackId, volumeDb }, ctx) => {
    if (!ctx.daw) throw new CopilotError("daw_unavailable", "no Reaper connection is configured");
    const { tracks } = await ctx.daw.setTrackVolumes([{ trackId, volumeDb }]);
    const track = tracks[0];
    if (!track) throw new CopilotError("invalid_daw_output", "Reaper returned no track");
    return { track };
  },
});

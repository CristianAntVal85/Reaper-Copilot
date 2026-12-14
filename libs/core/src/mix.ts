import { z } from "zod";
import { TRACK_VOLUME_DB_MAX, TRACK_VOLUME_DB_MIN, TRACK_VOLUMES_MAX } from "./daw.ts";
import { TrackNameSchema } from "./pattern.ts";
import { StylesSchema } from "./style.ts";

/** Fader levels per track name, loaded from `reaper/mixes/`. */
export const MixSchema = z.strictObject({
  /** Equal to the file name without extension. */
  id: z
    .string()
    .regex(/^[a-z][a-z0-9-]*$/)
    .max(40),
  description: z.string().min(1).max(500),
  /** Styles the recipe is for; missing means generic. */
  styles: StylesSchema.optional(),
  /** Informative only: the structure the levels were chosen for. */
  structure: z.string().min(1).max(40),
  levels: z
    .record(TrackNameSchema, z.number().finite().min(TRACK_VOLUME_DB_MIN).max(TRACK_VOLUME_DB_MAX))
    .refine((levels) => {
      const count = Object.keys(levels).length;
      return count >= 1 && count <= TRACK_VOLUMES_MAX;
    }, `between 1 and ${TRACK_VOLUMES_MAX} levels`),
  /** Limiter (or other chain) for the master track, from a preset. */
  master: z
    .strictObject({
      preset: z.string().min(1).max(40),
      knobs: z.record(z.string(), z.number().finite()).optional(),
    })
    .optional(),
});
export type Mix = z.infer<typeof MixSchema>;

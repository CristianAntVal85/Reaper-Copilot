import { z } from "zod";

export const MUSIC_STYLES = ["hardcore", "hardstyle", "rawstyle", "uptempo", "newstyle"] as const;
export type MusicStyle = (typeof MUSIC_STYLES)[number];
export const MusicStyleSchema = z.enum(MUSIC_STYLES);

/** 1 to 5 distinct styles. A missing `styles` field means generic (valid for every style). */
export const StylesSchema = z
  .array(MusicStyleSchema)
  .min(1)
  .max(MUSIC_STYLES.length)
  .refine((styles) => new Set(styles).size === styles.length, { message: "styles must not repeat" });
export type Styles = z.infer<typeof StylesSchema>;

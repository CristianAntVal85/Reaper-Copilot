import { z } from "zod";
import { SECTION_ROLES } from "./structure.ts";

export const STRUCTURE_ANALYSIS_SCHEMA_VERSION = 1;

const finite = z.number().finite();

/** Output of `python -m analysis structure`: a heuristic bar-grid segmentation of a track. */
export const StructureAnalysisSchema = z.strictObject({
  schemaVersion: z.literal(STRUCTURE_ANALYSIS_SCHEMA_VERSION),
  file: z.strictObject({
    sha256: z.string().regex(/^[0-9a-f]{64}$/),
    durationSec: finite.positive(),
  }),
  bpm: finite.positive(),
  beatsPerBar: z.literal(4),
  firstDownbeatSec: finite.min(0),
  sections: z
    .array(
      z.strictObject({
        role: z.enum(SECTION_ROLES),
        startBar: z.number().int().min(1),
        bars: z.number().int().min(1),
        startSec: finite.min(0),
        endSec: finite.positive(),
        // dB relative to the song mean
        energyDb: finite,
        subDb: finite,
        midDb: finite,
      }),
    )
    .min(1)
    .max(32),
});
export type StructureAnalysis = z.infer<typeof StructureAnalysisSchema>;

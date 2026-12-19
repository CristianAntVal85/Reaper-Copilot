import { z } from "zod";

export const AUDIO_FEATURES_SCHEMA_VERSION = 3;

/**
 * Revision of the analysis method in `python/analysis`. Bump it by hand whenever the method
 * changes without a contract change, so cached analyses from the old method are not reused.
 */
export const ANALYSIS_REVISION = "3";

/** Revision part of the analysis cache key: contract version plus method revision. */
export const ANALYSIS_CACHE_REVISION = `${AUDIO_FEATURES_SCHEMA_VERSION}.${ANALYSIS_REVISION}`;

export const TONICS = ["C", "C#", "D", "D#", "E", "F", "F#", "G", "G#", "A", "A#", "B"] as const;

const finite = z.number().finite();
const confidence = finite.min(0).max(1);

export const AudioFeaturesSchema = z.strictObject({
  schemaVersion: z.literal(AUDIO_FEATURES_SCHEMA_VERSION),
  file: z.strictObject({
    sha256: z.string().regex(/^[0-9a-f]{64}$/),
    durationSec: finite.positive(),
    sampleRate: z.number().int().positive(),
    channels: z.number().int().positive(),
  }),
  /** The measured span (`null` = the whole file). Everything below is measured on it. */
  segment: z
    .strictObject({ startSec: finite.min(0), endSec: finite.positive() })
    .refine((s) => s.startSec < s.endSec, { message: "startSec must be below endSec" })
    .nullable(),
  tempo: z.strictObject({
    bpm: finite.positive(),
    confidence,
    alternatives: z.array(finite.positive()),
    target: z
      .strictObject({
        bpm: finite.positive(),
        deviationBpm: finite,
        matches: z.boolean(),
      })
      .nullable(),
  }),
  key: z.strictObject({
    tonic: z.enum(TONICS),
    mode: z.enum(["major", "minor"]),
    confidence,
  }),
  loudness: z.strictObject({
    integratedLufs: finite,
    peakDb: finite,
  }),
  bands: z.strictObject({
    sub: finite,
    bass: finite,
    lowMid: finite,
    mid: finite,
    highMid: finite,
    high: finite,
  }),
  dynamics: z.strictObject({
    crestFactorDb: finite,
  }),
  timbre: z.strictObject({
    centroidHz: finite.min(0),
    rolloffHz: finite.min(0),
    flatness: finite.min(0).max(1),
  }),
  /** `hits` is 0 when no strike was found; then both times are 0 and criteria are unmeasured. */
  envelope: z.strictObject({
    hits: z.number().int().min(0),
    attackMs: finite.min(0),
    decayMs: finite.min(0),
  }),
});

export type AudioFeatures = z.infer<typeof AudioFeaturesSchema>;

import { compareFeatures, FeatureDiffSchema } from "@reaper-copilot/core";
import { z } from "zod";
import { analyzeWithCache } from "./analyze-with-cache.ts";
import { resolveAssetPath } from "./resolve-asset-path.ts";
import {
  refineSegment,
  segmentOptions,
  segmentShape,
} from "./segment-input.ts";
import { defineTool } from "./tool-definition.ts";

const AudioRefSchema = z
  .strictObject({
    path: z.string().min(1),
    targetBpm: z.number().finite().min(60).max(320).optional(),
    ...segmentShape,
  })
  .superRefine(refineSegment);

export const CompareAudioInputSchema = z.strictObject({
  a: AudioRefSchema,
  b: AudioRefSchema,
});

export const compareAudio = defineTool({
  name: "compare_audio",
  description:
    "Compare two audio files in the workspace and return the measured differences. " +
    "Use it to compare one version of a track with another, or a track with a reference. " +
    "Each numeric metric reports a, b and delta, where delta = b - a; key.same tells whether both tracks share key and mode. " +
    "a.path and b.path are relative to the workspace (.wav, .flac, .mp3, .aiff, .ogg). " +
    "targetBpm (60-320) is optional per file: it only picks the tempo octave, it does not pull the measurement. " +
    "Each side also accepts startSec and endSec (both or neither, seconds, at least 0.5 s apart) to compare only a segment, for example a reference section such as the drop proposed by analyze_structure against a render; with a segment everything is measured inside it except file, and each side's segment is echoed in its analysis. A segment outside the audio or shorter than 0.5 s fails with out_of_range. " +
    "The 16 metrics (loudness, bands, dynamics, tempo, timbre.centroidHz/rolloffHz/flatness, envelope.attackMs/decayMs, duration) each carry a, b and delta = b - a. " +
    "timbre.centroidHz is brightness, rolloffHz the frequency under which 85% of the energy lies, flatness 0 for a pure tone and close to 1 for noise; envelope.attackMs and decayMs are medians per strike (hits 0 means no strikes and both are 0); attackMs does not go below about 6 ms, so compare it rather than reading it as absolute, and in a dense mix decayMs is cut short by the next strike.",
  risk: "read",
  inputSchema: CompareAudioInputSchema,
  outputSchema: FeatureDiffSchema,
  handler: async ({ a, b }, ctx) => {
    // Validate both paths before touching the analyzer (constitution, rule 13).
    const pathA = await resolveAssetPath(ctx.workspaceRoot, a.path);
    const pathB = await resolveAssetPath(ctx.workspaceRoot, b.path);
    // Sequential on purpose: the Python analysis is heavy.
    const first = await analyzeWithCache(ctx, pathA, {
      ...(a.targetBpm === undefined ? {} : { targetBpm: a.targetBpm }),
      ...segmentOptions(a),
    });
    const second = await analyzeWithCache(ctx, pathB, {
      ...(b.targetBpm === undefined ? {} : { targetBpm: b.targetBpm }),
      ...segmentOptions(b),
    });
    return compareFeatures(first.features, second.features, {
      a: a.path,
      b: b.path,
    });
  },
});

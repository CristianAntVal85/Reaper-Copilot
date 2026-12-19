import { AudioFeaturesSchema } from "@reaper-copilot/core";
import { z } from "zod";
import { analyzeWithCache } from "./analyze-with-cache.ts";
import { resolveAssetPath } from "./resolve-asset-path.ts";
import {
  refineSegment,
  segmentOptions,
  segmentShape,
} from "./segment-input.ts";
import { defineTool } from "./tool-definition.ts";

export const AnalyzeAudioInputSchema = z
  .strictObject({
    path: z.string().min(1),
    targetBpm: z.number().finite().min(60).max(320).optional(),
    ...segmentShape,
  })
  .superRefine(refineSegment);

export const analyzeAudio = defineTool({
  name: "analyze_audio",
  description:
    "Analyze an audio file in the workspace and return compact JSON: tempo, key, loudness, " +
    "band energies and dynamics. Use it whenever you need measured facts about a track. " +
    "path is relative to the workspace (.wav, .flac, .mp3, .aiff, .ogg). " +
    "Without targetBpm the tempo is searched in 115-230 BPM. " +
    "Pass targetBpm (60-320) when the approximate tempo is known: it only picks the octave (the measured tempo or its half or double), it does not pull the measurement. " +
    "tempo.alternatives lists half, double, 2/3, 3/2, 3/4 and 4/3 of the measured tempo, most likely first: when confidence is low, the true tempo is often the first one; re-run with it as targetBpm to check. " +
    "tempo.target.matches tells whether the measured tempo is within 1 BPM of targetBpm; tempo.target is null without it. " +
    "Optional startSec and endSec (both or neither, seconds, at least 0.5 s apart) analyze only that segment; the result echoes it in segment (null without it) and everything is measured inside it except file, which describes the whole file. " +
    "Use a segment to measure one section of a reference, for example the drop proposed by analyze_structure (its startSec and endSec), and compare it with a render. A segment outside the audio or shorter than 0.5 s fails with out_of_range. " +
    "timbre: centroidHz (brightness), rolloffHz (frequency under which 85% of the energy lies), flatness (0 pure tone, close to 1 noise). " +
    "envelope: median over the strikes of attackMs and decayMs (time to fall 12 dB), hits = number of valid strikes. hits 0 means no strikes (pad, silence), both times are 0 and criteria on envelope.* are unmeasured. " +
    "attackMs does not go below about 6 ms: use it to compare, not as an absolute value. In a dense mix decayMs is cut short by the next strike: it is measured better on a render of a single part.",
  risk: "read",
  inputSchema: AnalyzeAudioInputSchema,
  outputSchema: AudioFeaturesSchema,
  handler: async ({ path, targetBpm, startSec, endSec }, ctx) => {
    // Validate before touching the analyzer (constitution, rule 13).
    const assetPath = await resolveAssetPath(ctx.workspaceRoot, path);
    const { features } = await analyzeWithCache(ctx, assetPath, {
      ...(targetBpm === undefined ? {} : { targetBpm }),
      ...segmentOptions({ startSec, endSec }),
    });
    return features;
  },
});

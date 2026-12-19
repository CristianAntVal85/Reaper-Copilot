import { randomUUID } from "node:crypto";
import { lstat, mkdir, realpath, rename, rm } from "node:fs/promises";
import path from "node:path";
import {
  CopilotError,
  SegmentSchema,
  STEMS_MAX_SEGMENT_SEC,
  STEMS_MIN_SEGMENT_SEC,
  STEM_NAMES,
} from "@reaper-copilot/core";
import { z } from "zod";
import { hashFile } from "./analyze-with-cache.ts";
import { resolveAssetPath } from "./resolve-asset-path.ts";
import { defineTool } from "./tool-definition.ts";

export const SeparateStemsInputSchema = z
  .strictObject({
    path: z.string().min(1),
    startSec: z.number().finite().min(0),
    endSec: z.number().finite(),
  })
  .superRefine((value, ctx) => {
    const length = value.endSec - value.startSec;
    if (length < STEMS_MIN_SEGMENT_SEC) {
      ctx.addIssue({ code: "custom", message: `the segment must last at least ${STEMS_MIN_SEGMENT_SEC} s` });
    } else if (length > STEMS_MAX_SEGMENT_SEC) {
      ctx.addIssue({ code: "custom", message: `the segment must last at most ${STEMS_MAX_SEGMENT_SEC} s` });
    }
  });

const relativePath = z.string().min(1).max(200);

export const SeparateStemsOutputSchema = z.strictObject({
  stems: z.strictObject({
    drums: relativePath,
    bass: relativePath,
    other: relativePath,
    vocals: relativePath,
  }),
  segment: SegmentSchema,
  cached: z.boolean(),
});

function isInside(root: string, target: string): boolean {
  const rel = path.relative(root, target);
  return rel !== "" && rel !== ".." && !rel.startsWith(`..${path.sep}`) && !path.isAbsolute(rel);
}

async function lstatOrNull(target: string) {
  try {
    return await lstat(target);
  } catch (error) {
    const code = (error as NodeJS.ErrnoException).code;
    if (code === "ENOENT" || code === "ENOTDIR") return null;
    throw error;
  }
}

/** True when `dir` is a real directory (not a link) directly under `stemsDir` with the four WAV files. */
async function isCompleteResult(stemsDir: string, dir: string): Promise<boolean> {
  const info = await lstatOrNull(dir);
  if (info === null || !info.isDirectory()) return false;
  if (!isInside(stemsDir, await realpath(dir))) return false;
  for (const stem of STEM_NAMES) {
    const file = await lstatOrNull(path.join(dir, `${stem}.wav`));
    if (file === null || !file.isFile()) return false;
  }
  return true;
}

function formatSeconds(value: number): string {
  return value.toFixed(3).replace(".", "p");
}

export const separateStems = defineTool({
  name: "separate_stems",
  description:
    "Separate a segment of an audio file in the workspace into four stems (drums, bass, other, vocals) and return their paths, relative to the workspace. " +
    "Use it to isolate one part of a reference before analyzing or transcribing it, for example the lead of a drop in `other` without the kick and the bass. " +
    "`drums` isolates the kick, so analyze_audio's envelope works on it; `other` usually carries the lead or the riff that transcribe_riff reads. " +
    "path is relative to the workspace (.wav, .flac, .mp3, .aiff, .ogg). " +
    "startSec and endSec are mandatory (seconds, between 0.5 and 60 s apart): take them from the sections of analyze_structure. A segment shorter, longer or outside the audio fails with invalid input or out_of_range. " +
    "It takes tens of seconds (about 10 s per 20 s of audio). The result is reused: a second call with the same file and segment answers at once with cached true. " +
    "If the separation environment is not installed it fails with stems_unavailable: the user must run `pnpm stems:setup`. " +
    "The stems are files under workspace/stems; the Reaper project is not touched.",
  risk: "read",
  inputSchema: SeparateStemsInputSchema,
  outputSchema: SeparateStemsOutputSchema,
  handler: async ({ path: input, startSec, endSec }, ctx) => {
    const source = await resolveAssetPath(ctx.workspaceRoot, input);
    const segment = { startSec, endSec };

    const realRoot = await realpath(ctx.workspaceRoot);
    const stemsDir = path.join(realRoot, "stems");
    await mkdir(stemsDir, { recursive: true });
    const stemsInfo = await lstat(stemsDir);
    if (!stemsInfo.isDirectory() || !isInside(realRoot, await realpath(stemsDir))) {
      throw new CopilotError("path_outside_workspace", "the stems folder is not a directory inside the workspace");
    }
    const realStems = await realpath(stemsDir);

    const name = `${(await hashFile(source)).slice(0, 12)}-${formatSeconds(startSec)}-${formatSeconds(endSec)}`;
    const finalDir = path.join(realStems, name);
    const output = (cached: boolean) => ({
      stems: Object.fromEntries(STEM_NAMES.map((stem) => [stem, `stems/${name}/${stem}.wav`])) as {
        drums: string;
        bass: string;
        other: string;
        vocals: string;
      },
      segment,
      cached,
    });

    if (await isCompleteResult(realStems, finalDir)) return output(true);

    const tmpDir = path.join(realStems, `.partial-${randomUUID()}`);
    try {
      await ctx.stems.separate(source, segment, tmpDir);
      const existing = await lstatOrNull(finalDir);
      if (existing !== null) {
        // Incomplete leftovers: only a real directory directly under stems is removed, never a link.
        if (existing.isDirectory() && path.dirname(finalDir) === realStems) {
          await rm(finalDir, { recursive: true });
        } else {
          await rm(finalDir);
        }
      }
      await rename(tmpDir, finalDir);
    } catch (error) {
      await rm(tmpDir, { recursive: true, force: true }).catch(() => undefined);
      throw error;
    }
    return output(false);
  },
});

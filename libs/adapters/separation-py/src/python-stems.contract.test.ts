import { existsSync } from "node:fs";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  asAssetPath,
  SeparationResultSchema,
  STEM_NAMES,
  TranscriptionResultSchema,
} from "@reaper-copilot/core";
import { DEFAULT_STEMS_PYTHON_PATH, PythonStems } from "./python-stems.ts";

// Real Python, real Demucs and basic-pitch. Run with `nx run-many -t test:contract` (check:full).
const SAMPLE_RATE = 44_100;
const venvReady = existsSync(DEFAULT_STEMS_PYTHON_PATH);
if (!venvReady) {
  console.warn(
    `SKIPPED: separation environment missing at ${DEFAULT_STEMS_PYTHON_PATH}: run pnpm stems:setup first`,
  );
}

/** 16-bit PCM stereo WAV: a sustained A3 sine with a short click every half second. */
function toneWav(seconds: number): Buffer {
  const frames = SAMPLE_RATE * seconds;
  const samples = new Int16Array(frames * 2);
  for (let i = 0; i < frames; i++) {
    const t = i / SAMPLE_RATE;
    const click = i % (SAMPLE_RATE / 2) < 400 ? Math.exp(-(i % (SAMPLE_RATE / 2)) / 80) : 0;
    const value = Math.round(
      32767 * (0.4 * Math.sin(2 * Math.PI * 220 * t) + 0.3 * click * Math.sin(2 * Math.PI * 1000 * t)),
    );
    samples[i * 2] = value;
    samples[i * 2 + 1] = value;
  }
  const data = Buffer.from(samples.buffer);
  const header = Buffer.alloc(44);
  header.write("RIFF", 0);
  header.writeUInt32LE(36 + data.length, 4);
  header.write("WAVEfmt ", 8);
  header.writeUInt32LE(16, 16);
  header.writeUInt16LE(1, 20);
  header.writeUInt16LE(2, 22);
  header.writeUInt32LE(SAMPLE_RATE, 24);
  header.writeUInt32LE(SAMPLE_RATE * 4, 28);
  header.writeUInt16LE(4, 32);
  header.writeUInt16LE(16, 34);
  header.write("data", 36);
  header.writeUInt32LE(data.length, 40);
  return Buffer.concat([header, data]);
}

let dir: string;
let wavPath: string;

beforeAll(async () => {
  if (!venvReady) return;
  dir = await mkdtemp(join(tmpdir(), "separation-py-contract-"));
  wavPath = join(dir, "tone 220.wav"); // a space on purpose
  await writeFile(wavPath, toneWav(4));
});
afterAll(async () => {
  if (dir) await rm(dir, { recursive: true, force: true });
});

describe.skipIf(!venvReady)("PythonStems with the real separation package", () => {
  const stems = new PythonStems({
    pythonPath: DEFAULT_STEMS_PYTHON_PATH,
    separateTimeoutMs: 170_000,
    transcribeTimeoutMs: 170_000,
  });
  const segment = { startSec: 0.5, endSec: 3.5 };

  it("separates a segment: valid output and the four WAV files", async () => {
    const outDir = join(dir, "stems out");
    const result = await stems.separate(asAssetPath(wavPath), segment, outDir);
    expect(SeparationResultSchema.safeParse(result).success).toBe(true);
    expect(result.segment).toEqual(segment);
    for (const name of STEM_NAMES) expect(existsSync(join(outDir, `${name}.wav`))).toBe(true);
  });

  it("transcribes a segment and the result passes the contract", async () => {
    const result = await stems.transcribe(asAssetPath(wavPath), segment);
    expect(TranscriptionResultSchema.safeParse(result).success).toBe(true);
    expect(result.segment).toEqual(segment);
  });

  it("reports file_not_found for a missing file", async () => {
    const error = await stems.transcribe(asAssetPath(join(dir, "missing.wav")), segment).catch((e) => e);
    expect(error.code).toBe("file_not_found");
  });

  it("reports out_of_range for a segment beyond the audio", async () => {
    const error = await stems
      .transcribe(asAssetPath(wavPath), { startSec: 3.9, endSec: 30 })
      .catch((e) => e);
    expect(error.code).toBe("out_of_range");
  });
});

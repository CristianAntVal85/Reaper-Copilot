import {
  asAssetPath,
  CopilotError,
  SeparationResultSchema,
  TranscriptionResultSchema,
} from "@reaper-copilot/core";
import { describe, expect, it } from "vitest";
import { FakeStems, SAMPLE_SEGMENT, SAMPLE_SEPARATION, SAMPLE_TRANSCRIPTION } from "./fake-stems.ts";

const song = asAssetPath("/ws/song.wav");

describe("FakeStems", () => {
  it("ships samples that satisfy the contracts", () => {
    expect(SeparationResultSchema.safeParse(SAMPLE_SEPARATION).success).toBe(true);
    expect(TranscriptionResultSchema.safeParse(SAMPLE_TRANSCRIPTION).success).toBe(true);
  });

  it("returns the results and records the calls", async () => {
    const fake = new FakeStems();
    expect(await fake.separate(song, SAMPLE_SEGMENT, "/ws/stems/x")).toBe(SAMPLE_SEPARATION);
    expect(await fake.transcribe(song, SAMPLE_SEGMENT)).toBe(SAMPLE_TRANSCRIPTION);
    expect(fake.separateCalls).toEqual([{ path: song, segment: SAMPLE_SEGMENT, outDir: "/ws/stems/x" }]);
    expect(fake.transcribeCalls).toEqual([{ path: song, segment: SAMPLE_SEGMENT }]);
  });

  it("fails with the configured error and still records the call", async () => {
    const error = new CopilotError("stems_unavailable", "no model");
    const fake = new FakeStems({ error });
    await expect(fake.separate(song, SAMPLE_SEGMENT, "/o")).rejects.toBe(error);
    await expect(fake.transcribe(song, SAMPLE_SEGMENT)).rejects.toBe(error);
    expect(fake.separateCalls).toHaveLength(1);
    expect(fake.transcribeCalls).toHaveLength(1);
  });
});

import { describe, expect, it } from "vitest";
import { z } from "zod";
import { ANALYSIS_REVISION, AudioFeaturesSchema } from "./index.ts";

const valid = {
  schemaVersion: 3,
  segment: null,
  file: { sha256: "a".repeat(64), durationSec: 12.4, sampleRate: 44100, channels: 2 },
  tempo: { bpm: 128.0, confidence: 0.82, alternatives: [64.0, 256.0], target: null },
  key: { tonic: "A", mode: "minor", confidence: 0.61 },
  loudness: { integratedLufs: -9.3, peakDb: -0.4 },
  bands: { sub: -18.2, bass: -12.1, lowMid: -14.0, mid: -15.3, highMid: -17.8, high: -22.5 },
  dynamics: { crestFactorDb: 7.9 },
  timbre: { centroidHz: 2000, rolloffHz: 6000, flatness: 0.05 },
  envelope: { hits: 8, attackMs: 4, decayMs: 200 },
};

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Draft = Record<string, any>;

function variant(mutate: (draft: Draft) => void): unknown {
  const draft = JSON.parse(JSON.stringify(valid)) as Draft;
  mutate(draft);
  return draft;
}

describe("AudioFeaturesSchema", () => {
  it("accepts the example from the master document", () => {
    expect(AudioFeaturesSchema.safeParse(valid).success).toBe(true);
  });

  it("accepts a tempo target", () => {
    const withTarget = variant((d) => {
      d.tempo.target = { bpm: 190, deviationBpm: -30.05, matches: false };
    });
    expect(AudioFeaturesSchema.safeParse(withTarget).success).toBe(true);
  });

  it("accepts a segment and an envelope without hits", () => {
    const seg = variant((d) => {
      d.segment = { startSec: 45, endSec: 67.1 };
      d.envelope = { hits: 0, attackMs: 0, decayMs: 0 };
    });
    expect(AudioFeaturesSchema.safeParse(seg).success).toBe(true);
  });

  it("exposes the analysis revision", () => {
    expect(ANALYSIS_REVISION).toBe("2");
  });

  it("derives its type with z.infer", () => {
    const parsed: z.infer<typeof AudioFeaturesSchema> = AudioFeaturesSchema.parse(valid);
    expect(parsed.key.tonic).toBe("A");
  });

  it.each<[string, (d: Draft) => void]>([
    ["missing field", (d) => delete d.tempo.confidence],
    ["missing section", (d) => delete d.bands],
    ["bpm as text", (d) => (d.tempo.bpm = "128")],
    ["schemaVersion 1", (d) => (d.schemaVersion = 1)],
    ["schemaVersion 2", (d) => (d.schemaVersion = 2)],
    ["missing segment", (d) => delete d.segment],
    ["missing timbre", (d) => delete d.timbre],
    ["missing envelope", (d) => delete d.envelope],
    ["segment with end before start", (d) => (d.segment = { startSec: 5, endSec: 5 })],
    ["segment with negative start", (d) => (d.segment = { startSec: -1, endSec: 5 })],
    ["segment with extra field", (d) => (d.segment = { startSec: 1, endSec: 5, x: 1 })],
    ["negative centroid", (d) => (d.timbre.centroidHz = -1)],
    ["flatness above 1", (d) => (d.timbre.flatness = 1.1)],
    ["fractional hits", (d) => (d.envelope.hits = 1.5)],
    ["negative hits", (d) => (d.envelope.hits = -1)],
    ["negative decay", (d) => (d.envelope.decayMs = -1)],
    ["NaN attack", (d) => (d.envelope.attackMs = NaN)],
    ["timbre with extra field", (d) => (d.timbre.x = 1)],
    ["tempo without target", (d) => delete d.tempo.target],
    ["target without matches", (d) => (d.tempo.target = { bpm: 190, deviationBpm: -30 })],
    [
      "target with NaN deviation",
      (d) => (d.tempo.target = { bpm: 190, deviationBpm: NaN, matches: false }),
    ],
    [
      "target with infinite deviation",
      (d) => (d.tempo.target = { bpm: 190, deviationBpm: Infinity, matches: false }),
    ],
    [
      "target with extra field",
      (d) => (d.tempo.target = { bpm: 190, deviationBpm: -30, matches: false, extra: 1 }),
    ],
    ["invalid tonic", (d) => (d.key.tonic = "H")],
    ["invalid mode", (d) => (d.key.mode = "dorian")],
    ["NaN", (d) => (d.loudness.integratedLufs = NaN)],
    ["Infinity", (d) => (d.bands.sub = Infinity)],
    ["-Infinity", (d) => (d.loudness.peakDb = -Infinity)],
    ["confidence above 1", (d) => (d.key.confidence = 1.5)],
    ["short sha256", (d) => (d.file.sha256 = "abc")],
    ["unknown field", (d) => (d.extra = 1)],
  ])("rejects %s", (_name, mutate) => {
    expect(AudioFeaturesSchema.safeParse(variant(mutate)).success).toBe(false);
  });
});

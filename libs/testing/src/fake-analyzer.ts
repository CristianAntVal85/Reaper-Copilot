import type {
  AnalyzeOptions,
  AnalyzerPort,
  AssetPath,
  AudioFeatures,
  ReplayAssets,
  StructureAnalysis,
} from "@reaper-copilot/core";

/** A valid `AudioFeatures` value, used when a test does not care about the content. */
export const SAMPLE_AUDIO_FEATURES: AudioFeatures = {
  schemaVersion: 3,
  file: { sha256: "a".repeat(64), durationSec: 12.5, sampleRate: 44100, channels: 2 },
  segment: null,
  tempo: { bpm: 120, confidence: 0.9, alternatives: [60, 240], target: null },
  key: { tonic: "A", mode: "minor", confidence: 0.8 },
  loudness: { integratedLufs: -14, peakDb: -1 },
  bands: { sub: -30, bass: -20, lowMid: -22, mid: -24, highMid: -28, high: -35 },
  dynamics: { crestFactorDb: 12 },
  timbre: { centroidHz: 2000, rolloffHz: 6000, flatness: 0.05 },
  envelope: { hits: 8, attackMs: 4, decayMs: 200 },
};

/** Valid `ReplayAssets`: a flat waveform and a falling spectrum on 96 log-spaced bands. */
export const SAMPLE_REPLAY_ASSETS: ReplayAssets = {
  durationSec: 12.5,
  waveform: {
    min: Array.from({ length: 800 }, () => -0.5),
    max: Array.from({ length: 800 }, () => 0.5),
  },
  spectrum: {
    freqHz: Array.from({ length: 96 }, (_, i) => Math.round(20 * 1000 ** (i / 95) * 100) / 100),
    db: Array.from({ length: 96 }, (_, i) => -20 - i * 0.5),
  },
};

/** A valid `StructureAnalysis`: intro, build, drop and outro over 56 bars at 120 BPM. */
export const SAMPLE_STRUCTURE_ANALYSIS: StructureAnalysis = {
  schemaVersion: 1,
  file: { sha256: "b".repeat(64), durationSec: 112 },
  bpm: 120,
  beatsPerBar: 4,
  firstDownbeatSec: 0.1,
  sections: [
    { role: "intro", startBar: 1, bars: 8, startSec: 0.1, endSec: 16.1, energyDb: -8, subDb: -12, midDb: -6 },
    { role: "build", startBar: 9, bars: 16, startSec: 16.1, endSec: 48.1, energyDb: -2, subDb: -4, midDb: -1 },
    { role: "drop", startBar: 25, bars: 16, startSec: 48.1, endSec: 80.1, energyDb: 3, subDb: 5, midDb: 2 },
    { role: "outro", startBar: 41, bars: 16, startSec: 80.1, endSec: 112, energyDb: -6, subDb: -9, midDb: -5 },
  ],
};

export interface ReplayAssetsCall {
  readonly input: AssetPath;
  readonly output: string;
}

export interface AnalyzerCall {
  readonly path: AssetPath;
  readonly options: AnalyzeOptions | undefined;
}

/** In-memory `AnalyzerPort`: configurable result, configurable failure, call log. */
export class FakeAnalyzer implements AnalyzerPort {
  result: AudioFeatures;
  /** When set, `analyze` rejects with this error instead of returning `result`. */
  error: Error | undefined;
  /** When set, picks the result per analyzed path instead of `result`. */
  resultFor: ((path: AssetPath) => AudioFeatures) | undefined;
  readonly calls: AnalyzerCall[] = [];
  readonly replayAssetsCalls: ReplayAssetsCall[] = [];
  /** Result of `replayAssets`; when `error` is set, that is thrown instead. */
  replayAssetsResult: ReplayAssets = SAMPLE_REPLAY_ASSETS;
  readonly structureCalls: AnalyzerCall[] = [];
  /** Result of `analyzeStructure`; when `error` is set, that is thrown instead. */
  structureResult: StructureAnalysis = SAMPLE_STRUCTURE_ANALYSIS;

  constructor(init: {
      result?: AudioFeatures;
      error?: Error;
      resultFor?: (path: AssetPath) => AudioFeatures;
    } = {},) {
    this.result = init.result ?? SAMPLE_AUDIO_FEATURES;
    this.error = init.error;
    this.resultFor = init.resultFor;
  }

  async analyze(path: AssetPath, options?: AnalyzeOptions): Promise<AudioFeatures> {
    this.calls.push({ path, options });
    if (this.error) throw this.error;
    return this.resultFor ? this.resultFor(path) : this.result;
  }

  async replayAssets(input: AssetPath, output: string): Promise<ReplayAssets> {
    this.replayAssetsCalls.push({ input, output });
    if (this.error) throw this.error;
    return this.replayAssetsResult;
  }

  async analyzeStructure(path: AssetPath, options?: AnalyzeOptions): Promise<StructureAnalysis> {
    this.structureCalls.push({ path, options });
    if (this.error) throw this.error;
    return this.structureResult;
  }
}

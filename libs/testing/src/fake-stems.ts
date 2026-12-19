import type {
  AssetPath,
  Segment,
  SeparationResult,
  StemsPort,
  TranscriptionResult,
} from "@reaper-copilot/core";

export const SAMPLE_SEGMENT: Segment = { startSec: 0, endSec: 8 };

/** A valid `SeparationResult`. */
export const SAMPLE_SEPARATION: SeparationResult = {
  schemaVersion: 1,
  model: "htdemucs",
  segment: SAMPLE_SEGMENT,
  stems: ["drums", "bass", "other", "vocals"],
  sampleRate: 44100,
};

/** A valid `TranscriptionResult`: four quarter notes of A4 to C5 at 120 BPM. */
export const SAMPLE_TRANSCRIPTION: TranscriptionResult = {
  schemaVersion: 1,
  segment: SAMPLE_SEGMENT,
  notes: [
    { startSec: 0, endSec: 0.5, pitch: 69, amplitude: 0.8 },
    { startSec: 0.5, endSec: 1, pitch: 72, amplitude: 0.6 },
    { startSec: 1, endSec: 1.5, pitch: 71, amplitude: 0.7 },
    { startSec: 1.5, endSec: 2, pitch: 69, amplitude: 0.9 },
  ],
};

export interface SeparateCall {
  readonly path: AssetPath;
  readonly segment: Segment;
  readonly outDir: string;
}

export interface TranscribeCall {
  readonly path: AssetPath;
  readonly segment: Segment;
}

/** In-memory `StemsPort`: configurable results, configurable failure, call log. It writes no files. */
export class FakeStems implements StemsPort {
  separationResult: SeparationResult;
  transcriptionResult: TranscriptionResult;
  /** When set, both methods reject with this error. */
  error: Error | undefined;
  readonly separateCalls: SeparateCall[] = [];
  readonly transcribeCalls: TranscribeCall[] = [];

  constructor(init: { separation?: SeparationResult; transcription?: TranscriptionResult; error?: Error } = {}) {
    this.separationResult = init.separation ?? SAMPLE_SEPARATION;
    this.transcriptionResult = init.transcription ?? SAMPLE_TRANSCRIPTION;
    this.error = init.error;
  }

  async separate(path: AssetPath, segment: Segment, outDir: string): Promise<SeparationResult> {
    this.separateCalls.push({ path, segment, outDir });
    if (this.error) throw this.error;
    return this.separationResult;
  }

  async transcribe(path: AssetPath, segment: Segment): Promise<TranscriptionResult> {
    this.transcribeCalls.push({ path, segment });
    if (this.error) throw this.error;
    return this.transcriptionResult;
  }
}

import type { AssetPath } from "./asset-path.ts";
import type {
  AppliedFxChain,
  DawItem,
  FxChain,
  ItemId,
  JobId,
  JobStatus,
  MidiClipSpec,
  MidiClipsResult,
  MidiClipsSpec,
  MixResult,
  ProjectState,
  Region,
  RegionSpec,
  SliceSpec,
  StretchSpec,
  TrackId,
  TrackRef,
  TrackVolumeSpec,
  TrackVolumesResult,
} from "./daw.ts";
import type { AudioFeatures } from "./audio-features.ts";
import type { ReplayAssets } from "./replay.ts";
import type { Segment, SeparationResult, TranscriptionResult } from "./stems.ts";
import type { StructureAnalysis } from "./structure-analysis.ts";
import type { Task, Verification } from "./task.ts";
import type { AnalysisCacheKey, ToolCallTrace } from "./storage.ts";

export interface AnalyzeOptions {
  targetBpm?: number;
  /** Measured span in seconds; both or neither. */
  startSec?: number;
  endSec?: number;
}

export interface AnalyzerPort {
  analyze(path: AssetPath, options?: AnalyzeOptions): Promise<AudioFeatures>;
  /** Writes an MP3 of `input` to `output` (which must not exist) and returns its chart data. */
  replayAssets(input: AssetPath, output: string): Promise<ReplayAssets>;
  /** Heuristic segmentation of a track on a 4/4 bar grid. Not cached. */
  analyzeStructure(path: AssetPath, options?: AnalyzeOptions): Promise<StructureAnalysis>;
}

export interface StemsPort {
  /** Separates a segment into 4 stems inside `outDir` (must not exist). */
  separate(path: AssetPath, segment: Segment, outDir: string): Promise<SeparationResult>;
  /** Raw polyphonic notes of a segment, times relative to its start. */
  transcribe(path: AssetPath, segment: Segment): Promise<TranscriptionResult>;
}

export interface StoragePort {
  getCachedAnalysis(key: AnalysisCacheKey): Promise<AudioFeatures | null>;
  putCachedAnalysis(key: AnalysisCacheKey, features: AudioFeatures): Promise<void>;
  recordToolCall(trace: ToolCallTrace): Promise<void>;
  /** Most recent first. `taskId` keeps only the calls attributed to that task. */
  listToolCalls(options?: { limit?: number; taskId?: string }): Promise<ToolCallTrace[]>;
  /** Rejects a task that fails `TaskSchema` or whose `taskId` already exists. */
  createTask(task: Task): Promise<void>;
  getTask(taskId: string): Promise<Task | null>;
  /**
   * Rejects a verification that fails `VerificationSchema` (without `attempt`). The storage assigns
   * `attempt = MAX(attempt) + 1` for the task, atomically, and returns the stored verification.
   */
  recordVerification(verification: Omit<Verification, "attempt">): Promise<Verification>;
  /** Ascending `attempt`. */
  listVerifications(taskId: string): Promise<Verification[]>;
}

export interface DawPort {
  getProjectState(): Promise<ProjectState>;
  setTempo(bpm: number): Promise<{ tempo: number }>;
  importAudio(path: AssetPath): Promise<{ track: TrackRef; item: DawItem }>;
  createMidiClip(spec: MidiClipSpec): Promise<{ track: TrackRef; item: DawItem }>;
  /** One new track with a MIDI clip per placement, in a single undo step. */
  createMidiClips(spec: MidiClipsSpec): Promise<MidiClipsResult>;
  sliceByBars(item: ItemId, spec: SliceSpec): Promise<DawItem>;
  stretchToTempo(item: ItemId, spec: StretchSpec): Promise<DawItem>;
  applyFxChain(track: TrackId, chain: FxChain): Promise<AppliedFxChain>;
  render(item: ItemId, output: AssetPath): Promise<JobId>;
  getJob(job: JobId): Promise<JobStatus>;
  /** Refuses with `regions_exist` if the project already has regions. */
  createRegions(regions: RegionSpec[]): Promise<{ regions: Region[] }>;
  /** 1..64 specs without repeated trackId, in a single undo step; returns the faders as read back. */
  setTrackVolumes(specs: TrackVolumeSpec[]): Promise<TrackVolumesResult>;
  /** Faders (1..64 specs) and the master chain in a single undo step; no step if nothing changes and the chain is null. */
  applyMix(specs: TrackVolumeSpec[], masterChain: FxChain | null): Promise<MixResult>;
  undo(): Promise<{ undone: string }>;
}

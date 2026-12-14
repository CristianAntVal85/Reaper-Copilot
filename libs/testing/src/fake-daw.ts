import {
  CopilotError,
  type AppliedFxChain,
  type AssetPath,
  type DawItem,
  type DawPort,
  type FxChain,
  type ItemId,
  type JobId,
  type JobStatus,
  type MidiClipSpec,
  type MidiClipsResult,
  type MidiClipsSpec,
  MidiClipsSpecSchema,
  MidiClipSpecSchema,
  type MixResult,
  type ProjectState,
  type Region,
  type RegionSpec,
  RegionSpecsSchema,
  type SliceSpec,
  type StretchSpec,
  type TrackId,
  type TrackRef,
  type TrackVolumeSpec,
  TrackVolumeSpecsSchema,
  type TrackVolumesResult,
} from "@reaper-copilot/core";

export type FakeDawMethod =
  | "getProjectState"
  | "setTempo"
  | "setTrackVolumes"
  | "applyMix"
  | "importAudio"
  | "createMidiClip"
  | "createMidiClips"
  | "createRegions"
  | "sliceByBars"
  | "stretchToTempo"
  | "applyFxChain"
  | "render"
  | "getJob"
  | "undo";

export interface DawCall {
  readonly method: FakeDawMethod;
  readonly args: readonly unknown[];
}

interface FakeTrack {
  id: string;
  name: string;
  volumeDb: number;
  fx: string[];
  items: DawItem[];
}

interface FakeState {
  tempo: number;
  tracks: FakeTrack[];
  regions: Region[];
  master: FakeTrack;
}

interface FakeJob {
  status: JobStatus;
  durationSec: number;
  output: string;
}

/** Fixed id of the fake master track. */
export const FAKE_MASTER_ID = "{00000000-0000-0000-0000-0000000000FF}";
const MIN_RATE = 0.5;
const MAX_RATE = 2;

function clone<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T;
}

function guid(n: number): string {
  return `{${"0".repeat(8)}-0000-0000-0000-${n.toString(16).toUpperCase().padStart(12, "0")}}`;
}

/**
 * In-memory `DawPort` with the same semantics as the Reaper bridge: absolute slice and stretch
 * (idempotent), undo blocks labelled `Copilot: `, one render at a time. Render jobs stay in
 * `rendering` until the test calls `completeJob` or `failJob`.
 */
export class FakeDaw implements DawPort {
  readonly calls: DawCall[] = [];
  /** A method listed here rejects with its error (every time, until removed). */
  readonly failures: Partial<Record<FakeDawMethod, Error>> = {};
  /** Source length in seconds per imported path; `defaultSourceLengthSec` otherwise. */
  readonly sourceLengths = new Map<string, number>();
  defaultSourceLengthSec = 60;

  private state: FakeState = {
    tempo: 120,
    tracks: [],
    regions: [],
    master: { id: FAKE_MASTER_ID, name: "MASTER", volumeDb: 0, fx: [], items: [] },
  };
  private readonly undoStack: { label: string; before: FakeState }[] = [];
  private readonly sourceLengthByItem = new Map<string, number>();
  private readonly jobs = new Map<string, FakeJob>();
  private counter = 0;
  private activeJob: string | null = null;

  async getProjectState(): Promise<ProjectState> {
    this.enter("getProjectState", []);
    return this.snapshotState();
  }

  async setTempo(bpm: number): Promise<{ tempo: number }> {
    this.enter("setTempo", [bpm]);
    this.begin("set_tempo");
    this.state.tempo = bpm;
    return { tempo: bpm };
  }

  async setTrackVolumes(specs: TrackVolumeSpec[]): Promise<TrackVolumesResult> {
    this.enter("setTrackVolumes", [specs]);
    const parsed = TrackVolumeSpecsSchema.parse(specs);
    const tracks = parsed.map((spec) => {
      const track = this.findTrackOrMaster(spec.trackId);
      return { track, volumeDb: spec.volumeDb };
    });
    const changing = tracks.filter(({ track, volumeDb }) => Math.abs(track.volumeDb - volumeDb) > 1e-6);
    // Like Reaper, an unchanged fader opens no undo step.
    if (changing.length > 0) this.begin("set_track_volumes");
    for (const { track, volumeDb } of changing) track.volumeDb = volumeDb;
    return {
      tracks: tracks.map(({ track }) => ({ id: track.id, name: track.name, volumeDb: track.volumeDb })),
      changed: changing.length,
    };
  }

  async applyMix(specs: TrackVolumeSpec[], masterChain: FxChain | null): Promise<MixResult> {
    this.enter("applyMix", [specs, masterChain]);
    const parsed = TrackVolumeSpecsSchema.parse(specs);
    const tracks = parsed.map((spec) => ({ track: this.findTrackOrMaster(spec.trackId), volumeDb: spec.volumeDb }));
    const changing = tracks.filter(({ track, volumeDb }) => Math.abs(track.volumeDb - volumeDb) > 1e-6);
    if (changing.length > 0 || masterChain !== null) this.begin("apply_mix");
    for (const { track, volumeDb } of changing) track.volumeDb = volumeDb;
    return {
      tracks: tracks.map(({ track }) => ({ id: track.id, name: track.name, volumeDb: track.volumeDb })),
      changed: changing.length,
      master: masterChain === null ? null : this.addChain(this.state.master, masterChain),
    };
  }

  async importAudio(path: AssetPath): Promise<{ track: TrackRef; item: DawItem }> {
    this.enter("importAudio", [path]);
    this.begin("import_audio");
    const trackId = this.nextId();
    const itemId = this.nextId();
    const length = this.sourceLengths.get(path) ?? this.defaultSourceLengthSec;
    const name = path.split("/").pop() ?? path;
    const item: DawItem = {
      id: itemId,
      trackId,
      positionSec: 0,
      lengthSec: length,
      startOffsetSec: 0,
      playRate: 1,
      source: path,
      kind: "audio",
    };
    this.state.tracks.push({ id: trackId, name, volumeDb: 0, fx: [], items: [item] });
    this.sourceLengthByItem.set(itemId, length);
    return { track: { id: trackId, name }, item: { ...item } };
  }

  async createMidiClip(spec: MidiClipSpec): Promise<{ track: TrackRef; item: DawItem }> {
    this.enter("createMidiClip", [spec]);
    const parsed = MidiClipSpecSchema.parse(spec);
    this.begin("create_midi_clip");
    const name = parsed.name ?? "MIDI";
    const trackId = this.nextId();
    const item: DawItem = {
      id: this.nextId(),
      trackId,
      positionSec: 0,
      lengthSec: (parsed.bars * parsed.beatsPerBar * 60) / this.state.tempo,
      startOffsetSec: 0,
      playRate: 1,
      source: null,
      kind: "midi",
    };
    this.state.tracks.push({ id: trackId, name, volumeDb: 0, fx: [], items: [item] });
    return { track: { id: trackId, name }, item: { ...item } };
  }

  async createMidiClips(spec: MidiClipsSpec): Promise<MidiClipsResult> {
    this.enter("createMidiClips", [spec]);
    const parsed = MidiClipsSpecSchema.parse(spec);
    this.begin("create_midi_clips");
    const secPerQn = 60 / this.state.tempo;
    const trackId = this.nextId();
    const items = parsed.clips.map((clip) => ({
      id: this.nextId(),
      positionSec: clip.startQn * secPerQn,
      lengthSec: clip.beats * secPerQn,
      notes: clip.notes.length,
    }));
    const dawItems: DawItem[] = items.map((i) => ({
      id: i.id,
      trackId,
      positionSec: i.positionSec,
      lengthSec: i.lengthSec,
      startOffsetSec: 0,
      playRate: 1,
      source: null,
      kind: "midi",
    }));
    this.state.tracks.push({ id: trackId, name: parsed.name, volumeDb: 0, fx: [], items: dawItems });
    return { track: { id: trackId, name: parsed.name }, items };
  }

  async createRegions(specs: RegionSpec[]): Promise<{ regions: Region[] }> {
    this.enter("createRegions", [specs]);
    const parsed = RegionSpecsSchema.parse(specs);
    if (this.state.regions.length > 0) throw new CopilotError("regions_exist", "the project already has regions");
    this.begin("create_regions");
    const secPerQn = 60 / this.state.tempo;
    this.state.regions = parsed.map((r) => ({ name: r.name, startSec: r.startQn * secPerQn, endSec: r.endQn * secPerQn }));
    return { regions: clone(this.state.regions) };
  }

  /** Test helper: adds a track with a MIDI item, without going through any port method. */
  seedMidiItem(lengthSec = 8): { track: TrackRef; item: DawItem } {
    const trackId = this.nextId();
    const item: DawItem = {
      id: this.nextId(),
      trackId,
      positionSec: 0,
      lengthSec,
      startOffsetSec: 0,
      playRate: 1,
      source: null,
      kind: "midi",
    };
    this.state.tracks.push({ id: trackId, name: "MIDI", volumeDb: 0, fx: [], items: [item] });
    return { track: { id: trackId, name: "MIDI" }, item: { ...item } };
  }

  async sliceByBars(itemId: ItemId, spec: SliceSpec): Promise<DawItem> {
    this.enter("sliceByBars", [itemId, spec]);
    const item = this.findAudioItem(itemId);
    const beatsPerBar = spec.beatsPerBar ?? 4;
    const offsetSec = spec.offsetSec ?? 0;
    const barSec = (beatsPerBar * 60) / spec.sourceBpm;
    const startOffsetSec = offsetSec + (spec.startBar - 1) * barSec;
    const sourceLength = this.sourceLengthByItem.get(itemId) ?? this.defaultSourceLengthSec;
    if (startOffsetSec + spec.bars * barSec > sourceLength + 1e-9) {
      throw new CopilotError("out_of_range", "the slice goes past the end of the source");
    }
    this.begin("slice_loop");
    item.startOffsetSec = startOffsetSec;
    item.positionSec = 0;
    item.lengthSec = (spec.bars * barSec) / item.playRate;
    return { ...item };
  }

  async stretchToTempo(itemId: ItemId, spec: StretchSpec): Promise<DawItem> {
    this.enter("stretchToTempo", [itemId, spec]);
    const item = this.findAudioItem(itemId);
    const rate = spec.targetBpm / spec.sourceBpm;
    if (rate < MIN_RATE || rate > MAX_RATE) {
      throw new CopilotError("out_of_range", "the playback rate must lie within [0.5, 2]");
    }
    this.begin("time_stretch");
    const lengthAtUnitRate = item.lengthSec * item.playRate;
    item.playRate = rate;
    item.lengthSec = lengthAtUnitRate / rate;
    return { ...item };
  }

  async applyFxChain(trackId: TrackId, chain: FxChain): Promise<AppliedFxChain> {
    this.enter("applyFxChain", [trackId, chain]);
    const track = this.findTrackOrMaster(trackId);
    this.begin("apply_fx_chain");
    return this.addChain(track, chain);
  }

  async render(itemId: ItemId, output: AssetPath): Promise<JobId> {
    this.enter("render", [itemId, output]);
    const item = this.findItem(itemId);
    const jobId = `job-${++this.counter}`;
    this.jobs.set(jobId, {
      status: { jobId, status: "rendering", output: null, errorCode: null },
      durationSec: item.lengthSec,
      output,
    });
    this.activeJob = jobId;
    return jobId;
  }

  async getJob(jobId: JobId): Promise<JobStatus> {
    this.enter("getJob", [jobId], false);
    const job = this.jobs.get(jobId);
    if (!job) throw new CopilotError("job_not_found", "no job with that id");
    return job.status;
  }

  async undo(): Promise<{ undone: string }> {
    this.enter("undo", []);
    const entry = this.undoStack.pop();
    if (!entry) throw new CopilotError("nothing_to_undo", "there is nothing to undo");
    this.state = entry.before;
    return { undone: entry.label };
  }

  /** Test control: finishes a render job as `done`; the duration defaults to the item's length. */
  completeJob(jobId: JobId, durationSec?: number): void {
    const job = this.requireJob(jobId);
    job.status = {
      jobId,
      status: "done",
      output: { path: job.output, durationSec: durationSec ?? job.durationSec },
      errorCode: null,
    };
    if (this.activeJob === jobId) this.activeJob = null;
  }

  /** Test control: finishes a render job as `failed`. */
  failJob(jobId: JobId, errorCode = "render_failed"): void {
    const job = this.requireJob(jobId);
    job.status = { jobId, status: "failed", output: null, errorCode };
    if (this.activeJob === jobId) this.activeJob = null;
  }

  private requireJob(jobId: string): FakeJob {
    const job = this.jobs.get(jobId);
    if (!job) throw new Error(`FakeDaw: unknown job ${jobId}`);
    return job;
  }

  private enter(method: FakeDawMethod, args: unknown[], blockedByRender = true): void {
    this.calls.push({ method, args });
    const failure = this.failures[method];
    if (failure) throw failure;
    if (blockedByRender && this.activeJob !== null) {
      throw new CopilotError("daw_busy", "a render is in progress");
    }
  }

  private findTrackOrMaster(id: string): FakeTrack {
    const track = id === this.state.master.id ? this.state.master : this.state.tracks.find((t) => t.id === id);
    if (!track) throw new CopilotError("track_not_found", "no track with that id");
    return track;
  }

  private addChain(track: FakeTrack, chain: FxChain): AppliedFxChain {
    for (const fx of chain) track.fx.push(fx.plugin);
    return {
      trackId: track.id,
      fx: chain.map((fx) => ({
        plugin: fx.plugin,
        params: fx.params.map((p) => ({ name: p.name, text: "option" in p ? p.option : p.value.toFixed(2) })),
        config: (fx.config ?? []).map((c) => ({ name: c.name, value: c.value })),
        state: fx.state ? { modulations: fx.state.modulations ?? [], wavetables: fx.state.wavetables ?? {} } : null,
      })),
    };
  }

  private begin(action: string): void {
    this.undoStack.push({ label: `Copilot: ${action}`, before: clone(this.state) });
  }

  private nextId(): string {
    return guid(++this.counter);
  }

  private findItem(itemId: string): DawItem {
    for (const track of this.state.tracks) {
      const item = track.items.find((i) => i.id === itemId);
      if (item) return item;
    }
    throw new CopilotError("item_not_found", "no item with that id");
  }

  private findAudioItem(itemId: string): DawItem {
    const item = this.findItem(itemId);
    if (item.kind !== "audio") throw new CopilotError("item_not_audio", "the item is not audio");
    return item;
  }

  private snapshotState(): ProjectState {
    const copy = clone(this.state);
    const lengthSec = Math.max(
      0,
      ...copy.tracks.flatMap((t) => t.items.map((i) => i.positionSec + i.lengthSec)),
    );
    return {
      tempo: copy.tempo,
      lengthSec,
      regions: copy.regions,
      tracks: copy.tracks,
      master: { id: copy.master.id, volumeDb: copy.master.volumeDb, fx: copy.master.fx },
    };
  }
}

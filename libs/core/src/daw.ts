import { z } from "zod";
import { StylesSchema } from "./style.ts";
import { SECTION_ROLES, SectionNameSchema, STRUCTURE_MAX_BARS } from "./structure.ts";
import { AppliedVitalStateSchema, VITAL_PLUGIN, VitalStateSchema } from "./vital.ts";

const finite = z.number().finite();

/** Reaper GUID, as returned by `GetTrackGUID` / `GetSetMediaItemInfo_String`. */
export const REAPER_GUID_PATTERN = /^\{[0-9A-F]{8}(-[0-9A-F]{4}){3}-[0-9A-F]{12}\}$/;

export const ReaperIdSchema = z.string().regex(REAPER_GUID_PATTERN);
export const TrackIdSchema = ReaperIdSchema;
export const ItemIdSchema = ReaperIdSchema;
export const JobIdSchema = z.string().min(1);

export type TrackId = z.infer<typeof TrackIdSchema>;
export type ItemId = z.infer<typeof ItemIdSchema>;
export type JobId = z.infer<typeof JobIdSchema>;

export const TrackRefSchema = z.strictObject({ id: TrackIdSchema, name: z.string() });
export type TrackRef = z.infer<typeof TrackRefSchema>;

/** Item as the port reports it: `source` is an absolute Linux path, or null if unknown. */
export const DawItemSchema = z.strictObject({
  id: ItemIdSchema,
  trackId: TrackIdSchema,
  positionSec: finite.min(0),
  lengthSec: finite.positive(),
  startOffsetSec: finite.min(0),
  playRate: finite.positive(),
  source: z.string().nullable(),
  kind: z.enum(["audio", "midi"]),
});
export type DawItem = z.infer<typeof DawItemSchema>;

export const MidiNoteSchema = z.strictObject({
  /** Start, in quarter notes from the item start. */
  beat: finite.min(0),
  /** Duration in quarter notes. */
  length: finite.positive(),
  pitch: z.number().int().min(0).max(127),
  velocity: z.number().int().min(1).max(127).default(100),
});
export type MidiNote = z.input<typeof MidiNoteSchema>;

export const MidiClipSpecSchema = z
  .strictObject({
    /** Track name; data only, never interpreted. */
    name: z.string().min(1).max(64).regex(/^[^\p{Cc}]*$/u).optional(),
    bars: z.number().int().min(1).max(64),
    beatsPerBar: z.number().int().min(1).max(12).default(4),
    notes: z.array(MidiNoteSchema).min(1).max(512),
  })
  .superRefine((spec, ctx) => {
    const total = spec.bars * spec.beatsPerBar;
    spec.notes.forEach((note, index) => {
      if (note.beat + note.length > total + 1e-9) {
        ctx.addIssue({
          code: "custom",
          message: `the note ends after the item (${total} quarter notes)`,
          path: ["notes", index],
        });
      }
    });
  });
export type MidiClipSpec = z.input<typeof MidiClipSpecSchema>;
export type ParsedMidiClipSpec = z.output<typeof MidiClipSpecSchema>;

/** Caps of `createMidiClips`; reaper/bridge/bridge.lua repeats them. */
export const MIDI_CLIPS_MAX = 32;
export const MIDI_CLIP_NOTES_MAX = 512;
export const MIDI_CLIPS_NOTES_TOTAL_MAX = 4096;
export const MIDI_CLIP_BEATS_MAX = 256;
/** Latest clip start in quarter notes: the longest structure at the widest bar. */
export const MIDI_CLIP_START_QN_MAX = STRUCTURE_MAX_BARS * 12;

export const MidiClipPlacementSchema = z.strictObject({
  /** Start in quarter notes from the project start, so Reaper's tempo map converts it to seconds. */
  startQn: finite.min(0).max(MIDI_CLIP_START_QN_MAX),
  beats: z.number().int().min(1).max(MIDI_CLIP_BEATS_MAX),
  /** `beat` is in quarter notes from the clip start. */
  notes: z.array(MidiNoteSchema).min(1).max(MIDI_CLIP_NOTES_MAX),
});

export const MidiClipsSpecSchema = z
  .strictObject({
    name: z.string().min(1).max(64).regex(/^[^\p{Cc}]*$/u),
    clips: z.array(MidiClipPlacementSchema).min(1).max(MIDI_CLIPS_MAX),
  })
  .superRefine((spec, ctx) => {
    let previousEnd = 0;
    let total = 0;
    spec.clips.forEach((clip, index) => {
      if (clip.startQn < previousEnd - 1e-9) {
        ctx.addIssue({ code: "custom", message: "clips must be in order and must not overlap", path: ["clips", index] });
      }
      previousEnd = clip.startQn + clip.beats;
      total += clip.notes.length;
      clip.notes.forEach((note, n) => {
        if (note.beat + note.length > clip.beats + 1e-9) {
          ctx.addIssue({ code: "custom", message: "the note ends after the clip", path: ["clips", index, "notes", n] });
        }
      });
    });
    if (total > MIDI_CLIPS_NOTES_TOTAL_MAX) {
      ctx.addIssue({ code: "custom", message: `at most ${MIDI_CLIPS_NOTES_TOTAL_MAX} notes in total`, path: ["clips"] });
    }
  });
export type MidiClipsSpec = z.input<typeof MidiClipsSpecSchema>;

export const MidiClipsResultSchema = z.strictObject({
  track: TrackRefSchema,
  items: z.array(
    z.strictObject({ id: ItemIdSchema, positionSec: finite.min(0), lengthSec: finite.positive(), notes: z.number().int().min(0) }),
  ),
});
export type MidiClipsResult = z.infer<typeof MidiClipsResultSchema>;

/** Caps on what the bridge reads back from the project; reaper/bridge/bridge.lua repeats them. */
export const REGIONS_LIST_MAX = 64;
export const REGION_NAME_READ_MAX = 64;

/** Region as the port reports it, in seconds of the project timeline. */
export const RegionSchema = z.strictObject({ name: z.string().max(REGION_NAME_READ_MAX), startSec: finite.min(0), endSec: finite.positive() });
export type Region = z.infer<typeof RegionSchema>;

/** Most regions one `createRegions` call may add; reaper/bridge/bridge.lua repeats it (REGIONS_MAX). */
export const REGIONS_MAX = 32;

/** Region to create: positions in quarter notes from the project start, so Reaper's tempo map converts them. */
export const RegionSpecSchema = z.strictObject({
  name: SectionNameSchema,
  role: z.enum(SECTION_ROLES),
  startQn: finite.min(0),
  endQn: finite.positive(),
});
export type RegionSpec = z.infer<typeof RegionSpecSchema>;

export const RegionSpecsSchema = z
  .array(RegionSpecSchema)
  .min(1)
  .max(REGIONS_MAX)
  .superRefine((regions, ctx) => {
    let previousEnd = 0;
    regions.forEach((region, index) => {
      if (region.startQn >= region.endQn) {
        ctx.addIssue({ code: "custom", message: "startQn must be below endQn", path: [index] });
      } else if (region.startQn < previousEnd - 1e-9) {
        ctx.addIssue({ code: "custom", message: "regions must be in order and must not overlap", path: [index] });
      }
      previousEnd = Math.max(previousEnd, region.endQn);
    });
  });

/** Fader range; reaper/bridge/bridge.lua repeats these (TRACK_VOLUME_DB_MIN, ...) and must be kept in sync. */
export const TRACK_VOLUME_DB_MIN = -60;
export const TRACK_VOLUME_DB_MAX = 6;
export const TRACK_VOLUMES_MAX = 64;
/** What `ProjectState` reports for a fader at minus infinity. */
export const TRACK_VOLUME_DB_SILENT = -150;

export const TrackVolumeSpecSchema = z.strictObject({
  trackId: TrackIdSchema,
  volumeDb: finite.min(TRACK_VOLUME_DB_MIN).max(TRACK_VOLUME_DB_MAX),
});
export type TrackVolumeSpec = z.infer<typeof TrackVolumeSpecSchema>;

export const TrackVolumeSpecsSchema = z
  .array(TrackVolumeSpecSchema)
  .min(1)
  .max(TRACK_VOLUMES_MAX)
  .superRefine((specs, ctx) => {
    const seen = new Set<string>();
    specs.forEach((spec, index) => {
      if (seen.has(spec.trackId)) ctx.addIssue({ code: "custom", message: "trackId repeated", path: [index, "trackId"] });
      seen.add(spec.trackId);
    });
  });

export const TrackVolumesResultSchema = z.strictObject({
  tracks: z.array(z.strictObject({ id: TrackIdSchema, name: z.string(), volumeDb: finite })),
  // How many tracks really changed value; 0 means no undo step was created.
  changed: z.number().int().nonnegative(),
});
export type TrackVolumesResult = z.infer<typeof TrackVolumesResultSchema>;

export const ProjectStateSchema = z.strictObject({
  tempo: finite.positive(),
  lengthSec: finite.min(0),
  /** Ordered by start. */
  regions: z.array(RegionSchema).max(REGIONS_LIST_MAX),
  tracks: z.array(
    z.strictObject({
      id: TrackIdSchema,
      name: z.string(),
      /** Fader in dB; `TRACK_VOLUME_DB_SILENT` when it is at minus infinity. */
      volumeDb: finite,
      fx: z.array(z.string()),
      items: z.array(DawItemSchema),
    }),
  ),
  /** The master track: valid only as `trackId` for `apply_fx_chain` and `set_track_volume`. */
  master: z.strictObject({ id: TrackIdSchema, volumeDb: finite, fx: z.array(z.string()) }),
});
export type ProjectState = z.infer<typeof ProjectStateSchema>;

export const SliceSpecSchema = z.strictObject({
  sourceBpm: finite.min(60).max(320),
  startBar: z.number().int().min(1),
  bars: z.number().int().min(1).max(64),
  beatsPerBar: z.number().int().min(1).max(16).default(4),
  offsetSec: finite.min(0).default(0),
});
export type SliceSpec = z.input<typeof SliceSpecSchema>;
export type ParsedSliceSpec = z.output<typeof SliceSpecSchema>;

export const StretchSpecSchema = z.strictObject({
  sourceBpm: finite.min(60).max(320),
  targetBpm: finite.min(60).max(320),
});
export type StretchSpec = z.infer<typeof StretchSpecSchema>;

const optionText = z.string().min(1).max(64);

/** Size caps for an FX chain; reaper/bridge/bridge.lua repeats them (FX_CHAIN_MAX, ...) and must be kept in sync. */
export const FX_CHAIN_MAX = 8;
export const FX_PARAMS_MAX = 64;
export const FX_CONFIG_MAX = 16;

export const FxChainSchema = z
  .array(
  z.strictObject({
    plugin: z.string().min(1),
    params: z
      .array(
      z.union([
        z.strictObject({ name: z.string().min(1), value: finite }),
        z.strictObject({ name: z.string().min(1), option: optionText }),
      ]),
        )
        .max(FX_PARAMS_MAX),
      config: z.array(z.strictObject({ name: z.string().min(1), value: z.string() })).max(FX_CONFIG_MAX).default([]),
      state: VitalStateSchema.optional(),
    })
      .superRefine((fx, ctx) => {
        if (fx.state !== undefined && fx.plugin !== VITAL_PLUGIN) {
          ctx.addIssue({ code: "custom", message: "state is only allowed for Vital", path: ["state"] });
        }
      }),
  )
  .max(FX_CHAIN_MAX);
export type FxChain = z.input<typeof FxChainSchema>;

export const AppliedFxChainSchema = z.strictObject({
  trackId: TrackIdSchema,
  fx: z.array(
    z.strictObject({
      plugin: z.string(),
      params: z.array(z.strictObject({ name: z.string(), text: z.string() })),
      config: z.array(z.strictObject({ name: z.string(), value: z.string() })),
      /** Vital state read back from the plugin; null for FX without state. */
      state: AppliedVitalStateSchema.nullable(),
    }),
  ),
});
export type AppliedFxChain = z.infer<typeof AppliedFxChainSchema>;

/** Result of `applyMix`: faders as read back and the master chain, if one was added. */
export const MixResultSchema = z.strictObject({
  tracks: TrackVolumesResultSchema.shape.tracks,
  changed: z.number().int().nonnegative(),
  master: AppliedFxChainSchema.nullable(),
});
export type MixResult = z.infer<typeof MixResultSchema>;

const JobOutputSchema = z.strictObject({ path: z.string().min(1), durationSec: finite.positive() });

export const JobStatusSchema = z.discriminatedUnion("status", [
  z.strictObject({
    jobId: JobIdSchema,
    status: z.literal("rendering"),
    output: z.null(),
    errorCode: z.null(),
  }),
  z.strictObject({
    jobId: JobIdSchema,
    status: z.literal("done"),
    output: JobOutputSchema,
    errorCode: z.null(),
  }),
  z.strictObject({
    jobId: JobIdSchema,
    status: z.literal("failed"),
    output: z.null(),
    errorCode: z.string().min(1),
  }),
]);
export type JobStatus = z.infer<typeof JobStatusSchema>;

const knobName = z.string().regex(/^[a-z][a-z0-9_]*$/);

export const KnobSchema = z
  .strictObject({
    description: z.string().min(1),
    unit: z.string(),
    min: finite,
    max: finite,
    default: finite,
  })
  .refine((k) => k.min < k.max, { message: "min must be below max" })
  .refine((k) => k.default >= k.min && k.default <= k.max, {
    message: "default must lie within [min, max]",
  });
export type Knob = z.infer<typeof KnobSchema>;

/**
 * Closed list of plugins the copilot may load. Single source of truth in TypeScript; reaper/bridge/bridge.lua
 * repeats it (FX_ALLOWED) and must be kept in sync.
 */
export const ALLOWED_FX_PLUGINS = [
  "JS: Waveshaping Distortion",
  "ReaLimit (Cockos)",
  "ReaEQ (Cockos)",
  "ReaComp (Cockos)",
  "Vital (Vital Audio)",
  "ReaSynth (Cockos)",
] as const;

/**
 * Closed list of plugin configuration settings a preset may set (TrackFX_SetNamedConfigParm), per plugin: the key
 * pattern and the value pattern. Single source of truth in TypeScript; reaper/bridge/bridge.lua repeats it
 * (FX_CONFIG_ALLOWED) and must be kept in sync.
 */
export const ALLOWED_FX_CONFIG: Readonly<Record<string, { key: RegExp; value: RegExp }>> = {
  "ReaEQ (Cockos)": { key: /^BANDENABLED[0-9]$/, value: /^[01]$/ },
};

const PresetParamSchema = z.union([
  z.strictObject({ knob: knobName }),
  z.strictObject({ value: finite }),
  z.strictObject({ option: optionText }),
]);

export const PresetSchema = z
  .strictObject({
    id: z.string().regex(/^[a-z][a-z0-9_]*$/),
    description: z.string().min(1),
    fx: z
      .array(
        z.strictObject({
          plugin: z.string().min(1),
          params: z
            .record(z.string().min(1), PresetParamSchema)
            .refine((p) => Object.keys(p).length <= FX_PARAMS_MAX, { message: `at most ${FX_PARAMS_MAX} parameters per FX` }),
          config: z
            .record(z.string().min(1), z.string())
            .refine((c) => Object.keys(c).length <= FX_CONFIG_MAX, { message: `at most ${FX_CONFIG_MAX} config settings per FX` })
            .optional(),
          state: VitalStateSchema.optional(),
        }),
      )
      .min(1)
      .max(FX_CHAIN_MAX),
    knobs: z.record(knobName, KnobSchema),
    /** Missing means generic. */
    styles: StylesSchema.optional(),
  })
  .superRefine((preset, ctx) => {
    const used = new Set<string>();
    preset.fx.forEach((fx, index) => {
      if (fx.state !== undefined && fx.plugin !== VITAL_PLUGIN) {
        ctx.addIssue({ code: "custom", message: "state is only allowed for Vital", path: ["fx", index, "state"] });
      }
    });
    for (const fx of preset.fx) {
      for (const param of Object.values(fx.params)) {
        if ("knob" in param) used.add(param.knob);
      }
    }
    for (const name of used) {
      if (!(name in preset.knobs)) {
        ctx.addIssue({ code: "custom", message: `knob "${name}" is used but not defined`, path: ["knobs"] });
      }
    }
    for (const name of Object.keys(preset.knobs)) {
      if (!used.has(name)) {
        ctx.addIssue({ code: "custom", message: `knob "${name}" is defined but never used`, path: ["knobs", name] });
      }
    }
  });
export type Preset = z.infer<typeof PresetSchema>;

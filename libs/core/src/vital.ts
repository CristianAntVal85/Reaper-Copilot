import { z } from "zod";

export const VITAL_PLUGIN = "Vital (Vital Audio)";

/**
 * Closed lists for the Vital state a preset may write. Single source of truth in TypeScript; reaper/bridge/bridge.lua
 * repeats them (VITAL_SOURCES, VITAL_DESTINATIONS, VITAL_WAVETABLES) and must be kept in sync.
 */
export const VITAL_MOD_SOURCES = [
  "env_2",
  "env_3",
  "lfo_1",
  "lfo_2",
  "lfo_3",
  "lfo_4",
  "velocity",
  "note",
  "random_1",
  "macro_control_1",
  "macro_control_2",
  "macro_control_3",
  "macro_control_4",
] as const;

export const VITAL_MOD_DESTINATIONS = [
  "filter_1_cutoff",
  "filter_1_resonance",
  "filter_1_drive",
  "filter_2_cutoff",
  "osc_1_wave_frame",
  "osc_2_wave_frame",
  "osc_1_level",
  "osc_2_level",
  "osc_1_transpose",
  "osc_1_unison_detune",
  "osc_2_unison_detune",
  "osc_1_distortion_amount",
  "osc_1_pan",
] as const;

export const VITAL_WAVETABLES = ["sine", "triangle", "square", "saw", "basic_shapes"] as const;

/** Maximum modulation connections per Vital state; the bridge enforces the same cap. */
export const VITAL_MODULATIONS_MAX = 16;

const connection = z.strictObject({
  source: z.enum(VITAL_MOD_SOURCES),
  destination: z.enum(VITAL_MOD_DESTINATIONS),
});

const wavetables = z.strictObject({
  osc1: z.enum(VITAL_WAVETABLES).optional(),
  osc2: z.enum(VITAL_WAVETABLES).optional(),
  osc3: z.enum(VITAL_WAVETABLES).optional(),
});

export const VitalStateSchema = z.strictObject({
  /** Written to the modulation slots 1..n. */
  modulations: z.array(connection).max(VITAL_MODULATIONS_MAX).default([]),
  wavetables: wavetables.default({}),
});
export type VitalState = z.infer<typeof VitalStateSchema>;

/** Vital state as the bridge reads it back from the plugin. */
export const AppliedVitalStateSchema = z.strictObject({
  modulations: z.array(connection),
  wavetables,
});
export type AppliedVitalState = z.infer<typeof AppliedVitalStateSchema>;

import {
  CopilotError,
  type MidiClipsSpec,
  type NoteName,
  NoteNameSchema,
  type PatternBody,
  PatternBodySchema,
  SECTION_ROLES,
  TrackNameSchema,
  TRACK_VOLUME_DB_MAX,
  TRACK_VOLUME_DB_MIN,
  type Structure,
  MIDI_CLIP_BEATS_MAX,
  MIDI_CLIP_NOTES_MAX,
  MIDI_CLIPS_NOTES_TOTAL_MAX,
} from "@reaper-copilot/core";
import { z } from "zod";
import { presetChain, validateKnobs } from "./apply-fx-chain.ts";
import { expandPattern } from "./expand-pattern.ts";
import { defineTool } from "./tool-definition.ts";

const REGION_TOLERANCE_SEC = 0.001;
const SECTIONS_MAX = 32;

const OverrideSchema = z.union([z.strictObject({ pattern: z.string().min(1).max(40).nullable() }), PatternBodySchema]);

type Source = "pattern" | "inline" | "silent";

export const fillStructure = defineTool({
  name: "fill_structure",
  description:
    "Fill a song structure already laid out as regions (create_song_structure) with MIDI notes: creates one new track, named by the arrangement, " +
    "with one MIDI clip per sound section aligned with its region, then adds the arrangement's presets to it (default knobs). " +
    "structure is an id from list_structures; arrangement an id from list_patterns, which says which pattern plays in each section role (missing or null is silence); " +
    "root (default A) is the note the pattern semitones count from. sections (optional, at most 32) overrides single sections by name: " +
    '{"pattern": id} uses another pattern, {"pattern": null} silences it, and an object {bars, octave, notes: [{beat, length, semitones, velocity?}]} plays your own notes (the same shape as a pattern). ' +
    "The project regions must match the structure (same names, order and positions at the project tempo), otherwise it fails with structure_mismatch and changes nothing; " +
    "if the project already has a track named like the arrangement's track (ignoring case and surrounding spaces) it fails with track_exists and changes nothing: undo or rename that track; " +
    "a section name that is not in the structure, an unknown id or a result with no clip at all fails with out_of_range. " +
    "Returns {structure, arrangement, root, tempo, track, sections: [{name, role, source, pattern?, itemId?, startSec?, endSec?, notes}], presets, knobs, variantOf, undoSteps}: " +
    "call undo_last undoSteps times to remove it all. It never fills over an existing track. " +
    'For an A/B comparison, fill the same arrangement again as a variant: trackName names the new track (default: the arrangement\'s) and knobs {"<presetId>": {"<knob>": value}} sets knobs of the arrangement\'s presets; ' +
    "an unknown preset, an unknown knob or a value out of range fails with out_of_range and changes nothing. The variant sounds together with the original until the user mutes one of them. " +
    "variantOf names an existing track whose fader the new track copies (ignoring case and surrounding spaces; out_of_range if none, clamped to -60..6 dB).",
  risk: "write",
  inputSchema: z.strictObject({
    structure: z.string().min(1).max(40),
    arrangement: z.string().min(1).max(40),
    root: NoteNameSchema.default("A"),
    sections: z.record(z.string().min(1).max(80), OverrideSchema).refine((r) => Object.keys(r).length <= SECTIONS_MAX, `at most ${SECTIONS_MAX} sections`).optional(),
    trackName: TrackNameSchema.optional(),
    knobs: z.record(z.string().min(1).max(40), z.record(z.string(), z.number().finite())).optional(),
    variantOf: TrackNameSchema.optional(),
  }),
  outputSchema: z.strictObject({
    structure: z.string(),
    arrangement: z.string(),
    root: NoteNameSchema,
    tempo: z.number(),
    track: z.strictObject({ id: z.string(), name: z.string() }),
    sections: z.array(
      z.strictObject({
        name: z.string(),
        role: z.enum(SECTION_ROLES),
        source: z.enum(["pattern", "inline", "silent"]),
        pattern: z.string().optional(),
        itemId: z.string().optional(),
        startSec: z.number().optional(),
        endSec: z.number().optional(),
        notes: z.number(),
      }),
    ),
    presets: z.array(z.string()),
    knobs: z.record(z.string(), z.record(z.string(), z.number())),
    variantOf: z.strictObject({ name: z.string(), volumeDb: z.number() }).nullable(),
    undoSteps: z.number(),
  }),
  handler: async ({ structure: structureId, arrangement: arrangementId, root, sections: overrides = {}, trackName, knobs = {}, variantOf }, ctx) => {
    const daw = ctx.daw;
    if (!daw) throw new CopilotError("daw_unavailable", "no Reaper connection is configured");
    const structure = (ctx.structures ?? []).find((s) => s.id === structureId);
    if (!structure) throw new CopilotError("out_of_range", `unknown structure "${structureId}"; see list_structures`);
    if (structure.beatsPerBar !== 4) {
      throw new CopilotError("out_of_range", `${structure.id} is in ${structure.beatsPerBar} beats per bar; fill_structure only supports 4/4 in this phase`);
    }
    const arrangement = (ctx.arrangements ?? []).find((a) => a.id === arrangementId);
    if (!arrangement) throw new CopilotError("out_of_range", `unknown arrangement "${arrangementId}"; see list_patterns`);
    const presets = arrangement.presets.map((id) => {
      const preset = (ctx.presets ?? []).find((p) => p.id === id);
      if (!preset) throw new CopilotError("preset_not_found", `the arrangement uses the unknown preset "${id}"`);
      return preset;
    });
    for (const [presetId, presetKnobs] of Object.entries(knobs)) {
      const preset = presets.find((p) => p.id === presetId);
      if (!preset) throw new CopilotError("out_of_range", `the arrangement has no preset "${presetId}"`);
      validateKnobs(preset, presetKnobs);
    }
    const names = new Set(structure.sections.map((s) => s.name));
    for (const key of Object.keys(overrides)) {
      if (!names.has(key)) throw new CopilotError("out_of_range", `"${key}" is not a section of ${structure.id}`);
    }
    const patternById = (id: string): PatternBody => {
      const pattern = (ctx.patterns ?? []).find((p) => p.id === id);
      if (!pattern) throw new CopilotError("out_of_range", `unknown pattern "${id}"; see list_patterns`);
      return pattern;
    };

    const { tempo, regions, tracks } = await daw.getProjectState();
    checkRegions(structure, regions, tempo);
    const newName = trackName ?? arrangement.trackName;
    const wanted = newName.trim().toLowerCase();
    const existing = tracks.find((t) => t.name.trim().toLowerCase() === wanted);
    if (existing) {
      throw new CopilotError(
        "track_exists",
        `the project already has a track named "${existing.name}"; undo it with undo_last or rename it before filling ${arrangement.id}`,
      );
    }
    let original: { name: string; volumeDb: number } | undefined;
    if (variantOf !== undefined) {
      const wantedOriginal = variantOf.trim().toLowerCase();
      const found = tracks.find((t) => t.name.trim().toLowerCase() === wantedOriginal);
      if (!found) throw new CopilotError("out_of_range", `variantOf: the project has no track named "${variantOf}"`);
      original = { name: found.name, volumeDb: Math.min(TRACK_VOLUME_DB_MAX, Math.max(TRACK_VOLUME_DB_MIN, found.volumeDb)) };
    }

    const clips: MidiClipsSpec["clips"] = [];
    const planned = [];
    let startBar = 0;
    let totalNotes = 0;
    for (const section of structure.sections) {
      const startQn = startBar * structure.beatsPerBar;
      startBar += section.bars;
      const override = Object.hasOwn(overrides, section.name) ? overrides[section.name] : undefined;
      let patternId: string | null | undefined;
      let body: PatternBody | undefined;
      let source: Source = "silent";
      if (override && "notes" in override) {
        body = override;
        source = "inline";
      } else {
        patternId = override ? override.pattern : arrangement.roles[section.role];
        if (patternId) {
          body = patternById(patternId);
          source = "pattern";
        }
      }
      const beats = section.bars * structure.beatsPerBar;
      if (body && beats > MIDI_CLIP_BEATS_MAX) {
        throw new CopilotError("out_of_range", `"${section.name}" has ${beats} beats; at most ${MIDI_CLIP_BEATS_MAX} per section`);
      }
      const notes = body ? expandPattern(body, section.bars, root as NoteName) : [];
      if (!body || notes.length === 0) {
        planned.push({ section, source: "silent" as Source, notes: 0, clip: -1 });
        continue;
      }
      if (notes.length > MIDI_CLIP_NOTES_MAX) {
        throw new CopilotError("out_of_range", `"${section.name}" would have ${notes.length} notes; at most ${MIDI_CLIP_NOTES_MAX} per section`);
      }
      totalNotes += notes.length;
      clips.push({ startQn, beats, notes });
      planned.push({ section, source, ...(source === "pattern" && patternId ? { pattern: patternId } : {}), notes: notes.length, clip: clips.length - 1 });
    }
    if (clips.length === 0) throw new CopilotError("out_of_range", "no section would have any note; nothing to fill");
    if (totalNotes > MIDI_CLIPS_NOTES_TOTAL_MAX) {
      throw new CopilotError("out_of_range", `${totalNotes} notes in total; at most ${MIDI_CLIPS_NOTES_TOTAL_MAX} per call`);
    }

    const created = await daw.createMidiClips({ name: newName, clips });
    let steps = 1;
    try {
      for (const preset of presets) {
        await daw.applyFxChain(created.track.id, presetChain(preset, knobs[preset.id] ?? {}));
        steps += 1;
      }
      if (original) {
        const result = await daw.setTrackVolumes([{ trackId: created.track.id, volumeDb: original.volumeDb }]);
        if (result.changed > 0) steps += 1;
      }
    } catch (error) {
      let remaining = steps;
      for (; remaining > 0; remaining -= 1) {
        try {
          await daw.undo();
        } catch {
          break;
        }
      }
      if (remaining > 0 && error instanceof CopilotError) {
        throw new CopilotError(error.code, `${error.message}; ${remaining} step(s) of fill_structure remain to undo: call undo_last ${remaining} time(s)`);
      }
      throw error;
    }

    return {
      structure: structure.id,
      arrangement: arrangement.id,
      root,
      tempo,
      track: created.track,
      sections: planned.map(({ section, source, notes, clip, ...rest }) => {
        const item = clip >= 0 ? created.items[clip] : undefined;
        return {
          name: section.name,
          role: section.role,
          source,
          ...("pattern" in rest ? { pattern: rest.pattern } : {}),
          ...(item ? { itemId: item.id, startSec: item.positionSec, endSec: item.positionSec + item.lengthSec } : {}),
          notes,
        };
      }),
      presets: presets.map((p) => p.id),
      knobs,
      variantOf: original ?? null,
      undoSteps: steps,
    };
  },
});

function checkRegions(structure: Structure, regions: readonly { name: string; startSec: number; endSec: number }[], tempo: number): void {
  const mismatch = (why: string): CopilotError =>
    new CopilotError("structure_mismatch", `the project regions do not match ${structure.id}: ${why}; call create_song_structure first or undo the changes`);
  if (regions.length !== structure.sections.length) {
    throw mismatch(`${regions.length} regions, ${structure.sections.length} expected`);
  }
  const secPerQn = 60 / tempo;
  let bar = 0;
  structure.sections.forEach((section, index) => {
    const region = regions[index];
    const start = bar * structure.beatsPerBar * secPerQn;
    const end = (bar + section.bars) * structure.beatsPerBar * secPerQn;
    bar += section.bars;
    if (!region || region.name !== section.name) throw mismatch(`region ${index + 1} should be "${section.name}"`);
    if (Math.abs(region.startSec - start) > REGION_TOLERANCE_SEC || Math.abs(region.endSec - end) > REGION_TOLERANCE_SEC) {
      throw mismatch(`"${section.name}" is not where the structure puts it at ${tempo} BPM`);
    }
  });
}

import { analyzeAudio } from "./analyze-audio.ts";
import { analyzeStructure } from "./analyze-structure.ts";
import { applyFxChain } from "./apply-fx-chain.ts";
import { compareAudio } from "./compare-audio.ts";
import { createMidiClip } from "./create-midi-clip.ts";
import { createSongStructure } from "./create-song-structure.ts";
import { fillStructure } from "./fill-structure.ts";
import { getJobStatus } from "./get-job-status.ts";
import { getProjectState } from "./get-project-state.ts";
import { importAudio } from "./import-audio.ts";
import { applyMix } from "./apply-mix.ts";
import { listMixes } from "./list-mixes.ts";
import { listPatterns } from "./list-patterns.ts";
import { listPresets } from "./list-presets.ts";
import { listStructures } from "./list-structures.ts";
import { renderSelection } from "./render-selection.ts";
import { separateStems } from "./separate-stems.ts";
import { setTempo } from "./set-tempo.ts";
import { setTrackVolume } from "./set-track-volume.ts";
import { sliceLoop } from "./slice-loop.ts";
import { startTask } from "./start-task.ts";
import { timeStretch } from "./time-stretch.ts";
import { transcribeRiff } from "./transcribe-riff.ts";
import type { AnyToolDefinition } from "./tool-definition.ts";
import { undoLast } from "./undo-last.ts";
import { verifyTask } from "./verify-task.ts";

/** Every tool the copilot defines; transports register this list through a registry. */
export const ALL_TOOLS: readonly AnyToolDefinition[] = [
  analyzeAudio,
  analyzeStructure,
  separateStems,
  transcribeRiff,
  compareAudio,
  getProjectState,
  listPresets,
  listStructures,
  listPatterns,
  listMixes,
  getJobStatus,
  importAudio,
  createMidiClip,
  createSongStructure,
  fillStructure,
  setTempo,
  setTrackVolume,
  applyMix,
  sliceLoop,
  timeStretch,
  applyFxChain,
  renderSelection,
  undoLast,
  startTask,
  verifyTask,
];

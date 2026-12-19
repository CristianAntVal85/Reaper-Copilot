import path from "node:path";
import { fileURLToPath } from "node:url";
import { TOOL_MODES, type ToolMode } from "@reaper-copilot/tools";

export interface ServerConfig {
  readonly mode: ToolMode;
  readonly workspaceRoot: string;
  /** Interpreter for the Python analyzer; undefined means the adapter's default (repository venv). */
  readonly pythonPath: string | undefined;
  /** Interpreter for the separation environment; undefined means the adapter's default. */
  readonly stemsPython: string | undefined;
  /** Local data (SQLite database). Never committed. */
  readonly dataDir: string;
  /** Directory shared with the Reaper bridge. */
  readonly reaperIpcDir: string;
  /** How paths are translated for Reaper: `unc` (Reaper on Windows, server in WSL) or `identity`. */
  readonly reaperPathStyle: "unc" | "identity";
  /** Directory with the FX preset files. */
  readonly presetsDir: string;
  /** Directory with the song structure files. */
  readonly structuresDir: string;
  /** Directory with the note pattern files. */
  readonly patternsDir: string;
  /** Directory with the arrangement files. */
  readonly arrangementsDir: string;
  /** Directory with the mix recipe files. */
  readonly mixesDir: string;
}

/** `<repository>/workspace`, used when COPILOT_WORKSPACE is not set. */
export const DEFAULT_WORKSPACE = fileURLToPath(new URL("../../../workspace", import.meta.url));

/** `<repository>/.copilot`, used when COPILOT_DATA_DIR is not set. */
export const DEFAULT_DATA_DIR = fileURLToPath(new URL("../../../.copilot", import.meta.url));

/** `<repository>/.copilot/reaper-ipc`, used when COPILOT_REAPER_IPC is not set. */
export const DEFAULT_REAPER_IPC_DIR = path.join(DEFAULT_DATA_DIR, "reaper-ipc");

/** `<repository>/reaper/presets`, used when COPILOT_PRESETS is not set. */
export const DEFAULT_PRESETS_DIR = fileURLToPath(new URL("../../../reaper/presets", import.meta.url));

/** `<repository>/reaper/structures`, used when COPILOT_STRUCTURES is not set. */
export const DEFAULT_STRUCTURES_DIR = fileURLToPath(new URL("../../../reaper/structures", import.meta.url));

/** `<repository>/reaper/patterns`, used when COPILOT_PATTERNS is not set. */
export const DEFAULT_PATTERNS_DIR = fileURLToPath(new URL("../../../reaper/patterns", import.meta.url));

/** `<repository>/reaper/arrangements`, used when COPILOT_ARRANGEMENTS is not set. */
export const DEFAULT_ARRANGEMENTS_DIR = fileURLToPath(new URL("../../../reaper/arrangements", import.meta.url));

/** `<repository>/reaper/mixes`, used when COPILOT_MIXES is not set. */
export const DEFAULT_MIXES_DIR = fileURLToPath(new URL("../../../reaper/mixes", import.meta.url));

const PATH_STYLES = ["unc", "identity"] as const;

/** Database file inside the data directory. */
export const databasePath = (dataDir: string): string => path.join(dataDir, "copilot.db");

/** Reads the environment. A missing MODE means `mentor` (expose less); an invalid one is an error. */
export function readConfig(env: Record<string, string | undefined>): ServerConfig {
  const rawMode = env["MODE"]?.trim() || "mentor";
  const mode = TOOL_MODES.find((candidate) => candidate === rawMode);
  if (mode === undefined) {
    throw new Error(`invalid MODE "${rawMode}": expected ${TOOL_MODES.join(" or ")}`);
  }
  const rawStyle = env["COPILOT_REAPER_PATH_STYLE"]?.trim() || (env["WSL_DISTRO_NAME"] ? "unc" : "identity");
  const reaperPathStyle = PATH_STYLES.find((candidate) => candidate === rawStyle);
  if (reaperPathStyle === undefined) {
    throw new Error(`invalid COPILOT_REAPER_PATH_STYLE "${rawStyle}": expected ${PATH_STYLES.join(" or ")}`);
  }
  return {
    mode,
    workspaceRoot: env["COPILOT_WORKSPACE"]?.trim() || DEFAULT_WORKSPACE,
    pythonPath: env["COPILOT_PYTHON"]?.trim() || undefined,
    stemsPython: env["COPILOT_STEMS_PYTHON"]?.trim() || undefined,
    dataDir: env["COPILOT_DATA_DIR"]?.trim() || DEFAULT_DATA_DIR,
    reaperIpcDir: env["COPILOT_REAPER_IPC"]?.trim() || DEFAULT_REAPER_IPC_DIR,
    reaperPathStyle,
    presetsDir: env["COPILOT_PRESETS"]?.trim() || DEFAULT_PRESETS_DIR,
    structuresDir: env["COPILOT_STRUCTURES"]?.trim() || DEFAULT_STRUCTURES_DIR,
    patternsDir: env["COPILOT_PATTERNS"]?.trim() || DEFAULT_PATTERNS_DIR,
    arrangementsDir: env["COPILOT_ARRANGEMENTS"]?.trim() || DEFAULT_ARRANGEMENTS_DIR,
    mixesDir: env["COPILOT_MIXES"]?.trim() || DEFAULT_MIXES_DIR,
  };
}

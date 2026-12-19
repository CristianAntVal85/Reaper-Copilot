// Usage: pnpm presets:measure <presetId> [knob=value ...]
// With Reaper open and the bridge loaded: renders a fixed clip (four bars at 120 BPM: A1, C2, E2 in eighth
// notes) with the preset at its default knobs and at each requested variant (without arguments, every knob at
// its minimum and maximum), analyzes the renders and prints the measures and their delta against the default.
// Renders stay in <workspace>/renders/. The project is left as it was found.
import { DEFAULT_STEMS_PYTHON_PATH, PythonStems } from "@reaper-copilot/adapter-separation-py";
import { randomUUID } from "node:crypto";
import path from "node:path";
import { PythonAnalyzer } from "@reaper-copilot/adapter-analysis-py";
import { ReaperDaw } from "@reaper-copilot/adapter-reaper";
import { SqliteStorage } from "@reaper-copilot/adapter-storage-sqlite";
import { createToolSession, loadPresets } from "@reaper-copilot/tools";
import { databasePath, readConfig } from "../src/config.ts";
import { formatTables, measurePreset, parseKnobArgs } from "../src/presets-measure.ts";

const [presetId, ...knobArgs] = process.argv.slice(2);
if (presetId === undefined) {
  console.error("usage: pnpm presets:measure <presetId> [knob=value ...]");
  process.exit(2);
}

const config = readConfig(process.env);
const log = (message: string): void => console.error(`[presets:measure] ${message}`);
const storage = new SqliteStorage({ path: databasePath(config.dataDir) });
let exitCode = 0;
try {
  const overrides = parseKnobArgs(knobArgs);
  const presets = await loadPresets(config.presetsDir);
  const stems = new PythonStems({ pythonPath: config.stemsPython ?? DEFAULT_STEMS_PYTHON_PATH });
  const analyzer = new PythonAnalyzer(config.pythonPath === undefined ? {} : { pythonPath: config.pythonPath });
  const daw = new ReaperDaw({ ipcDir: config.reaperIpcDir, pathStyle: config.reaperPathStyle, log });
  const results = await measurePreset({
    ctx: { workspaceRoot: config.workspaceRoot, analyzer, storage, stems, daw, presets, log },
    session: createToolSession(randomUUID()),
    presetId,
    overrides,
    log,
  });
  console.log(formatTables(presetId, results));
  console.log(`\nrenders in ${path.join(config.workspaceRoot, "renders")}`);
} catch (error) {
  console.error(`presets:measure failed: ${error instanceof Error ? error.message : String(error)}`);
  exitCode = 1;
} finally {
  storage.close();
}
process.exit(exitCode);

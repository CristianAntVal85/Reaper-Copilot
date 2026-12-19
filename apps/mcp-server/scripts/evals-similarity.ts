// Usage: pnpm evals:similarity [file]   (default: evals/similarity/pairs.json)
// Analyzes each reference segment and render of the pairs file, prints the delta per metric and the Spearman
// correlation between |delta| and the listening rating. Informative only: it never fails because of the correlation.
import { DEFAULT_STEMS_PYTHON_PATH, PythonStems } from "@reaper-copilot/adapter-separation-py";
import { readFile } from "node:fs/promises";
import { PythonAnalyzer } from "@reaper-copilot/adapter-analysis-py";
import { SqliteStorage } from "@reaper-copilot/adapter-storage-sqlite";
import { CopilotError } from "@reaper-copilot/core";
import { databasePath, readConfig } from "../src/config.ts";
import { evaluatePairs, formatReport, parsePairsFile } from "../src/evals-similarity.ts";

const file = process.argv[2] ?? new URL("../../../evals/similarity/pairs.json", import.meta.url).pathname;
const config = readConfig(process.env);
const log = (message: string): void => console.error(`[evals:similarity] ${message}`);
let storage: SqliteStorage | undefined;
let exitCode = 0;
try {
  let raw: unknown;
  try {
    raw = JSON.parse(await readFile(file, "utf8"));
  } catch {
    throw new Error("could not read the pairs file as JSON");
  }
  const pairs = parsePairsFile(raw);
  if (pairs.pairs.length === 0) {
    console.log(formatReport([]));
  } else {
    storage = new SqliteStorage({ path: databasePath(config.dataDir) });
    const stems = new PythonStems({ pythonPath: config.stemsPython ?? DEFAULT_STEMS_PYTHON_PATH });
    const analyzer = new PythonAnalyzer(config.pythonPath === undefined ? {} : { pythonPath: config.pythonPath });
    const results = await evaluatePairs({ workspaceRoot: config.workspaceRoot, analyzer, storage, stems, log }, pairs);
    console.log(formatReport(results));
  }
} catch (error) {
  const text = error instanceof CopilotError || error instanceof Error ? error.message : String(error);
  console.error(`evals:similarity failed: ${text}`);
  exitCode = 1;
} finally {
  storage?.close();
}
process.exit(exitCode);

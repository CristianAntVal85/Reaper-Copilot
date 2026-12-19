import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";
import {
  CopilotError,
  SegmentSchema,
  SeparationResultSchema,
  TranscriptionResultSchema,
  type AssetPath,
  type Segment,
  type SeparationResult,
  type StemsPort,
  type TranscriptionResult,
} from "@reaper-copilot/core";

export interface PythonStemsOptions {
  /** Python interpreter that can `import separation` (the `python/separation` venv). */
  pythonPath: string;
  /** Wall-clock limit for `separate`: Demucs on CPU takes tens of seconds. */
  separateTimeoutMs?: number;
  /** Wall-clock limit for `transcribe`. */
  transcribeTimeoutMs?: number;
  /** Cap on the bytes accepted from stdout; the process is killed beyond it. */
  maxOutputBytes?: number;
}

/** The part of a zod schema used here; the adapter does not depend on zod directly. */
interface Parser<T> {
  safeParse(value: unknown):
    | { success: true; data: T }
    | { success: false; error: { issues: { path: PropertyKey[]; message: string }[] } };
}

export const DEFAULT_SEPARATE_TIMEOUT_MS = 300_000;
export const DEFAULT_TRANSCRIBE_TIMEOUT_MS = 120_000;
export const DEFAULT_MAX_OUTPUT_BYTES = 1_000_000;
const STDERR_CAP_BYTES = 8_192;
const DETAIL_CAP_CHARS = 500;

export const DEFAULT_STEMS_PYTHON_PATH = fileURLToPath(
  new URL("../../../../python/separation/.venv/bin/python", import.meta.url),
);

/** Variables the child may inherit. Everything else (API keys, tokens) stays out. */
const ENV_ALLOWLIST = new Set([
  "PATH",
  "HOME",
  "LANG",
  "LC_ALL",
  "TMPDIR",
  "TEMP",
  "TMP",
  "SYSTEMROOT",
  "VIRTUAL_ENV",
  // Model weights cache locations.
  "TORCH_HOME",
  "XDG_CACHE_HOME",
  "HF_HOME",
]);

export function childEnv(source: NodeJS.ProcessEnv = process.env): NodeJS.ProcessEnv {
  const env: NodeJS.ProcessEnv = {};
  for (const [name, value] of Object.entries(source)) {
    if (value !== undefined && (ENV_ALLOWLIST.has(name) || name.startsWith("LC_"))) env[name] = value;
  }
  env["PYTHONIOENCODING"] = "utf-8";
  return env;
}

// Client-facing text per exit code. Never built from stderr: that can hold paths and library text.
const EXIT_MESSAGES = {
  file_not_found: "the file does not exist or cannot be read",
  unsupported_format: "the file is not decodable audio",
  out_of_range: "the requested segment is outside the audio, shorter than 0.5 s or longer than 60 s",
  stems_unavailable: "stem separation is not installed: run pnpm stems:setup",
  analysis_failed: "the stem processing failed unexpectedly",
} as const;

interface RunResult {
  code: number | null;
  stdout: string;
  stderr: string;
}

export class PythonStems implements StemsPort {
  readonly #pythonPath: string;
  readonly #separateTimeoutMs: number;
  readonly #transcribeTimeoutMs: number;
  readonly #maxOutputBytes: number;

  constructor(options: PythonStemsOptions) {
    this.#pythonPath = options.pythonPath;
    this.#separateTimeoutMs = options.separateTimeoutMs ?? DEFAULT_SEPARATE_TIMEOUT_MS;
    this.#transcribeTimeoutMs = options.transcribeTimeoutMs ?? DEFAULT_TRANSCRIBE_TIMEOUT_MS;
    this.#maxOutputBytes = options.maxOutputBytes ?? DEFAULT_MAX_OUTPUT_BYTES;
    for (const value of [this.#separateTimeoutMs, this.#transcribeTimeoutMs]) {
      if (!Number.isFinite(value) || value <= 0) {
        throw new RangeError("timeouts must be positive finite numbers");
      }
    }
    if (!Number.isInteger(this.#maxOutputBytes) || this.#maxOutputBytes <= 0) {
      throw new RangeError("maxOutputBytes must be a positive integer");
    }
  }

  async separate(path: AssetPath, segment: Segment, outDir: string): Promise<SeparationResult> {
    const checked = this.#segment(segment);
    const result = await this.#run(
      [
        "-m",
        "separation",
        "separate",
        "--start-sec",
        String(checked.startSec),
        "--end-sec",
        String(checked.endSec),
        "--out",
        outDir,
        "--",
        path,
      ],
      this.#separateTimeoutMs,
    );
    if (result.code !== 0) throw this.#exitError(result);
    return this.#parse(result.stdout, SeparationResultSchema);
  }

  async transcribe(path: AssetPath, segment: Segment): Promise<TranscriptionResult> {
    const checked = this.#segment(segment);
    const result = await this.#run(
      [
        "-m",
        "separation",
        "transcribe",
        "--start-sec",
        String(checked.startSec),
        "--end-sec",
        String(checked.endSec),
        "--",
        path,
      ],
      this.#transcribeTimeoutMs,
    );
    if (result.code !== 0) throw this.#exitError(result);
    return this.#parse(result.stdout, TranscriptionResultSchema);
  }

  #segment(segment: Segment): Segment {
    const checked = SegmentSchema.safeParse(segment);
    if (!checked.success) throw new CopilotError("out_of_range", EXIT_MESSAGES.out_of_range);
    return checked.data;
  }

  #parse<T>(stdout: string, schema: Parser<T>): T {
    let parsed: unknown;
    try {
      parsed = JSON.parse(stdout);
    } catch (cause) {
      throw new CopilotError("invalid_analysis_output", "stems output is not valid JSON", { cause });
    }
    const checked = schema.safeParse(parsed);
    if (!checked.success) {
      const issues = checked.error.issues
        .slice(0, 5)
        .map((issue) => `${issue.path.map(String).join(".") || "(root)"}: ${issue.message}`)
        .join("; ");
      throw new CopilotError("invalid_analysis_output", "stems output does not match the contract", {
        cause: new Error(issues),
      });
    }
    return checked.data;
  }

  #exitError(result: RunResult): CopilotError {
    const code =
      result.code === 2
        ? "file_not_found"
        : result.code === 3
          ? "unsupported_format"
          : result.code === 4
            ? "out_of_range"
            : result.code === 5
              ? "stems_unavailable"
              : "analysis_failed";
    const exit = result.code === null ? "a signal" : `code ${result.code}`;
    const detail = result.stderr.trim().slice(0, DETAIL_CAP_CHARS);
    // The stderr goes in `cause`, which only reaches the server log, never the client.
    return new CopilotError(code, EXIT_MESSAGES[code], {
      cause: new Error(`stems process exited with ${exit}: ${detail}`),
    });
  }

  #run(args: string[], timeoutMs: number): Promise<RunResult> {
    return new Promise((resolve, reject) => {
      // No shell: the arguments reach Python verbatim, whatever the file name contains.
      const child = spawn(this.#pythonPath, args, {
        stdio: ["ignore", "pipe", "pipe"],
        env: childEnv(),
      });
      const stdout: Buffer[] = [];
      const stderr: Buffer[] = [];
      let stdoutBytes = 0;
      let stderrBytes = 0;
      let settled = false;

      const finish = (outcome: () => void) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        outcome();
      };
      const kill = () => {
        child.stdout.destroy();
        child.stderr.destroy();
        child.kill("SIGKILL");
      };

      const timer = setTimeout(() => {
        finish(() => {
          kill();
          reject(new CopilotError("analysis_timeout", `stems processing exceeded ${timeoutMs} ms`));
        });
      }, timeoutMs);

      child.stdout.on("data", (chunk: Buffer) => {
        stdoutBytes += chunk.length;
        if (stdoutBytes > this.#maxOutputBytes) {
          finish(() => {
            kill();
            reject(
              new CopilotError("analysis_failed", `stems output exceeds ${this.#maxOutputBytes} bytes`),
            );
          });
          return;
        }
        stdout.push(chunk);
      });
      child.stderr.on("data", (chunk: Buffer) => {
        if (stderrBytes >= STDERR_CAP_BYTES) return;
        stderr.push(chunk.subarray(0, STDERR_CAP_BYTES - stderrBytes));
        stderrBytes += chunk.length;
      });
      child.on("error", (cause) => {
        const missing = (cause as NodeJS.ErrnoException).code === "ENOENT";
        finish(() =>
          reject(
            missing
              ? new CopilotError("stems_unavailable", EXIT_MESSAGES.stems_unavailable, { cause })
              : new CopilotError("analysis_failed", "cannot start the stems process", { cause }),
          ),
        );
      });
      child.on("close", (code) => {
        finish(() =>
          resolve({
            code,
            stdout: Buffer.concat(stdout).toString("utf8"),
            stderr: Buffer.concat(stderr).toString("utf8"),
          }),
        );
      });
    });
  }
}

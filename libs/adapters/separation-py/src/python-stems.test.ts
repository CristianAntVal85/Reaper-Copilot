import { chmod, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  asAssetPath,
  CopilotError,
  type SeparationResult,
  type TranscriptionResult,
} from "@reaper-copilot/core";
import { childEnv, PythonStems } from "./python-stems.ts";

const SEGMENT = { startSec: 2, endSec: 10 };
const SEPARATION: SeparationResult = {
  schemaVersion: 1,
  model: "htdemucs",
  segment: SEGMENT,
  stems: ["drums", "bass", "other", "vocals"],
  sampleRate: 44100,
};
const TRANSCRIPTION: TranscriptionResult = {
  schemaVersion: 1,
  segment: SEGMENT,
  notes: [{ startSec: 0.5, endSec: 1, pitch: 60, amplitude: 0.5 }],
};

let dir: string;
let counter = 0;

/** A fake "python": a shell script that ignores its arguments and runs `body`. */
async function fakePython(body: string): Promise<string> {
  const file = join(dir, `fake-${counter++}.sh`);
  await writeFile(file, `#!/bin/sh\n${body}\n`);
  await chmod(file, 0o755);
  return file;
}

async function failure(promise: Promise<unknown>): Promise<CopilotError> {
  const error = await promise.then(
    () => undefined,
    (e: unknown) => e,
  );
  expect(error).toBeInstanceOf(CopilotError);
  return error as CopilotError;
}

function isAlive(pid: number): boolean {
  try {
    process.kill(pid, 0);
    return true;
  } catch {
    return false;
  }
}

const audio = asAssetPath("/workspace/-take one.wav");

beforeAll(async () => {
  dir = await mkdtemp(join(tmpdir(), "separation-py-"));
});
afterAll(async () => {
  await rm(dir, { recursive: true, force: true });
});

describe("PythonStems", () => {
  it("separate passes the expected argv and returns the validated result", async () => {
    const argsFile = join(dir, "args-separate.txt");
    const pythonPath = await fakePython(
      `for a in "$@"; do printf '%s\\n' "$a"; done > '${argsFile}'\necho '${JSON.stringify(SEPARATION)}'`,
    );
    const result = await new PythonStems({ pythonPath }).separate(audio, SEGMENT, "/ws/stems/out dir");
    expect(result).toEqual(SEPARATION);
    expect((await readFile(argsFile, "utf8")).split("\n").slice(0, -1)).toEqual([
      "-m",
      "separation",
      "separate",
      "--start-sec",
      "2",
      "--end-sec",
      "10",
      "--out",
      "/ws/stems/out dir",
      "--",
      "/workspace/-take one.wav",
    ]);
  });

  it("transcribe passes the expected argv and returns the validated result", async () => {
    const argsFile = join(dir, "args-transcribe.txt");
    const pythonPath = await fakePython(
      `for a in "$@"; do printf '%s\\n' "$a"; done > '${argsFile}'\necho '${JSON.stringify(TRANSCRIPTION)}'`,
    );
    const result = await new PythonStems({ pythonPath }).transcribe(audio, SEGMENT);
    expect(result).toEqual(TRANSCRIPTION);
    expect((await readFile(argsFile, "utf8")).split("\n").slice(0, -1)).toEqual([
      "-m",
      "separation",
      "transcribe",
      "--start-sec",
      "2",
      "--end-sec",
      "10",
      "--",
      "/workspace/-take one.wav",
    ]);
  });

  it.each([
    [1, "analysis_failed"],
    [2, "file_not_found"],
    [3, "unsupported_format"],
    [4, "out_of_range"],
    [5, "stems_unavailable"],
    [9, "analysis_failed"],
  ])("maps exit code %i to %s without leaking stderr", async (exit, code) => {
    const pythonPath = await fakePython(`echo '/secret/path boom' >&2\nexit ${exit}`);
    const stems = new PythonStems({ pythonPath });
    for (const error of [
      await failure(stems.separate(audio, SEGMENT, "/o")),
      await failure(stems.transcribe(audio, SEGMENT)),
    ]) {
      expect(error.code).toBe(code);
      expect(error.message).not.toContain("/secret");
    }
  });

  it("uses the fixed messages for out_of_range and stems_unavailable", async () => {
    const four = await fakePython("exit 4");
    const five = await fakePython("exit 5");
    expect((await failure(new PythonStems({ pythonPath: four }).transcribe(audio, SEGMENT))).message).toContain(
      "the requested segment is outside the audio, shorter than 0.5 s or longer than 60 s",
    );
    expect((await failure(new PythonStems({ pythonPath: five }).transcribe(audio, SEGMENT))).message).toContain(
      "stem separation is not installed: run pnpm stems:setup",
    );
  });

  it("reports stems_unavailable when the interpreter does not exist", async () => {
    const stems = new PythonStems({ pythonPath: join(dir, "no-such-python") });
    expect((await failure(stems.transcribe(audio, SEGMENT))).code).toBe("stems_unavailable");
  });

  it("rejects an invalid segment as out_of_range before spawning", async () => {
    const pythonPath = join(dir, "never-run");
    const stems = new PythonStems({ pythonPath });
    for (const segment of [
      { startSec: 0, endSec: 0.2 },
      { startSec: 0, endSec: 61 },
      { startSec: -1, endSec: 5 },
      { startSec: 0, endSec: Number.NaN },
    ]) {
      expect((await failure(stems.separate(audio, segment, "/o"))).code).toBe("out_of_range");
      expect((await failure(stems.transcribe(audio, segment))).code).toBe("out_of_range");
    }
  });

  it("reports invalid_analysis_output for malformed JSON and for the wrong shape", async () => {
    const notJson = await fakePython("echo 'not json'");
    const wrong = await fakePython(`echo '${JSON.stringify({ ...SEPARATION, stems: ["x"] })}'`);
    expect((await failure(new PythonStems({ pythonPath: notJson }).transcribe(audio, SEGMENT))).code).toBe(
      "invalid_analysis_output",
    );
    expect((await failure(new PythonStems({ pythonPath: wrong }).separate(audio, SEGMENT, "/o"))).code).toBe(
      "invalid_analysis_output",
    );
  });

  it("kills the process and reports analysis_timeout, with a timeout per method", async () => {
    const pidFile = join(dir, "pid.txt");
    const pythonPath = await fakePython(`echo $$ > '${pidFile}'\nexec sleep 30`);
    const error = await failure(
      new PythonStems({ pythonPath, separateTimeoutMs: 300 }).separate(audio, SEGMENT, "/o"),
    );
    expect(error.code).toBe("analysis_timeout");
    const pid = Number((await readFile(pidFile, "utf8")).trim());
    await expect.poll(() => isAlive(pid), { timeout: 3_000 }).toBe(false);

    const slow = await fakePython("exec sleep 30");
    const transcribeError = await failure(
      new PythonStems({ pythonPath: slow, transcribeTimeoutMs: 300 }).transcribe(audio, SEGMENT),
    );
    expect(transcribeError.code).toBe("analysis_timeout");
  });

  it("fails when stdout exceeds the cap", async () => {
    const pythonPath = await fakePython("head -c 5000 /dev/zero | tr '\\0' 'a'");
    const error = await failure(new PythonStems({ pythonPath, maxOutputBytes: 100 }).transcribe(audio, SEGMENT));
    expect(error.code).toBe("analysis_failed");
  });

  it("validates its options", () => {
    expect(() => new PythonStems({ pythonPath: "x", separateTimeoutMs: 0 })).toThrow(RangeError);
    expect(() => new PythonStems({ pythonPath: "x", transcribeTimeoutMs: -1 })).toThrow(RangeError);
  });

  it("childEnv keeps the allowlist and drops secrets", () => {
    const env = childEnv({ PATH: "/bin", ANTHROPIC_API_KEY: "k", LC_CTYPE: "C", HOME: "/h" });
    expect(env["ANTHROPIC_API_KEY"]).toBeUndefined();
    expect(env["PATH"]).toBe("/bin");
    expect(env["LC_CTYPE"]).toBe("C");
    expect(env["PYTHONIOENCODING"]).toBe("utf-8");
  });
});

import { spawn } from "node:child_process";
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  asAssetPath,
  CopilotError,
  ProjectStateSchema,
  VITAL_MOD_DESTINATIONS,
  VITAL_MOD_SOURCES,
  type FxChain,
  type JobStatus,
} from "@reaper-copilot/core";
import { afterAll, beforeAll, describe, expect, it, type TestContext } from "vitest";
import { z } from "zod";
import { type PathOptions, toDawPath } from "./paths.ts";
import { ReaperDaw } from "./reaper-daw.ts";
import { readWavDuration } from "./wav.ts";

// Needs Reaper open with reaper/bridge/bridge.lua loaded (see CLAUDE.md).
const daw = new ReaperDaw({ pathStyle: process.env["WSL_DISTRO_NAME"] ? "unc" : "identity" });

const WORKSPACE = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../../../workspace");

/** Mono 16-bit PCM WAV with a quiet tone. */
function wav(seconds: number, sampleRate = 8000): Buffer {
  const samples = Math.round(seconds * sampleRate);
  const data = Buffer.alloc(samples * 2);
  for (let i = 0; i < samples; i++) {
    data.writeInt16LE(Math.round(3000 * Math.sin((2 * Math.PI * 440 * i) / sampleRate)), i * 2);
  }
  const header = Buffer.alloc(44);
  header.write("RIFF", 0);
  header.writeUInt32LE(36 + data.length, 4);
  header.write("WAVEfmt ", 8);
  header.writeUInt32LE(16, 16);
  header.writeUInt16LE(1, 20);
  header.writeUInt16LE(1, 22);
  header.writeUInt32LE(sampleRate, 24);
  header.writeUInt32LE(sampleRate * 2, 28);
  header.writeUInt16LE(2, 32);
  header.writeUInt16LE(16, 34);
  header.write("data", 36);
  header.writeUInt32LE(data.length, 40);
  return Buffer.concat([header, data]);
}

/** Click track: 0.5 s of silence, then 4/4 clicks at `bpm`, the first beat of each bar accented. */
function clickTrack(bpm: number, bars: number, leadSec: number, sampleRate = 22050): Buffer {
  const beatSec = 60 / bpm;
  const total = Math.round((leadSec + bars * 4 * beatSec) * sampleRate);
  const data = Buffer.alloc(total * 2);
  for (let beat = 0; beat < bars * 4; beat++) {
    const start = Math.round((leadSec + beat * beatSec) * sampleRate);
    const amp = beat % 4 === 0 ? 24000 : 12000;
    const freq = beat % 4 === 0 ? 1500 : 1000;
    for (let i = 0; i < 0.02 * sampleRate && start + i < total; i++) {
      const v = amp * Math.exp(-i / (0.004 * sampleRate)) * Math.sin((2 * Math.PI * freq * i) / sampleRate);
      data.writeInt16LE(Math.round(v), (start + i) * 2);
    }
  }
  const header = Buffer.from(wav(0, sampleRate).subarray(0, 44));
  header.writeUInt32LE(36 + data.length, 4);
  header.writeUInt32LE(sampleRate * 2, 28);
  header.writeUInt32LE(data.length, 40);
  return Buffer.concat([header, data]);
}

/** Mono 16-bit PCM WAV at 48 kHz: a 40 Hz and a 1 kHz sine, each at -12 dBFS. */
function twoTones(seconds: number): Buffer {
  const sampleRate = 48000;
  const amp = 10 ** (-12 / 20);
  const samples = Math.round(seconds * sampleRate);
  const data = Buffer.alloc(samples * 2);
  for (let i = 0; i < samples; i++) {
    const v = amp * (Math.sin((2 * Math.PI * 40 * i) / sampleRate) + Math.sin((2 * Math.PI * 1000 * i) / sampleRate));
    data.writeInt16LE(Math.round(32767 * v), i * 2);
  }
  const header = Buffer.from(wav(0, sampleRate).subarray(0, 44));
  header.writeUInt32LE(36 + data.length, 4);
  header.writeUInt32LE(sampleRate * 2, 28);
  header.writeUInt32LE(data.length, 40);
  return Buffer.concat([header, data]);
}

/**
 * Level in dB of one frequency in the first channel of a PCM or float WAV, between `fromSec` and `toSec`
 * (Goertzel). The adapter may depend only on core, so the analysis-py adapter is not available here; a single
 * known frequency does not need more than this.
 */
function toneLevelDb(file: Buffer, freq: number, fromSec: number, toSec: number): number {
  let channels = 1;
  let rate = 48000;
  let bits = 16;
  let float = false;
  let dataAt = 0;
  let dataSize = 0;
  for (let at = 12; at + 8 <= file.length; ) {
    const id = file.toString("latin1", at, at + 4);
    const size = file.readUInt32LE(at + 4);
    if (id === "fmt ") {
      const tag = file.readUInt16LE(at + 8);
      channels = file.readUInt16LE(at + 10);
      rate = file.readUInt32LE(at + 12);
      bits = file.readUInt16LE(at + 22);
      float = tag === 3 || (tag === 0xfffe && file.readUInt16LE(at + 32) === 3);
    } else if (id === "data") {
      dataAt = at + 8;
      dataSize = Math.min(size, file.length - dataAt);
      break;
    }
    at += 8 + size + (size % 2);
  }
  const bytes = bits / 8;
  const frames = Math.floor(dataSize / (bytes * channels));
  const sampleAt = (n: number): number => {
    const o = dataAt + n * channels * bytes;
    if (float) return file.readFloatLE(o);
    if (bits === 16) return file.readInt16LE(o) / 32768;
    if (bits === 24) return file.readIntLE(o, 3) / 8388608;
    return file.readInt32LE(o) / 2147483648;
  };
  const first = Math.round(fromSec * rate);
  const last = Math.min(frames, Math.round(toSec * rate));
  let re = 0;
  let im = 0;
  for (let n = first; n < last; n++) {
    const phase = (2 * Math.PI * freq * n) / rate;
    const x = sampleAt(n);
    re += x * Math.cos(phase);
    im -= x * Math.sin(phase);
  }
  const amplitude = (2 * Math.hypot(re, im)) / (last - first);
  return 20 * Math.log10(amplitude);
}

/** Mean power in dB of each analysis band (same edges as python/analysis levels.py) of the first channel of a WAV. */
function bandsDb(file: Buffer): Record<"sub" | "bass" | "lowMid" | "mid" | "highMid" | "high", number> {
  let rate = 48000;
  let bits = 16;
  let channels = 1;
  let float = false;
  let dataAt = 0;
  let dataSize = 0;
  for (let at = 12; at + 8 <= file.length; ) {
    const id = file.toString("latin1", at, at + 4);
    const size = file.readUInt32LE(at + 4);
    if (id === "fmt ") {
      const tag = file.readUInt16LE(at + 8);
      channels = file.readUInt16LE(at + 10);
      rate = file.readUInt32LE(at + 12);
      bits = file.readUInt16LE(at + 22);
      float = tag === 3 || (tag === 0xfffe && file.readUInt16LE(at + 32) === 3);
    } else if (id === "data") {
      dataAt = at + 8;
      dataSize = Math.min(size, file.length - dataAt);
      break;
    }
    at += 8 + size + (size % 2);
  }
  const bytes = bits / 8;
  const frames = Math.floor(dataSize / (bytes * channels));
  const sampleAt = (n: number): number => {
    const o = dataAt + n * channels * bytes;
    if (float) return file.readFloatLE(o);
    if (bits === 16) return file.readInt16LE(o) / 32768;
    if (bits === 24) return file.readIntLE(o, 3) / 8388608;
    return file.readInt32LE(o) / 2147483648;
  };
  const N = 4096;
  const power = new Float64Array(N / 2);
  const re = new Float64Array(N);
  const im = new Float64Array(N);
  for (let start = 0; start + N <= frames; start += N / 2) {
    for (let i = 0; i < N; i++) {
      re[i] = sampleAt(start + i) * (0.5 - 0.5 * Math.cos((2 * Math.PI * i) / N));
      im[i] = 0;
    }
    for (let i = 1, j = 0; i < N; i++) {
      let bit = N >> 1;
      for (; j & bit; bit >>= 1) j ^= bit;
      j ^= bit;
      if (i < j) {
        [re[i], re[j]] = [re[j] as number, re[i] as number];
      }
    }
    for (let len = 2; len <= N; len <<= 1) {
      const ang = (-2 * Math.PI) / len;
      for (let i = 0; i < N; i += len) {
        for (let k = 0; k < len / 2; k++) {
          const wr = Math.cos(ang * k);
          const wi = Math.sin(ang * k);
          const a = i + k;
          const b = a + len / 2;
          const xr = (re[b] as number) * wr - (im[b] as number) * wi;
          const xi = (re[b] as number) * wi + (im[b] as number) * wr;
          re[b] = (re[a] as number) - xr;
          im[b] = (im[a] as number) - xi;
          re[a] = (re[a] as number) + xr;
          im[a] = (im[a] as number) + xi;
        }
      }
    }
    for (let k = 0; k < N / 2; k++) power[k] = (power[k] as number) + (re[k] as number) ** 2 + (im[k] as number) ** 2;
  }
  const edges = { sub: [20, 60], bass: [60, 250], lowMid: [250, 500], mid: [500, 2000], highMid: [2000, 6000], high: [6000, 20000] } as const;
  const out = {} as Record<keyof typeof edges, number>;
  for (const [name, [lo, hi]] of Object.entries(edges) as [keyof typeof edges, readonly [number, number]][]) {
    let sum = 0;
    for (let k = Math.ceil((lo * N) / rate); k < Math.min(N / 2, Math.ceil((hi * N) / rate)); k++) sum += power[k] as number;
    out[name] = sum > 0 ? 10 * Math.log10(sum) : -120;
  }
  return out;
}

const VITAL = "Vital (Vital Audio)";
const VITAL_NOTES = [0, 1, 2, 3].map((beat) => ({ beat, length: 1, pitch: 48 }));

type Applied = Awaited<ReturnType<typeof daw.applyFxChain>>;

/**
 * Undoes this test's own steps on `trackId` until the track is gone. The track's creation is the oldest of them,
 * so nothing older is touched; counting steps would be wrong because a render adds an undo step only sometimes
 * (when it changes something Reaper tracks), and a step left behind keeps a clip on the project.
 */
async function undoUntilGone(trackId: string): Promise<void> {
  for (let i = 0; i < 6; i++) {
    const state = await daw.getProjectState().catch(() => null); // null: still rendering
    if (state === null) {
      await new Promise((resolve) => setTimeout(resolve, 500));
      continue;
    }
    if (!state.tracks.some((t) => t.id === trackId)) return;
    await daw.undo();
  }
  throw new Error(`could not undo the track ${trackId}`);
}

/**
 * Applies a chain on a new track with a one-bar MIDI clip (4 notes, 120 bpm), renders it, and removes the track
 * again by undo: apply_fx_chain appends, so each variant needs its own track.
 */
async function measureVariant(chain: FxChain, name: string, render = true): Promise<{ applied: Applied; bands?: ReturnType<typeof bandsDb>; ms: number }> {
  const { track, item } = await daw.createMidiClip({ bars: 1, notes: VITAL_NOTES });
  try {
    const started = Date.now();
    const applied = await daw.applyFxChain(track.id, chain);
    const ms = Date.now() - started;
    if (!render) return { applied, ms };
    const output = path.join(tmp as string, `${name}.wav`);
    try {
      const job = await waitForJob(await daw.render(item.id, asAssetPath(output)));
      expect(job.status).toBe("done");
      return { applied, bands: bandsDb(await readFile(output)), ms };
    } finally {
      await rm(output, { force: true });
    }
  } finally {
    await undoUntilGone(track.id);
  }
}

/** Runs `body`, restoring the project afterwards. Skips the test when Vital cannot be loaded. */
async function withVital(ctx: TestContext, body: () => Promise<void>): Promise<void> {
  await mkdir(WORKSPACE, { recursive: true });
  tmp ??= await mkdtemp(path.join(WORKSPACE, "test-reaper-"));
  const before = await daw.getProjectState();
  try {
    await daw.setTempo(120);
    const { track } = await daw.createMidiClip({ bars: 1, notes: VITAL_NOTES });
    const probeLoad = await daw.applyFxChain(track.id, [{ plugin: VITAL, params: [] }]).catch((e: unknown) => e);
    if (probeLoad instanceof CopilotError && (probeLoad.code === ("fx_not_found" as string) || probeLoad.message.includes("could not load"))) {
      console.log("Vital is not installed: skipping");
      ctx.skip();
      return;
    }
    if (probeLoad instanceof Error) throw probeLoad;
    await undoUntilGone(track.id);
    await body();
  } finally {
    await restore(before.tracks.map((t) => t.id));
    await daw.setTempo(before.tempo).catch(() => {});
  }
}

/** Filter 1 on with a low cutoff, and a short, percussive Envelope 2 (attack 0, decay 0.1 s, sustain 0). */
const PLUCK_PARAMS = [
  { name: "Filter 1 Switch", option: "On" },
  { name: "Filter 1 Cutoff", value: -24 },
  { name: "Envelope 2 Attack", value: 0 },
  { name: "Envelope 2 Decay", value: 0.1 },
  { name: "Envelope 2 Sustain", value: 0 },
];

function vitalChain(state: unknown, extra: { name: string; value?: number; option?: string }[] = []): FxChain {
  // The Init patch clips at full scale in the render; a lower Volume and one unison voice keep the bands meaningful.
  const base = [
    { name: "Volume", value: -24 },
    { name: "Oscillator 1 Unison Voices", value: 1 },
  ];
  return [{ plugin: VITAL, params: [...base, ...extra], ...(state === undefined ? {} : { state }) }] as unknown as FxChain;
}

let tmp: string | undefined;

const DISTRO = process.env["WSL_DISTRO_NAME"];
const PATH_OPTIONS: PathOptions = DISTRO ? { style: "unc", distro: DISTRO } : { style: "identity" };
const REAPER_EXE = process.env["COPILOT_REAPER_EXE"]?.trim() || "/mnt/c/Program Files/REAPER (x64)/reaper.exe";

/**
 * Runs a throwaway ReaScript in the open Reaper (`-nonewinst`, as reaper:bridge does) to set or read what the
 * bridge's closed method list does not expose: item selection and the RENDER_* project settings.
 * Returns the `key=value` lines the script wrote.
 */
async function probe(dir: string, name: string, itemId: string, set: boolean): Promise<Record<string, string>> {
  const lua = (p: string): string => JSON.stringify(toDawPath(p, PATH_OPTIONS) ?? p);
  const outFile = path.join(dir, `${name}.out`);
  const script = path.join(dir, `${name}.lua`);
  await writeFile(
    script,
    `local out, id, set = ${lua(outFile + ".tmp")}, ${JSON.stringify(itemId)}, ${set}
local ok, err = pcall(function()
local function guid(i) return reaper.BR_GetMediaItemGUID and reaper.BR_GetMediaItemGUID(i) or select(2, reaper.GetSetMediaItemInfo_String(i, "GUID", "", false)) end
local target
for i = 0, reaper.CountMediaItems(0) - 1 do
  local it = reaper.GetMediaItem(0, i)
  if guid(it) == id then target = it end
end
if set then
  for i = 0, reaper.CountMediaItems(0) - 1 do reaper.SetMediaItemSelected(reaper.GetMediaItem(0, i), false) end
  if target then reaper.SetMediaItemSelected(target, true) end
  reaper.GetSetProjectInfo_String(0, "RENDER_FILE", "probe-dir", true)
  reaper.GetSetProjectInfo_String(0, "RENDER_PATTERN", "probe-pattern", true)
  reaper.GetSetProjectInfo(0, "RENDER_SETTINGS", 1, true)
  reaper.GetSetProjectInfo(0, "RENDER_BOUNDSFLAG", 1, true)
  reaper.GetSetProjectInfo(0, "RENDER_TAILFLAG", 1, true)
end
local lines = { "selected=" .. tostring(target ~= nil and reaper.IsMediaItemSelected(target)) }
for _, k in ipairs({ "RENDER_FILE", "RENDER_PATTERN", "RENDER_FORMAT" }) do
  local _, v = reaper.GetSetProjectInfo_String(0, k, "", false)
  lines[#lines + 1] = k .. "=" .. v
end
for _, k in ipairs({ "RENDER_SETTINGS", "RENDER_BOUNDSFLAG", "RENDER_TAILFLAG" }) do
  lines[#lines + 1] = k .. "=" .. string.format("%.0f", reaper.GetSetProjectInfo(0, k, 0, false))
end
local f = io.open(out, "wb")
f:write(table.concat(lines, "\\n"))
f:close()
end)
if not ok then
  local f = io.open(out, "wb")
  f:write("error=" .. tostring(err))
  f:close()
end
os.rename(out, ${lua(outFile)})
`,
  );
  const child = spawn(REAPER_EXE, ["-nonewinst", toDawPath(script, PATH_OPTIONS) ?? script], { stdio: "ignore", detached: true });
  child.unref();
  const deadline = Date.now() + 15_000;
  for (;;) {
    try {
      const text = await readFile(outFile, "utf8");
      return Object.fromEntries(text.split("\n").map((l) => [l.slice(0, l.indexOf("=")), l.slice(l.indexOf("=") + 1)]));
    } catch {
      if (Date.now() > deadline) throw new Error("the probe script did not answer");
      await new Promise((resolve) => setTimeout(resolve, 100));
    }
  }
}

async function waitForJob(jobId: string): Promise<JobStatus> {
  const deadline = Date.now() + 60_000;
  for (;;) {
    const job = await daw.getJob(jobId);
    if (job.status !== "rendering" || Date.now() > deadline) return job;
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
}

/** Undoes the copilot's steps until the project has the original tracks again (cleanup of a test, even a failed one). */
async function restore(originalTrackIds: string[]): Promise<void> {
  for (let i = 0; i < 30; i++) {
    const ids = (await daw.getProjectState().catch(() => null))?.tracks.map((t) => t.id);
    if (ids !== undefined && ids.length === originalTrackIds.length && ids.every((id, n) => id === originalTrackIds[n])) return;
    if (ids === undefined) {
      await new Promise((resolve) => setTimeout(resolve, 500)); // still rendering
      continue;
    }
    await daw.undo().catch(() => {});
  }
}
/** Undoes this test's own steps until the project has no regions (the regions are the newest step; bounded). */
async function undoRegionsGone(): Promise<void> {
  for (let i = 0; i < 5; i++) {
    if ((await daw.getProjectState()).regions.length === 0) return;
    await daw.undo();
  }
  throw new Error("could not undo the regions");
}

afterAll(async () => {
  if (tmp) await rm(tmp, { recursive: true, force: true });
});

describe("Reaper bridge (real)", () => {
  // Every test leaves the project as it found it; a non-empty project would mix other tracks into the renders.
  beforeAll(async () => {
    const { tracks } = await daw.getProjectState();
    if (tracks.length > 0) throw new Error(`needs an empty Reaper project (it has ${tracks.length} track(s)); open an empty project tab`);
  });

  it("answers ping", async () => {
    const { reaperVersion } = await daw.ping();
    expect(reaperVersion).toMatch(/\d/);
  });

  it("reads the project state", async () => {
    const state = await daw.getProjectState();
    expect(ProjectStateSchema.safeParse(state).success).toBe(true);
    expect(state.tempo).toBeGreaterThan(0);
  });

  it("imports, changes the tempo without stretching, and undoes its own two steps", async () => {
    await mkdir(WORKSPACE, { recursive: true });
    tmp ??= await mkdtemp(path.join(WORKSPACE, "test-reaper-"));
    const file = path.join(tmp, "tone.wav");
    await writeFile(file, wav(4));

    const before = await daw.getProjectState();
    try {
      const { track, item } = await daw.importAudio(asAssetPath(file));
      expect(item.lengthSec).toBeCloseTo(4, 2);
      expect(item.source).toBe(file);
      expect(item.trackId).toBe(track.id);

      const tempo = await daw.setTempo(170);
      expect(tempo.tempo).toBeCloseTo(170, 6);
      const after = await daw.getProjectState();
      const imported = after.tracks.flatMap((t) => t.items).find((i) => i.id === item.id);
      expect(imported?.lengthSec).toBeCloseTo(4, 3);
      expect(imported?.playRate).toBe(1);

      // Exactly the two steps taken above; no assumption about earlier history.
      expect((await daw.undo()).undone).toBe("Copilot: set_tempo");
      expect((await daw.undo()).undone).toBe("Copilot: import_audio");
      const restored = await daw.getProjectState();
      expect(restored.tempo).toBeCloseTo(before.tempo, 6);
      expect(restored.tracks.map((t) => t.id)).toEqual(before.tracks.map((t) => t.id));
    } finally {
      await restore(before.tracks.map((t) => t.id));
      await daw.setTempo(before.tempo).catch(() => {});
    }
  });

  it("slices bars 5-8 and stretches to 170 (absolute, idempotent), then undoes", async () => {
    await mkdir(WORKSPACE, { recursive: true });
    tmp ??= await mkdtemp(path.join(WORKSPACE, "test-reaper-"));
    const file = path.join(tmp, "click.wav");
    await writeFile(file, clickTrack(150, 16, 0.5));

    const before = await daw.getProjectState();
    try {
      const { item } = await daw.importAudio(asAssetPath(file));
      const spec = { sourceBpm: 150, startBar: 5, bars: 4, offsetSec: 0.5 };

      const sliced = await daw.sliceByBars(item.id, spec);
      expect(sliced.startOffsetSec).toBeCloseTo(0.5 + 4 * 1.6, 6);
      expect(sliced.lengthSec).toBeCloseTo(6.4, 6);
      expect(sliced.positionSec).toBe(0);
      expect(await daw.sliceByBars(item.id, spec)).toEqual(sliced);

      const stretch = { sourceBpm: 150, targetBpm: 170 };
      const stretched = await daw.stretchToTempo(item.id, stretch);
      expect(Math.abs(stretched.lengthSec - 5.647059)).toBeLessThan(0.001);
      expect(stretched.playRate).toBeCloseTo(170 / 150, 9);
      expect(await daw.stretchToTempo(item.id, stretch)).toEqual(stretched);
      expect(await daw.sliceByBars(item.id, spec)).toMatchObject({ lengthSec: expect.closeTo(6.4 / (170 / 150), 6) });
      expect(await daw.stretchToTempo(item.id, stretch)).toEqual(stretched);

      const outOfSource = await daw.sliceByBars(item.id, { ...spec, startBar: 15 }).catch((e: unknown) => e);
      expect(outOfSource).toMatchObject({ code: "out_of_range" });
      const badRate = await daw.stretchToTempo(item.id, { sourceBpm: 100, targetBpm: 320 }).catch((e: unknown) => e);
      expect(badRate).toMatchObject({ code: "out_of_range" });
      const unknown = await daw
        .sliceByBars("{00000000-0000-0000-0000-000000000000}", spec)
        .catch((e: unknown) => e);
      expect(unknown).toMatchObject({ code: "item_not_found" });

      // Every slice and stretch above is one undo step; undo until the import is gone.
      let undone = (await daw.undo()).undone;
      for (let i = 0; undone !== "Copilot: import_audio"; i++) {
        if (i >= 4) throw new Error(`import_audio was not reached after 5 undos (last undone: "${undone}")`);
        undone = (await daw.undo()).undone;
      }
      const restored = await daw.getProjectState();
      expect(restored.tracks.map((t) => t.id)).toEqual(before.tracks.map((t) => t.id));
    } finally {
      await restore(before.tracks.map((t) => t.id));
    }
  });

  it("applies the three presets with displayed values, then undoes", async () => {
    await mkdir(WORKSPACE, { recursive: true });
    tmp ??= await mkdtemp(path.join(WORKSPACE, "test-reaper-"));
    const file = path.join(tmp, "fx.wav");
    await writeFile(file, wav(1));

    const before = await daw.getProjectState();
    try {
      const { track } = await daw.importAudio(asAssetPath(file));

      const distortion = await daw.applyFxChain(track.id, [
        { plugin: "JS: Waveshaping Distortion", params: [{ name: "Distortion (%)", value: 80 }] },
        {
          plugin: "ReaLimit (Cockos)",
          params: [
            { name: "Threshold", value: -6 },
            { name: "Ceiling", value: -0.3 },
          ],
        },
      ]);
      const text = (fx: number, name: string): number =>
        Number.parseFloat(distortion.fx[fx]?.params.find((p) => p.name === name)?.text ?? "NaN");
      expect(Math.abs(text(0, "Distortion (%)") - 80)).toBeLessThan(0.01);
      expect(Math.abs(text(1, "Threshold") + 6)).toBeLessThan(0.01);
      expect(Math.abs(text(1, "Ceiling") + 0.3)).toBeLessThan(0.01);

      await daw.applyFxChain(track.id, [{ plugin: "ReaLimit (Cockos)", params: [{ name: "Threshold", value: -9 }, { name: "Ceiling", value: -1 }] }]);
      await daw.applyFxChain(track.id, [
        { plugin: "ReaEQ (Cockos)", params: [{ name: "Freq-High Pass 5", value: 80 }], config: [{ name: "BANDENABLED4", value: "1" }] },
      ]);

      const tooHigh = await daw
        .applyFxChain(track.id, [{ plugin: "ReaLimit (Cockos)", params: [{ name: "Threshold", value: 50 }] }])
        .catch((e: unknown) => e);
      expect(tooHigh).toMatchObject({ code: "out_of_range" });
      const noPlugin = await daw
        .applyFxChain(track.id, [{ plugin: "No Such Plugin (Nobody)", params: [] }])
        .catch((e: unknown) => e);
      expect(noPlugin).toMatchObject({ code: "daw_error" });
      const noParam = await daw
        .applyFxChain(track.id, [{ plugin: "ReaLimit (Cockos)", params: [{ name: "Nope", value: 1 }] }])
        .catch((e: unknown) => e);
      expect(noParam).toMatchObject({ code: "daw_error" });
      const noTrack = await daw
        .applyFxChain("{00000000-0000-0000-0000-000000000000}", [{ plugin: "ReaLimit (Cockos)", params: [] }])
        .catch((e: unknown) => e);
      expect(noTrack).toMatchObject({ code: "track_not_found" });

      const withFx = await daw.getProjectState();
      expect(withFx.tracks.at(-1)?.fx).toHaveLength(4);

      let undone = (await daw.undo()).undone;
      for (let i = 0; undone !== "Copilot: import_audio"; i++) {
        if (i >= 4) throw new Error(`import_audio was not reached after 5 undos (last undone: "${undone}")`);
        undone = (await daw.undo()).undone;
      }
      expect(await daw.getProjectState()).toEqual(before);
    } finally {
      await restore(before.tracks.map((t) => t.id));
    }
  });

  it("renders the sliced and stretched loop with distortion_hard and refuses an existing output", async () => {
    await mkdir(WORKSPACE, { recursive: true });
    tmp ??= await mkdtemp(path.join(WORKSPACE, "test-reaper-"));
    const file = path.join(tmp, "click-render.wav");
    await writeFile(file, clickTrack(150, 16, 0.5));
    const output = path.join(tmp, "render-out.wav");

    const before = await daw.getProjectState();
    try {
      const { track, item } = await daw.importAudio(asAssetPath(file));
      await daw.sliceByBars(item.id, { sourceBpm: 150, startBar: 5, bars: 4, offsetSec: 0.5 });
      await daw.stretchToTempo(item.id, { sourceBpm: 150, targetBpm: 170 });
      await daw.applyFxChain(track.id, [
        { plugin: "JS: Waveshaping Distortion", params: [{ name: "Distortion (%)", value: 60 }] },
        {
          plugin: "ReaLimit (Cockos)",
          params: [
            { name: "Threshold", value: -6 },
            { name: "Ceiling", value: -0.3 },
          ],
        },
      ]);

      const jobId = await daw.render(item.id, asAssetPath(output));
      const busy = await daw.getProjectState().catch((e: unknown) => e);
      expect(busy).toMatchObject({ code: "daw_busy" });
      const job = await waitForJob(jobId);
      expect(job.status).toBe("done");
      const header = await readWavDuration(output);
      expect(Math.abs((header ?? 0) - 5.647)).toBeLessThan(0.02);
      if (job.status === "done") expect(Math.abs(job.output.durationSec - 5.647)).toBeLessThan(0.02);

      // Same name again: refused before Reaper opens its overwrite dialog.
      const again = await waitForJob(await daw.render(item.id, asAssetPath(output)));
      expect(again).toMatchObject({ status: "failed", errorCode: "render_failed" });
      expect((await daw.getProjectState()).tracks.length).toBeGreaterThan(before.tracks.length);
    } finally {
      await restore(before.tracks.map((t) => t.id));
      await rm(output, { force: true });
    }
  });
  it("refuses plugins outside the closed list and paths outside the workspace", async () => {
    await mkdir(WORKSPACE, { recursive: true });
    tmp ??= await mkdtemp(path.join(WORKSPACE, "test-reaper-"));
    const file = path.join(tmp, "guard.wav");
    await writeFile(file, wav(1));
    const before = await daw.getProjectState();
    try {
      const { track, item } = await daw.importAudio(asAssetPath(file));
      for (const plugin of ["ReaGate (Cockos)", "C:\\Windows\\evil.dll", "/usr/lib/x.vst3", "reaeq (cockos)", "ReaEQ (Cockos).vst3"]) {
        const refused = await daw.applyFxChain(track.id, [{ plugin, params: [] }]).catch((e: unknown) => e);
        expect(refused).toBeInstanceOf(CopilotError);
        expect(refused).toMatchObject({ code: "daw_error" });
      }
      expect((await daw.getProjectState()).tracks.at(-1)?.fx).toEqual([]);

      const outside = [
        "/tmp/outside.wav",
        path.join(WORKSPACE, "..", "outside.wav"),
        `${tmp}/sub/../../../outside.wav`,
        `${WORKSPACE}-evil/outside.wav`,
      ];
      for (const bad of outside) {
        const imported = await daw.importAudio(asAssetPath(bad)).catch((e: unknown) => e);
        expect(imported).toMatchObject({ code: "path_outside_workspace" });
      }
      const dotted = await daw.importAudio(asAssetPath(`${tmp}/sub/../guard.wav`)).catch((e: unknown) => e);
      expect(dotted).toMatchObject({ code: "path_outside_workspace" });
      const job = await waitForJob(await daw.render(item.id, asAssetPath("/tmp/rca-outside-render.wav")));
      expect(job).toMatchObject({ status: "failed", errorCode: "path_outside_workspace" });
      expect((await daw.getProjectState()).tracks.length).toBe(before.tracks.length + 1);
    } finally {
      await restore(before.tracks.map((t) => t.id));
    }
  });

  it("eq_lowcut enables the ReaEQ high-pass band: the 40 Hz tone drops, the 1 kHz tone stays", async () => {
    await mkdir(WORKSPACE, { recursive: true });
    tmp ??= await mkdtemp(path.join(WORKSPACE, "test-reaper-"));
    const file = path.join(tmp, "lowcut.wav");
    await writeFile(file, twoTones(4));
    const plain = path.join(tmp, "lowcut-plain.wav");
    const cut = path.join(tmp, "lowcut-cut.wav");
    const before = await daw.getProjectState();
    try {
      const { track, item } = await daw.importAudio(asAssetPath(file));
      expect((await waitForJob(await daw.render(item.id, asAssetPath(plain)))).status).toBe("done");

      // Literal copy of reaper/presets/eq_lowcut.json at its default cutoff: an adapter may depend only on core,
      // and the preset resolver lives in tools.
      const applied = await daw.applyFxChain(track.id, [
        { plugin: "ReaEQ (Cockos)", params: [{ name: "Freq-High Pass 5", value: 80 }], config: [{ name: "BANDENABLED4", value: "1" }] },
      ]);
      expect(applied.fx[0]?.config).toEqual([{ name: "BANDENABLED4", value: "1" }]);
      expect((await waitForJob(await daw.render(item.id, asAssetPath(cut)))).status).toBe("done");

      const a = await readFile(plain);
      const b = await readFile(cut);
      const sub = [toneLevelDb(a, 40, 1, 3), toneLevelDb(b, 40, 1, 3)] as const;
      const mid = [toneLevelDb(a, 1000, 1, 3), toneLevelDb(b, 1000, 1, 3)] as const;
      console.log(`sub before/after: ${sub[0].toFixed(2)} / ${sub[1].toFixed(2)} dB; mid: ${mid[0].toFixed(2)} / ${mid[1].toFixed(2)} dB`);
      expect(sub[0] - sub[1]).toBeGreaterThanOrEqual(6);
      expect(Math.abs(mid[1] - mid[0])).toBeLessThanOrEqual(1);
    } finally {
      await restore(before.tracks.map((t) => t.id));
      await rm(plain, { force: true });
      await rm(cut, { force: true });
    }
  });

  it("refuses a FX config key outside the closed list and leaves no FX behind", async () => {
    await mkdir(WORKSPACE, { recursive: true });
    tmp ??= await mkdtemp(path.join(WORKSPACE, "test-reaper-"));
    const file = path.join(tmp, "config-guard.wav");
    await writeFile(file, wav(1));
    const before = await daw.getProjectState();
    try {
      const { track } = await daw.importAudio(asAssetPath(file));
      const bad = [
        { name: "BANDENABLED10", value: "1" },
        { name: "FILE", value: "1" },
        { name: "BANDENABLED4", value: "2" },
      ];
      for (const config of bad) {
        const refused = await daw
          .applyFxChain(track.id, [{ plugin: "ReaEQ (Cockos)", params: [], config: [config] }])
          .catch((e: unknown) => e);
        expect(refused).toBeInstanceOf(CopilotError);
        expect(refused).toMatchObject({ code: "daw_error" });
      }
      const wrongPlugin = await daw
        .applyFxChain(track.id, [{ plugin: "ReaLimit (Cockos)", params: [], config: [{ name: "BANDENABLED4", value: "1" }] }])
        .catch((e: unknown) => e);
      expect(wrongPlugin).toMatchObject({ code: "daw_error" });
      expect((await daw.getProjectState()).tracks.at(-1)?.fx).toEqual([]);
    } finally {
      await restore(before.tracks.map((t) => t.id));
    }
  });

  it("leaves item selection and render settings as they were after a render, and after a failed one", async () => {
    await mkdir(WORKSPACE, { recursive: true });
    tmp ??= await mkdtemp(path.join(WORKSPACE, "test-reaper-"));
    const file = path.join(tmp, "restore.wav");
    await writeFile(file, wav(1));
    const output = path.join(tmp, "restore-out.wav");
    const before = await daw.getProjectState();
    try {
      const { item } = await daw.importAudio(asAssetPath(file));
      const known = await probe(tmp, "set", item.id, true);
      expect(known).toMatchObject({ selected: "true", RENDER_PATTERN: "probe-pattern", RENDER_FILE: "probe-dir", RENDER_BOUNDSFLAG: "1" });

      const job = await waitForJob(await daw.render(item.id, asAssetPath(output)));
      expect(job.status).toBe("done");
      expect(await probe(tmp, "after-ok", item.id, false)).toEqual(known);

      // A failing render (the output already exists) must leave things as they were, too.
      const failed = await waitForJob(await daw.render(item.id, asAssetPath(output)));
      expect(failed.status).toBe("failed");
      expect(await probe(tmp, "after-failed", item.id, false)).toEqual(known);
    } finally {
      await restore(before.tracks.map((t) => t.id));
      await rm(output, { force: true });
    }
  });

  it("creates a 4-bar MIDI clip with ReaSynth, renders 8 s, refuses to slice it, and undoes", async () => {
    await mkdir(WORKSPACE, { recursive: true });
    tmp ??= await mkdtemp(path.join(WORKSPACE, "test-reaper-"));
    const output = path.join(tmp, "midi-out.wav");
    const before = await daw.getProjectState();
    try {
      await daw.setTempo(120);
      const { track, item } = await daw.createMidiClip({
        bars: 4,
        notes: [
          { beat: 0, length: 4, pitch: 48 },
          { beat: 8, length: 4, pitch: 55 },
        ],
      });
      expect(item.kind).toBe("midi");
      // Literal copy of reaper/presets/reasynth_basic.json (an adapter may depend only on core).
      await daw.applyFxChain(track.id, [{ plugin: "ReaSynth (Cockos)", params: [{ name: "Saw mix", value: 0.5 }] }]);

      const job = await waitForJob(await daw.render(item.id, asAssetPath(output)));
      expect(job.status).toBe("done");
      const header = await readWavDuration(output);
      expect(Math.abs((header ?? 0) - 8)).toBeLessThanOrEqual(0.02);

      const sliced = await daw
        .sliceByBars(item.id, { sourceBpm: 120, startBar: 1, bars: 1, offsetSec: 0 })
        .catch((e: unknown) => e);
      expect(sliced).toMatchObject({ code: "item_not_audio" });
    } finally {
      await restore(before.tracks.map((t) => t.id));
      await daw.setTempo(before.tempo).catch(() => {});
      await rm(output, { force: true });
    }
  });

  it("applies the vital_bass chain with an option parameter and measures the time (skipped without Vital)", async (ctx) => {
    await mkdir(WORKSPACE, { recursive: true });
    tmp ??= await mkdtemp(path.join(WORKSPACE, "test-reaper-"));
    const before = await daw.getProjectState();
    try {
      const { track } = await daw.createMidiClip({ bars: 1, notes: [{ beat: 0, length: 1, pitch: 48 }] });
      const started = Date.now();
      const applied = await daw
        .applyFxChain(track.id, [
          {
            plugin: "Vital (Vital Audio)",
            params: [
              { name: "Filter 1 Switch", option: "On" },
              { name: "Filter 1 Cutoff", value: 12 },
            ],
          },
        ])
        .catch((e: unknown) => e);
      const elapsed = Date.now() - started;
      if (applied instanceof CopilotError && applied.message.includes("could not load")) {
        console.log("Vital is not installed: skipping");
        ctx.skip();
        return;
      }
      if (applied instanceof Error) throw applied;
      console.log(`apply_fx_chain with option (Vital, cold load): ${elapsed} ms`);
      const params = (applied as Awaited<ReturnType<typeof daw.applyFxChain>>).fx[0]?.params ?? [];
      const sw = params.find((p) => p.name === "Filter 1 Switch")?.text;
      const cutoff = params.find((p) => p.name === "Filter 1 Cutoff")?.text ?? "";
      console.log(`Filter 1 Switch: "${sw}", Filter 1 Cutoff: "${cutoff}"`);
      expect(sw).toBe("On");
      expect(cutoff).toBe("12 semitones");
    } finally {
      await restore(before.tracks.map((t) => t.id));
    }
  });
  it("Vital: env_2 -> filter_1_cutoff raises bands.highMid with the modulation amount, and the amount reads back", { timeout: 120_000 }, async (ctx) => {
    await withVital(ctx, async () => {
      const state = { modulations: [{ source: "env_2", destination: "filter_1_cutoff" }] };
      const texts: string[] = [];
      const bands: Record<string, ReturnType<typeof bandsDb>> = {};
      for (const amount of [-1, 0, 1]) {
        const { applied, bands: b } = await measureVariant(
          vitalChain(state, [...PLUCK_PARAMS, { name: "Modulation 1 Amount", value: amount }]),
          `vital-mod-${amount}`,
        );
        texts.push(applied.fx[0]?.params.find((p) => p.name === "Modulation 1 Amount")?.text ?? "?");
        bands[amount] = b as ReturnType<typeof bandsDb>;
      }
      const gain = (bands["1"]?.highMid ?? 0) - (bands["0"]?.highMid ?? 0);
      console.log(`Modulation 1 Amount text at -1/0/1: ${texts.join(" | ")}; highMid amount 0 -> 1: ${gain.toFixed(1)} dB`);
      expect(texts).toEqual(["-1", "0", "1"]);
      expect(gain).toBeGreaterThanOrEqual(3);
    });
  });

  it("Vital: the sine wavetable removes bands.high versus Init", { timeout: 120_000 }, async (ctx) => {
    await withVital(ctx, async () => {
      const off = [{ name: "Filter 1 Switch", option: "Off" }];
      const sine = await measureVariant(vitalChain({ modulations: [], wavetables: { osc1: "sine" } }, off), "vital-sine");
      expect(sine.applied.fx[0]?.state).toEqual({ modulations: [], wavetables: { osc1: "sine" } });
      const init = await measureVariant(vitalChain(undefined, off), "vital-init");
      expect(init.applied.fx[0]?.state).toBeNull();
      const drop = (init.bands?.high ?? 0) - (sine.bands?.high ?? 0);
      console.log(`bands.high Init / sine: ${init.bands?.high.toFixed(1)} / ${sine.bands?.high.toFixed(1)} dB (drop ${drop.toFixed(1)})`);
      expect(drop).toBeGreaterThanOrEqual(20);
    });
  });

  it("Vital: undo removes the Vital the state was written to, one step at a time", async (ctx) => {
    await withVital(ctx, async () => {
      const { track } = await daw.createMidiClip({ bars: 1, notes: VITAL_NOTES });
      const fxCount = async (): Promise<number> => (await daw.getProjectState()).tracks.find((t) => t.id === track.id)?.fx.length ?? -1;
      await daw.applyFxChain(track.id, vitalChain({ modulations: [], wavetables: { osc1: "sine" } }));
      await daw.applyFxChain(track.id, vitalChain({ modulations: [{ source: "env_2", destination: "filter_1_cutoff" }] }));
      expect(await fxCount()).toBe(2);
      expect((await daw.undo()).undone).toBe("Copilot: apply_fx_chain");
      expect(await fxCount()).toBe(1);
      expect((await daw.undo()).undone).toBe("Copilot: apply_fx_chain");
      expect(await fxCount()).toBe(0);
    });
  });

  it("Vital: every modulation source and destination reads back; destinations without audible effect are logged", { timeout: 300_000 }, async (ctx) => {
    await withVital(ctx, async () => {
      for (const source of VITAL_MOD_SOURCES) {
        const state = { modulations: [{ source, destination: "filter_1_cutoff" }] };
        const { applied } = await measureVariant(vitalChain(state), "unused", false);
        expect(applied.fx[0]?.state?.modulations, `source ${source}`).toEqual(state.modulations);
      }
      const silent: string[] = [];
      for (const destination of VITAL_MOD_DESTINATIONS) {
        const state = { modulations: [{ source: "env_2", destination }] };
        const rendered: ReturnType<typeof bandsDb>[] = [];
        for (const amount of [0, 1]) {
          const { applied, bands } = await measureVariant(
            vitalChain(state, [...PLUCK_PARAMS, { name: "Modulation 1 Amount", value: amount }]),
            `vital-dest-${destination}-${amount}`,
          );
          expect(applied.fx[0]?.state?.modulations, `destination ${destination}`).toEqual(state.modulations);
          rendered.push(bands as ReturnType<typeof bandsDb>);
        }
        const [off, on] = rendered as [ReturnType<typeof bandsDb>, ReturnType<typeof bandsDb>];
        const delta = Math.max(...(Object.keys(off) as (keyof typeof off)[]).map((b) => Math.abs(on[b] - off[b])));
        console.log(`destination ${destination}: max band change, amount 1 vs 0: ${delta.toFixed(1)} dB`);
        if (delta < 0.5) silent.push(destination);
      }
      console.log(`destinations with no audible effect under this setup: ${silent.join(", ") || "none"}`);
    });
  });

  it("Vital: state and parameters in the same entry keep the parameter values; measures the write time and the displayed texts", { timeout: 120_000 }, async (ctx) => {
    await withVital(ctx, async () => {
      const state = { modulations: [{ source: "lfo_1", destination: "filter_1_cutoff" }], wavetables: { osc1: "basic_shapes" } };
      const params = [
        { name: "Filter 1 Switch", option: "On" },
        { name: "Filter 1 Cutoff", value: -5 },
        { name: "Envelope 2 Decay", value: 0.3 },
        { name: "Modulation 1 Amount", value: 0.5 },
        { name: "Oscillator 1 Wave Frame", value: 85 },
        { name: "LFO 1 Tempo", option: "1/4" },
      ];
      const { applied } = await measureVariant(vitalChain(state, params), "unused", false);
      const text = (n: string): string | undefined => applied.fx[0]?.params.find((p) => p.name === n)?.text;
      expect(text("Filter 1 Switch")).toBe("On");
      expect(text("Filter 1 Cutoff")).toBe("-5 semitones");
      expect(text("Envelope 2 Decay")).toBe("0.3 secs");
      expect(text("Modulation 1 Amount")).toBe("0.5");
      expect(text("Oscillator 1 Wave Frame")).toBe("85");
      expect(text("LFO 1 Tempo")).toBe("1/4");
      expect(applied.fx[0]?.state?.wavetables).toEqual({ osc1: "basic_shapes" });

      const light = params.slice(0, 3);
      const plain = [(await measureVariant(vitalChain(undefined, light), "unused", false)).ms, (await measureVariant(vitalChain(undefined, light), "unused", false)).ms];
      const withState = [(await measureVariant(vitalChain(state, light), "unused", false)).ms, (await measureVariant(vitalChain(state, light), "unused", false)).ms];
      console.log(`apply_fx_chain without state: ${plain.join(", ")} ms; with state (lfo_1 + basic_shapes): ${withState.join(", ")} ms`);

      const lfo: string[] = [];
      for (const option of ["1/64", "1/16", "1/8", "1/4", "1/2", "1/1", "4/1", "32/1"]) {
        lfo.push((await measureVariant(vitalChain(undefined, [{ name: "LFO 1 Tempo", option }]), "unused", false)).applied.fx[0]?.params.at(-1)?.text ?? "?");
      }
      console.log(`LFO 1 Tempo options accepted: ${lfo.join(", ")}`);
      const frames: string[] = [];
      for (const value of [0, 85, 170, 255]) {
        frames.push((await measureVariant(vitalChain(undefined, [{ name: "Oscillator 1 Wave Frame", value }]), "unused", false)).applied.fx[0]?.params.at(-1)?.text ?? "?");
      }
      console.log(`Oscillator 1 Wave Frame at 0/85/170/255: ${frames.join(", ")}`);
    });
  });
  it("creates the hardcore-1 regions at 190 bpm, refuses a second call, lists them, and undoes", async () => {
    // Literal copy of reaper/structures/hardcore-1.json (an adapter may depend only on core).
    const sections = [
      ["Intro", 8, "intro"],
      ["Melodic intro", 8, "intro"],
      ["Kick section", 16, "groove"],
      ["Pre-drop 1", 4, "pre_drop"],
      ["Drop 1", 16, "drop"],
      ["Breakdown", 8, "breakdown"],
      ["Build-up", 16, "build"],
      ["Pre-drop 2", 4, "pre_drop"],
      ["Drop 2", 16, "drop"],
      ["Outro", 4, "outro"],
    ] as const;
    let bar = 0;
    const specs = sections.map(([name, bars, role]) => {
      const spec = { name, role, startQn: bar * 4, endQn: (bar + bars) * 4 };
      bar += bars;
      return spec;
    });
    const before = await daw.getProjectState();
    try {
      await daw.setTempo(190);
      const created = await daw.createRegions(specs);
      expect(created.regions).toHaveLength(10);
      const secPerBar = (4 * 60) / 190;
      let startBar = 0;
      created.regions.forEach((region, i) => {
        const [name, bars] = sections[i] as (typeof sections)[number];
        expect(region.name).toBe(name);
        expect(Math.abs(region.startSec - startBar * secPerBar)).toBeLessThan(0.001);
        startBar += bars;
        expect(Math.abs(region.endSec - startBar * secPerBar)).toBeLessThan(0.001);
      });
      expect(Math.abs((created.regions[4]?.startSec ?? 0) - 45.474)).toBeLessThan(0.001);
      expect(Math.abs((created.regions[9]?.endSec ?? 0) - 126.316)).toBeLessThan(0.001);
      console.log(`hardcore-1 at 190 bpm: ${created.regions.map((r) => `${r.name} ${r.startSec.toFixed(3)}-${r.endSec.toFixed(3)}`).join("; ")}`);

      expect(await daw.createRegions(specs).catch((e: unknown) => e)).toMatchObject({ code: "regions_exist" });
      const listed = (await daw.getProjectState()).regions;
      expect(listed.map((r) => r.name)).toEqual(sections.map(([name]) => name));
      expect(listed).toHaveLength(10);

      await undoRegionsGone();
      expect((await daw.getProjectState()).regions).toEqual([]);
    } finally {
      await undoRegionsGone().catch(() => {});
      await daw.setTempo(before.tempo).catch(() => {});
    }
  });

  it("creates three MIDI clips on one track at bars 17, 37 and 81 at 190 bpm, reads the notes back, and one undo removes the track", async () => {
    const before = await daw.getProjectState();
    try {
      await daw.setTempo(190);
      const bar = (n: number) => (n - 1) * 4;
      const notes = (count: number) => Array.from({ length: count }, (_, i) => ({ beat: i, length: 1, pitch: 41 }));
      const created = await daw.createMidiClips({
        name: "Kick",
        clips: [
          { startQn: bar(17), beats: 16, notes: notes(16) },
          { startQn: bar(37), beats: 16, notes: notes(8) },
          { startQn: bar(81), beats: 8, notes: notes(4) },
        ],
      });
      const expected = [20.211, 45.474, 101.053];
      const counts = [16, 8, 4];
      console.log(`create_midi_clips at 190 bpm: ${created.items.map((i) => `${i.positionSec.toFixed(3)} s (${i.lengthSec.toFixed(3)} s, ${i.notes} notes)`).join("; ")}`);
      expect(created.items).toHaveLength(3);
      created.items.forEach((item, n) => {
        expect(Math.abs(item.positionSec - (expected[n] as number))).toBeLessThanOrEqual(0.001);
        expect(item.notes).toBe(counts[n]);
      });

      const state = await daw.getProjectState();
      const track = state.tracks.find((t) => t.id === created.track.id);
      expect(track?.name).toBe("Kick");
      expect(track?.items.map((i) => i.id)).toEqual(created.items.map((i) => i.id));
      expect(track?.items.every((i) => i.kind === "midi")).toBe(true);

      expect((await daw.undo()).undone).toBe("Copilot: create_midi_clips");
      const restored = await daw.getProjectState();
      expect(restored.tracks.map((t) => t.id)).toEqual(before.tracks.map((t) => t.id));
    } finally {
      await restore(before.tracks.map((t) => t.id));
      await daw.setTempo(before.tempo).catch(() => {});
    }
  });

  it("adds no undo step when the fader already has the value", async () => {
    const before = await daw.getProjectState();
    try {
      const a = await daw.createMidiClip({ name: "Vol Same", bars: 1, notes: [{ beat: 0, length: 1, pitch: 48 }] });
      const result = await daw.setTrackVolumes([{ trackId: a.track.id, volumeDb: 0 }]);
      expect(result.changed).toBe(0);
      expect(Math.abs(result.tracks[0]?.volumeDb ?? 99)).toBeLessThanOrEqual(0.1);
      // The unchanged write left no volume step: the next undo is the clip creation.
      expect((await daw.undo()).undone).toBe("Copilot: create_midi_clip");
    } finally {
      await restore(before.tracks.map((t) => t.id));
    }
  });

  it("sets two track volumes in one undo step; out_of_range and track_not_found change nothing and add no step", async () => {
    const before = await daw.getProjectState();
    try {
      const a = await daw.createMidiClip({ name: "Vol A", bars: 1, notes: [{ beat: 0, length: 1, pitch: 48 }] });
      const b = await daw.createMidiClip({ name: "Vol B", bars: 1, notes: [{ beat: 0, length: 1, pitch: 48 }] });
      const volumes = async () => {
        const state = await daw.getProjectState();
        return [a, b].map((x) => state.tracks.find((t) => t.id === x.track.id)?.volumeDb);
      };
      expect(await volumes()).toEqual([0, 0]);

      const result = await daw.setTrackVolumes([
        { trackId: a.track.id, volumeDb: -6 },
        { trackId: b.track.id, volumeDb: -12 },
      ]);
      expect(result.changed).toBe(2);
      expect(result.tracks.map((t) => t.id)).toEqual([a.track.id, b.track.id]);
      expect(Math.abs((result.tracks[0]?.volumeDb ?? 99) + 6)).toBeLessThanOrEqual(0.1);
      expect(Math.abs((result.tracks[1]?.volumeDb ?? 99) + 12)).toBeLessThanOrEqual(0.1);
      const [stateA, stateB] = await volumes();
      expect(Math.abs((stateA ?? 99) + 6)).toBeLessThanOrEqual(0.1);
      expect(Math.abs((stateB ?? 99) + 12)).toBeLessThanOrEqual(0.1);

      // The adapter schema stops 7 dB before the bridge, so the raw request goes through the private call (bridge-side check).
      const raw = (method: string, params: Record<string, unknown>) =>
        (daw as unknown as { call: (m: string, p: Record<string, unknown>, s: z.ZodType) => Promise<unknown> }).call(method, params, z.unknown());
      const tooLoud = await raw("set_track_volumes", { tracks: [{ trackId: a.track.id, volumeDb: 7 }] }).catch((e: unknown) => e);
      expect(tooLoud).toMatchObject({ code: "out_of_range" });
      const missing = await daw
        .setTrackVolumes([
          { trackId: a.track.id, volumeDb: -3 },
          { trackId: "{00000000-0000-0000-0000-000000000000}", volumeDb: -3 },
        ])
        .catch((e: unknown) => e);
      expect(missing).toMatchObject({ code: "track_not_found" });
      const [afterA, afterB] = await volumes();
      expect(Math.abs((afterA ?? 99) + 6)).toBeLessThanOrEqual(0.1);
      expect(Math.abs((afterB ?? 99) + 12)).toBeLessThanOrEqual(0.1);

      // The failures added no undo step: the next undo is the volume step itself.
      expect((await daw.undo()).undone).toBe("Copilot: set_track_volumes");
      const [undoneA, undoneB] = await volumes();
      expect(Math.abs(undoneA ?? 99)).toBeLessThanOrEqual(0.1);
      expect(Math.abs(undoneB ?? 99)).toBeLessThanOrEqual(0.1);
    } finally {
      await restore(before.tracks.map((t) => t.id));
    }
  });

  describe("master track", () => {
    const LIMITER = (threshold: number, ceiling: number): FxChain => [
      { plugin: "ReaLimit (Cockos)", params: [{ name: "Threshold", value: threshold }, { name: "Ceiling", value: ceiling }] },
    ];

    /** Undoes until the master has no FX and the tracks are the original ones (cleanup of a test, even a failed one). */
    async function restoreMaster(trackIds: string[]): Promise<void> {
      for (let i = 0; i < 10; i++) {
        const state = await daw.getProjectState().catch(() => null);
        if (state === null) {
          await new Promise((resolve) => setTimeout(resolve, 500)); // still rendering
          continue;
        }
        if (state.master.fx.length === 0 && state.tracks.length === trackIds.length) return;
        await daw.undo().catch(() => {});
      }
    }

    it("reads the master in the project state", async () => {
      const state = await daw.getProjectState();
      expect(state.master.id).toBeTruthy();
      expect(state.master.fx).toEqual([]);
      expect(Math.abs(state.master.volumeDb)).toBeLessThanOrEqual(0.1);
      expect(state.tracks.some((t) => t.id === state.master.id)).toBe(false);
    });

    it("applyFxChain on the master adds ReaLimit and undo removes it", async () => {
      const before = await daw.getProjectState();
      try {
        const applied = await daw.applyFxChain(before.master.id, LIMITER(-6, -1.5));
        expect(applied.trackId).toBe(before.master.id);
        expect(applied.fx.map((f) => f.plugin)).toEqual(["ReaLimit (Cockos)"]);
        expect((await daw.getProjectState()).master.fx).toEqual(["VST: ReaLimit (Cockos)"]);
        expect((await daw.undo()).undone).toBe("Copilot: apply_fx_chain");
        expect((await daw.getProjectState()).master.fx).toEqual([]);
      } finally {
        await restoreMaster(before.tracks.map((t) => t.id));
      }
    });

    it("applyMix sets two faders and the master chain in one step; undo restores everything", async () => {
      const before = await daw.getProjectState();
      try {
        const a = await daw.createMidiClip({ name: "Mix A", bars: 1, notes: [{ beat: 0, length: 1, pitch: 48 }] });
        const b = await daw.createMidiClip({ name: "Mix B", bars: 1, notes: [{ beat: 0, length: 1, pitch: 48 }] });
        const result = await daw.applyMix(
          [
            { trackId: a.track.id, volumeDb: -6 },
            { trackId: b.track.id, volumeDb: -12 },
          ],
          LIMITER(-6, -1.5),
        );
        expect(result.changed).toBe(2);
        expect(result.master?.fx.map((f) => f.plugin)).toEqual(["ReaLimit (Cockos)"]);
        const during = await daw.getProjectState();
        expect(during.master.fx).toEqual(["VST: ReaLimit (Cockos)"]);
        expect(Math.abs((during.tracks.find((t) => t.id === a.track.id)?.volumeDb ?? 99) + 6)).toBeLessThanOrEqual(0.1);
        expect(Math.abs((during.tracks.find((t) => t.id === b.track.id)?.volumeDb ?? 99) + 12)).toBeLessThanOrEqual(0.1);

        expect((await daw.undo()).undone).toBe("Copilot: apply_mix");
        const after = await daw.getProjectState();
        expect(after.master.fx).toEqual([]);
        expect(Math.abs(after.tracks.find((t) => t.id === a.track.id)?.volumeDb ?? 99)).toBeLessThanOrEqual(0.1);
        expect(Math.abs(after.tracks.find((t) => t.id === b.track.id)?.volumeDb ?? 99)).toBeLessThanOrEqual(0.1);
      } finally {
        await restoreMaster(before.tracks.map((t) => t.id));
        await restore(before.tracks.map((t) => t.id));
      }
    });

    it("a plugin outside the allowed list on the master changes nothing", async () => {
      const before = await daw.getProjectState();
      try {
        const refused = await daw.applyFxChain(before.master.id, [{ plugin: "ReaGate (Cockos)", params: [] }]).catch((e: unknown) => e);
        expect(refused).toMatchObject({ code: "daw_error" });
        const a = await daw.createMidiClip({ name: "Mix C", bars: 1, notes: [{ beat: 0, length: 1, pitch: 48 }] });
        const mixRefused = await daw
          .applyMix([{ trackId: a.track.id, volumeDb: -6 }], [{ plugin: "ReaGate (Cockos)", params: [] }])
          .catch((e: unknown) => e);
        expect(mixRefused).toMatchObject({ code: "daw_error" });
        expect(mixRefused).toBeInstanceOf(CopilotError);
        const state = await daw.getProjectState();
        expect(state.master.fx).toEqual([]);
        expect(Math.abs(state.tracks.find((t) => t.id === a.track.id)?.volumeDb ?? 99)).toBeLessThanOrEqual(0.1);
      } finally {
        await restoreMaster(before.tracks.map((t) => t.id));
        await restore(before.tracks.map((t) => t.id));
      }
    });

    it("a render with the limiter on the master keeps its duration", async () => {
      await mkdir(WORKSPACE, { recursive: true });
      tmp ??= await mkdtemp(path.join(WORKSPACE, "test-reaper-"));
      const output = path.join(tmp, "master-limiter.wav");
      const before = await daw.getProjectState();
      try {
        await daw.setTempo(120);
        const { track, item } = await daw.createMidiClip({ bars: 2, notes: [{ beat: 0, length: 4, pitch: 48 }] });
        await daw.applyFxChain(track.id, [{ plugin: "ReaSynth (Cockos)", params: [{ name: "Saw mix", value: 0.5 }] }]);
        await daw.applyFxChain(before.master.id, LIMITER(-6, -1.5));
        const job = await waitForJob(await daw.render(item.id, asAssetPath(output)));
        expect(job.status).toBe("done");
        const header = await readWavDuration(output);
        expect(Math.abs((header ?? 0) - 4)).toBeLessThanOrEqual(0.02);
        if (job.status === "done") expect(Math.abs(job.output.durationSec - 4)).toBeLessThanOrEqual(0.02);
      } finally {
        await restoreMaster(before.tracks.map((t) => t.id));
        await restore(before.tracks.map((t) => t.id));
        await daw.setTempo(before.tempo).catch(() => {});
        await rm(output, { force: true });
      }
    });
  });
});

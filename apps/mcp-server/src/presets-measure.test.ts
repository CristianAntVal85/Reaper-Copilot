import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { PresetSchema, type AssetPath, type AudioFeatures, type JobId, type JobStatus } from "@reaper-copilot/core";
import { createToolSession } from "@reaper-copilot/tools";
import { FakeAnalyzer, FakeDaw, FakeStorage, SAMPLE_AUDIO_FEATURES, FakeStems } from "@reaper-copilot/testing";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { buildTables, buildVariants, formatTables, measurePreset, parseKnobArgs } from "./presets-measure.ts";

const preset = PresetSchema.parse({
  id: "p",
  description: "d",
  fx: [{ plugin: "Vital (Vital Audio)", params: { "Filter 1 Cutoff": { knob: "cutoff" }, "Volume": { knob: "level" } } }],
  knobs: {
    cutoff: { description: "c", unit: "st", min: -24, max: 36, default: 0 },
    level: { description: "l", unit: "dB", min: -30, max: 0, default: -12 },
  },
});

class RenderingDaw extends FakeDaw {
  override async render(itemId: string, output: AssetPath): Promise<JobId> {
    await writeFile(output, "");
    return super.render(itemId, output);
  }
  override async getJob(jobId: JobId): Promise<JobStatus> {
    this.completeJob(jobId);
    return super.getJob(jobId);
  }
}

describe("variants", () => {
  it("builds default, then each knob at min and max", () => {
    expect(buildVariants(preset, []).map((v) => [v.label, v.knobs])).toEqual([
      ["default", {}],
      ["cutoff=-24", { cutoff: -24 }],
      ["cutoff=36", { cutoff: 36 }],
      ["level=-30", { level: -30 }],
      ["level=0", { level: 0 }],
    ]);
  });

  it("uses only the requested values", () => {
    const variants = buildVariants(preset, parseKnobArgs(["cutoff=12", "cutoff=24"]));
    expect(variants.map((v) => v.label)).toEqual(["default", "cutoff=12", "cutoff=24"]);
  });

  it("rejects unknown knobs, out-of-range values and malformed arguments", () => {
    expect(() => buildVariants(preset, [{ name: "nope", value: 1 }])).toThrow(/no knob/);
    expect(() => buildVariants(preset, [{ name: "cutoff", value: 99 }])).toThrow(/within/);
    expect(() => parseKnobArgs(["cutoff"])).toThrow(/knob=number/);
    expect(() => parseKnobArgs(["cutoff=abc"])).toThrow(/knob=number/);
  });
});

describe("tables", () => {
  const louder: AudioFeatures = {
    ...SAMPLE_AUDIO_FEATURES,
    loudness: { integratedLufs: -10, peakDb: -1 },
    bands: { ...SAMPLE_AUDIO_FEATURES.bands, highMid: -18.6 },
  };
  const results = [
    { variant: { label: "default", knobs: {} }, renderPath: "renders/a.wav", features: SAMPLE_AUDIO_FEATURES },
    { variant: { label: "cutoff=36", knobs: { cutoff: 36 } }, renderPath: "renders/b.wav", features: louder },
  ];

  it("computes deltas against the default", () => {
    const rows = buildTables(results)[1]?.rows ?? [];
    expect(rows.find((r) => r.metric === "integratedLufs")?.delta).toBeCloseTo(4);
    expect(rows.find((r) => r.metric === "bands.highMid")?.delta).toBeCloseTo(9.4);
    expect(rows.find((r) => r.metric === "bands.sub")?.delta).toBe(0);
  });

  it("formats one block per variant with its render path", () => {
    const text = formatTables("p", results);
    expect(text).toContain("p default  (renders/a.wav)");
    expect(text).toContain("p cutoff=36  (renders/b.wav)");
    expect(text).toMatch(/bands\.highMid\s+-18\.6\s+\+9\.4/);
  });
});

describe("measurePreset", () => {
  let workspace: string;
  beforeEach(async () => {
    workspace = await mkdtemp(path.join(os.tmpdir(), "measure-"));
    await mkdir(path.join(workspace, "renders"));
  });
  afterEach(async () => {
    await rm(workspace, { recursive: true, force: true });
  });

  it("measures every variant on its own track and leaves the project as it was", async () => {
    const daw = new RenderingDaw();
    const analyzer = new FakeAnalyzer({ resultFor: () => SAMPLE_AUDIO_FEATURES });
    const before = await daw.getProjectState();
    const results = await measurePreset({
      ctx: { workspaceRoot: workspace, analyzer, storage: new FakeStorage(), stems: new FakeStems(), daw, presets: [preset], log: () => {} },
      session: createToolSession("s"),
      presetId: "p",
      overrides: [{ name: "cutoff", value: 12 }],
      log: () => {},
      pollMs: 1,
    });
    expect(results.map((r) => r.variant.label)).toEqual(["default", "cutoff=12"]);
    expect(await daw.getProjectState()).toEqual(before);
    const applied = daw.calls.filter((c) => c.method === "applyFxChain");
    expect(applied).toHaveLength(2);
    expect(JSON.stringify(applied[1]?.args)).toContain("12");
    expect(results[0]?.renderPath).toMatch(/^renders\/.+\.wav$/);
  });

  it("undoes everything when a variant fails", async () => {
    const daw = new RenderingDaw();
    const analyzer = new FakeAnalyzer({ error: new Error("boom") });
    const before = await daw.getProjectState();
    await expect(
      measurePreset({
        ctx: { workspaceRoot: workspace, analyzer, storage: new FakeStorage(), stems: new FakeStems(), daw, presets: [preset], log: () => {} },
        session: createToolSession("s"),
        presetId: "p",
        overrides: [],
        log: () => {},
        pollMs: 1,
      }),
    ).rejects.toThrow();
    expect(await daw.getProjectState()).toEqual(before);
  });

  it("aborts without undoing more when an undone step is not the one it took", async () => {
    class OddUndoDaw extends RenderingDaw {
      override async undo(): Promise<{ undone: string }> {
        await super.undo();
        return { undone: "Copilot: something_else" };
      }
    }
    const daw = new OddUndoDaw();
    const analyzer = new FakeAnalyzer({ resultFor: () => SAMPLE_AUDIO_FEATURES });
    await expect(
      measurePreset({
        ctx: { workspaceRoot: workspace, analyzer, storage: new FakeStorage(), stems: new FakeStems(), daw, presets: [preset], log: () => {} },
        session: createToolSession("s"),
        presetId: "p",
        overrides: [],
        log: () => {},
        pollMs: 1,
      }),
    ).rejects.toThrow(/undo mismatch/);
    expect(daw.calls.filter((c) => c.method === "undo")).toHaveLength(1);
  });

  it("makes no further undo after an abort, even when it changed the tempo", async () => {
    class OddUndoDaw extends RenderingDaw {
      override async undo(): Promise<{ undone: string }> {
        await super.undo();
        return { undone: "Copilot: something_else" };
      }
    }
    const daw = new OddUndoDaw();
    await daw.setTempo(90);
    const analyzer = new FakeAnalyzer({ resultFor: () => SAMPLE_AUDIO_FEATURES });
    const logs: string[] = [];
    await expect(
      measurePreset({
        ctx: { workspaceRoot: workspace, analyzer, storage: new FakeStorage(), stems: new FakeStems(), daw, presets: [preset], log: () => {} },
        session: createToolSession("s"),
        presetId: "p",
        overrides: [],
        log: (m) => logs.push(m),
        pollMs: 1,
      }),
    ).rejects.toThrow(/undo mismatch/);
    expect(daw.calls.filter((c) => c.method === "undo")).toHaveLength(1);
    expect(logs.some((m) => m.includes("restore aborted"))).toBe(true);
  });
});

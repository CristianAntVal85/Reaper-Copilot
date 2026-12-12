import { type AudioFeatures, type Preset } from "@reaper-copilot/core";
import {
  analyzeAudio,
  applyFxChain,
  createMidiClip,
  getJobStatus,
  getProjectState,
  invokeTool,
  renderSelection,
  setTempo,
  undoLast,
  type AnyToolDefinition,
  type ToolContext,
  type ToolSession,
} from "@reaper-copilot/tools";

/** Fixed clip: four bars, eighth notes cycling A1, C2, E2 (the range a bass preset is meant for). */
export const MEASURE_TEMPO = 120;
export const MEASURE_BARS = 4;
export const MEASURE_PITCHES = [33, 36, 40] as const;

export interface Variant {
  readonly label: string;
  readonly knobs: Readonly<Record<string, number>>;
}

export interface VariantResult {
  readonly variant: Variant;
  /** Path relative to the workspace. */
  readonly renderPath: string;
  readonly features: AudioFeatures;
}

/** Parses `knob=value` arguments; every one must name a number. */
export function parseKnobArgs(args: readonly string[]): { name: string; value: number }[] {
  return args.map((arg) => {
    const match = /^([a-z][a-z0-9_]*)=(.+)$/.exec(arg);
    const value = match?.[2] === undefined ? Number.NaN : Number(match[2]);
    if (!match?.[1] || !Number.isFinite(value)) throw new Error(`expected knob=number, got "${arg}"`);
    return { name: match[1], value };
  });
}

/**
 * Default variant first, then one per `knob=value` given; with none given, each knob at its minimum and
 * at its maximum (the rest at their defaults).
 */
export function buildVariants(preset: Preset, overrides: readonly { name: string; value: number }[]): Variant[] {
  const variants: Variant[] = [{ label: "default", knobs: {} }];
  const requested =
    overrides.length > 0
      ? overrides
      : Object.entries(preset.knobs).flatMap(([name, knob]) => [
          { name, value: knob.min },
          { name, value: knob.max },
        ]);
  for (const { name, value } of requested) {
    const knob = Object.hasOwn(preset.knobs, name) ? preset.knobs[name] : undefined;
    if (!knob) throw new Error(`the preset has no knob "${name}" (knobs: ${Object.keys(preset.knobs).join(", ")})`);
    if (value < knob.min || value > knob.max) {
      throw new Error(`knob "${name}" must lie within [${knob.min}, ${knob.max}]`);
    }
    variants.push({ label: `${name}=${value}`, knobs: { [name]: value } });
  }
  return variants;
}

const METRICS: readonly { name: string; read: (f: AudioFeatures) => number }[] = [
  { name: "integratedLufs", read: (f) => f.loudness.integratedLufs },
  { name: "peakDb", read: (f) => f.loudness.peakDb },
  { name: "bands.sub", read: (f) => f.bands.sub },
  { name: "bands.bass", read: (f) => f.bands.bass },
  { name: "bands.lowMid", read: (f) => f.bands.lowMid },
  { name: "bands.mid", read: (f) => f.bands.mid },
  { name: "bands.highMid", read: (f) => f.bands.highMid },
  { name: "bands.high", read: (f) => f.bands.high },
  { name: "crestFactorDb", read: (f) => f.dynamics.crestFactorDb },
];

export interface MetricRow {
  readonly metric: string;
  readonly value: number;
  /** Difference with the default variant. */
  readonly delta: number;
}

/** Metrics of every variant with their delta against the first one (the default). */
export function buildTables(results: readonly VariantResult[]): { variant: Variant; renderPath: string; rows: MetricRow[] }[] {
  const base = results[0];
  if (!base) return [];
  return results.map((result) => ({
    variant: result.variant,
    renderPath: result.renderPath,
    rows: METRICS.map(({ name, read }) => ({
      metric: name,
      value: read(result.features),
      delta: read(result.features) - read(base.features),
    })),
  }));
}

const fixed = (n: number): string => (Math.abs(n) < 0.05 ? 0 : n).toFixed(1);
const signed = (n: number): string => (Math.abs(n) < 0.05 ? "0.0" : `${n > 0 ? "+" : ""}${n.toFixed(1)}`);

export function formatTables(presetId: string, results: readonly VariantResult[]): string {
  const blocks = buildTables(results).map(({ variant, renderPath, rows }) => {
    const lines = rows.map(
      (row) => `  ${row.metric.padEnd(16)}${fixed(row.value).padStart(8)}${variant.label === "default" ? "" : `${signed(row.delta).padStart(9)}`}`,
    );
    const header = variant.label === "default" ? "  metric              value" : "  metric              value    delta";
    return [`${presetId} ${variant.label}  (${renderPath})`, header, ...lines].join("\n");
  });
  return blocks.join("\n\n");
}

export interface MeasureOptions {
  readonly ctx: ToolContext;
  readonly session: ToolSession;
  readonly presetId: string;
  readonly overrides: readonly { name: string; value: number }[];
  readonly log: (message: string) => void;
  readonly pollMs?: number;
  readonly timeoutMs?: number;
}

/**
 * Renders the fixed clip once per variant through the same tool handlers the MCP server uses and analyzes
 * each render. Every variant runs on its own track and is undone before the next, so the render (the master
 * mix over the item) only hears that variant; on exit the project is left as it was.
 */
export async function measurePreset(options: MeasureOptions): Promise<VariantResult[]> {
  const { ctx, session, log } = options;
  const preset = (ctx.presets ?? []).find((p) => p.id === options.presetId);
  if (!preset) throw new Error(`no preset "${options.presetId}"`);
  const variants = buildVariants(preset, options.overrides);

  const call = async <T>(tool: AnyToolDefinition, input: unknown): Promise<T> => {
    const result = await invokeTool(tool, input, ctx, session);
    if (!result.ok) throw new Error(`${tool.name}: ${result.message}`);
    return result.output as T;
  };
  const snapshot = async (): Promise<string> => JSON.stringify(await call(getProjectState, {}));

  const initial = await snapshot();
  const initialState = JSON.parse(initial) as { tempo: number; tracks: { items: unknown[] }[] };
  if (initialState.tracks.some((track) => track.items.length > 0)) {
    log("warning: the project already has items; the render is the master mix, so they may sound in the measurement");
  }

  // Undoes exactly the steps taken (newest first) and then checks the project against `target`. A render adds an
  // undo step only sometimes (Reaper records it when something it tracks changed), so that one is optional; any
  // other label out of order, or a project that still differs, aborts without undoing anything else. `undoLast`
  // cannot look before undoing, so a mismatch has already undone at most one step that was not ours.
  const restore = async (target: string, taken: string[]): Promise<void> => {
    const pending = [...taken];
    while (pending.length > 0) {
      const { undone } = await call<{ undone: string }>(undoLast, {});
      if (pending.at(-1) === "Copilot: render" && undone !== "Copilot: render") pending.pop();
      const expected = pending.pop();
      if (undone !== expected) {
        throw new Error(`undo mismatch: undid "${undone}" but expected "${expected ?? "nothing"}"; the project may need a manual check`);
      }
    }
    if ((await snapshot()) !== target) {
      throw new Error("the project does not match its state before the measurement after undoing the copilot's own steps; check it manually");
    }
  };

  const results: VariantResult[] = [];
  let tempoChanged = false;
  let aborted = false;
  try {
    if (initialState.tempo !== MEASURE_TEMPO) {
      await call(setTempo, { bpm: MEASURE_TEMPO });
      tempoChanged = true;
    }
    const tempoState = await snapshot();
    const notes = Array.from({ length: MEASURE_BARS * 8 }, (_, i) => ({
      beat: i * 0.5,
      length: 0.5,
      pitch: MEASURE_PITCHES[i % MEASURE_PITCHES.length] as number,
    }));

    for (const variant of variants) {
      log(`measuring ${variant.label}`);
      const taken: string[] = [];
      let restoreError: unknown;
      try {
        const clip = await call<{ track: { id: string }; item: { id: string } }>(createMidiClip, {
          name: "measure",
          bars: MEASURE_BARS,
          notes,
        });
        taken.push("Copilot: create_midi_clip");
        await call(applyFxChain, { trackId: clip.track.id, preset: preset.id, knobs: variant.knobs });
        taken.push("Copilot: apply_fx_chain");
        const { jobId } = await call<{ jobId: string }>(renderSelection, { itemId: clip.item.id });
        taken.push("Copilot: render");
        const renderPath = await waitForRender(call, jobId, options.pollMs ?? 500, options.timeoutMs ?? 120_000);
        const features = await call<AudioFeatures>(analyzeAudio, { path: renderPath });
        results.push({ variant, renderPath, features });
      } finally {
        try {
          await restore(tempoState, taken);
        } catch (error) {
          aborted = true;
          restoreError = error;
          log(`restore aborted (${taken.length} copilot step(s) were pending for this variant): no further undo will be made, the tempo change is not reverted; check the project manually`);
        }
      }
      if (restoreError) throw restoreError;
    }
  } finally {
    if (tempoChanged && !aborted) await restore(initial, ["Copilot: set_tempo"]);
  }
  return results;
}

async function waitForRender(
  call: <T>(tool: AnyToolDefinition, input: unknown) => Promise<T>,
  jobId: string,
  pollMs: number,
  timeoutMs: number,
): Promise<string> {
  const deadline = Date.now() + timeoutMs;
  for (;;) {
    const job = await call<{ status: string; output: { path: string } | null; errorCode: string | null }>(getJobStatus, { jobId });
    if (job.status === "done" && job.output) return job.output.path;
    if (job.status === "failed") throw new Error(`the render failed: ${job.errorCode}`);
    if (Date.now() > deadline) throw new Error("the render did not finish in time");
    await new Promise((resolve) => setTimeout(resolve, pollMs));
  }
}

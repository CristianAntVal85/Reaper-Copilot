import {
  compareFeatures,
  CopilotError,
  CRITERION_ID_PATTERN,
  FEATURE_METRICS,
  MusicStyleSchema,
  type AudioFeatures,
  type FeatureMetric,
} from "@reaper-copilot/core";
import { analyzeWithCache, resolveAssetPath, type ToolContext } from "@reaper-copilot/tools";
import { z } from "zod";

const segment = { startSec: z.number().finite().min(0), endSec: z.number().finite().min(0) };
const bothOrNone = (s: { startSec?: number | undefined; endSec?: number | undefined }): boolean =>
  (s.startSec === undefined) === (s.endSec === undefined) && (s.startSec === undefined || s.startSec < (s.endSec ?? 0));
const segmentMessage = { message: "startSec and endSec go together and startSec must be smaller than endSec" };

const PairSchema = z.strictObject({
  id: z.string().regex(CRITERION_ID_PATTERN, "id must match ^[a-z0-9][a-z0-9-]{0,39}$"),
  style: MusicStyleSchema,
  reference: z.strictObject({ path: z.string().min(1), ...segment }).refine(bothOrNone, segmentMessage),
  render: z
    .strictObject({ path: z.string().min(1), startSec: segment.startSec.optional(), endSec: segment.endSec.optional() })
    .refine(bothOrNone, segmentMessage),
  rating: z.number().int().min(1).max(5),
  notes: z.string().max(300).optional(),
});

/** `evals/similarity/pairs.json`: reference segments against renders, each with the user's listening rating. */
export const PairsFileSchema = z
  .strictObject({ schemaVersion: z.literal(1), pairs: z.array(PairSchema) })
  .superRefine((file, ctx) => {
    const seen = new Set<string>();
    file.pairs.forEach((pair, index) => {
      if (seen.has(pair.id)) ctx.addIssue({ code: "custom", path: ["pairs", index, "id"], message: `duplicate id "${pair.id}"` });
      seen.add(pair.id);
    });
  });

export type PairsFile = z.infer<typeof PairsFileSchema>;
export type SimilarityPair = PairsFile["pairs"][number];

/** Parses the file content; the message lists the issues without echoing any value. */
export function parsePairsFile(raw: unknown): PairsFile {
  const parsed = PairsFileSchema.safeParse(raw);
  if (parsed.success) return parsed.data;
  const issues = parsed.error.issues.map((i) => `${i.path.join(".") || "(root)"}: ${i.message}`);
  throw new Error(`invalid pairs file: ${issues.join("; ")}`);
}

/** Average rank (1-based) of each value; ties share the mean of their positions. */
export function averageRanks(values: readonly number[]): number[] {
  const order = values.map((value, index) => ({ value, index })).sort((a, b) => a.value - b.value);
  const ranks = new Array<number>(values.length).fill(0);
  let i = 0;
  while (i < order.length) {
    let j = i;
    while (j + 1 < order.length && order[j + 1]?.value === order[i]?.value) j++;
    const rank = (i + j) / 2 + 1;
    for (let k = i; k <= j; k++) ranks[order[k]?.index ?? 0] = rank;
    i = j + 1;
  }
  return ranks;
}

/** Spearman correlation (Pearson over average ranks); null with fewer than 3 points or zero variance. */
export function spearman(x: readonly number[], y: readonly number[]): number | null {
  if (x.length !== y.length || x.length < 3) return null;
  const rx = averageRanks(x);
  const ry = averageRanks(y);
  const mean = (v: number[]): number => v.reduce((a, b) => a + b, 0) / v.length;
  const mx = mean(rx);
  const my = mean(ry);
  let sxy = 0;
  let sxx = 0;
  let syy = 0;
  for (let i = 0; i < rx.length; i++) {
    const dx = (rx[i] ?? 0) - mx;
    const dy = (ry[i] ?? 0) - my;
    sxy += dx * dy;
    sxx += dx * dx;
    syy += dy * dy;
  }
  if (sxx === 0 || syy === 0) return null;
  return sxy / Math.sqrt(sxx * syy);
}

export interface PairResult {
  readonly pair: SimilarityPair;
  /** render - reference, per metric. */
  readonly deltas: Readonly<Record<FeatureMetric, number>>;
}

async function side(
  ctx: ToolContext,
  s: { path: string; startSec?: number | undefined; endSec?: number | undefined },
): Promise<AudioFeatures> {
  const assetPath = await resolveAssetPath(ctx.workspaceRoot, s.path);
  const options = s.startSec === undefined || s.endSec === undefined ? {} : { startSec: s.startSec, endSec: s.endSec };
  return (await analyzeWithCache(ctx, assetPath, options)).features;
}

/** Validates every path first (nothing is analyzed if one is bad), then analyzes both sides of each pair. */
export async function evaluatePairs(ctx: ToolContext, file: PairsFile): Promise<PairResult[]> {
  for (const pair of file.pairs) {
    for (const which of ["reference", "render"] as const) {
      try {
        await resolveAssetPath(ctx.workspaceRoot, pair[which].path);
      } catch (error) {
        if (error instanceof CopilotError) throw new CopilotError(error.code, `pair "${pair.id}" ${which}: ${error.message.replace(`${error.code}: `, "")}`);
        throw error;
      }
    }
  }
  const results: PairResult[] = [];
  for (const pair of file.pairs) {
    const reference = await side(ctx, pair.reference);
    const render = await side(ctx, pair.render);
    const diff = compareFeatures(reference, render, { a: pair.reference.path, b: pair.render.path });
    const deltas = Object.fromEntries(FEATURE_METRICS.map((m) => [m, diff.metrics[m].delta])) as Record<FeatureMetric, number>;
    results.push({ pair, deltas });
  }
  return results;
}

const num = (n: number): string => (Math.abs(n) < 0.005 ? 0 : n).toFixed(2);

export function formatReport(results: readonly PairResult[]): string {
  if (results.length === 0) return "No pairs yet: add them to evals/similarity/pairs.json (see evals/similarity/README.md).";
  const lines: string[] = ["Delta per pair (render - reference)"];
  for (const { pair, deltas } of results) {
    lines.push("", `${pair.id}  style=${pair.style}  rating=${pair.rating}${pair.notes ? `  notes: ${pair.notes}` : ""}`);
    for (const metric of FEATURE_METRICS) lines.push(`  ${metric.padEnd(26)}${num(deltas[metric]).padStart(10)}`);
  }
  lines.push("", `Spearman between |delta| and rating (n=${results.length}; negative = the metric follows the ear)`);
  const ratings = results.map((r) => r.pair.rating);
  for (const metric of FEATURE_METRICS) {
    const rho = spearman(results.map((r) => Math.abs(r.deltas[metric])), ratings);
    lines.push(`  ${metric.padEnd(26)}${(rho === null ? "n/a" : rho.toFixed(2)).padStart(10)}`);
  }
  return lines.join("\n");
}

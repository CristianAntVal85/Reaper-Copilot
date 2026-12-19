import type { AnalyzerPort, Arrangement, DawPort, Mix, Pattern, Preset, StoragePort, StemsPort, Structure } from "@reaper-copilot/core";
import type { z } from "zod";

export const TOOL_MODES = ["mentor", "agent"] as const;
export type ToolMode = (typeof TOOL_MODES)[number];

export type ToolRisk = "read" | "write";

/** What a handler may use. Transport-agnostic: nothing here knows about MCP. */
export interface ToolContext {
  /** Directory every asset path must stay inside (constitution, rule 13). */
  readonly workspaceRoot: string;
  readonly analyzer: AnalyzerPort;
  readonly storage: StoragePort;
  /** Source separation and transcription (wired by the server). */
  readonly stems: StemsPort;
  /** Reaper, when the server has one configured (wired by the server). */
  readonly daw?: DawPort;
  /** Loaded FX presets (wired by the server). */
  readonly presets?: readonly Preset[];
  /** Loaded song structures (wired by the server). */
  readonly structures?: readonly Structure[];
  /** Loaded note patterns (wired by the server). */
  readonly patterns?: readonly Pattern[];
  /** Loaded mix recipes (wired by the server). */
  readonly mixes?: readonly Mix[];
  /** Loaded arrangements (wired by the server). */
  readonly arrangements?: readonly Arrangement[];
  /** Diagnostics for the operator (stderr in the server); never part of a tool response. */
  readonly log: (message: string) => void;
  /** Per-call counters; `invokeTool` provides it so the trace can report `cacheHits`. */
  readonly trace?: CallTrace;
}

/** Counters a handler may bump while it runs; scoped to a single tool call. */
export interface CallTrace {
  cacheHit(): void;
  /** Attributes this call to a task just created and, only if the call succeeds, makes it the session's active task. */
  taskStarted(taskId: string): void;
  /** Attributes this call to a task without changing the session's active task. */
  forTask(taskId: string): void;
  /** Reserves a slot for a new task in the session; false when the session has reached its cap. */
  reserveTask(): boolean;
}

export interface ToolDefinition<
  TInput extends z.ZodType = z.ZodType,
  TOutput extends z.ZodType = z.ZodType,
> {
  readonly name: string;
  readonly description: string;
  readonly risk: ToolRisk;
  readonly inputSchema: TInput;
  readonly outputSchema: TOutput;
  readonly handler: (input: z.output<TInput>, ctx: ToolContext) => Promise<z.output<TOutput>>;
}

/** Identity helper that infers the handler types from the schemas. */
export function defineTool<TInput extends z.ZodType, TOutput extends z.ZodType>(
  definition: ToolDefinition<TInput, TOutput>,
): ToolDefinition<TInput, TOutput> {
  return definition;
}

/** Erased form used by registries; the transport validates input/output with the schemas. */
export interface AnyToolDefinition {
  readonly name: string;
  readonly description: string;
  readonly risk: ToolRisk;
  readonly inputSchema: z.ZodType;
  readonly outputSchema: z.ZodType;
  readonly handler: (input: never, ctx: ToolContext) => Promise<unknown>;
}

import { readdir, readFile } from "node:fs/promises";
import path from "node:path";
import {
  type Arrangement,
  ArrangementSchema,
  type Pattern,
  PatternSchema,
  type Preset,
  VITAL_PLUGIN,
} from "@reaper-copilot/core";
import type { ZodType } from "zod";

/** Plugins that make sound from MIDI; the first preset of an arrangement must start with one. */
const INSTRUMENT_PLUGINS: readonly string[] = [VITAL_PLUGIN, "ReaSynth (Cockos)"];

async function loadDir<T extends { id: string }>(dir: string, schema: ZodType<T>, kind: string): Promise<T[]> {
  let names: string[];
  try {
    names = (await readdir(dir)).filter((n) => n.endsWith(".json")).sort();
  } catch (cause) {
    throw new Error(`the ${kind}s directory cannot be read: ${dir}`, { cause });
  }
  const items: T[] = [];
  const seen = new Set<string>();
  for (const name of names) {
    const fail = (cause: unknown): never => {
      throw new Error(`invalid ${kind} file ${name}`, { cause });
    };
    let json: unknown;
    try {
      json = JSON.parse(await readFile(path.join(dir, name), "utf8"));
    } catch (cause) {
      return fail(cause);
    }
    const parsed = schema.safeParse(json);
    if (!parsed.success) return fail(parsed.error);
    if (parsed.data.id !== name.slice(0, -".json".length)) {
      return fail(new Error(`id "${parsed.data.id}" does not match the file name`));
    }
    if (seen.has(parsed.data.id)) return fail(new Error(`duplicate id "${parsed.data.id}"`));
    seen.add(parsed.data.id);
    items.push(parsed.data);
  }
  return items;
}

/** Loads every `*.json` pattern in `dir`. Any invalid file (or an id that differs from its file name) fails the load. */
export function loadPatterns(dir: string): Promise<Pattern[]> {
  return loadDir(dir, PatternSchema, "pattern");
}

/**
 * Loads every `*.json` arrangement in `dir` and checks it against the loaded patterns and presets: a pattern or preset
 * that does not exist, a pattern of another part, or a first preset that is not an instrument fails the load.
 */
export async function loadArrangements(
  dir: string,
  patterns: readonly Pattern[],
  presets: readonly Preset[],
): Promise<Arrangement[]> {
  const arrangements = await loadDir(dir, ArrangementSchema, "arrangement");
  for (const arrangement of arrangements) {
    const fail = (message: string): never => {
      throw new Error(`invalid arrangement file ${arrangement.id}.json`, { cause: new Error(message) });
    };
    for (const [role, patternId] of Object.entries(arrangement.roles)) {
      if (patternId === null || patternId === undefined) continue;
      const pattern = patterns.find((p) => p.id === patternId);
      if (pattern === undefined) fail(`role "${role}" cites the unknown pattern "${patternId}"`);
      else if (pattern.part !== arrangement.part) fail(`role "${role}" cites a pattern of another part ("${patternId}")`);
    }
    arrangement.presets.forEach((presetId, index) => {
      const preset = presets.find((p) => p.id === presetId);
      if (preset === undefined) return fail(`unknown preset "${presetId}"`);
      const plugin = preset.fx[0]?.plugin;
      if (index === 0 && (plugin === undefined || !INSTRUMENT_PLUGINS.includes(plugin))) {
        fail(`the first preset "${presetId}" is not an instrument`);
      }
      return undefined;
    });
  }
  return arrangements;
}

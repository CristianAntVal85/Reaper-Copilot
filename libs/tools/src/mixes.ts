import { readdir, readFile } from "node:fs/promises";
import path from "node:path";
import { type Mix, MixSchema, type Preset } from "@reaper-copilot/core";

/** Loads every `*.json` mix in `dir`. Any invalid file, an id that differs from its file name or a master preset or knob that does not fit `presets` fails the load. */
export async function loadMixes(dir: string, presets: readonly Preset[]): Promise<Mix[]> {
  let names: string[];
  try {
    names = (await readdir(dir)).filter((n) => n.endsWith(".json")).sort();
  } catch (cause) {
    throw new Error(`the mixes directory cannot be read: ${dir}`, { cause });
  }
  const mixes: Mix[] = [];
  const seen = new Set<string>();
  for (const name of names) {
    const fail = (cause: unknown): never => {
      throw new Error(`invalid mix file ${name}`, { cause });
    };
    let json: unknown;
    try {
      json = JSON.parse(await readFile(path.join(dir, name), "utf8"));
    } catch (cause) {
      return fail(cause);
    }
    const parsed = MixSchema.safeParse(json);
    if (!parsed.success) return fail(parsed.error);
    if (parsed.data.id !== name.slice(0, -".json".length)) {
      return fail(new Error(`id "${parsed.data.id}" does not match the file name`));
    }
    const master = parsed.data.master;
    if (master) {
      const preset = presets.find((p) => p.id === master.preset);
      if (!preset) return fail(new Error(`unknown master preset "${master.preset}"`));
      for (const [knobName, value] of Object.entries(master.knobs ?? {})) {
        const knob = Object.hasOwn(preset.knobs, knobName) ? preset.knobs[knobName] : undefined;
        if (!knob) return fail(new Error(`the master preset has no knob "${knobName}"`));
        if (value < knob.min || value > knob.max) {
          return fail(new Error(`master knob "${knobName}" must lie within [${knob.min}, ${knob.max}]`));
        }
      }
    }
    if (seen.has(parsed.data.id)) return fail(new Error(`duplicate id "${parsed.data.id}"`));
    seen.add(parsed.data.id);
    mixes.push(parsed.data);
  }
  return mixes;
}

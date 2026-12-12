import { readdir, readFile } from "node:fs/promises";
import path from "node:path";
import { type Structure, StructureSchema } from "@reaper-copilot/core";

/** Loads every `*.json` structure in `dir`. Any invalid file (or an id that differs from its file name) fails the load. */
export async function loadStructures(dir: string): Promise<Structure[]> {
  let names: string[];
  try {
    names = (await readdir(dir)).filter((n) => n.endsWith(".json")).sort();
  } catch (cause) {
    throw new Error(`the structures directory cannot be read: ${dir}`, { cause });
  }
  const structures: Structure[] = [];
  const seen = new Set<string>();
  for (const name of names) {
    const fail = (cause: unknown): never => {
      throw new Error(`invalid structure file ${name}`, { cause });
    };
    let json: unknown;
    try {
      json = JSON.parse(await readFile(path.join(dir, name), "utf8"));
    } catch (cause) {
      return fail(cause);
    }
    const parsed = StructureSchema.safeParse(json);
    if (!parsed.success) return fail(parsed.error);
    if (parsed.data.id !== name.slice(0, -".json".length)) {
      return fail(new Error(`id "${parsed.data.id}" does not match the file name`));
    }
    if (seen.has(parsed.data.id)) return fail(new Error(`duplicate id "${parsed.data.id}"`));
    seen.add(parsed.data.id);
    structures.push(parsed.data);
  }
  return structures;
}

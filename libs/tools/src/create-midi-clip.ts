import { CopilotError, MidiClipSpecSchema, TrackRefSchema } from "@reaper-copilot/core";
import { z } from "zod";
import { ItemInfoSchema, createItemInfoMapper } from "./item-info.ts";
import { defineTool } from "./tool-definition.ts";

export const createMidiClip = defineTool({
  name: "create_midi_clip",
  description:
    "Create a MIDI clip on a new track at the end of the project, at position 0, lasting bars x beatsPerBar quarter notes " +
    "(beatsPerBar defaults to 4). name is the track name (default MIDI). " +
    "Each note has beat (start in quarter notes from the item start, 0 is the first beat), length (quarter notes), " +
    "pitch (MIDI number, 60 is C4) and velocity (1-127, default 100); every note must end within the item. " +
    "The item follows the project tempo. A MIDI clip is silent until a synth preset is applied with apply_fx_chain " +
    "(see list_presets): apply the synth preset first, before any FX preset. " +
    "The synth's release is cut at the end of the item. Returns the new track {id, name} and its item " +
    "(kind \"midi\", source null); keep those ids for the other tools. " +
    "To change the notes, undo with undo_last and create the clip again.",
  risk: "write",
  inputSchema: MidiClipSpecSchema,
  outputSchema: z.strictObject({ track: TrackRefSchema, item: ItemInfoSchema }),
  handler: async (spec, ctx) => {
    if (!ctx.daw) throw new CopilotError("daw_unavailable", "no Reaper connection is configured");
    const { track, item } = await ctx.daw.createMidiClip(spec);
    const toInfo = await createItemInfoMapper(ctx.workspaceRoot);
    return { track, item: toInfo(item) };
  },
});

import { FakeAnalyzer, FakeDaw, FakeStorage, FakeStems } from "@reaper-copilot/testing";
import { describe, expect, it } from "vitest";
import { createMidiClip } from "./create-midi-clip.ts";
import { createToolRegistry } from "./registry.ts";
import type { ToolContext } from "./tool-definition.ts";
import { ALL_TOOLS } from "./tools.ts";

function context(daw?: FakeDaw): ToolContext {
  return {
    workspaceRoot: "/nonexistent-workspace",
    analyzer: new FakeAnalyzer(),
    storage: new FakeStorage(), stems: new FakeStems(),
    log: () => {},
    ...(daw ? { daw } : {}),
  };
}

describe("create_midi_clip", () => {
  it("creates a MIDI track and returns a midi item without source", async () => {
    const daw = new FakeDaw();
    const input = createMidiClip.inputSchema.parse({
      name: "Bass",
      bars: 4,
      notes: [{ beat: 0, length: 1, pitch: 45 }],
    });
    const out = createMidiClip.outputSchema.parse(await createMidiClip.handler(input, context(daw)));
    expect(out.item).toMatchObject({ kind: "midi", source: null, lengthSec: 8 });
    expect(out.track.name).toBe("Bass");
    expect(daw.calls.map((c) => c.method)).toEqual(["createMidiClip"]);
  });

  it("is a write tool, needs a DAW and can be undone", async () => {
    expect(createMidiClip.risk).toBe("write");
    const input = createMidiClip.inputSchema.parse({ bars: 1, notes: [{ beat: 0, length: 1, pitch: 60 }] });
    await expect(createMidiClip.handler(input, context())).rejects.toMatchObject({ code: "daw_unavailable" });
    const daw = new FakeDaw();
    const out = await createMidiClip.handler(input, context(daw));
    expect(out.track.name).toBe("MIDI");
    expect((await daw.undo()).undone).toBe("Copilot: create_midi_clip");
  });

  it("belongs to the registry: 24 tools in agent mode, 12 in mentor", () => {
    expect(createToolRegistry(ALL_TOOLS, "agent").list()).toHaveLength(24);
    expect(createToolRegistry(ALL_TOOLS, "mentor").list()).toHaveLength(12);
  });
});

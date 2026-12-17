import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { FakeAnalyzer, FakeStorage } from "@reaper-copilot/testing";
import { afterEach, describe, expect, it } from "vitest";
import { expandPattern } from "./expand-pattern.ts";
import { listPatterns } from "./list-patterns.ts";
import { loadArrangements, loadPatterns } from "./patterns.ts";
import { loadPresets } from "./presets.ts";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../../reaper");
const note = { beat: 0, length: 0.5, semitones: 0, velocity: 100 };
const pattern = { id: "demo", description: "d", part: "kick", bars: 1, octave: 1, notes: [note] };
const arrangement = { id: "demo", description: "d", part: "kick", trackName: "Kick", presets: ["vital_kick"], roles: { drop: "demo" } };

let dirs: string[] = [];
afterEach(async () => {
  await Promise.all(dirs.map((d) => rm(d, { recursive: true, force: true })));
  dirs = [];
});

async function dirWith(files: Record<string, unknown>): Promise<string> {
  const dir = await mkdtemp(path.join(tmpdir(), "rca-patterns-"));
  dirs.push(dir);
  for (const [name, body] of Object.entries(files)) {
    await writeFile(path.join(dir, name), typeof body === "string" ? body : JSON.stringify(body));
  }
  return dir;
}

describe("loadPatterns", () => {
  it("loads the kick and bass patterns", async () => {
    const patterns = await loadPatterns(path.join(ROOT, "patterns"));
    expect(patterns.map((p) => p.id)).toEqual(["bass-long", "bass-offbeat-root", "bass-offbeat", "bass-rolling", "hat-offbeat-fill", "hat-offbeat", "kick-4x4-break", "kick-4x4-fill", "kick-4x4-long", "kick-4x4", "kick-8ths", "lead-chromatic-breakdown", "lead-chromatic-drop", "lead-hardstyle-drop", "lead-hardstyle-melody", "lead-rawstyle-melody", "lead-rawstyle-screech", "pad-chords", "riser-16", "snare-roll"]);
    const byId = (id: string) => patterns.find((p) => p.id === id);
    expect(byId("kick-4x4")?.notes).toHaveLength(4);
    expect(byId("kick-8ths")?.notes).toHaveLength(8);
    expect(byId("kick-4x4-fill")?.notes).toHaveLength(9);
    expect(byId("kick-4x4-long")).toMatchObject({ bars: 1, octave: 1 });
    expect(byId("kick-4x4-long")?.notes.map((x) => [x.beat, x.length, x.semitones, x.velocity])).toEqual([0, 1, 2, 3].map((b) => [b, 0.95, 0, 127]));
    expect(byId("kick-4x4-break")).toMatchObject({ bars: 4, octave: 1 });
    expect(byId("kick-4x4-break")?.notes.map((x) => x.beat)).toEqual([0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11]);
    expect(byId("kick-4x4-break")?.notes.every((x) => x.length === 0.95 && x.semitones === 0 && x.velocity === 127)).toBe(true);
    expect(byId("bass-long")?.notes).toHaveLength(4);
    expect(byId("bass-offbeat")?.notes).toHaveLength(16);
    expect(byId("bass-rolling")?.notes).toHaveLength(48);
    expect(byId("bass-offbeat-root")).toMatchObject({ part: "bass", bars: 1, octave: 1 });
    expect(byId("bass-offbeat-root")?.notes.map((n) => [n.beat, n.length, n.semitones, n.velocity])).toEqual([0.5, 1.5, 2.5, 3.5].map((b) => [b, 0.5, 0, 110]));
    expect(byId("hat-offbeat")?.notes).toHaveLength(4);
    expect(byId("hat-offbeat-fill")).toMatchObject({ part: "hat", bars: 2, octave: 4 });
    expect(byId("hat-offbeat-fill")?.notes).toHaveLength(9);
    expect(byId("snare-roll")?.notes).toHaveLength(60);
    expect(byId("riser-16")?.notes).toHaveLength(1);
    expect(byId("riser-16")).toMatchObject({ part: "fx", bars: 16, octave: 3 });
    expect(byId("riser-16")?.notes[0]).toMatchObject({ beat: 0, length: 64, semitones: 0 });
  });

  it("loads the lead patterns: the drop riff in G# starts on G#4 = 68 and the breakdown has 22 notes", async () => {
    const patterns = await loadPatterns(path.join(ROOT, "patterns"));
    const drop = patterns.find((p) => p.id === "lead-chromatic-drop");
    const breakdown = patterns.find((p) => p.id === "lead-chromatic-breakdown");
    expect(drop).toMatchObject({ part: "lead", bars: 8, octave: 4 });
    expect(drop?.notes).toHaveLength(49);
    expect(breakdown).toMatchObject({ part: "lead", bars: 8, octave: 4 });
    expect(breakdown?.notes).toHaveLength(22);
    if (!drop) throw new Error("missing lead-chromatic-drop");
    expect(expandPattern(drop, 8, "G#")[0]?.pitch).toBe(68);
  });

  it("loads the style leads: hardstyle melody and drop share the notes, rawstyle melody repeats bars 1-3 in bars 5-7, all inside their bars", async () => {
    const patterns = await loadPatterns(path.join(ROOT, "patterns"));
    const get = (id: string) => {
      const p = patterns.find((x) => x.id === id);
      if (!p) throw new Error(`missing ${id}`);
      return p;
    };
    const melody = get("lead-hardstyle-melody");
    const drop = get("lead-hardstyle-drop");
    expect(melody).toMatchObject({ part: "lead", bars: 8, octave: 4 });
    expect(drop).toMatchObject({ part: "lead", bars: 8, octave: 5 });
    expect(drop.notes.map((n) => [n.beat, n.length, n.semitones])).toEqual(melody.notes.map((n) => [n.beat, n.length, n.semitones]));
    expect(new Set(melody.notes.map((n) => n.velocity))).toEqual(new Set([100]));
    expect(new Set(drop.notes.map((n) => n.velocity))).toEqual(new Set([110]));
    const screech = get("lead-rawstyle-screech");
    expect(screech).toMatchObject({ part: "lead", bars: 4, octave: 5 });
    expect(new Set(screech.notes.map((n) => n.velocity))).toEqual(new Set([120]));
    const raw = get("lead-rawstyle-melody");
    expect(raw).toMatchObject({ part: "lead", bars: 8, octave: 3 });
    const triple = (n: { beat: number; length: number; semitones: number }) => [n.beat, n.length, n.semitones];
    expect(raw.notes.filter((n) => n.beat >= 16 && n.beat < 28).map(triple)).toEqual(raw.notes.filter((n) => n.beat < 12).map((n) => triple({ ...n, beat: n.beat + 16 })));
    expect(raw.notes.at(-1)).toMatchObject({ beat: 28, length: 4, semitones: 0 });
    for (const p of [melody, drop, screech, raw]) {
      for (const n of p.notes) expect(n.beat + n.length).toBeLessThanOrEqual(p.bars * 4);
    }
  });

  it("loads pad-chords: 12 notes, 3 per bar on the same beat, first chord in G# is 56, 59, 63", async () => {
    const patterns = await loadPatterns(path.join(ROOT, "patterns"));
    const pad = patterns.find((p) => p.id === "pad-chords");
    expect(pad).toMatchObject({ part: "pad", bars: 4, octave: 3 });
    expect(pad?.notes).toHaveLength(12);
    for (let bar = 0; bar < 4; bar++) {
      expect(pad?.notes.slice(bar * 3, bar * 3 + 3).map((n) => n.beat)).toEqual([bar * 4, bar * 4, bar * 4]);
    }
    if (!pad) throw new Error("missing pad-chords");
    expect(expandPattern(pad, 16, "G#").slice(0, 3).map((n) => n.pitch)).toEqual([56, 59, 63]);
  });

  it("snare-roll ends within its 16 beats and hat-offbeat has no note on a whole beat", async () => {
    const patterns = await loadPatterns(path.join(ROOT, "patterns"));
    const roll = patterns.find((p) => p.id === "snare-roll");
    expect(roll?.notes.every((n) => n.beat + n.length <= 16)).toBe(true);
    for (const id of ["hat-offbeat", "hat-offbeat-fill"]) {
      const hat = patterns.find((p) => p.id === id);
      expect(hat?.notes.every((n) => n.beat % 1 !== 0)).toBe(true);
    }
    const fill = patterns.find((p) => p.id === "hat-offbeat-fill");
    expect(fill?.notes.at(-1)).toMatchObject({ beat: 7.75, length: 0.25 });
  });

  it("bass-offbeat has no note on a whole beat", async () => {
    const patterns = await loadPatterns(path.join(ROOT, "patterns"));
    const notes = patterns.find((p) => p.id === "bass-offbeat")?.notes ?? [];
    expect(notes.every((n) => n.beat % 1 !== 0)).toBe(true);
  });

  it("bass-rolling in F over 16 bars gives 192 notes and the first is F2 = 41", async () => {
    const patterns = await loadPatterns(path.join(ROOT, "patterns"));
    const body = patterns.find((p) => p.id === "bass-rolling");
    if (!body) throw new Error("missing bass-rolling");
    const notes = expandPattern(body, 16, "F");
    expect(notes).toHaveLength(192);
    expect(notes[0]?.pitch).toBe(41);
  });

  it("fails on an invalid file, malformed JSON, an id that differs from the file name or a missing directory", async () => {
    await expect(loadPatterns(await dirWith({ "demo.json": { ...pattern, notes: [] } }))).rejects.toThrow(/demo\.json/);
    await expect(loadPatterns(await dirWith({ "demo.json": "{nope" }))).rejects.toThrow(/demo\.json/);
    await expect(loadPatterns(await dirWith({ "other.json": pattern }))).rejects.toMatchObject({
      cause: { message: expect.stringMatching(/does not match/) },
    });
    await expect(loadPatterns("/nonexistent/patterns")).rejects.toThrow(/cannot be read/);
  });
});

describe("loadArrangements", () => {
  it("loads hardcore-kick against the real patterns and presets", async () => {
    const patterns = await loadPatterns(path.join(ROOT, "patterns"));
    const presets = await loadPresets(path.join(ROOT, "presets"));
    const arrangements = await loadArrangements(path.join(ROOT, "arrangements"), patterns, presets);
    expect(arrangements.map((a) => a.id)).toEqual(["hardcore-bass", "hardcore-hat", "hardcore-kick-click", "hardcore-kick-punch", "hardcore-kick-tail", "hardcore-kick", "hardcore-lead", "hardcore-pad", "hardcore-riser", "hardcore-snare", "hardstyle-kick", "hardstyle-lead", "newstyle-bass", "newstyle-kick", "rawstyle-kick", "rawstyle-lead", "uptempo-kick-click", "uptempo-kick-punch", "uptempo-kick-sub", "uptempo-kick-tail", "uptempo-kick", "uptempo-lead"]);
    const kick = arrangements.find((a) => a.id === "hardcore-kick");
    expect(kick).toMatchObject({ trackName: "Kick", presets: ["vital_kick"] });
    expect(kick?.roles.build).toBe("kick-8ths");
    expect(kick?.roles.intro).toBeNull();
    const bass = arrangements.find((a) => a.id === "hardcore-bass");
    expect(bass).toMatchObject({ part: "bass", trackName: "Bass", presets: ["vital_hardcore_bass"] });
    expect(bass?.roles).toMatchObject({ groove: "bass-offbeat", build: "bass-long", drop: "bass-rolling", outro: "bass-offbeat", intro: null });
  });

  it("loads hardcore-lead: drops and breakdowns, silent elsewhere", async () => {
    const patterns = await loadPatterns(path.join(ROOT, "patterns"));
    const presets = await loadPresets(path.join(ROOT, "presets"));
    const lead = (await loadArrangements(path.join(ROOT, "arrangements"), patterns, presets)).find((a) => a.id === "hardcore-lead");
    expect(lead).toMatchObject({ part: "lead", trackName: "Lead", presets: ["vital_hard_lead"] });
    expect(lead?.roles).toMatchObject({ drop: "lead-chromatic-drop", breakdown: "lead-chromatic-breakdown", groove: null, build: null, intro: null, outro: null });
  });

  it("loads hardcore-pad: intros, breakdowns and outro, silent elsewhere", async () => {
    const patterns = await loadPatterns(path.join(ROOT, "patterns"));
    const presets = await loadPresets(path.join(ROOT, "presets"));
    const pad = (await loadArrangements(path.join(ROOT, "arrangements"), patterns, presets)).find((a) => a.id === "hardcore-pad");
    expect(pad).toMatchObject({ part: "pad", trackName: "Pad", presets: ["vital_pad"] });
    expect(pad?.roles).toMatchObject({ intro: "pad-chords", breakdown: "pad-chords", outro: "pad-chords", drop: null, groove: null, build: null });
  });

  it("fails when it cites an unknown pattern or preset, or its first preset is not an instrument", async () => {
    const patterns = await loadPatterns(path.join(ROOT, "patterns"));
    const presets = await loadPresets(path.join(ROOT, "presets"));
    const check = async (body: unknown, message: RegExp) =>
      expect(loadArrangements(await dirWith({ "demo.json": body }), [{ ...pattern, id: "demo" } as never, ...patterns], presets)).rejects.toMatchObject({
        message: "invalid arrangement file demo.json",
        cause: { message: expect.stringMatching(message) },
      });
    await check({ ...arrangement, roles: { drop: "nope" } }, /unknown pattern "nope"/);
    await check({ ...arrangement, presets: ["nope"] }, /unknown preset "nope"/);
    await check({ ...arrangement, presets: ["eq_lowcut"] }, /not an instrument/);
    await expect(loadArrangements(await dirWith({ "demo.json": arrangement }), [pattern as never], presets)).resolves.toHaveLength(1);
  });

  it("accepts a bass pattern and arrangement, and rejects a bass arrangement citing a kick pattern", async () => {
    const presets = await loadPresets(path.join(ROOT, "presets"));
    const bassPattern = { ...pattern, id: "bass-demo", part: "bass" };
    const bassArrangement = { ...arrangement, id: "bass-demo", part: "bass", trackName: "Bass", presets: ["vital_bass"], roles: { drop: "bass-demo" } };
    const dir = await dirWith({ "bass-demo.json": bassPattern });
    await expect(loadPatterns(dir)).resolves.toHaveLength(1);
    await expect(loadArrangements(await dirWith({ "bass-demo.json": bassArrangement }), [bassPattern as never], presets)).resolves.toHaveLength(1);
    await expect(
      loadArrangements(await dirWith({ "bass-demo.json": { ...bassArrangement, roles: { drop: "demo" } } }), [pattern as never], presets),
    ).rejects.toMatchObject({ message: "invalid arrangement file bass-demo.json" });
  });

  it("accepts a lead pattern and arrangement, and rejects a lead arrangement citing a bass pattern", async () => {
    const presets = await loadPresets(path.join(ROOT, "presets"));
    const leadPattern = { ...pattern, id: "lead-demo", part: "lead" };
    const bassPattern = { ...pattern, id: "bass-demo", part: "bass" };
    const leadArrangement = { ...arrangement, id: "lead-demo", part: "lead", trackName: "Lead", presets: ["vital_hard_lead"], roles: { drop: "lead-demo" } };
    await expect(loadPatterns(await dirWith({ "lead-demo.json": leadPattern }))).resolves.toHaveLength(1);
    await expect(loadArrangements(await dirWith({ "lead-demo.json": leadArrangement }), [leadPattern as never, bassPattern as never], presets)).resolves.toHaveLength(1);
    await expect(
      loadArrangements(await dirWith({ "lead-demo.json": { ...leadArrangement, roles: { drop: "bass-demo" } } }), [leadPattern as never, bassPattern as never], presets),
    ).rejects.toMatchObject({ message: "invalid arrangement file lead-demo.json" });
  });

  it("accepts a pad pattern and arrangement, and rejects a pad arrangement citing a lead pattern", async () => {
    const presets = await loadPresets(path.join(ROOT, "presets"));
    const padPattern = { ...pattern, id: "pad-demo", part: "pad" };
    const leadPattern = { ...pattern, id: "lead-demo", part: "lead" };
    const padArrangement = { ...arrangement, id: "pad-demo", part: "pad", trackName: "Pad", presets: ["vital_pad"], roles: { intro: "pad-demo" } };
    await expect(loadPatterns(await dirWith({ "pad-demo.json": padPattern }))).resolves.toHaveLength(1);
    await expect(loadArrangements(await dirWith({ "pad-demo.json": padArrangement }), [padPattern as never, leadPattern as never], presets)).resolves.toHaveLength(1);
    await expect(
      loadArrangements(await dirWith({ "pad-demo.json": { ...padArrangement, roles: { intro: "lead-demo" } } }), [padPattern as never, leadPattern as never], presets),
    ).rejects.toMatchObject({ message: "invalid arrangement file pad-demo.json" });
  });

  it("accepts hat and snare, and rejects a hat arrangement citing a snare pattern", async () => {
    const presets = await loadPresets(path.join(ROOT, "presets"));
    const hatPattern = { ...pattern, id: "hat-demo", part: "hat" };
    const snarePattern = { ...pattern, id: "snare-demo", part: "snare" };
    const hatArrangement = { ...arrangement, id: "hat-demo", part: "hat", trackName: "Hat", presets: ["vital_bass"], roles: { drop: "hat-demo" } };
    await expect(loadPatterns(await dirWith({ "hat-demo.json": hatPattern, "snare-demo.json": snarePattern }))).resolves.toHaveLength(2);
    await expect(loadArrangements(await dirWith({ "hat-demo.json": hatArrangement }), [hatPattern as never, snarePattern as never], presets)).resolves.toHaveLength(1);
    await expect(
      loadArrangements(await dirWith({ "hat-demo.json": { ...hatArrangement, roles: { drop: "snare-demo" } } }), [hatPattern as never, snarePattern as never], presets),
    ).rejects.toMatchObject({ message: "invalid arrangement file hat-demo.json" });
  });
});

describe("list_patterns", () => {
  it("summarizes the loaded patterns and arrangements", async () => {
    const patterns = await loadPatterns(path.join(ROOT, "patterns"));
    const presets = await loadPresets(path.join(ROOT, "presets"));
    const arrangements = await loadArrangements(path.join(ROOT, "arrangements"), patterns, presets);
    const ctx = { workspaceRoot: "/ws", analyzer: new FakeAnalyzer(), storage: new FakeStorage(), log: () => {}, patterns, arrangements };
    const out = listPatterns.outputSchema.parse(await listPatterns.handler({}, ctx));
    expect(out.patterns).toEqual([
      expect.objectContaining({ id: "bass-long", part: "bass", bars: 4, octave: 2, notes: 4 }),
      expect.objectContaining({ id: "bass-offbeat-root", part: "bass", bars: 1, octave: 1, notes: 4 }),
      expect.objectContaining({ id: "bass-offbeat", notes: 16 }),
      expect.objectContaining({ id: "bass-rolling", notes: 48 }),
      expect.objectContaining({ id: "hat-offbeat-fill", part: "hat", bars: 2, octave: 4, notes: 9 }),
      expect.objectContaining({ id: "hat-offbeat", part: "hat", bars: 1, octave: 4, notes: 4 }),
      expect.objectContaining({ id: "kick-4x4-break", part: "kick", bars: 4, octave: 1, notes: 12 }),
      expect.objectContaining({ id: "kick-4x4-fill", part: "kick", bars: 2, octave: 1, notes: 9 }),
      expect.objectContaining({ id: "kick-4x4-long", part: "kick", bars: 1, octave: 1, notes: 4 }),
      expect.objectContaining({ id: "kick-4x4", part: "kick", bars: 1, octave: 1, notes: 4 }),
      expect.objectContaining({ id: "kick-8ths", notes: 8 }),
      expect.objectContaining({ id: "lead-chromatic-breakdown", part: "lead", bars: 8, octave: 4, notes: 22 }),
      expect.objectContaining({ id: "lead-chromatic-drop", part: "lead", bars: 8, octave: 4, notes: 49 }),
      expect.objectContaining({ id: "lead-hardstyle-drop", part: "lead", bars: 8, octave: 5, notes: 31 }),
      expect.objectContaining({ id: "lead-hardstyle-melody", part: "lead", bars: 8, octave: 4, notes: 31 }),
      expect.objectContaining({ id: "lead-rawstyle-melody", part: "lead", bars: 8, octave: 3, notes: 24 }),
      expect.objectContaining({ id: "lead-rawstyle-screech", part: "lead", bars: 4, octave: 5, notes: 14 }),
      expect.objectContaining({ id: "pad-chords", part: "pad", bars: 4, octave: 3, notes: 12 }),
      expect.objectContaining({ id: "riser-16", part: "fx", bars: 16, octave: 3, notes: 1 }),
      expect.objectContaining({ id: "snare-roll", part: "snare", bars: 4, octave: 3, notes: 60 }),
    ]);
    expect(out.arrangements).toEqual([
      expect.objectContaining({ id: "hardcore-bass", presets: ["vital_hardcore_bass"] }),
      expect.objectContaining({ id: "hardcore-hat", trackName: "Hat", presets: ["vital_hat_open"] }),
      expect.objectContaining({ id: "hardcore-kick-click", trackName: "Kick Click", presets: ["vital_kick_click", "eq_lowcut"] }),
      expect.objectContaining({ id: "hardcore-kick-punch", trackName: "Kick Punch", presets: ["vital_kick_punch", "eq_lowcut"] }),
      expect.objectContaining({ id: "hardcore-kick-tail", trackName: "Kick Tail", presets: ["vital_kick_tail", "eq_sub_boost", "distortion_hard"] }),
      expect.objectContaining({ id: "hardcore-kick", presets: ["vital_kick"] }),
      expect.objectContaining({ id: "hardcore-lead", trackName: "Lead", presets: ["vital_hard_lead"] }),
      expect.objectContaining({ id: "hardcore-pad", trackName: "Pad", presets: ["vital_pad"] }),
      expect.objectContaining({ id: "hardcore-riser", trackName: "Riser", presets: ["vital_riser"] }),
      expect.objectContaining({ id: "hardcore-snare", trackName: "Snare", presets: ["vital_snare"] }),
      expect.objectContaining({ id: "hardstyle-kick", styles: ["hardstyle"], trackName: "Kick", presets: ["vital_kick_hardstyle"], roles: expect.objectContaining({ drop: "kick-4x4", groove: null }) }),
      expect.objectContaining({ id: "hardstyle-lead", styles: ["hardstyle"], trackName: "Lead", presets: ["vital_lead_hardstyle"], roles: expect.objectContaining({ drop: "lead-hardstyle-drop", breakdown: "lead-hardstyle-melody", groove: null }) }),
      expect.objectContaining({ id: "newstyle-bass", styles: ["newstyle"], part: "bass", trackName: "Bass", presets: ["vital_bass_newstyle"], roles: expect.objectContaining({ drop: "bass-offbeat-root", groove: null }) }),
      expect.objectContaining({ id: "newstyle-kick", styles: ["newstyle"], trackName: "Kick", presets: ["vital_kick_newstyle"], roles: expect.objectContaining({ drop: "kick-4x4", groove: null }) }),
      expect.objectContaining({ id: "rawstyle-kick", styles: ["rawstyle"], trackName: "Kick", presets: ["vital_kick_rawstyle"], roles: expect.objectContaining({ drop: "kick-4x4", groove: "kick-4x4" }) }),
      expect.objectContaining({ id: "rawstyle-lead", styles: ["rawstyle"], trackName: "Lead", presets: ["vital_screech_rawstyle"], roles: expect.objectContaining({ drop: "lead-rawstyle-screech", breakdown: "lead-rawstyle-melody", groove: null }) }),
      expect.objectContaining({ id: "uptempo-kick-click", styles: ["uptempo"], trackName: "Kick Click", presets: ["vital_kick_click", "eq_lowcut"], roles: expect.objectContaining({ drop: "kick-4x4-break", groove: "kick-4x4-long", outro: "kick-4x4-long", build: null }) }),
      expect.objectContaining({ id: "uptempo-kick-punch", styles: ["uptempo"], trackName: "Kick Punch", presets: ["vital_kick_punch_uptempo", "eq_lowcut"], roles: expect.objectContaining({ drop: "kick-4x4-break", groove: "kick-4x4-long" }) }),
      expect.objectContaining({ id: "uptempo-kick-sub", styles: ["uptempo"], trackName: "Kick Sub", presets: ["vital_kick_sub_uptempo"], roles: expect.objectContaining({ drop: "kick-4x4-break", groove: "kick-4x4-long" }) }),
      expect.objectContaining({ id: "uptempo-kick-tail", styles: ["uptempo"], trackName: "Kick Tail", presets: ["vital_kick_tail_uptempo"], roles: expect.objectContaining({ drop: "kick-4x4-break", groove: "kick-4x4-long" }) }),
      expect.objectContaining({ id: "uptempo-kick", styles: ["uptempo"], trackName: "Kick", presets: ["vital_kick_uptempo"], roles: expect.objectContaining({ drop: "kick-4x4", groove: "kick-4x4" }) }),
      expect.objectContaining({ id: "uptempo-lead", styles: ["uptempo"], trackName: "Lead", presets: ["vital_hard_lead"], roles: expect.objectContaining({ drop: "lead-chromatic-drop", breakdown: "lead-chromatic-breakdown", groove: null }) }),
    ]);
  });

  it("filters by part and style", async () => {
    const patterns = await loadPatterns(path.join(ROOT, "patterns"));
    const presets = await loadPresets(path.join(ROOT, "presets"));
    const arrangements = await loadArrangements(path.join(ROOT, "arrangements"), patterns, presets);
    const ctx = { workspaceRoot: "/ws", analyzer: new FakeAnalyzer(), storage: new FakeStorage(), log: () => {}, patterns, arrangements };
    const run = async (input: object) => listPatterns.outputSchema.parse(await listPatterns.handler(input, ctx));
    const all = await run({});
    expect(all.patterns).toHaveLength(patterns.length);
    expect(all.arrangements.map((a) => a.id)).toContain("newstyle-kick");
    const hardcore = await run({ style: "hardcore" });
    expect(hardcore.arrangements).toHaveLength(arrangements.length - 12);
    expect(hardcore.arrangements.map((a) => a.id)).not.toContain("newstyle-kick");
    expect(hardcore.patterns).toHaveLength(patterns.length);
    const newstyle = await run({ style: "newstyle" });
    expect(newstyle.arrangements.map((a) => a.id)).toEqual(["newstyle-bass", "newstyle-kick"]);
    expect(newstyle.patterns).toHaveLength(patterns.length);
    const kicks = await run({ part: "kick" });
    expect(kicks.patterns.map((p) => p.id)).toEqual(["kick-4x4-break", "kick-4x4-fill", "kick-4x4-long", "kick-4x4", "kick-8ths"]);
    expect(kicks.arrangements.every((a) => a.part === "kick")).toBe(true);
    expect(kicks.arrangements.length).toBeGreaterThan(0);
    expect((await run({ part: "kick", style: "newstyle" })).arrangements.map((a) => a.id)).toEqual(["newstyle-kick"]);
    const newstyleBass = await run({ part: "bass", style: "newstyle" });
    expect(newstyleBass.arrangements.map((a) => a.id)).toEqual(["newstyle-bass"]);
    expect(newstyleBass.patterns.map((p) => p.id)).toContain("bass-offbeat-root");
    expect(newstyleBass.arrangements.map((a) => a.id)).not.toContain("hardcore-bass");
    expect((await run({ part: "kick", style: "uptempo" })).arrangements.map((a) => a.id)).toEqual(["uptempo-kick-click", "uptempo-kick-punch", "uptempo-kick-sub", "uptempo-kick-tail", "uptempo-kick"]);
    for (const style of ["hardstyle", "rawstyle", "uptempo"]) {
      const leads = (await run({ part: "lead", style })).arrangements.map((a) => a.id);
      expect(leads).toEqual([`${style}-lead`]);
    }
    expect((await run({ part: "lead", style: "newstyle" })).arrangements).toEqual([]);
    expect((await run({ part: "lead", style: "hardcore" })).arrangements.map((a) => a.id)).toEqual(["hardcore-lead"]);
  });

  it("is empty without patterns", async () => {
    const ctx = { workspaceRoot: "/ws", analyzer: new FakeAnalyzer(), storage: new FakeStorage(), log: () => {} };
    expect(await listPatterns.handler({}, ctx)).toEqual({ patterns: [], arrangements: [] });
  });
});

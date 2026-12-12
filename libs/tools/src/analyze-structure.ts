import { CopilotError, SECTION_ROLES, StructureSchema, STRUCTURE_MAX_BARS, type SectionRole } from "@reaper-copilot/core";
import { z } from "zod";
import { resolveAssetPath } from "./resolve-asset-path.ts";
import { defineTool } from "./tool-definition.ts";

const ROLE_LABELS: Record<SectionRole, string> = {
  intro: "Intro",
  groove: "Groove",
  build: "Build",
  pre_drop: "Pre-drop",
  drop: "Drop",
  breakdown: "Breakdown",
  bridge: "Bridge",
  outro: "Outro",
};

const MAX_SECTION_BARS = 64;
const MAX_SECTIONS = 32;

export const analyzeStructure = defineTool({
  name: "analyze_structure",
  description:
    "Propose a section structure for an audio file in the workspace (.wav, .flac, .mp3, .aiff, .ogg), on a 4/4 bar grid, from measured energy and bass. " +
    "Returns {bpm, firstDownbeatSec, durationSec, sections, proposal}: sections lists each detected section with role, startBar (1-based), bars, startSec, endSec and energies in dB relative to the song mean; " +
    "proposal has the shape of a structure file (id, description, beatsPerBar, suggestedBpm, sections with name, bars and role; names are the role plus a number when it repeats, such as Drop 1 and Drop 2). " +
    "It is a heuristic: review it by listening, because bar lines can sit a beat off and roles can be wrong in other subgenres. " +
    "It only proposes and never saves anything: to keep a proposal, a person adds it as a file in the structures folder. " +
    "targetBpm (60-320) only picks the tempo octave. It takes a few seconds.",
  risk: "read",
  inputSchema: z.strictObject({
    path: z.string().min(1),
    targetBpm: z.number().finite().min(60).max(320).optional(),
  }),
  outputSchema: z.strictObject({
    bpm: z.number(),
    firstDownbeatSec: z.number(),
    durationSec: z.number(),
    sections: z.array(
      z.strictObject({
        role: z.enum(SECTION_ROLES),
        startBar: z.number(),
        bars: z.number(),
        startSec: z.number(),
        endSec: z.number(),
        energyDb: z.number(),
        subDb: z.number(),
        midDb: z.number(),
      }),
    ),
    proposal: StructureSchema,
  }),
  handler: async ({ path, targetBpm }, ctx) => {
    // Validate before touching the analyzer (constitution, rule 13).
    const assetPath = await resolveAssetPath(ctx.workspaceRoot, path);
    const analysis = await ctx.analyzer.analyzeStructure(assetPath, targetBpm === undefined ? {} : { targetBpm });

    // Split sections longer than the contract allows (no role merges: the bars add up the same).
    const parts: { role: SectionRole; bars: number }[] = [];
    for (const section of analysis.sections) {
      let left = section.bars;
      while (left > 0) {
        const bars = Math.min(left, MAX_SECTION_BARS);
        parts.push({ role: section.role, bars });
        left -= bars;
      }
    }
    const totalBars = parts.reduce((sum, part) => sum + part.bars, 0);
    if (totalBars > STRUCTURE_MAX_BARS || parts.length > MAX_SECTIONS) {
      throw new CopilotError(
        "out_of_range",
        `the track spans ${totalBars} bars in ${parts.length} sections; a structure allows ${STRUCTURE_MAX_BARS} bars and ${MAX_SECTIONS} sections`,
      );
    }

    const counts = new Map<SectionRole, number>();
    for (const part of parts) counts.set(part.role, (counts.get(part.role) ?? 0) + 1);
    const seen = new Map<SectionRole, number>();
    const sections = parts.map((part) => {
      const index = (seen.get(part.role) ?? 0) + 1;
      seen.set(part.role, index);
      const name = (counts.get(part.role) ?? 0) > 1 ? `${ROLE_LABELS[part.role]} ${index}` : ROLE_LABELS[part.role];
      return { name, bars: part.bars, role: part.role };
    });

    const bpm = Math.round(analysis.bpm * 10) / 10;
    const proposal = StructureSchema.parse({
      id: `proposal-${analysis.file.sha256.slice(0, 8)}`,
      description: `Proposed from the analysis of an audio file (${totalBars} bars at about ${bpm} BPM). Review by listening.`,
      beatsPerBar: analysis.beatsPerBar,
      ...(bpm >= 40 && bpm <= 320 ? { suggestedBpm: bpm } : {}),
      sections,
    });

    return {
      bpm: analysis.bpm,
      firstDownbeatSec: analysis.firstDownbeatSec,
      durationSec: analysis.file.durationSec,
      sections: analysis.sections,
      proposal,
    };
  },
});

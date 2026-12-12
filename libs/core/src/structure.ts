import { z } from "zod";

export const SECTION_ROLES = ["intro", "groove", "build", "pre_drop", "drop", "breakdown", "bridge", "outro"] as const;
export type SectionRole = (typeof SECTION_ROLES)[number];

/** Total bars a structure may span. */
export const STRUCTURE_MAX_BARS = 256;

/** Section name: stored as data, bounded and free of control characters (constitution 14). */
export const SectionNameSchema = z
  .string()
  .min(1)
  .max(40)
  .regex(/^[^\p{Cc}]*$/u);

export const StructureSectionSchema = z.strictObject({
  name: SectionNameSchema,
  bars: z.number().int().min(1).max(64),
  role: z.enum(SECTION_ROLES),
});
export type StructureSection = z.infer<typeof StructureSectionSchema>;

export const StructureSchema = z
  .strictObject({
    id: z
      .string()
      .regex(/^[a-z][a-z0-9-]*$/)
      .max(40),
    description: z.string().min(1).max(500),
    beatsPerBar: z.number().int().min(1).max(12).default(4),
    /** Informative only: the tools use the project tempo. */
    suggestedBpm: z.number().min(40).max(320).optional(),
    sections: z.array(StructureSectionSchema).min(1).max(32),
  })
  .superRefine((structure, ctx) => {
    const total = structure.sections.reduce((sum, section) => sum + section.bars, 0);
    if (total > STRUCTURE_MAX_BARS) {
      ctx.addIssue({ code: "custom", message: `a structure has at most ${STRUCTURE_MAX_BARS} bars in total`, path: ["sections"] });
    }
  });
export type Structure = z.infer<typeof StructureSchema>;

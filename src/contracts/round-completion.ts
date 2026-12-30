import { z } from "zod";

export const roundCompletionSchema = z.object({
  roundId: z.uuid(),
  requiredCount: z.number().int().nonnegative(),
  completedCount: z.number().int().nonnegative(),
  missingCount: z.number().int().nonnegative(),
  missing: z.array(
    z.object({
      teamId: z.uuid(),
      teamName: z.string(),
      judgeId: z.string().nullable(),
      reason: z.enum([
        "UNASSIGNED",
        "MISSING_EVALUATION",
        "INCOMPLETE_EVALUATION",
      ]),
    }),
  ),
  nextOffset: z.number().int().nonnegative().nullable(),
});
export type RoundCompletion = z.infer<typeof roundCompletionSchema>;

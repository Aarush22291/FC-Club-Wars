import { z } from "zod";
import { authIdSchema, versionSchema } from "./validation";

export const passwordRecoveryRequestSchema = z.strictObject({
  email: z.email().trim().toLowerCase().max(254),
});

// The provider owns token generation, expiry and one-time use.
export const passwordResetTokenSchema = z.string().min(1).max(2048);
export const passwordRecoveryResetSchema = z.strictObject({
  token: passwordResetTokenSchema,
  newPassword: z.string().min(8).max(128),
});

export const passwordRecoveryAcceptedSchema = z.strictObject({
  accepted: z.literal(true),
});
export const passwordRecoveryCompletedSchema = z.strictObject({
  reset: z.literal(true),
});

export const representativeReassignmentSchema = z.strictObject({
  representativeId: authIdSchema,
  version: versionSchema,
});
export const representativeResponseSchema = z.strictObject({
  representativeId: authIdSchema,
  version: versionSchema,
});

export type PasswordRecoveryRequestInput = z.infer<
  typeof passwordRecoveryRequestSchema
>;
export type PasswordRecoveryResetInput = z.infer<
  typeof passwordRecoveryResetSchema
>;
export type RepresentativeReassignmentInput = z.infer<
  typeof representativeReassignmentSchema
>;
export type Representative = z.infer<typeof representativeResponseSchema>;

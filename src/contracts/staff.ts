import { z } from "zod";
import { staffPermissions } from "./models";
import { authIdSchema, versionSchema } from "./validation";

export const permissionsSchema = z
  .array(z.enum(staffPermissions))
  .max(staffPermissions.length)
  .refine(
    (permissions) => new Set(permissions).size === permissions.length,
    "Permissions must be distinct.",
  );
export const staffCreateSchema = z.strictObject({
  userId: authIdSchema,
  permissions: permissionsSchema,
});
export const staffUpdateSchema = z.strictObject({
  permissions: permissionsSchema,
  isActive: z.boolean(),
  version: versionSchema,
});
export const staffSchema = z.object({
  id: authIdSchema,
  name: z.string(),
  email: z.string(),
  permissions: permissionsSchema,
  isActive: z.boolean(),
  version: versionSchema,
});
export const staffListSchema = z.array(staffSchema);
export type Staff = z.infer<typeof staffSchema>;
export type StaffCreateInput = z.input<typeof staffCreateSchema>;
export type StaffUpdateInput = z.input<typeof staffUpdateSchema>;

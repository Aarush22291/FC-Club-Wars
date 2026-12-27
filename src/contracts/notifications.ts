import { z } from "zod";
import { roles } from "./models";

export const notificationKinds = [
  "APPROVAL",
  "PAYMENT_REJECTION",
  "ANNOUNCEMENT",
  "DEADLINE",
] as const;
export const notificationAudiences = ["ALL", ...roles] as const;
export type NotificationKind = (typeof notificationKinds)[number];
export type NotificationAudience = (typeof notificationAudiences)[number];

const timestamp = z.iso.datetime({ offset: true });
const noticeFields = {
  audience: z.enum(notificationAudiences),
  title: z.string().trim().min(1).max(120),
  message: z.string().trim().min(1).max(2000),
  publishAt: timestamp.optional(),
};

export const notificationCreateSchema = z
  .discriminatedUnion("kind", [
    z.strictObject({ ...noticeFields, kind: z.literal("ANNOUNCEMENT") }),
    z.strictObject({
      ...noticeFields,
      kind: z.literal("DEADLINE"),
      deadlineAt: timestamp,
    }),
  ])
  .superRefine((input, ctx) => {
    if (
      input.kind === "DEADLINE" &&
      input.publishAt &&
      Date.parse(input.deadlineAt) <= Date.parse(input.publishAt)
    ) {
      ctx.addIssue({
        code: "custom",
        path: ["deadlineAt"],
        message: "The deadline must be after publication.",
      });
    }
  });
export type NotificationCreateInput = z.input<typeof notificationCreateSchema>;

const noticeSchema = z.object({
  id: z.uuid(),
  kind: z.enum(notificationKinds),
  title: z.string(),
  message: z.string(),
  publishAt: timestamp,
  deadlineAt: timestamp.nullable(),
});
export const notificationSchema = noticeSchema.extend({
  readAt: timestamp.nullable(),
});
export type Notification = z.infer<typeof notificationSchema>;
export const notificationListSchema = z.array(notificationSchema);
export const notificationReadReceiptSchema = z.object({
  id: z.uuid(),
  readAt: timestamp,
});
export type NotificationReadReceipt = z.infer<
  typeof notificationReadReceiptSchema
>;

export const adminNotificationSchema = noticeSchema.extend({
  audience: z.enum(notificationAudiences),
  teamId: z.uuid().nullable(),
  createdBy: z.string().nullable(),
  createdAt: timestamp,
});
export type AdminNotification = z.infer<typeof adminNotificationSchema>;
export const adminNotificationListSchema = z.array(adminNotificationSchema);

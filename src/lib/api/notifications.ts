import {
  adminNotificationListSchema,
  adminNotificationSchema,
  notificationListSchema,
  notificationReadReceiptSchema,
  type NotificationCreateInput,
} from "@/contracts/notifications";
import type { ApiRequestOptions } from "../api-client";
import {
  mutate,
  query,
  segment,
  withQuery,
  type Pagination,
} from "./operations";

const path = "/api/notifications";
const adminPath = "/api/admin/notifications";

export const notificationApi = {
  list: (page: Pagination = {}) =>
    query(withQuery(path, page), notificationListSchema),
  markRead: (notificationId: string, options?: ApiRequestOptions) =>
    mutate(
      `${path}/${segment(notificationId)}/read`,
      "PUT",
      notificationReadReceiptSchema,
      undefined,
      options,
    ),
};

export const adminNotificationApi = {
  list: (page: Pagination = {}) =>
    query(withQuery(adminPath, page), adminNotificationListSchema),
  create: (input: NotificationCreateInput, options?: ApiRequestOptions) =>
    mutate(adminPath, "POST", adminNotificationSchema, input, options),
};

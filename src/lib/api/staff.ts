import {
  staffListSchema,
  staffSchema,
  type StaffCreateInput,
  type StaffUpdateInput,
} from "@/contracts/staff";
import type { ApiRequestOptions } from "../api-client";
import {
  mutate,
  query,
  segment,
  withQuery,
  type Pagination,
} from "./operations";

const path = "/api/admin/staff";
export const staffApi = {
  list: (page: Pagination = {}) =>
    query(withQuery(path, page), staffListSchema),
  provision: (input: StaffCreateInput, options?: ApiRequestOptions) =>
    mutate(path, "POST", staffSchema, input, options),
  update: (
    staffId: string,
    input: StaffUpdateInput,
    options?: ApiRequestOptions,
  ) =>
    mutate(`${path}/${segment(staffId)}`, "PATCH", staffSchema, input, options),
};

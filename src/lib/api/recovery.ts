import {
  passwordRecoveryAcceptedSchema,
  passwordRecoveryCompletedSchema,
  representativeResponseSchema,
  type PasswordRecoveryRequestInput,
  type PasswordRecoveryResetInput,
  type RepresentativeReassignmentInput,
} from "@/contracts/recovery";
import type { ApiRequestOptions } from "../api-client";
import { mutate, query, segment } from "./operations";

const recoveryPath = "/api/account/password-recovery";
const representativePath = (teamId: string) =>
  `/api/admin/teams/${segment(teamId)}/representative`;

export const recoveryApi = {
  requestPasswordReset: (
    input: PasswordRecoveryRequestInput,
    options?: ApiRequestOptions,
  ) =>
    mutate(
      `${recoveryPath}/request`,
      "POST",
      passwordRecoveryAcceptedSchema,
      input,
      options,
    ),
  resetPassword: (
    input: PasswordRecoveryResetInput,
    options?: ApiRequestOptions,
  ) =>
    mutate(
      `${recoveryPath}/reset`,
      "POST",
      passwordRecoveryCompletedSchema,
      input,
      options,
    ),
  representative: (teamId: string) =>
    query(representativePath(teamId), representativeResponseSchema),
  reassignRepresentative: (
    teamId: string,
    input: RepresentativeReassignmentInput,
    options?: ApiRequestOptions,
  ) =>
    mutate(
      representativePath(teamId),
      "PATCH",
      representativeResponseSchema,
      input,
      options,
    ),
};

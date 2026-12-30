import { roundCompletionSchema } from "@/contracts/round-completion";
import type { Approval, Day, Payment } from "@/contracts/models";
import type {
  ActivationInput,
  ApprovalInput,
  AssignmentsInput,
  AttendanceInput,
  CreateTeamInput,
  JudgeProvisionInput,
  MemberUpdateInput,
  PaymentReviewInput,
  RoundCreateInput,
  RoundUpdateInput,
  TeamUpdateInput,
  VisibilityInput,
} from "@/contracts/requests";
import { apiResponses as responses } from "@/contracts/read-contracts";
import { apiResult, jsonRequest, type ApiRequestOptions } from "../api-client";
import {
  binary,
  mutate,
  query,
  segment,
  withQuery,
  type Pagination,
} from "./operations";
import { rosterOperations } from "./teams";

export type TeamFilters = Pagination & { approvalStatus?: Approval };
export type PaymentFilters = Pagination & { status?: Payment["status"] };
export type AttendanceFilter = { day: Day; teamId?: string };
const teamsPath = "/api/admin/teams";
const teamPath = (teamId: string) => `${teamsPath}/${segment(teamId)}`;
const paymentsPath = "/api/admin/payments";
const paymentPath = (paymentId: string) =>
  `${paymentsPath}/${segment(paymentId)}`;
const roundsPath = "/api/admin/rounds";
const roundPath = (roundId: string) => `${roundsPath}/${segment(roundId)}`;
const attendancePath = "/api/admin/attendance";
const judgesPath = "/api/admin/judges";
const assignmentsPath = "/api/admin/judge-assignments";
const visibilityPath = "/api/admin/settings/leaderboard";

export const adminApi = {
  teams: {
    list: (filters: TeamFilters = {}) =>
      query(withQuery(teamsPath, filters), responses.teams),
    detail: (teamId: string) => query(teamPath(teamId), responses.teamDetail),
    create: (input: CreateTeamInput, options?: ApiRequestOptions) =>
      mutate(teamsPath, "POST", responses.teamSummary, input, options),
    update: (
      teamId: string,
      input: TeamUpdateInput,
      options?: ApiRequestOptions,
    ) =>
      mutate(teamPath(teamId), "PATCH", responses.teamSummary, input, options),
    reviewApproval: (
      teamId: string,
      input: ApprovalInput,
      options?: ApiRequestOptions,
    ) =>
      mutate(
        `${teamPath(teamId)}/approval`,
        "PATCH",
        responses.teamSummary,
        input,
        options,
      ),
    archive: (teamId: string, version: number, options?: ApiRequestOptions) =>
      mutate(
        withQuery(teamPath(teamId), { version }),
        "DELETE",
        responses.empty,
        undefined,
        options,
      ),
    roster: (teamId: string) => rosterOperations(teamPath(teamId)),
    updateMember: (
      teamId: string,
      memberId: string,
      input: MemberUpdateInput,
      options?: ApiRequestOptions,
    ) =>
      mutate(
        `${teamPath(teamId)}/members/${segment(memberId)}`,
        "PATCH",
        responses.member,
        input,
        options,
      ),
  },
  payments: {
    list: (filters: PaymentFilters = {}) =>
      query(withQuery(paymentsPath, filters), responses.payments),
    review: (
      paymentId: string,
      input: PaymentReviewInput,
      options?: ApiRequestOptions,
    ) =>
      mutate(
        paymentPath(paymentId),
        "PATCH",
        responses.payment,
        input,
        options,
      ),
    evidence: (paymentId: string) =>
      binary(`${paymentPath(paymentId)}/evidence`, "image/webp"),
  },
  rounds: {
    completion: (roundId: string, page: Pagination = {}) =>
      query(
        withQuery(`${roundPath(roundId)}/completion`, page),
        roundCompletionSchema,
      ),
    list: (page: Pagination = {}) =>
      query(withQuery(roundsPath, page), responses.rounds),
    create: (input: RoundCreateInput, options?: ApiRequestOptions) =>
      mutate(roundsPath, "POST", responses.round, input, options),
    update: (
      roundId: string,
      input: RoundUpdateInput,
      options?: ApiRequestOptions,
    ) => mutate(roundPath(roundId), "PATCH", responses.round, input, options),
    remove: (roundId: string, options?: ApiRequestOptions) =>
      mutate(roundPath(roundId), "DELETE", responses.empty, undefined, options),
    activate: (
      roundId: string,
      input: ActivationInput,
      options?: ApiRequestOptions,
    ) =>
      mutate(
        `${roundPath(roundId)}/activate`,
        "POST",
        responses.round,
        input,
        options,
      ),
    deactivate: (
      roundId: string,
      input: ActivationInput,
      options?: ApiRequestOptions,
    ) =>
      mutate(
        `${roundPath(roundId)}/deactivate`,
        "POST",
        responses.round,
        input,
        options,
      ),
  },
  attendance: {
    list: (filter: AttendanceFilter & Pagination) =>
      query(withQuery(attendancePath, filter), responses.attendanceList),
    mark: (input: AttendanceInput, options?: ApiRequestOptions) =>
      mutate(attendancePath, "PUT", responses.attendance, input, options),
    exportCsv: ({ day, teamId }: AttendanceFilter) =>
      binary(
        withQuery(`${attendancePath}/export`, { day, teamId }),
        "text/csv",
      ),
  },
  judges: {
    list: (page: Pagination = {}) =>
      query(withQuery(judgesPath, page), responses.judges),
    provision: (input: JudgeProvisionInput, options?: ApiRequestOptions) =>
      mutate(judgesPath, "POST", responses.judge, input, options),
    revoke: (judgeId: string, options?: ApiRequestOptions) =>
      mutate(
        `${judgesPath}/${segment(judgeId)}`,
        "DELETE",
        responses.empty,
        undefined,
        options,
      ),
  },
  assignments: {
    list: () => query(assignmentsPath, responses.assignments),
    // The saved mapping's ETag is needed for the next replacement as well.
    replace: (
      input: AssignmentsInput,
      etag: string,
      options?: ApiRequestOptions,
    ) =>
      apiResult(
        assignmentsPath,
        {
          ...jsonRequest("PUT", input),
          ...options,
          headers: { "Content-Type": "application/json", "If-Match": etag },
        },
        responses.assignments,
      ),
  },
  leaderboard: {
    visibility: () => query(visibilityPath, responses.visibility),
    setVisibility: (input: VisibilityInput, options?: ApiRequestOptions) =>
      mutate(visibilityPath, "PATCH", responses.visibility, input, options),
  },
};

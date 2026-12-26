import type { EvaluationInput } from "@/contracts/requests";
import { apiResponses as responses } from "@/contracts/read-contracts";
import type { ApiRequestOptions } from "../api-client";
import {
  mutate,
  query,
  segment,
  withQuery,
  type Pagination,
} from "./operations";

const evaluationsPath = "/api/judge/evaluations";
export const judgeApi = {
  dashboard: () => query("/api/judge/dashboard", responses.judgeDashboard),
  teams: (page: Pagination = {}) =>
    query(withQuery("/api/judge/teams", page), responses.judgeTeams),
  evaluations: (roundId: string, page: Pagination = {}) =>
    query(
      withQuery(evaluationsPath, { roundId, ...page }),
      responses.evaluations,
    ),
  submit: (
    teamId: string,
    roundId: string,
    input: EvaluationInput,
    options?: ApiRequestOptions,
  ) =>
    mutate(
      `${evaluationsPath}/${segment(teamId)}/${segment(roundId)}`,
      "PUT",
      responses.evaluation,
      input,
      options,
    ),
};

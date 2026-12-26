import type { z } from "zod";
import type { Day } from "@/contracts/models";
import type {
  AddVariableInput,
  ConstantInput,
  ReplaceVariableInput,
  TeamUpdateInput,
} from "@/contracts/requests";
import { apiResponses as responses } from "@/contracts/read-contracts";
import { MAX_IMAGE_BYTES, MAX_IMAGE_LABEL } from "@/contracts/upload";
import {
  apiResult,
  ClientApiError,
  type ApiRequestOptions,
} from "../api-client";
import { binary, mutate, query, segment, withQuery } from "./operations";

// The two roster resources share wire inputs and outputs; authorization and
// member mutability remain enforced by their distinct server routes.
export function rosterOperations(teamPath: string) {
  const rosterPath = `${teamPath}/roster`;
  const variablePath = `${rosterPath}/variable`;
  return {
    setConstants: (input: ConstantInput, options?: ApiRequestOptions) =>
      mutate(
        `${rosterPath}/constant`,
        "PUT",
        responses.teamDetail,
        input,
        options,
      ),
    addVariable: (input: AddVariableInput, options?: ApiRequestOptions) =>
      mutate(variablePath, "POST", responses.roster, input, options),
    replaceVariable: (
      memberId: string,
      day: Day,
      input: ReplaceVariableInput,
      options?: ApiRequestOptions,
    ) =>
      mutate(
        withQuery(`${variablePath}/${segment(memberId)}`, { day }),
        "PATCH",
        responses.roster,
        input,
        options,
      ),
    removeVariable: (
      memberId: string,
      day: Day,
      version: number,
      options?: ApiRequestOptions,
    ) =>
      mutate(
        withQuery(`${variablePath}/${segment(memberId)}`, { day, version }),
        "DELETE",
        responses.roster,
        undefined,
        options,
      ),
  };
}

async function upload<T>(
  path: string,
  file: File,
  response: z.ZodType<T>,
  options?: ApiRequestOptions,
): Promise<T> {
  if (file.size > MAX_IMAGE_BYTES)
    throw new ClientApiError(
      413,
      "UPLOAD_INVALID",
      `Choose an image up to ${MAX_IMAGE_LABEL}.`,
    );
  if (!["image/jpeg", "image/png", "image/webp"].includes(file.type))
    throw new ClientApiError(
      415,
      "UPLOAD_INVALID",
      "Use a JPEG, PNG or WebP image.",
    );
  const body = new FormData();
  body.append("file", file);
  return (await apiResult(path, { method: "POST", body, ...options }, response))
    .data;
}

const mePath = "/api/teams/me";
export const teamApi = {
  detail: () => query(mePath, responses.teamDetail),
  update: (input: TeamUpdateInput, options?: ApiRequestOptions) =>
    mutate(mePath, "PATCH", responses.teamSummary, input, options),
  roster: {
    day: (day: Day) =>
      query(withQuery(`${mePath}/roster`, { day }), responses.roster),
    ...rosterOperations(mePath),
  },
  uploadLogo: (file: File, options?: ApiRequestOptions) =>
    upload(`${mePath}/logo`, file, responses.logoUpload, options),
  uploadPayment: (file: File, options?: ApiRequestOptions) =>
    upload(`${mePath}/payment`, file, responses.paymentUpload, options),
  logo: (teamId: string, revision?: string) =>
    binary(
      withQuery(`/api/teams/${segment(teamId)}/logo`, { v: revision }),
      "image/webp",
    ),
};

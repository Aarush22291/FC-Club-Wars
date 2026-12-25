"use client";

import { MAX_IMAGE_BYTES, MAX_IMAGE_LABEL } from "@/contracts/upload";
import { ClientApiError } from "@/lib/api-client";
import { ClubLogo } from "./club-logo";
import type { TeamDetail } from "@/contracts/models";
import { api } from "@/lib/api-client";
import { FetchState, Feedback, useApi, useMutation } from "./api-state";

export function TeamSummary({
  settings = false,
  initial,
}: {
  settings?: boolean;
  initial?: TeamDetail;
}) {
  const source = useApi<TeamDetail>(
    "/api/teams/me",
    undefined,
    initial ? { data: initial } : undefined,
  );
  const team = source.data;
  return (
    <FetchState {...source} onRetry={source.refresh}>
      {team && (
        <>
          <section>
            <div className="row">
              {team.logoUrl && (
                <ClubLogo src={team.logoUrl} alt="Club logo" size={64} />
              )}
              <h2>{team.name}</h2>
            </div>
            <p>Registration: {team.approvalStatus}</p>
            <p>Payment: {team.paymentStatus.replaceAll("_", " ")}</p>
            {team.paymentReason && (
              <p>Payment review reason: {team.paymentReason}</p>
            )}
            <p>
              {team.constantsLocked
                ? "Constants saved"
                : "Constants awaiting entry"}
            </p>
            {team.rosters.map((row) => (
              <p key={row.day}>
                Day {row.day}: {row.count}/8 members
              </p>
            ))}
          </section>
          {settings && (
            <section>
              <h2>Club assets</h2>
              {(["logo", "payment"] as const).map((kind) => (
                <AssetForm
                  key={kind}
                  kind={kind}
                  refresh={source.refresh}
                  disabled={
                    kind === "payment" &&
                    ["PENDING", "VERIFIED"].includes(team.paymentStatus)
                  }
                />
              ))}
            </section>
          )}
        </>
      )}
    </FetchState>
  );
}

function AssetForm({
  kind,
  refresh,
  disabled,
}: {
  kind: "logo" | "payment";
  refresh: () => Promise<void>;
  disabled: boolean;
}) {
  const mutation = useMutation(refresh);
  return (
    <form
      onSubmit={async (event) => {
        event.preventDefault();
        const target = event.currentTarget;
        const form = new FormData(target);
        if (
          await mutation.run(() => {
            const file = form.get("file");
            if (file instanceof File && file.size > MAX_IMAGE_BYTES)
              throw new ClientApiError(
                413,
                "UPLOAD_INVALID",
                `Choose an image up to ${MAX_IMAGE_LABEL}.`,
              );
            if (
              file instanceof File &&
              !["image/jpeg", "image/png", "image/webp"].includes(file.type)
            )
              throw new ClientApiError(
                415,
                "UPLOAD_INVALID",
                "Use a JPEG, PNG or WebP image.",
              );
            return api(`/api/teams/me/${kind}`, { method: "POST", body: form });
          })
        )
          target.reset();
      }}
    >
      <fieldset disabled={mutation.pending || disabled}>
        <legend>{kind === "logo" ? "Club logo" : "Payment evidence"}</legend>
        <label>
          Image file (JPEG, PNG or WebP, up to {MAX_IMAGE_LABEL}){" "}
          <input
            type="file"
            name="file"
            accept="image/jpeg,image/png,image/webp"
            required
          />
        </label>
        <button>Upload</button>
      </fieldset>
      {disabled && (
        <p>
          Payment evidence is awaiting review or has been verified. Replacement
          is available after rejection.
        </p>
      )}
      <Feedback {...mutation} />
    </form>
  );
}

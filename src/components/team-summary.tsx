"use client";

import Image from "next/image";
import type { TeamDetail } from "@/contracts/models";
import { api } from "@/lib/api-client";
import { FetchState, Feedback, useApi, useMutation } from "./api-state";

export function TeamSummary({ settings = false }: { settings?: boolean }) {
  const source = useApi<TeamDetail>("/api/teams/me");
  const mutation = useMutation(source.refresh);
  const team = source.data;
  return (
    <FetchState {...source} onRetry={source.refresh}>
      {team && (
        <>
          <section>
            <div className="row">
              {team.logoUrl && (
                <Image
                  src={team.logoUrl}
                  alt="Club logo"
                  width={64}
                  height={64}
                  unoptimized
                  className="logo"
                />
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
                <form
                  key={kind}
                  onSubmit={async (event) => {
                    event.preventDefault();
                    const target = event.currentTarget;
                    const form = new FormData(target);
                    if (
                      await mutation.run(() =>
                        api(`/api/teams/me/${kind}`, {
                          method: "POST",
                          body: form,
                        }),
                      )
                    )
                      target.reset();
                  }}
                >
                  <fieldset
                    disabled={
                      mutation.pending ||
                      (kind === "payment" &&
                        ["PENDING", "VERIFIED"].includes(team.paymentStatus))
                    }
                  >
                    <legend>
                      {kind === "logo" ? "Club logo" : "Payment evidence"}
                    </legend>
                    <label>
                      Image file (JPEG, PNG or WebP, up to 5 MiB)
                      <input
                        type="file"
                        name="file"
                        accept="image/jpeg,image/png,image/webp"
                        required
                      />
                    </label>
                    <button>Upload</button>
                  </fieldset>
                </form>
              ))}
              <Feedback {...mutation} />
            </section>
          )}
        </>
      )}
    </FetchState>
  );
}

"use client";

import { useConfirmation } from "@/components/confirmation";

import { useRouter } from "next/navigation";
import type { TeamDetail } from "@/contracts/models";
import { approvalSchema } from "@/contracts/validation";
import { clubWarsApi } from "@/lib/api";
import { Feedback, FetchState, useApi, useMutation } from "./api-state";
import { TeamRosterEditor } from "./team-roster";

export function AdminTeam({
  teamId,
  initial,
}: {
  teamId: string;
  initial?: TeamDetail;
}) {
  const confirm = useConfirmation();
  const source = useApi(
    clubWarsApi.admin.teams.detail(teamId),
    undefined,
    initial ? { data: initial } : undefined,
  );
  const representative = useApi(clubWarsApi.recovery.representative(teamId));
  async function refreshTeam() {
    await Promise.all([source.refresh(), representative.refresh()]);
  }
  const rename = useMutation(refreshTeam);
  const approval = useMutation(refreshTeam);
  const transfer = useMutation(refreshTeam);
  const archive = useMutation();
  const busy =
    source.loading ||
    rename.pending ||
    approval.pending ||
    archive.pending ||
    transfer.pending;
  const router = useRouter();
  return (
    <>
      <h1>Team administration</h1>
      <FetchState {...source} onRetry={refreshTeam}>
        {source.data && (
          <section>
            <h2>{source.data.name}</h2>
            <p>
              Registration: {source.data.approvalStatus} · Payment:{" "}
              {source.data.paymentStatus}
            </p>
            <form
              key={source.data.name}
              onSubmit={async (event) => {
                event.preventDefault();
                const form = new FormData(event.currentTarget);
                await rename.run(() =>
                  clubWarsApi.admin.teams.update(teamId, {
                    name: String(form.get("name") ?? ""),
                    version: source.data!.version,
                  }),
                );
              }}
            >
              <label>
                Club name
                <input
                  name="name"
                  defaultValue={source.data.name}
                  maxLength={120}
                  required
                />
              </label>
              <button disabled={busy}>Save club name</button>
              <Feedback {...rename} />
            </form>
            <form
              key={source.data.approvalStatus}
              onSubmit={async (event) => {
                event.preventDefault();
                const form = new FormData(event.currentTarget);
                if (await confirm("Change registration approval?"))
                  await approval.run(() =>
                    clubWarsApi.admin.teams.reviewApproval(teamId, {
                      status: approvalSchema.shape.status.parse(
                        form.get("status"),
                      ),
                      reason: String(form.get("reason") ?? ""),
                      version: source.data!.version,
                    }),
                  );
              }}
            >
              <label>
                Approval
                <select
                  name="status"
                  defaultValue={
                    source.data.approvalStatus === "PENDING"
                      ? ""
                      : source.data.approvalStatus
                  }
                  required
                >
                  <option disabled value="">
                    Choose a decision
                  </option>
                  <option>APPROVED</option>
                  <option>REJECTED</option>
                </select>
              </label>
              <label>
                Reason
                <input name="reason" maxLength={500} />
              </label>
              <button disabled={busy}>Save approval</button>
              <Feedback {...approval} />
            </form>
            <button
              type="button"
              disabled={busy}
              onClick={async () => {
                if (
                  await confirm(
                    "Archive this team and remove its dashboard access?",
                  )
                )
                  if (
                    await archive.run(() =>
                      clubWarsApi.admin.teams.archive(
                        teamId,
                        source.data!.version,
                      ),
                    )
                  ) {
                    router.replace("/admin/teams");
                    router.refresh();
                  }
              }}
            >
              Archive team
            </button>
            <Feedback {...archive} />
            <h3>Representative account</h3>
            <FetchState {...representative} onRetry={refreshTeam}>
              {representative.data && (
                <>
                  <p>
                    Current identity ID: {representative.data.representativeId}
                  </p>
                  <p>
                    The replacement must already have a Neon Auth identity. Ask
                    an authorized operator to create it if needed, and verify
                    the intended representative before transferring access.
                  </p>
                  {representative.data.version !== source.data.version && (
                    <p role="alert">
                      Team details have changed.{" "}
                      <button type="button" onClick={refreshTeam}>
                        Reload team
                      </button>
                    </p>
                  )}
                  <form
                    onSubmit={async (event) => {
                      event.preventDefault();
                      const form = event.currentTarget;
                      const data = new FormData(form);
                      const representativeId = String(
                        data.get("representativeId") ?? "",
                      );
                      const version = source.data!.version;
                      if (
                        !(await confirm(
                          "Transfer this team's ownership and immediately revoke the former representative's Club Wars access?",
                        ))
                      )
                        return;
                      if (
                        await transfer.run(() =>
                          clubWarsApi.recovery.reassignRepresentative(teamId, {
                            representativeId,
                            version,
                          }),
                        )
                      )
                        form.reset();
                    }}
                  >
                    <label>
                      Replacement identity ID
                      <input
                        name="representativeId"
                        required
                        maxLength={200}
                        autoComplete="off"
                      />
                    </label>
                    <button
                      disabled={
                        busy ||
                        representative.loading ||
                        representative.data.version !== source.data.version
                      }
                      type="submit"
                    >
                      Reassign representative
                    </button>
                    <Feedback {...transfer} />
                  </form>
                </>
              )}
            </FetchState>
          </section>
        )}
        {source.data && (
          <TeamRosterEditor
            team={source.data}
            loading={busy}
            refresh={refreshTeam}
            admin
          />
        )}
      </FetchState>
    </>
  );
}

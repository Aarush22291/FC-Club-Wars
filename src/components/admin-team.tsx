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
  const rename = useMutation(source.refresh);
  const approval = useMutation(source.refresh);
  const archive = useMutation();
  const busy =
    source.loading || rename.pending || approval.pending || archive.pending;
  const router = useRouter();
  return (
    <>
      <h1>Team administration</h1>
      <FetchState {...source} onRetry={source.refresh}>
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
          </section>
        )}
        {source.data && (
          <TeamRosterEditor
            team={source.data}
            loading={busy}
            refresh={source.refresh}
            admin
          />
        )}
      </FetchState>
    </>
  );
}

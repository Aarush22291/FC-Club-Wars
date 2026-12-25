"use client";

import { useState } from "react";
import Link from "next/link";
import type { Approval, Payment, TeamSummary } from "@/contracts/models";
import {
  Feedback,
  FetchState,
  useApi,
  useMutation,
} from "@/components/api-state";
import { api, jsonRequest } from "@/lib/api-client";

export default function AdminTeams() {
  const [filter, setFilter] = useState<Approval | "">("");
  const teams = useApi<TeamSummary[]>(
    `/api/admin/teams${filter ? `?approvalStatus=${filter}` : ""}`,
  );
  const payments = useApi<Payment[]>("/api/admin/payments?status=PENDING");
  const mutation = useMutation(() => {
    teams.refresh();
    payments.refresh();
  });
  return (
    <>
      <h1>Teams and payments</h1>
      <section>
        <h2>Registration review</h2>
        <label>
          Approval status{" "}
          <select
            value={filter}
            onChange={(event) => setFilter(event.target.value as Approval | "")}
          >
            <option value="">All</option>
            <option>PENDING</option>
            <option>APPROVED</option>
            <option>REJECTED</option>
          </select>
        </label>
        <FetchState {...teams} onRetry={teams.refresh}>
          {teams.data?.length === 0 && <p>No teams match the filter.</p>}
          {teams.data?.map((team) => (
            <p key={team.id}>
              <Link href={`/admin/teams/${team.id}`}>{team.name}</Link> ·{" "}
              {team.approvalStatus} · {team.paymentStatus}
            </p>
          ))}
        </FetchState>
        <form
          onSubmit={async (event) => {
            event.preventDefault();
            const target = event.currentTarget;
            const form = new FormData(target);
            if (
              await mutation.run(() =>
                api(
                  "/api/admin/teams",
                  jsonRequest("POST", {
                    name: form.get("name"),
                    representativeId: form.get("representativeId"),
                  }),
                ),
              )
            )
              target.reset();
          }}
        >
          <fieldset disabled={mutation.pending}>
            <legend>Create team for existing Neon identity</legend>
            <label>
              Club name
              <input name="name" required />
            </label>
            <label>
              Representative user ID
              <input name="representativeId" required />
            </label>
            <button>Create team</button>
          </fieldset>
        </form>
      </section>
      <section>
        <h2>Payment review</h2>
        <FetchState {...payments} onRetry={payments.refresh}>
          {payments.data?.length === 0 && <p>No pending payments.</p>}
          {payments.data?.map((payment) => (
            <form
              key={payment.id}
              onSubmit={async (event) => {
                event.preventDefault();
                const form = new FormData(event.currentTarget);
                if (window.confirm("Save this payment review?"))
                  await mutation.run(() =>
                    api(
                      `/api/admin/payments/${payment.id}`,
                      jsonRequest("PATCH", {
                        status: form.get("status"),
                        reason: form.get("reason"),
                        version: payment.version,
                      }),
                    ),
                  );
              }}
            >
              <fieldset disabled={mutation.pending}>
                <legend>{payment.teamName}</legend>
                <p>
                  <Link
                    href={`/api/admin/payments/${payment.id}/evidence`}
                    target="_blank"
                    rel="noreferrer"
                  >
                    View private evidence
                  </Link>
                </p>
                <label>
                  Decision
                  <select name="status">
                    <option value="VERIFIED">Verify</option>
                    <option value="REJECTED">Reject</option>
                  </select>
                </label>
                <label>
                  Reason
                  <input name="reason" maxLength={500} />
                </label>
                <button>Save review</button>
              </fieldset>
            </form>
          ))}
        </FetchState>
      </section>
      <Feedback {...mutation} />
    </>
  );
}

"use client";

import { useConfirmation } from "@/components/confirmation";

import { useState } from "react";
import Link from "next/link";
import { ListPagination } from "@/components/list-pagination";
import type { Approval, Payment, TeamSummary } from "@/contracts/models";
import {
  Feedback,
  FetchState,
  useApi,
  useMutation,
} from "@/components/api-state";
import { paymentReviewSchema } from "@/contracts/validation";
import { clubWarsApi } from "@/lib/api";

export function AdminTeams({
  initial,
}: {
  initial?: {
    teams: TeamSummary[];
    payments: Payment[];
    teamNext: number | null;
    paymentNext: number | null;
  };
}) {
  const [filter, setFilter] = useState<Approval | "">("");
  const [teamOffset, setTeamOffset] = useState(0);
  const [paymentOffset, setPaymentOffset] = useState(0);
  const [paymentStatus, setPaymentStatus] =
    useState<Payment["status"]>("PENDING");
  const teams = useApi(
    clubWarsApi.admin.teams.list({
      limit: 50,
      offset: teamOffset,
      approvalStatus: filter || undefined,
    }),
    undefined,
    initial ? { data: initial.teams, nextOffset: initial.teamNext } : undefined,
  );
  const payments = useApi(
    clubWarsApi.admin.payments.list({
      status: paymentStatus,
      limit: 50,
      offset: paymentOffset,
    }),
    undefined,
    initial
      ? { data: initial.payments, nextOffset: initial.paymentNext }
      : undefined,
  );
  const mutation = useMutation(teams.refresh);
  const [reviewed, setReviewed] = useState("");
  return (
    <>
      <h1>Teams and payments</h1>
      <section>
        <h2>Registration review</h2>
        <label>
          Approval status{" "}
          <select
            value={filter}
            onChange={(event) => {
              setFilter(event.target.value as Approval | "");
              setTeamOffset(0);
            }}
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
        <ListPagination
          offset={teamOffset}
          limit={50}
          nextOffset={teams.nextOffset}
          loading={teams.loading}
          onChange={setTeamOffset}
        />
        <form
          onSubmit={async (event) => {
            event.preventDefault();
            const target = event.currentTarget;
            const form = new FormData(target);
            if (
              await mutation.run(() =>
                clubWarsApi.admin.teams.create({
                  name: String(form.get("name") ?? ""),
                  representativeId: String(form.get("representativeId") ?? ""),
                }),
              )
            )
              target.reset();
          }}
        >
          <fieldset disabled={mutation.pending}>
            <legend>Create team for existing Neon identity</legend>
            <label>
              Club name
              <input name="name" required maxLength={120} />
            </label>
            <label>
              Representative user ID
              <input name="representativeId" required maxLength={200} />
            </label>
            <button>Create team</button>
          </fieldset>
        </form>
        <Feedback {...mutation} />
      </section>
      <section>
        <h2>Payment review</h2>
        <label>
          Payment status
          <select
            value={paymentStatus}
            onChange={(event) => {
              setPaymentStatus(event.target.value as Payment["status"]);
              setPaymentOffset(0);
            }}
          >
            <option value="PENDING">Pending</option>
            <option value="VERIFIED">Verified</option>
            <option value="REJECTED">Rejected</option>
          </select>
        </label>
        <FetchState {...payments} onRetry={payments.refresh}>
          {payments.data?.length === 0 && <p>No payments match the filter.</p>}
          {payments.data?.map((payment) => (
            <PaymentForm
              key={`${payment.id}-${payment.version}`}
              payment={payment}
              refresh={async () => {
                setReviewed(payment.teamName);
                await Promise.all([teams.refresh(), payments.refresh()]);
              }}
            />
          ))}
        </FetchState>
        <ListPagination
          offset={paymentOffset}
          limit={50}
          nextOffset={payments.nextOffset}
          loading={payments.loading}
          onChange={setPaymentOffset}
        />
      </section>
      {reviewed && <p role="status">Payment review saved for {reviewed}.</p>}
    </>
  );
}

export function PaymentForm({
  payment,
  refresh,
}: {
  payment: Payment;
  refresh: () => Promise<void>;
}) {
  const confirm = useConfirmation();
  const mutation = useMutation(refresh);
  return (
    <form
      onSubmit={async (event) => {
        event.preventDefault();
        const form = new FormData(event.currentTarget);
        if (await confirm("Save this payment review?"))
          await mutation.run(() =>
            clubWarsApi.admin.payments.review(payment.id, {
              status: paymentReviewSchema.shape.status.parse(
                form.get("status"),
              ),
              reason: String(form.get("reason") ?? ""),
              version: payment.version,
            }),
          );
      }}
    >
      <fieldset disabled={mutation.pending}>
        <legend>{payment.teamName}</legend>
        <p>
          Submitted:{" "}
          <time dateTime={payment.createdAt}>
            {new Date(payment.createdAt).toLocaleString("en-IN", {
              timeZone: "Asia/Kolkata",
              timeZoneName: "short",
            })}
          </time>
        </p>
        <p>
          <a
            href={clubWarsApi.admin.payments.evidence(payment.id).url}
            target="_blank"
            rel="noopener noreferrer"
          >
            View private evidence
          </a>
        </p>
        {payment.status === "PENDING" ? (
          <>
            <label>
              Decision{" "}
              <select name="status">
                <option value="VERIFIED">Verify</option>
                <option value="REJECTED">Reject</option>
              </select>
            </label>
            <label>
              Reason <input name="reason" maxLength={500} />
            </label>
            <button>Save review</button>
          </>
        ) : (
          <>
            <p>Status: {payment.status}</p>
            {payment.reason && <p>Reason: {payment.reason}</p>}
          </>
        )}
      </fieldset>
      <Feedback {...mutation} />
    </form>
  );
}

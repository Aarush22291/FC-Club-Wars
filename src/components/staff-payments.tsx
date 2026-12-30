"use client";
import { useState } from "react";
import type { Payment } from "@/contracts/models";
import { useApi, FetchState } from "@/components/api-state";
import { PaymentForm } from "@/components/admin/teams";
import { ListPagination } from "@/components/list-pagination";
import { clubWarsApi } from "@/lib/api";
export function StaffPayments() {
  const [status, setStatus] = useState<Payment["status"]>("PENDING");
  const [offset, setOffset] = useState(0);
  const [reviewed, setReviewed] = useState<string>();
  const source = useApi(
    clubWarsApi.admin.payments.list({ status, limit: 50, offset }),
  );
  return (
    <>
      <h1>Payment review</h1>
      <label>
        Payment status{" "}
        <select
          value={status}
          onChange={(event) => {
            setStatus(event.target.value as Payment["status"]);
            setOffset(0);
          }}
        >
          <option value="PENDING">Pending</option>
          <option value="VERIFIED">Verified</option>
          <option value="REJECTED">Rejected</option>
        </select>
      </label>
      <FetchState {...source} onRetry={source.refresh}>
        {source.data?.length === 0 && <p>No payments match the filter.</p>}
        {source.data?.map((payment) => (
          <PaymentForm
            key={`${payment.id}-${payment.version}`}
            payment={payment}
            refresh={async () => {
              setReviewed(payment.teamName);
              await source.refresh();
            }}
          />
        ))}
      </FetchState>
      <ListPagination
        offset={offset}
        limit={50}
        nextOffset={source.nextOffset}
        loading={source.loading}
        onChange={setOffset}
      />
      {reviewed && <p role="status">Payment review saved for {reviewed}.</p>}
    </>
  );
}

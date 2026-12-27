"use client";

import { useState } from "react";
import {
  auditActions,
  auditFiltersSchema,
  auditPageSize,
  auditResources,
  type AuditEvent,
  type AuditFilters,
} from "@/contracts/audit";
import { FetchState, useApi } from "@/components/api-state";
import { ListPagination } from "@/components/list-pagination";
import { clubWarsApi } from "@/lib/api";

export function AuditLog({
  initial,
}: {
  initial: { data: AuditEvent[]; nextOffset: number | null };
}) {
  const [filters, setFilters] = useState<AuditFilters>({});
  const [offset, setOffset] = useState(0);
  const [filterError, setFilterError] = useState<string | null>(null);
  const source = useApi(
    clubWarsApi.audit.list({ ...filters, limit: auditPageSize, offset }),
    undefined,
    initial,
  );
  return (
    <>
      <h1>Audit log</h1>
      <section>
        <form
          onSubmit={(event) => {
            event.preventDefault();
            const data = new FormData(event.currentTarget);
            const field = (name: string) =>
              String(data.get(name) ?? "").trim() || undefined;
            const result = auditFiltersSchema.safeParse({
              resource: field("resource"),
              resourceId: field("resourceId"),
              actorId: field("actorId"),
              action: field("action"),
              transactionId: field("transactionId"),
            });
            if (!result.success) {
              setFilterError("Enter valid audit filters.");
              return;
            }
            setFilterError(null);
            setFilters(result.data);
            setOffset(0);
          }}
        >
          <label>
            Resource
            <select name="resource" aria-label="Resource">
              <option value="">All resources</option>
              {auditResources.map((resource) => (
                <option key={resource} value={resource}>
                  {resource}
                </option>
              ))}
            </select>
          </label>
          <label>
            Action
            <select name="action" aria-label="Action">
              <option value="">All actions</option>
              {auditActions.map((action) => (
                <option key={action} value={action}>
                  {action}
                </option>
              ))}
            </select>
          </label>
          <label>
            Resource ID <input name="resourceId" maxLength={200} />
          </label>
          <label>
            Actor ID <input name="actorId" maxLength={200} />
          </label>
          <label>
            Transaction ID{" "}
            <input
              name="transactionId"
              inputMode="numeric"
              pattern="[0-9]{1,20}"
              maxLength={20}
            />
          </label>
          <button type="submit">Apply filters</button>
          <button
            type="button"
            onClick={source.refresh}
            disabled={source.loading}
          >
            Refresh
          </button>
          {filterError && (
            <p role="alert" className="notice error">
              {filterError}
            </p>
          )}
        </form>
      </section>
      <FetchState {...source} onRetry={source.refresh}>
        {source.data?.length === 0 && (
          <p>No audited changes match the filters.</p>
        )}
        {source.data?.map((record) => (
          <section key={record.id}>
            <h2>
              {record.action} {record.resource}
            </h2>
            <div className="table-wrap">
              <p>Resource ID: {record.resourceId}</p>
              <p>
                Actor:{" "}
                {record.actorId
                  ? `${record.actorId} (${record.actorRole})`
                  : "No application actor"}
              </p>
              <p>Transaction ID: {record.transactionId}</p>
              <p>
                <time dateTime={record.createdAt}>
                  {new Date(record.createdAt).toLocaleString("en-IN", {
                    timeZone: "Asia/Kolkata",
                    timeZoneName: "short",
                  })}
                </time>
              </p>
              <details>
                <summary>Previous and resulting values</summary>
                <h3>Previous</h3>
                {record.before === null ? (
                  <p>No previous row.</p>
                ) : (
                  <pre>{JSON.stringify(record.before, null, 2)}</pre>
                )}
                <h3>Resulting</h3>
                {record.after === null ? (
                  <p>Row deleted.</p>
                ) : (
                  <pre>{JSON.stringify(record.after, null, 2)}</pre>
                )}
              </details>
            </div>
          </section>
        ))}
      </FetchState>
      <ListPagination
        offset={offset}
        limit={auditPageSize}
        nextOffset={source.nextOffset}
        loading={source.loading}
        onChange={setOffset}
      />
    </>
  );
}

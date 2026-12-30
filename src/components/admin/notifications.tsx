"use client";

import { useState } from "react";
import {
  Feedback,
  FetchState,
  useApi,
  useMutation,
} from "@/components/api-state";
import { ListPagination } from "@/components/list-pagination";
import {
  notificationCreateSchema,
  type AdminNotification,
  type NotificationCreateInput,
} from "@/contracts/notifications";
import { clubWarsApi, ClientApiError } from "@/lib/api";

const audienceLabels = {
  ALL: "Everyone",
  REP: "Representatives",
  JUDGE: "Judges",
  ADMIN: "Administrators",
  STAFF: "Delegated staff",
} as const;

function localTimestamp(value: FormDataEntryValue | null): string | undefined {
  if (!value) return undefined;
  const date = new Date(String(value));
  if (!Number.isFinite(date.valueOf())) {
    throw new ClientApiError(
      422,
      "VALIDATION_ERROR",
      "Enter a valid date and time.",
    );
  }
  return date.toISOString();
}

function readNotice(
  form: FormData,
  kind: "ANNOUNCEMENT" | "DEADLINE",
): NotificationCreateInput {
  const result = notificationCreateSchema.safeParse({
    kind,
    audience: form.get("audience"),
    title: form.get("title"),
    message: form.get("message"),
    publishAt: localTimestamp(form.get("publishAt")),
    ...(kind === "DEADLINE"
      ? { deadlineAt: localTimestamp(form.get("deadlineAt")) }
      : {}),
  });
  if (!result.success) {
    const fields: Record<string, string> = {};
    for (const issue of result.error.issues)
      fields[issue.path.join(".") || "_request"] = issue.message;
    throw new ClientApiError(
      422,
      "VALIDATION_ERROR",
      "Invalid request fields.",
      fields,
    );
  }
  return result.data;
}

function displayDate(value: string) {
  return new Date(value).toLocaleString("en-IN", { timeZone: "Asia/Kolkata" });
}

export function AdminNotifications({
  initial,
}: {
  initial: { data: AdminNotification[]; nextOffset: number | null };
}) {
  const [kind, setKind] = useState<"ANNOUNCEMENT" | "DEADLINE">("ANNOUNCEMENT");
  const [offset, setOffset] = useState(0);
  const source = useApi(
    clubWarsApi.admin.notifications.list({ limit: 50, offset }),
    undefined,
    initial,
  );
  const create = useMutation(async () => {
    if (offset === 0) await source.refresh();
    else setOffset(0);
  });

  return (
    <>
      <h1>Manage notifications</h1>
      <section>
        <h2>Create announcement or deadline</h2>
        <p>
          Notifications are shown in the app at the selected publication time.
          Times entered in this form use your device time zone.
        </p>
        <form
          onSubmit={async (event) => {
            event.preventDefault();
            const form = event.currentTarget;
            const values = new FormData(form);
            if (
              await create.run(() =>
                clubWarsApi.admin.notifications.create(
                  readNotice(values, kind),
                ),
              )
            ) {
              form.reset();
              setKind("ANNOUNCEMENT");
            }
          }}
        >
          <fieldset disabled={create.pending}>
            <legend>Notification details</legend>
            <label>
              Type
              <select
                value={kind}
                onChange={(event) =>
                  setKind(
                    event.target.value === "DEADLINE"
                      ? "DEADLINE"
                      : "ANNOUNCEMENT",
                  )
                }
              >
                <option value="ANNOUNCEMENT">Announcement</option>
                <option value="DEADLINE">Deadline</option>
              </select>
            </label>
            <label>
              Audience
              <select name="audience" defaultValue="ALL">
                {Object.entries(audienceLabels).map(([value, label]) => (
                  <option key={value} value={value}>
                    {label}
                  </option>
                ))}
              </select>
            </label>
            <label>
              Title <input name="title" required maxLength={120} />
            </label>
            <label>
              Message{" "}
              <textarea name="message" required maxLength={2000} rows={4} />
            </label>
            <label>
              Publication time (leave blank to publish now){" "}
              <input type="datetime-local" name="publishAt" />
            </label>
            {kind === "DEADLINE" && (
              <label>
                Deadline{" "}
                <input type="datetime-local" name="deadlineAt" required />
              </label>
            )}
            <button type="submit">Create notification</button>
          </fieldset>
        </form>
        <Feedback {...create} />
      </section>
      <h2>Notification history</h2>
      <button type="button" disabled={source.loading} onClick={source.refresh}>
        Refresh history
      </button>
      <FetchState {...source} onRetry={source.refresh}>
        {source.data?.length === 0 && <p>No notifications yet.</p>}
        {source.data?.map((notice) => (
          <section key={notice.id}>
            <h3>{notice.title}</h3>
            <p>{notice.message}</p>
            <p>
              {notice.teamId
                ? `Team ${notice.teamId}`
                : audienceLabels[notice.audience]}
            </p>
            <p>
              Publication{" "}
              <time dateTime={notice.publishAt}>
                {displayDate(notice.publishAt)}
              </time>{" "}
              IST
            </p>
            {notice.deadlineAt && (
              <p>
                Deadline{" "}
                <time dateTime={notice.deadlineAt}>
                  {displayDate(notice.deadlineAt)}
                </time>{" "}
                IST
              </p>
            )}
          </section>
        ))}
      </FetchState>
      <ListPagination
        offset={offset}
        limit={50}
        nextOffset={source.nextOffset}
        loading={source.loading || create.pending}
        onChange={setOffset}
      />
    </>
  );
}

"use client";

import { useState } from "react";
import {
  Feedback,
  FetchState,
  useApi,
  useMutation,
} from "@/components/api-state";
import { ListPagination } from "@/components/list-pagination";
import type { Notification } from "@/contracts/notifications";
import { clubWarsApi } from "@/lib/api";

export function NotificationInbox({
  initial,
}: {
  initial: { data: Notification[]; nextOffset: number | null };
}) {
  const [offset, setOffset] = useState(0);
  const source = useApi(
    clubWarsApi.notifications.list({ limit: 50, offset }),
    undefined,
    initial,
  );
  const mark = useMutation(source.refresh);
  return (
    <>
      <h1>Notifications</h1>
      <button
        type="button"
        disabled={source.loading || mark.pending}
        onClick={source.refresh}
      >
        Refresh inbox
      </button>
      <Feedback {...mark} />
      <FetchState {...source} onRetry={source.refresh}>
        {source.data?.length === 0 && <p>No published notifications.</p>}
        {source.data?.map((notice) => (
          <section key={notice.id}>
            <h2>{notice.title}</h2>
            <p>{notice.message}</p>
            <p>
              Published{" "}
              <time dateTime={notice.publishAt}>
                {new Date(notice.publishAt).toLocaleString("en-IN", {
                  timeZone: "Asia/Kolkata",
                })}
              </time>{" "}
              IST
            </p>
            {notice.deadlineAt && (
              <p>
                Deadline{" "}
                <time dateTime={notice.deadlineAt}>
                  {new Date(notice.deadlineAt).toLocaleString("en-IN", {
                    timeZone: "Asia/Kolkata",
                  })}
                </time>{" "}
                IST
              </p>
            )}
            {notice.readAt ? (
              <p>Read</p>
            ) : (
              <button
                type="button"
                disabled={source.loading || mark.pending}
                onClick={() =>
                  void mark.run(() =>
                    clubWarsApi.notifications.markRead(notice.id),
                  )
                }
              >
                Mark as read
              </button>
            )}
          </section>
        ))}
      </FetchState>
      <ListPagination
        offset={offset}
        limit={50}
        nextOffset={source.nextOffset}
        loading={source.loading || mark.pending}
        onChange={setOffset}
      />
    </>
  );
}

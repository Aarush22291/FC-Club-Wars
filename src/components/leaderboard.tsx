"use client";

import { useEffect, useRef } from "react";
import { ClubLogo } from "./club-logo";
import type { LeaderboardEntry } from "@/contracts/models";
import { api, ClientApiError, jsonRequest } from "@/lib/api-client";
import { FetchState, Feedback, useApi, useMutation } from "./api-state";

type Board = {
  public: boolean;
  entries: LeaderboardEntry[];
  updatedAt: string | null;
};

function isTransient(error: Error) {
  return (
    error instanceof ClientApiError &&
    (error.status === 0 || error.status === 429 || error.status >= 500)
  );
}

export function Leaderboard({
  admin = false,
  initial,
}: {
  admin?: boolean;
  initial?: Board;
}) {
  const source = useApi<Board>(
    "/api/leaderboard",
    isTransient,
    initial ? { data: initial } : undefined,
  );
  const mutation = useMutation(source.refresh);
  const failures = useRef(0);
  const privateBoard =
    !admin &&
    source.error instanceof ClientApiError &&
    source.error.code === "LEADERBOARD_PRIVATE";
  const retryable = !source.error || isTransient(source.error);
  const { loading, refresh, error } = source;

  useEffect(() => {
    if (loading || privateBoard || !retryable) return;
    failures.current = error ? failures.current + 1 : 0;
    const delay = Math.min(30_000, 1000 * 2 ** Math.min(failures.current, 5));
    let timer: ReturnType<typeof setTimeout> | undefined;

    function visibilityChanged() {
      if (timer) clearTimeout(timer);
      if (document.visibilityState === "visible") refresh();
    }
    if (document.visibilityState === "visible")
      timer = setTimeout(refresh, delay);
    document.addEventListener("visibilitychange", visibilityChanged);
    return () => {
      if (timer) clearTimeout(timer);
      document.removeEventListener("visibilitychange", visibilityChanged);
    };
  }, [loading, privateBoard, retryable, error, refresh]);

  if (privateBoard)
    return (
      <>
        <p>Leaderboard not available.</p>
        <button onClick={refresh} disabled={loading}>
          Check availability
        </button>
      </>
    );

  const transientError = !!error && isTransient(error);
  const stale = transientError && !!source.data;
  return (
    <FetchState
      loading={loading && !source.data && !error}
      error={stale ? null : error}
      onRetry={refresh}
    >
      {stale && (
        <p role="status" className="notice">
          Could not refresh. Showing the last received standings while retrying.
        </p>
      )}
      {source.data && (
        <>
          {admin && (
            <section>
              <h2>Visibility: {source.data.public ? "Public" : "Private"}</h2>
              <button
                disabled={mutation.pending || stale || loading}
                onClick={() => {
                  if (
                    window.confirm(
                      source.data!.public
                        ? "Hide the public leaderboard?"
                        : "Publish the leaderboard?",
                    )
                  )
                    void mutation.run(() =>
                      api(
                        "/api/admin/settings/leaderboard",
                        jsonRequest("PATCH", { public: !source.data!.public }),
                      ),
                    );
                }}
              >
                {source.data.public
                  ? "Hide leaderboard"
                  : "Publish leaderboard"}
              </button>
              <Feedback {...mutation} />
            </section>
          )}
          <p>
            Updated:{" "}
            {source.data.updatedAt
              ? new Date(source.data.updatedAt).toLocaleString()
              : "No updates yet"}
          </p>
          {source.data.entries.length === 0 ? (
            <p>No ranked teams yet.</p>
          ) : (
            <div className="table-wrap">
              <table>
                <thead>
                  <tr>
                    <th>Rank</th>
                    <th>Club</th>
                    <th>Score / 1000</th>
                  </tr>
                </thead>
                <tbody>
                  {source.data.entries.map((entry) => (
                    <tr key={entry.name}>
                      <td>{entry.rank}</td>
                      <td>
                        {entry.logoUrl && (
                          <ClubLogo src={entry.logoUrl} alt="" size={36} />
                        )}{" "}
                        {entry.name}
                      </td>
                      <td>{entry.score.toFixed(2)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </>
      )}
    </FetchState>
  );
}

"use client";

import { useEffect } from "react";
import Image from "next/image";
import type { LeaderboardEntry } from "@/contracts/models";
import { api, ClientApiError, jsonRequest } from "@/lib/api-client";
import { FetchState, Feedback, useApi, useMutation } from "./api-state";

type Board = {
  public: boolean;
  entries: LeaderboardEntry[];
  updatedAt: string | null;
};

export function Leaderboard({ admin = false }: { admin?: boolean }) {
  const source = useApi<Board>("/api/leaderboard");
  const mutation = useMutation(source.refresh);
  const visible = source.data?.public;
  const { loading, refresh } = source;
  useEffect(() => {
    if (loading || (!visible && !admin)) return;
    const timer = setInterval(() => {
      if (document.visibilityState === "visible") refresh();
    }, 1000);
    return () => clearInterval(timer);
  }, [visible, admin, loading, refresh]);
  if (
    !admin &&
    source.error instanceof ClientApiError &&
    source.error.code === "LEADERBOARD_PRIVATE"
  )
    return (
      <>
        <p>Leaderboard not available.</p>
        <button onClick={source.refresh}>Check availability</button>
      </>
    );
  return (
    <FetchState {...source} onRetry={source.refresh}>
      {source.data && (
        <>
          {admin && (
            <section>
              <h2>Visibility: {source.data.public ? "Public" : "Private"}</h2>
              <button
                disabled={mutation.pending}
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
                          <Image
                            src={entry.logoUrl}
                            alt=""
                            width={36}
                            height={36}
                            unoptimized
                            className="logo"
                          />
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

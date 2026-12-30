"use client";

import { useConfirmation } from "@/components/confirmation";

import { useEffect, useRef, type ReactNode } from "react";
import type { Leaderboard as Board } from "@/contracts/models";
import { clubWarsApi, ClientApiError } from "@/lib/api";
import { FetchState, Feedback, useApi, useMutation } from "./api-state";
import { boardFont } from "@/app/fonts";
import { Standings } from "./leaderboard-standings";
import styles from "./leaderboard.module.css";

const theme = `${boardFont.variable} ${styles.theme}`;

// How often to check if a private board is out yet.
const WAITING_MS = 10_000;

function isTransient(error: Error) {
  return (
    error instanceof ClientApiError &&
    (error.status === 0 || error.status === 429 || error.status >= 500)
  );
}

function updatedLabel(updatedAt: string | null) {
  if (!updatedAt) return "No updates yet";
  const time = new Date(updatedAt).toLocaleString("en-IN", {
    timeZone: "Asia/Kolkata",
    day: "numeric",
    month: "short",
    hour: "numeric",
    minute: "2-digit",
  });
  return `Updated ${time}`;
}

function Screen({
  board,
  stale,
  onPress,
  children,
}: {
  board: Board | null;
  stale: boolean;
  onPress: () => void;
  children: ReactNode;
}) {
  return (
    <div
      className={`${theme} ${styles.screen}`}
      data-open={!!board}
      data-stale={stale}
    >
      <header className={styles.lid}>
        <div className={styles.lidText}>
          <h1>Leaderboard</h1>
          <p>{board ? updatedLabel(board.updatedAt) : "Club Wars 2027"}</p>
        </div>
      </header>
      <div className={styles.band}>
        <button
          type="button"
          className={styles.button}
          onClick={onPress}
          aria-label={board ? "Refresh standings" : "Check availability"}
        >
          {/* New key, new blink. */}
          <span key={board?.updatedAt} className={styles.light} />
        </button>
      </div>
      <div className={styles.tray}>{children}</div>
    </div>
  );
}

export function Leaderboard({
  admin = false,
  initial,
}: {
  admin?: boolean;
  initial?: Board;
}) {
  const confirm = useConfirmation();
  const source = useApi(
    clubWarsApi.leaderboard.standings(),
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
    if (loading || !(retryable || privateBoard)) return;
    failures.current = error && !privateBoard ? failures.current + 1 : 0;
    const delay = privateBoard
      ? WAITING_MS
      : Math.min(30_000, 1000 * 2 ** Math.min(failures.current, 5));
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

  const transientError = !!error && isTransient(error);
  const stale = transientError && !!source.data;
  const standings = source.data && (
    <>
      {stale && (
        <p role="status" className={`notice ${styles.stale}`}>
          Could not refresh. Showing the last received standings while retrying.
        </p>
      )}
      {source.data.entries.length === 0 ? (
        <p>No ranked teams yet.</p>
      ) : (
        <Standings entries={source.data.entries} reveal={!initial} />
      )}
    </>
  );

  if (!admin)
    return (
      <Screen board={source.data} stale={stale} onPress={() => void refresh()}>
        {standings ?? (
          <div className={styles.message}>
            {privateBoard ? (
              <>
                <p>Leaderboard not available.</p>
                <p>It&apos;ll open right here once it&apos;s published.</p>
              </>
            ) : (
              <FetchState loading={!error} error={error} onRetry={refresh}>
                {null}
              </FetchState>
            )}
          </div>
        )}
      </Screen>
    );

  return (
    <FetchState
      loading={loading && !source.data && !error}
      error={stale ? null : error}
      onRetry={refresh}
    >
      {source.data && (
        <>
          <section>
            <h2>Visibility: {source.data.public ? "Public" : "Private"}</h2>
            <button
              type="button"
              disabled={mutation.pending || stale || loading}
              onClick={async () => {
                if (
                  await confirm(
                    source.data!.public
                      ? "Hide the public leaderboard?"
                      : "Publish the leaderboard?",
                  )
                )
                  void mutation.run(() =>
                    clubWarsApi.admin.leaderboard.setVisibility({
                      public: !source.data!.public,
                    }),
                  );
              }}
            >
              {source.data.public ? "Hide leaderboard" : "Publish leaderboard"}
            </button>
            <Feedback {...mutation} />
          </section>
          <section className={theme}>
            <p>{updatedLabel(source.data.updatedAt)}</p>
            {standings}
          </section>
        </>
      )}
    </FetchState>
  );
}

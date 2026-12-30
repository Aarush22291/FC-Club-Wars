"use client";

import { useLayoutEffect, useRef, type CSSProperties } from "react";
import type { LeaderboardEntry } from "@/contracts/models";
import { ClubLogo } from "./club-logo";
import styles from "./leaderboard.module.css";

type Seen = { top: number; share: number };

// Same timing as the lid in leaderboard.module.css, so change both. With "add"
// a new move can start while the last one's still going and nothing jumps.
const timing: KeyframeAnimationOptions = {
  duration: 480,
  easing: "cubic-bezier(0.22, 1, 0.36, 1)",
  composite: "add",
};

const share = (entry: LeaderboardEntry) => entry.score / 1000;

function slide(row: HTMLElement, from: number) {
  const zIndex = from > 0 ? 1 : 0;
  row.animate(
    [
      { transform: `translateY(${from}px)`, zIndex },
      { transform: "translateY(0)", zIndex },
    ],
    timing,
  );
}

function roll(row: HTMLElement, before: number, now: number) {
  const fill = row.querySelector<HTMLElement>(`.${styles.fill}`)!;
  const ball = row.querySelector<HTMLElement>(`.${styles.ball}`)!;
  const distance =
    (now - before) * (ball.parentElement!.clientWidth - ball.offsetWidth);
  ball.animate(
    [
      { transform: `translateX(${-distance}px)` },
      { transform: "translateX(0)" },
    ],
    timing,
  );
  if (now)
    fill.animate(
      [{ transform: `scaleX(${before / now})` }, { transform: "scaleX(1)" }],
      timing,
    );
  // Whole turns only, or the logo lands crooked.
  const turns = Math.round(distance / (Math.PI * ball.offsetWidth));
  if (turns)
    ball.firstElementChild!.animate(
      [{ rotate: `${-turns}turn` }, { rotate: "0turn" }],
      timing,
    );
}

function useMotion(entries: LeaderboardEntry[], reveal: boolean) {
  const body = useRef<HTMLTableSectionElement>(null);
  const seen = useRef<Map<string, Seen>>(null);
  useLayoutEffect(() => {
    const rows = Array.from(body.current?.rows ?? []);
    const still = matchMedia("(prefers-reduced-motion: reduce)").matches;
    const next = new Map<string, Seen>();
    rows.forEach((row, index) => {
      const entry = entries[index];
      // Measured from the first row, because the lid shoves the whole list around.
      const top = row.offsetTop - rows[0].offsetTop;
      const now = { top, share: share(entry) };
      next.set(entry.name, now);
      const first = reveal ? { top, share: 0 } : now;
      const before = seen.current ? seen.current.get(entry.name) : first;
      if (still || !before) return;
      if (before.top !== top) slide(row, before.top - top);
      if (before.share !== now.share) roll(row, before.share, now.share);
    });
    seen.current = next;
  }, [entries, reveal]);
  return body;
}

function initials(name: string) {
  return name
    .split(/\s+/)
    .slice(0, 2)
    .map((word) => Array.from(word)[0])
    .join("")
    .toUpperCase();
}

export function Standings({
  entries,
  reveal = false,
}: {
  entries: LeaderboardEntry[];
  /** Roll the balls out from 0 the first time they show up. */
  reveal?: boolean;
}) {
  const body = useMotion(entries, reveal);
  // Some browsers forget this is a table once the rows are display: grid, so
  // the roles are here to remind them.
  return (
    <table role="table" className={styles.standings}>
      <caption className={styles.hidden}>Current tournament standings</caption>
      <thead role="rowgroup">
        <tr role="row">
          <th role="columnheader" scope="col">
            <span className={styles.hidden}>Club</span>
          </th>
          <th role="columnheader" scope="col">
            <span className={styles.hidden}>Score </span>out of 1000
          </th>
          <th role="columnheader" scope="col">
            <span className={styles.hidden}>Place</span>
          </th>
        </tr>
      </thead>
      <tbody role="rowgroup" ref={body}>
        {entries.map((entry) => {
          const blank = <span aria-hidden="true">{initials(entry.name)}</span>;
          return (
            <tr
              key={entry.name}
              role="row"
              className={styles.row}
              data-first={entry.rank === 1}
              style={{ "--share": share(entry) } as CSSProperties}
            >
              <td role="cell">
                {entry.name}
                <span className={styles.track}>
                  <span className={styles.fill} />
                  <span className={styles.ball}>
                    <span className={styles.logo}>
                      {entry.logoUrl ? (
                        <ClubLogo
                          src={entry.logoUrl}
                          alt=""
                          size={32}
                          fallback={blank}
                        />
                      ) : (
                        blank
                      )}
                    </span>
                  </span>
                </span>
              </td>
              <td role="cell" className={styles.score}>
                {entry.score.toFixed(2)}
              </td>
              <td role="cell" className={styles.place}>
                #{entry.rank}
              </td>
            </tr>
          );
        })}
      </tbody>
    </table>
  );
}

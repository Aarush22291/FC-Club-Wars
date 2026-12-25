import { loadEnvConfig } from "@next/env";
import { drizzle } from "drizzle-orm/node-postgres";
import { Pool } from "pg";
import { eq } from "drizzle-orm";
import {
  appUsers,
  criteria,
  eventSettings,
  judgeAssignments,
  members,
  roster,
  rounds,
  teams,
} from "../src/db/schema";

loadEnvConfig(process.cwd());

async function main() {
  const url = process.env.TEST_DATABASE_URL;
  if (
    !url ||
    !["localhost", "127.0.0.1", "[::1]"].includes(new URL(url).hostname)
  ) {
    throw new Error(
      "Set TEST_DATABASE_URL to an isolated local PostgreSQL test database.",
    );
  }

  const pool = new Pool({ connectionString: url });
  const db = drizzle({ client: pool });
  try {
    await db.transaction(async (tx) => {
      await tx
        .insert(appUsers)
        .values([
          { id: "fixture-admin", role: "ADMIN" },
          { id: "fixture-judge", role: "JUDGE" },
          { id: "fixture-rep-approved", role: "REP" },
          { id: "fixture-rep-pending", role: "REP" },
          { id: "fixture-rep-rejected", role: "REP" },
        ])
        .onConflictDoNothing();

      await tx
        .insert(teams)
        .values([
          {
            name: "Demo Approved Club",
            representativeId: "fixture-rep-approved",
            approvalStatus: "APPROVED",
          },
          {
            name: "Demo Pending Club",
            representativeId: "fixture-rep-pending",
            approvalStatus: "PENDING",
          },
          {
            name: "Demo Rejected Club",
            representativeId: "fixture-rep-rejected",
            approvalStatus: "REJECTED",
          },
        ])
        .onConflictDoNothing();

      // The default seed leaves the event empty for route integration tests. Opt in
      // to a coherent synthetic event when prototyping dashboard and scoring flows.
      if (process.argv.includes("--event")) {
        const [team] = await tx
          .select()
          .from(teams)
          .where(eq(teams.representativeId, "fixture-rep-approved"));
        const templateMembers = Array.from({ length: 6 }, (_, index) => ({
          id: `00000000-0000-4000-8000-00000000001${index}`,
          teamId: team.id,
          name: `Synthetic Member ${index + 1}`,
        }));
        await tx.insert(members).values(templateMembers).onConflictDoNothing();
        await tx
          .insert(roster)
          .values(
            templateMembers.map((member, index) => ({
              teamId: team.id,
              memberId: member.id,
              day: index < 4 ? 0 : index - 3,
            })),
          )
          .onConflictDoNothing();
        if (!team.constantsLocked)
          await tx
            .update(teams)
            .set({ constantsLocked: true, version: team.version + 1 })
            .where(eq(teams.id, team.id));
        const templateRounds = [
          {
            id: "00000000-0000-4000-8000-000000000101",
            name: "Synthetic Round 1",
            order: 1,
          },
          {
            id: "00000000-0000-4000-8000-000000000102",
            name: "Synthetic Round 2",
            order: 2,
          },
        ];
        await tx.insert(rounds).values(templateRounds).onConflictDoNothing();
        await tx
          .insert(criteria)
          .values(
            templateRounds.map((round, index) => ({
              id: `00000000-0000-4000-8000-00000000020${index + 1}`,
              roundId: round.id,
              name: "Synthetic Criterion",
              maxScoreHundredths: 1000,
              order: 1,
            })),
          )
          .onConflictDoNothing();
        await tx
          .insert(judgeAssignments)
          .values({ teamId: team.id, judgeId: "fixture-judge" })
          .onConflictDoNothing();
        await tx
          .insert(eventSettings)
          .values({ id: 1, leaderboardPublic: false })
          .onConflictDoNothing();
      }
    });
    console.log("Synthetic local account and team fixtures are ready.");
  } finally {
    await pool.end();
  }
}

main().catch(() => {
  console.error("Failed to seed the local test database.");
  process.exitCode = 1;
});

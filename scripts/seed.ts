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

class SeedConfigurationError extends Error {}

async function main() {
  const url = process.env.TEST_DATABASE_URL;
  let parsed: URL | undefined;
  try {
    if (url) parsed = new URL(url);
  } catch {
    // Do not include credentials from an invalid connection string in output.
  }
  if (
    !parsed ||
    !["postgres:", "postgresql:"].includes(parsed.protocol) ||
    !["localhost", "127.0.0.1", "[::1]"].includes(parsed.hostname)
  ) {
    throw new SeedConfigurationError(
      "Set TEST_DATABASE_URL to an isolated local PostgreSQL test database.",
    );
  }

  const pool = new Pool({ connectionString: parsed.toString() });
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
          .where(eq(teams.representativeId, "fixture-rep-approved"))
          .for("update");
        if (team.archivedAt || team.approvalStatus !== "APPROVED")
          throw new SeedConfigurationError(
            "Use a fresh approved synthetic team for --event.",
          );
        const templateMembers = Array.from({ length: 6 }, (_, index) => ({
          id: `00000000-0000-4000-8000-00000000001${index}`,
          teamId: team.id,
          name: `Synthetic Member ${index + 1}`,
        }));
        const existingMembers = await tx
          .select()
          .from(members)
          .where(eq(members.teamId, team.id));
        const existingRoster = await tx
          .select()
          .from(roster)
          .where(eq(roster.teamId, team.id));
        if (
          !existingMembers.length &&
          !existingRoster.length &&
          team.version === 1 &&
          !team.constantsLocked
        ) {
          await tx.insert(members).values(templateMembers);
          await tx.insert(roster).values(
            templateMembers.map((member, index) => ({
              teamId: team.id,
              memberId: member.id,
              day: index < 4 ? 0 : index - 3,
            })),
          );
          await tx
            .update(teams)
            .set({ constantsLocked: true, version: team.version + 1 })
            .where(eq(teams.id, team.id));
        } else if (
          !team.constantsLocked ||
          existingMembers.length !== templateMembers.length ||
          existingRoster.length !== templateMembers.length ||
          templateMembers.some(
            (member, index) =>
              !existingMembers.some(
                (existing) =>
                  existing.id === member.id && existing.name === member.name,
              ) ||
              !existingRoster.some(
                (existing) =>
                  existing.memberId === member.id &&
                  existing.day === (index < 4 ? 0 : index - 3),
              ),
          )
        ) {
          throw new SeedConfigurationError(
            "The synthetic club roster has changed. Use a fresh isolated test database for --event.",
          );
        }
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

main().catch((error: unknown) => {
  console.error(
    error instanceof SeedConfigurationError
      ? error.message
      : "Failed to seed the local test database.",
  );
  process.exitCode = 1;
});

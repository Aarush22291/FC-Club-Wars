# Project status

Club Wars is a usable backend development baseline for all three role dashboards and a controlled public leaderboard. This assessment is based on the current source, schema, scripts, tests and recorded phase evidence. The distinction between working development functionality and approved event-ready behavior is important because several provisional policies remain open.

## Implemented feature coverage

| Area                                                     | Status                              | Current source / outstanding scope                                                                                                                                                                              |
| -------------------------------------------------------- | ----------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Optional landing page and routing                        | Implemented baseline                | [app/page.tsx](../src/app/page.tsx), protected layouts and dashboard redirect. Event-specific branding and final UI are separate dashboard work.                                                                |
| Neon Auth and open registration                          | Implemented                         | [auth](../src/server/auth/), [registration](../src/server/services/registration.ts), pending status and provider recovery.                                                                                      |
| Registration verification                                | Implemented with gap                | [reviewApproval](../src/server/services/teams.ts) supports admin decisions and retains review metadata. Kushagr-specific operational account/authority and complete review information need confirmation.       |
| Team dashboard                                           | Implemented                         | [team](../src/app/team/), current team info, constants, day variables, uploads.                                                                                                                                 |
| Four immutable constants + four variables/day, cap eight | Implemented under provisional rules | [teams.ts](../src/server/services/teams.ts) checks in locked transactions, admin override allowed. Timing and pre-attendance completeness remain organizer decisions.                                           |
| Logo                                                     | Implemented                         | Approved rep upload + private authorization-aware proxy. Admin logo replacement endpoint not present.                                                                                                           |
| Admin team CRUD/member editing                           | Implemented with gaps               | [admin team handlers](../src/app/api/admin/teams/) create pending, list, detail, rename, approve/reject, archive, roster corrections and member-name edit. No rep reassignment or additional member fields.     |
| Payment screenshot/review                                | Implemented                         | [payments.ts](../src/server/services/payments.ts): evidence upload, admin review, rejection replacement and private access. Eligibility policy provisional.                                                     |
| Judge management and balanced assignment                 | Partial                             | [judges.ts](../src/server/services/judges.ts) provisions/revokes and stores manual mapping. Automatic equal distribution deferred (low priority).                                                               |
| Round management                                         | Implemented with policy gap         | [rounds.ts](../src/server/services/rounds.ts) create/edit/delete unscored inactive rounds; atomic activation; administrator-defined criteria. Organizer's predefined catalog/maximums not confirmed or seeded.  |
| Day-specific attendance and export                       | Implemented with correction gap     | [attendance.ts](../src/server/services/attendance.ts), [csv.ts](../src/server/services/csv.ts). Snapshot membership remains after roster edits; no explicit snapshot correction endpoint.                       |
| Judge dashboard and active-round scoring                 | Implemented                         | [evaluations.ts](../src/server/services/evaluations.ts) assignment, active-round and criterion validation; no separate admin score edit.                                                                        |
| Re-score and edit past scoring                           | Partial per MoM interpretation      | Versioned replacement for active round; closed round requires reactivation. No revision-by-revision score history.                                                                                              |
| Normalized cumulative rankings /1000                     | Implemented provisionally           | [scoring.ts](../src/server/services/scoring.ts) exact ratios, equal configured rounds, missing zero, descending shared rank. Final weighting, ties and eligibility await approval.                              |
| Dynamic updates                                          | Implemented polling baseline        | [leaderboard.tsx](../src/components/leaderboard.tsx) polls visible tab about once per second; direct GET sees committed values. Production latency/load target and push decision pending.                       |
| Default-private, admin-controlled leaderboard            | Implemented                         | [leaderboard service](../src/server/services/leaderboard.ts) and public/admin view; API enforces privacy, page shell accessible while hidden.                                                                   |
| Runtime DB privileges and checked migrations             | Implemented on development          | [grant script](../scripts/grant-runtime-role.sql), [Drizzle migrations](../drizzle/), [release preflight](../scripts/release-check.ts).                                                                         |
| Secret management                                        | Implemented on development          | [doppler.yaml](../doppler.yaml), dev:doppler, previous environment migrated and verified; original application .env.local removed.                                                                              |
| Hosted deployment and CI execution                       | Pending                             | [CI definition](../.github/workflows/backend-ci.yml) exists; the GitHub repository is configured, while hosted CI results and staging/production deployment remain unverified. See [deployment](DEPLOYMENT.md). |

Current implementation contains 36 route-handler files, 13 application-owned tables and four checked-in migrations. The first three are recorded as applied to development; the additive leaderboard timestamp indexes in migration 0003 await schema review and application. See [API reference](API_REFERENCE.md) for exact HTTP methods.

## Known limitations and engineering work

| Topic                            | Current limitation / decision                                                                                                                                                                                                                                              |
| -------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Representative verification data | Team DTOs omit representative ID/name/email and approval reason. Required organizer verification fields and rejection messaging need an explicit contract.                                                                                                                 |
| Roster identity                  | Members currently have only name, case-insensitive matching within team. Need approved canonical member identifier and fields if distinguishing people with the same name matters.                                                                                         |
| Attendance corrections           | Admin can update live rosters independently of snapshots. No snapshot-membership correction or reset-to-unmarked operation; archived attendance is read-only.                                                                                                              |
| Judge revocation                 | Retained scored assignments cannot be changed; revoked staff cannot score later rounds and current API has no reactivation. Need history-preserving recovery.                                                                                                              |
| Auditability                     | Last reviewer/marker/editor and timestamps retained in applicable tables; generalized audit event log and previous score revisions absent.                                                                                                                                 |
| Operational object cleanup       | Best-effort cleanup checks references and logs deferred deletion; no periodic reconciliation or retention job.                                                                                                                                                             |
| Pagination and traffic           | Current full lists and one-second leaderboard polling with snapshot-keyed local caching and coalesced ranking queries. No pagination, distributed cache, push updates or verified concurrent audience capacity. Score writes use shared event locks and target-team locks. |
| Hosting constraints              | Vercel default payload limits conflict with allowed 5 MiB images; selected host needs upload/download and connection capacity testing.                                                                                                                                     |
| Approval/eligibility             | Approval independent of payment; attendance list includes all active team records and scores/leaderboard eligible approved clubs even without attendance/payment. Organizer eligibility policy unresolved.                                                                 |
| Provider/UI flow                 | Email/password sign-in and signup recovery are integrated. No custom forgot/reset password, verification-management or account settings UI is implemented.                                                                                                                 |
| Public shell                     | /leaderboard is publicly reachable; API and logo access gate actual private data. Hidden view needs manual availability check until board is available.                                                                                                                    |
| Final UX                         | Functional integration pages use basic styles and responsive layouts. Final design, accessibility and user acceptance remain dashboard-owner work.                                                                                                                         |

## Pending decisions and owners

See `club-wars-implementation-plan/06_DECISIONS.md` for detailed D01–D16 proposals and the authoritative approval record.

| Review                     | Decision needed                                                                                                      | Owner(s)                      |
| -------------------------- | -------------------------------------------------------------------------------------------------------------------- | ----------------------------- |
| D01, D14                   | Confirm host, branch/storage/resources, payload limits and retention                                                 | Backend, Aarush, PM           |
| D02, D03, D05, D15         | Required registration/member fields, identity/verification, roster lock timing, payment eligibility and club changes | Kushagr, PM, Aarush           |
| D04, D12                   | Per-day edit cutoff, snapshot correction and attendance export                                                       | Akshay, PM                    |
| D06, D07, D16              | Predefined round criteria/weights, one judge per team and closed-round edits, equal assignment                       | PM, judges, backend           |
| D08, D09, D10, D11         | Normalization denominator, missing scores, rank/ties, private audience and update/load target                        | PM, Abhilash, judges          |
| D13                        | Staff provisioning, revocation/reactivation, destructive operations and retention                                    | Backend, PM                   |
| UX and contract acceptance | Dashboard flow and visual design, error/empty/loading handling, accepted API fields                                  | Rudransh and dashboard owners |

## Verification and phase progression

The `club-wars-implementation-plan/phases/P01_FOUNDATION_HANDOFF.md`, `club-wars-implementation-plan/phases/P02_P04_BACKEND_HANDOFF.md`, and `club-wars-implementation-plan/phases/P05_P06_INTEGRATION_RELEASE_HANDOFF.md` record the following development checks:

- Frozen-lockfile installation, lint, strict types, ten unit tests and a production build.
- Fresh local PostgreSQL HTTP integration covering session and roles, duplicate registration, concurrent roster cap, upload validation/access, payment review, snapshot attendance, round concurrency, judge scope, score bound/edit and private/public behavior.
- Real Neon development smoke across provider, database, private storage and browser UI including mobile, followed by release preflight with restricted DB role, hidden board and no active rounds.
- Local synthetic application-data backup/restore rehearsal and mock-endpoint load harness dry run.
- Subsequent Doppler migration verified the live app with injected variables; the prior application environment file was retired.

These are recorded development results, not claims that production or staging passed. The documentation review independently inspected handler exports, validators, service bodies, schema, migrations, frontend consumers, scripts and tests. All 52 exported HTTP methods across 36 route-handler files were matched to the API catalog. The documentation review also passed `pnpm lint`, `pnpm typecheck`, all ten tests from `pnpm test`, `pnpm build`, and the migration/seed/full `pnpm test:integration` sequence against a fresh temporary local PostgreSQL database with provider and storage stubs. Live development smoke and hosted staging checks were not rerun for the documentation-only change.

The high-severity review remediation subsequently narrowed the auth proxy, hardened registration and server-rendered session reads, made independent score writes concurrent, introduced snapshot-keyed leaderboard caching and fixed dashboard refresh/feedback regressions. The final local quality checks and isolated PostgreSQL integration suite with optional Chrome coverage passed. Live-provider smoke, hosted CI for these changes, live migration and load rehearsal remain pending.

## Remaining path to event release

1. Review this baseline with backend/schema and dashboard owners. Confirm pending event and data decisions and amend the implementation/contracts as required.
2. Complete gaps prioritized by organizers; resolve Vercel or other hosting constraints, recovery and any additional auditing needs.
3. Establish Git repository/CI, stage with isolated Neon environment and Doppler config, run quality and integration checks, then UAT and approved load rehearsal.
4. Obtain owner approvals, production provisioning and migration review. Complete production preflight, staff access and operational readiness. Publish leaderboard only through admin control during the event.

For new contributors, start at [getting started](GETTING_STARTED.md) and [architecture](ARCHITECTURE.md); use [contributing](CONTRIBUTING.md) for future implementation.

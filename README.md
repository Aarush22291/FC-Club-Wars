# FC Club Wars 2027

CLUB WARS is a two-day inter-club showdown organized by The Founders Club, DEI, where clubs work on real problem statements from DEI-incubated start-ups and compete across technical, business, creative, and collaborative segments.

This repository contains the codebase of Next.js operations application for club representatives, administrators, judges and the public leaderboard. The existing backend uses Neon Auth, Neon PostgreSQL, Drizzle, Zod and private Neon Object Storage, with functional dashboard integration screens.

Dashboard developers can use the [typed domain SDK](docs/FRONTEND_INTEGRATION.md#typed-application-sdk) for all implemented application APIs. Core workflows are implemented for development, including registrations and approval, day rosters, evidence review, event operations, scoring, leaderboard visibility, password recovery, representative transfer, in-app notifications, centralized administrative audit history, delegated staff permissions and round completion validation. Event policy signoff, final UX and production release remain pending. See the [current project status](docs/PROJECT_STATUS.md).

## Quick start

Use Node.js >=22 and pnpm 12.30.1. With authorized Doppler access to the development configuration:

```sh
pnpm install --frozen-lockfile
doppler login
doppler setup --no-interactive
pnpm dev:doppler
```

Open [http://localhost:3000](http://localhost:3000) and use /register or /login. The Doppler config selects fc-club-wars/dev; application secrets are injected into Next.js. The former .env.local was retired. See [Getting started](docs/GETTING_STARTED.md) for database setup, account provisioning, test credentials and environment variables.

## Developer handbook

| Document                                             | Contents                                                                           |
| ---------------------------------------------------- | ---------------------------------------------------------------------------------- |
| [Architecture](docs/ARCHITECTURE.md)                 | Stack, folder map, request lifecycle and design decisions                          |
| [Getting started](docs/GETTING_STARTED.md)           | Prerequisites, Doppler, migrations, local development and tests                    |
| [Database](docs/DATABASE.md)                         | Tables, relationships, locks, Drizzle migrations and Neon branches                 |
| [API reference](docs/API_REFERENCE.md)               | All implemented endpoints, payloads, DTOs, roles and errors                        |
| [Authentication](docs/AUTHENTICATION.md)             | Neon sessions, application access, provisioning and approval                       |
| [Business logic](docs/BUSINESS_LOGIC.md)             | Implemented roster, payment, attendance, rounds, judging and leaderboard rules     |
| [Frontend integration](docs/FRONTEND_INTEGRATION.md) | Pages, client utilities, example API calls, forms and errors                       |
| [Contributing](docs/CONTRIBUTING.md)                 | Code patterns, owner coordination, feature/PR and testing workflow                 |
| [Deployment](docs/DEPLOYMENT.md)                     | Environment isolation, proposed Vercel deployment, migration and recovery workflow |
| [Project status](docs/PROJECT_STATUS.md)             | Feature coverage, limitations, decision gates and remaining release work           |

## Quality checks

```sh
pnpm lint
pnpm typecheck
pnpm test
pnpm db:check
pnpm audit --audit-level high
pnpm build
```

With a loopback PostgreSQL connection set in `TEST_DATABASE_URL` whose owner can create disposable databases and roles:

```sh
pnpm test:integration
# Optional browser regression (install Chromium or set PLAYWRIGHT_CHANNEL=chrome)
TEST_BROWSER=1 pnpm test:integration
```

For shared development checks and authorized synthetic Neon smoke, see [Getting started](docs/GETTING_STARTED.md#live-development-checks). For release preparation, see [Deployment](docs/DEPLOYMENT.md#release-preflight).

## Source of truth

The implementation plan and phase records are internal working materials kept outside the Git repository. Contributors can request them from project owners when a task requires them. The committed handbook, application and tests document the present implementation.

- Current implementation: [src](src/), [contracts](src/contracts/), [schema](src/db/schema.ts), [migrations](drizzle/), [tests](tests/).
- Contributor/agent instructions: [AGENTS.md](AGENTS.md), `club-wars-implementation-plan/AGENTS.md`.
- Scope and ownership: `club-wars-implementation-plan/README.md`, `club-wars-implementation-plan/06_DECISIONS.md`, `club-wars-implementation-plan/OPERATOR_RUNBOOK.md`.

Use the implementation and tests to determine current behavior. Confirm proposed event rules with their owners before promoting them to production policy.

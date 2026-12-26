## Club Wars project instructions

Club Wars is a Next.js App Router application for two-day tournament operations. The backend uses Neon Auth, PostgreSQL, Drizzle, Zod, private object storage and Doppler. The current development implementation includes registration/approval, roster, payments, attendance, rounds, judging and leaderboard controls.

Before changing application code:

- Read [README.md](README.md), [Architecture](docs/ARCHITECTURE.md), [Project status](docs/PROJECT_STATUS.md) and the relevant handbook documents.
- When the internal plan is available, review `club-wars-implementation-plan/AGENTS.md`, `club-wars-implementation-plan/01_PROJECT_CONTEXT.md`, `club-wars-implementation-plan/06_DECISIONS.md` and relevant phase evidence. This folder is kept local and excluded from Git. If a decision or phase gate depends on it, obtain the relevant material from the project owner. Rudransh authorized continued implementation using provisional best-practice choices for development. Production deployment and event policy changes require relevant owner approvals.
- Use actual code, shared contracts, schema and tests as source of truth for current behavior. Consult [API reference](docs/API_REFERENCE.md), [Business logic](docs/BUSINESS_LOGIC.md), [Authentication](docs/AUTHENTICATION.md) and [Database](docs/DATABASE.md) for changes to server contracts or invariants. Coordinate with owners before changing business rules or migration history.
- Preserve existing service boundaries, transaction/lock patterns, role checks, validation, version handling and private data projection. Reuse [Frontend integration](docs/FRONTEND_INTEGRATION.md) patterns for UI consumers. Put new browser API operations in the typed domain SDK under `src/lib/api`; bind request types and response schemas to the shared contracts.
- Keep credentials in Doppler and out of source, docs, fixtures and logs. Use isolated synthetic data. See [Getting started](docs/GETTING_STARTED.md) and [Deployment](docs/DEPLOYMENT.md).
- Follow [Contributing](docs/CONTRIBUTING.md), run the local quality and integration commands in README.md, update affected docs/contracts and report actual checks, assumptions and remaining owner gates.

<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

<!-- BEGIN:nextjs-agent-upgrade -->

## Next.js upgrade reminders

Upgrade reminders emitted by this project's installed Next.js CLI during `next dev` or `next build` are part of the `experimental.agentUpgrade` workflow. Follow these reminders' instructions while respecting user instructions declining upgrades.

<!-- END:nextjs-agent-upgrade -->

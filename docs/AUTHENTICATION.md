# Authentication and authorization

The implementation uses Neon Auth for identity and sessions and PostgreSQL for Club Wars access. The application never stores passwords. In the managed provider schema, Neon owns credentials, identities and sessions. The separate `app_users` table owns the app role and active flag; `teams` owns representative approval and ownership.

## Authentication path

| Source                                                                        | Function                                                                                                                                |
| ----------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------- |
| [src/lib/auth-client.ts](../src/lib/auth-client.ts)                           | Browser `createAuthClient()` from `@neon/auth/next`, same-origin provider API                                                           |
| [src/server/auth/neon.ts](../src/server/auth/neon.ts)                         | Lazy server-only `getAuth()`, configured with HTTPS base URL, server cookie secret, silent logging                                      |
| [src/app/api/auth/[...path]/route.ts](../src/app/api/auth/[...path]/route.ts) | Node dynamic catch-all allowlists GET get-session, POST sign-in/email, POST sign-out; bounds request bodies to 64 KiB and checks Origin |
| [src/server/auth/session.ts](../src/server/auth/session.ts)                   | Retrieves identity and resolves live application account/team                                                                           |
| [src/server/auth/policy.ts](../src/server/auth/policy.ts)                     | Role, approval, resource ownership and dashboard destination policy                                                                     |
| [src/server/auth/pages.ts](../src/server/auth/pages.ts)                       | Server-rendered navigation guards                                                                                                       |
| [src/server/auth/optional.ts](../src/server/auth/optional.ts)                 | Optional actor for conditional public content                                                                                           |

The [login form](../src/components/login-form.tsx) calls `clubWarsApi.auth.signIn({email,password})`, which delegates to the Neon client, checks its provider result, and replaces the route with the valid return path or `/dashboard`. SDK-managed cookies identify the session. [SignOut](../src/components/sign-out.tsx) invokes `clubWarsApi.auth.signOut()` and replaces the browser document with the login page on success. Read the provider session with `clubWarsApi.auth.session()` and application access with `clubWarsApi.me().get()`.

For each protected request, `getIdentity()` first checks for the SDK session cookie name using async Next `cookies()`. It then calls the provider SDK `getSession({query:{disableCookieCache:"true"}})` so revoked/expired sessions are rechecked upstream. A valid session yields `Identity {id,name,email}`. `getActor(identity)` looks up the app account and left-joins the representative team. `actorFromAccount` rejects missing or inactive accounts and requires team and approval for a representative. Archived reps are treated as inactive. Session errors other than 401/403 are mapped to an internal error.

This is cookie-based server authentication. The app does not implement a browser bearer-token flow or a separate JWT verification system.

## Role access

| Capability                                                         | Guest / no app role | Pending or rejected REP         | Approved REP                    | ADMIN                                   | JUDGE                                   |
| ------------------------------------------------------------------ | ------------------- | ------------------------------- | ------------------------------- | --------------------------------------- | --------------------------------------- |
| Register an account/team                                           | Yes                 | Same existing registration only | Same existing registration only | Existing role prevents rep registration | Existing role prevents rep registration |
| /api/me and own access status                                      | No                  | Yes                             | Yes                             | Yes                                     | Yes                                     |
| Own team, roster, logo, payment upload                             | No                  | No                              | Yes                             | Admin team routes (own logic)           | No                                      |
| Review/edit/archive teams, review payments/evidence                | No                  | No                              | No                              | Yes                                     | No                                      |
| Configure rounds, attendance, judges and visibility                | No                  | No                              | No                              | Yes                                     | No                                      |
| Read active round                                                  | No                  | No                              | No                              | Yes                                     | Yes                                     |
| Submit evaluation                                                  | No                  | No                              | No                              | No                                      | Assigned eligible team in active round  |
| Notification inbox and mark read                                   | No                  | Yes                             | Yes                             | Yes                                     | Yes                                     |
| Reassign representative, publish announcements, read audit history | No                  | No                              | No                              | Yes                                     | No                                      |
| Private leaderboard preview                                        | No                  | No                              | No                              | Yes                                     | No                                      |
| Published leaderboard                                              | Yes                 | Yes                             | Yes                             | Yes                                     | Yes                                     |

Server-rendered page guards use the SDK server adapter with a read-only cookie context. They validate the session upstream without attempting response-cookie mutations during Server Component rendering. Route handlers and signup retain the mutable SDK context so cookies can be renewed.

Administrative and representative role checks use exact equality. Payment, attendance and judging operations use explicit permission guards. Public/conditional logo access follows the board/ownership/assignment policy in the [API reference](API_REFERENCE.md).

## Registration and approval

1. [register/page.tsx](../src/app/register/page.tsx) submits clubName, repName, email and optionally password to `POST /api/registration`.
2. [registration.ts](../src/server/services/registration.ts) applies PostgreSQL limits anonymous registration to eight attempts per hashed normalized email and 30 attempts per hashed trusted client IP per fixed ten-minute window. No global registration bucket is consulted. Signed-in recovery bypasses anonymous quotas. Production anonymous registration requires a trustworthy client IP from the deployment ingress; unconfigured local development uses the email quota. A signed-in identity must use its own email. Anonymous signup requires a password and a usable token in the Neon signup result.
3. [registerTeam](../src/server/services/teams.ts) inserts a REP app account if none exists and creates its pending team atomically. Existing active REP and same nonarchived club name returns the current team id/status; different club or duplicate representative/name conflicts.
4. If provider signup succeeds but app persistence fails or email verification is needed, the representative can sign in/complete provider verification and retry the app registration. This recovers the split-provider transaction. The registration endpoint does not grant a role from request fields.
5. An admin reviews the latest team version through the approval endpoint. The service records status, optional reason, reviewer and time. The role remains REP; an approved team enables functions that require it.
6. On the next protected request, access reflects current approval. Pending/rejected reps can reach /pending, retrieve /api/me and use the private notification inbox. Team access is denied. The organizer named Kushagr Bhaiya is expected to perform verification; the implementation authorizes active ADMIN accounts generally.

The signed-in registration branch uses the provider name; repName in that request is validated but does not update the managed identity. There is no separate public role elevation. Password reset uses the dedicated provider-backed recovery endpoints described below.

## Password recovery and representative reassignment

The public `/forgot-password` and `/reset-password` screens use [recovery.ts](../src/server/services/recovery.ts) and the typed `clubWarsApi.recovery` operations. Recovery keeps the existing managed Neon Auth identity and does not create an application account or change its privileges.

1. The forgot-password POST validates a normalized email and calls Neon's server SDK `requestPasswordReset` with the fixed `${APP_ORIGIN}/reset-password` return URL. The browser may not supply a redirect. Public replies are always `{accepted:true}` for provider success, an unknown email or provider failure, with safe diagnostics for operators. Input, ingress and rate-limit failures retain their distinct HTTP statuses.
2. Managed Neon Auth creates, delivers and validates the reset link/token. The reset page uses no-store and no-referrer headers, captures its token in browser memory, and removes the query string from browser history. The reset POST forwards the token and new password to Neon `resetPassword`. The application does not persist plaintext tokens or passwords. The caller signs in with the updated password after success.
3. Both POSTs require the exact application Origin and a JSON body no larger than 64 KiB. The existing fixed ten-minute rate buckets are isolated by recovery operation. Request limits are five per normalized-email digest; reset limits are ten per token digest; both operations have a separate 30-per-trusted-IP limit when configured. Production requires the trusted ingress IP. Invalid/expired/used links get 422, throttled reset gets 429, provider reset outage gets 503.

Production operators must configure the intended Neon branch's recovery email delivery and trusted redirect domain and verify the real email-to-token-to-reset flow. Confirm the provider's revoke-sessions-on-password-reset setting so existing provider sessions are invalidated as intended. The authorized Neon development smoke verified a real email delivered by the shared provider to a synthetic representative, the provider callback, successful password change, token replay rejection, invalidation of the previous session, and rejection of the previous password. The development branch has session revocation on reset enabled. Verify these settings and behavior separately on the production branch. Consult [Neon Auth production configuration](https://neon.com/docs/auth/production-checklist) and the [password reset flow](https://www.better-auth.com/docs/authentication/email-password).

An administrator can open the **Representative account** panel in a team's detail screen, verify the intended replacement identity with the organizer, and submit its existing Neon Auth user ID and current team version. The replacement must have a provider identity and either no application account or an available active REP account without any team. An authorized Neon operator must provision a missing identity separately. Staff, inactive or already-linked identities cannot be transferred. [representative.ts](../src/server/services/representative.ts) locks the old/new account rows before the team, rechecks the version and ownership, changes the representative ID and revokes the former application's account in the same transaction. The team ID, approval, roster, payment, attendance, judge assignments and scores are preserved. The former account cannot re-register or regain its access using a still-valid provider session. The transfer is recorded in the administrative audit history.

## Staff provisioning and revocation

Create an authorized provider identity in the target branch first. [scripts/provision.ts](../scripts/provision.ts) reads the direct DB URL, checks `neon_auth."user"` by provider ID and inserts ADMIN or JUDGE. Existing app accounts cause a conflict rather than role replacement. See [getting started](GETTING_STARTED.md) for commands.

The admin judges endpoint allows provisioning existing identities as JUDGE and deactivating them. `revokeJudge` changes `is_active` to false, preserving assignments and historical scores. Future app requests are rejected even if the provider session remains valid. There is no application endpoint for admin provisioning, reactivation, or arbitrary role changes.

### Delegated staff permissions

The `STAFF` application role is provisioned by an active ADMIN for an existing Neon Auth identity. It has no implicit operational permission. `PAYMENTS` grants payment list, evidence and review; `ATTENDANCE` grants day roster, marks and CSV export; `JUDGING` grants active-round details, assigned-team logo access, and scoring only for assigned eligible teams. Permissions may be combined or removed independently. Staff see only permitted dashboard links, and the server enforces permissions even on directly constructed requests. Staff retain access to their own notification inbox while active. JUDGE-targeted notices also reach STAFF with `JUDGING`.

Existing ADMIN and JUDGE accounts retain their previous access. Administrative controls (staff grants, approval, team/member edits, round changes, judge assignments, visibility, notifications publishing, audit history) require ADMIN. Staff changes use the current `version` and an administrator-only PATCH; setting `isActive` false revokes application access immediately. Restoring a delegated staff account uses the same versioned update. Legacy JUDGE revocation remains separate. Existing app accounts cannot be reassigned to a different role through staff provisioning.

`hasPermission` and `requirePermission` in [policy.ts](../src/server/auth/policy.ts) are shared by route guards and services. `getActor` reads the live permission array from the application account, and `lockActor` rechecks it under a shared account lock for transactional mutations. Staff permissions never come from provider session claims or browser input outside the admin management API.

## Utilities and safe usage

| Utility                                      | Usage                                                                                                                                            |
| -------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------ |
| `getIdentity` / `requireIdentity`            | Optional identity or require signed-in provider account, permitting registration before app role exists.                                         |
| `requireActor`                               | Require valid current app account, yields `Me`.                                                                                                  |
| `requireRole(actor, role)`                   | Enforce a specific role or throw FORBIDDEN.                                                                                                      |
| `requireApprovedRepresentative(actor)`       | Require approved REP and obtain trusted teamId.                                                                                                  |
| `requireTeamOwner(actor, teamId)`            | Compare requested resource to approved team; mismatch 404.                                                                                       |
| `optionalActor(request)`                     | Return undefined for absent cookie or 401/403, propagate unexpected outage. Public data paths can skip unnecessary provider requests.            |
| `dashboardPath(actor)`                       | Map ADMIN/JUDGE/approved REP/other REP to /admin, /judge, /team, /pending.                                                                       |
| `pageActor()` / `requireDashboardPage(path)` | React request cache for server-rendering, redirect unauthenticated to /login, forbidden to /access-denied, wrong dashboard to actor destination. |
| `protectedRoute(role,handler)`               | Shared API wrapper for one required role and mutation origin.                                                                                    |
| `lockActor`, `lockTeam`, `lockEvent`         | Recheck access and serialize domain changes inside the transaction.                                                                              |

Example from existing representative handler pattern:

```ts
import { requireApprovedRepresentative } from "@/server/auth/policy";
import { protectedRoute } from "@/server/http/route";
import { jsonData } from "@/server/http/errors";
import { getTeamDetail } from "@/server/services/teams";

export const GET = protectedRoute("REP", async (_request, _params, actor) =>
  jsonData(await getTeamDetail(actor, requireApprovedRepresentative(actor))),
);
```

Do not trust role values from browser data or assume page guards authorize APIs. A mutation needs its own server-side role check, body validation and live transaction-level resource checks. Origin protection in [origin.ts](../src/server/http/origin.ts) compares the actual request Origin to the exact configured value, independent of Host. GET/HEAD/OPTIONS are exempt. Production origin and Neon Auth endpoint must use HTTPS.

## Failure and operational behavior

401 means reauthenticate; 403 includes role, revoked access and approval restrictions. Ownership checks may return 404 to avoid disclosure. Provider account/session failures need operational diagnosis using safe errors. Review [API errors](API_REFERENCE.md#error-handling) for the exact cases and [deployment](DEPLOYMENT.md) for per-environment trusted origins, secrets and managed Auth recovery.

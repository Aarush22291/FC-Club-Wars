# Frontend integration

The current App Router UI is a functional integration baseline. Dashboard owners can replace or extend components while preserving authenticated server flows and shared backend contracts. [API reference](API_REFERENCE.md) is the endpoint catalog; [business logic](BUSINESS_LOGIC.md) explains the transitions, locks and eligibility constraints.

## Screen and API map

| Page                                 | Main implementation                                                                                                                    | Data/operations                                        |
| ------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------ |
| /                                    | [app/page.tsx](../src/app/page.tsx)                                                                                                    | Basic public home links                                |
| /register, /login                    | [register](../src/app/register/page.tsx), [login](../src/app/login/page.tsx)                                                           | POST registration and Neon email auth                  |
| /dashboard, /pending, /access-denied | [dashboard](../src/app/dashboard/page.tsx), [pending](../src/app/pending/page.tsx), [access denied](../src/app/access-denied/page.tsx) | Server access routing and status                       |
| /team, /team/settings                | [team-summary.tsx](../src/components/team-summary.tsx)                                                                                 | Team details, logo/payment upload                      |
| /team/roster                         | [team-roster.tsx](../src/components/team-roster.tsx)                                                                                   | Constant and variable rosters                          |
| /admin, /admin/teams                 | [admin index](../src/app/admin/page.tsx), [admin teams](../src/app/admin/teams/page.tsx)                                               | Team list, creation, pending payment review            |
| /admin/teams/{id}                    | [admin-team.tsx](../src/components/admin-team.tsx) and shared TeamRoster                                                               | Review, edit, archive, roster/member corrections       |
| /admin/rounds                        | [rounds/page.tsx](../src/app/admin/rounds/page.tsx)                                                                                    | Create/edit/remove rounds and activate/deactivate      |
| /admin/attendance                    | [attendance/page.tsx](../src/app/admin/attendance/page.tsx)                                                                            | Day roster, marks, CSV                                 |
| /admin/judges                        | [judges/page.tsx](../src/app/admin/judges/page.tsx)                                                                                    | Judge provisioning/revocation, full assignment mapping |
| /judge                               | [judge-dashboard.tsx](../src/components/judge-dashboard.tsx)                                                                           | Active round and assigned teams                        |
| /judge/teams/{id}                    | [score-editor.tsx](../src/components/score-editor.tsx)                                                                                 | Current criteria, saved scores, submit/edit            |
| /leaderboard, /admin/leaderboard     | [leaderboard.tsx](../src/components/leaderboard.tsx)                                                                                   | Public/private board and admin toggle                  |

The protected admin, team, judge and pending layouts call `requireDashboardPage`, so nested routes receive consistent authorization. Use server layouts for coarse access and let resource APIs enforce domain rules. The current styling lives in [globals.css](../src/app/globals.css), with reusable responsive table, button and feedback classes.

## Shared types and API utilities

Import DTOs using type-only imports from [contracts/models.ts](../src/contracts/models.ts). Zod input validators from [contracts/validation.ts](../src/contracts/validation.ts) are client-safe if needed for immediate form feedback. Use them alongside server validation. TypeScript is strict and the `@/*` alias resolves to the src directory.

[src/lib/api-client.ts](../src/lib/api-client.ts) provides:

- `api<T>(path, init?)` — uses same-origin credentials, no-store, unwraps `{data}`, handles 204 and throws typed `ClientApiError` with status/code/message/fieldErrors. A network failure uses status 0. An aborted request remains abortable.
- `jsonRequest(method, body?)` — creates a RequestInit with method and JSON headers/body where needed.
- For multipart pass FormData directly, so the browser sets the boundary. For images and CSV use raw browser requests and standard elements, since `api<T>` expects JSON.

Example typed read and versioned mutation:

```ts
import type { DayRoster, TeamDetail } from "@/contracts/models";
import { api, jsonRequest } from "@/lib/api-client";

export async function addDayOneMember(name: string): Promise<DayRoster> {
  const team = await api<TeamDetail>("/api/teams/me");
  return api<DayRoster>(
    "/api/teams/me/roster/variable",
    jsonRequest("POST", {
      day: 1,
      member: { name },
      version: team.version,
    }),
  );
}
```

A JSON response's version should replace obsolete local values, or trigger re-fetch of the affected resource. Team version is shared across all roster and attendance edits; member, round, payment and evaluation versions are independent. Avoid submitting an outdated pending version from a cached form.

## Loading, errors and mutations

[api-state.tsx](../src/components/api-state.tsx) supplies the existing primitives:

| Utility/component                                   | Behavior                                                                                                                                                                                                                                    |
| --------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `useApi<T>(path or null, retainOnError?, initial?)` | Fetches on path/revision change, aborts stale requests on cleanup, returns data, error, loading, refresh and pagination/ETag metadata. Refresh resolves after the requested result has committed to React state. null disables the request. |
| `useMutation(onSuccess?)`                           | Exposes pending, error, saved and async run(task). A ref blocks duplicate submission, and success refresh is awaited before unlocking the form. run resolves to boolean.                                                                    |
| `FetchState`                                        | Loading status, error and Retry button. Pass loading/error/onRetry plus result content.                                                                                                                                                     |
| `ErrorNotice`                                       | Alert message, field error list and a Sign in again link on 401.                                                                                                                                                                            |
| `Feedback`                                          | ErrorNotice plus Saved status.                                                                                                                                                                                                              |

Example reusable client screen:

```tsx
"use client";

import type { TeamDetail } from "@/contracts/models";
import {
  Feedback,
  FetchState,
  useApi,
  useMutation,
} from "@/components/api-state";
import { api, jsonRequest } from "@/lib/api-client";

export function AddMemberForm() {
  const source = useApi<TeamDetail>("/api/teams/me");
  const mutation = useMutation(source.refresh);

  return (
    <FetchState {...source} onRetry={source.refresh}>
      {source.data && (
        <form
          onSubmit={async (event) => {
            event.preventDefault();
            const form = event.currentTarget;
            const name = String(new FormData(form).get("name") ?? "");
            const team = source.data!;
            if (
              await mutation.run(() =>
                api(
                  "/api/teams/me/roster/variable",
                  jsonRequest("POST", {
                    day: 1,
                    member: { name },
                    version: team.version,
                  }),
                ),
              )
            ) {
              form.reset();
            }
          }}
        >
          <label>
            Day 1 variable member <input name="name" required maxLength={120} />
          </label>
          <button disabled={mutation.pending || source.loading}>
            Add member
          </button>
          <Feedback {...mutation} />
          <button type="button" onClick={source.refresh}>
            Reload roster
          </button>
        </form>
      )}
    </FetchState>
  );
}
```

This illustrates API usage, with additional capacity and attendance lock affordances shown in the actual TeamRoster component. On VERSION_CONFLICT refresh the resource, show the updated state and let the user reapply their intent. On 422 render field errors; on 409 CONSTANT_LOCKED/HISTORY_CONFLICT, show why the action is unavailable. 401 requires reauthentication and approval/assignment errors require an operator or state change. Never treat a failed submission as saved.

For role-dependent UI consume `GET /api/me` when already in a client component or use `pageActor()` on the server. Keep credentials in SDK flows:

```ts
import { authClient } from "@/lib/auth-client";

const signIn = (email: string, password: string) =>
  authClient.signIn.email({ email, password });
const signOut = () => authClient.signOut();
```

Check the SDK result for errors and navigate/refresh after success, as the login and sign-out implementations do. Use the same exact origin as the running app and let the browser attach the cookie/Origin. No need to read the session cookie from JavaScript.

## Initial data and pagination

Protected page entry points call requireDashboardPage on each server-rendered navigation and seed their client hooks with initial service DTOs. The judge dashboard reads the active round, assigned teams and evaluations together via /api/judge/dashboard. Admin team and pending-payment screens use explicit bounded pages. Other consumers that need complete event collections follow X-Next-Offset through the shared client. The full assignment editor retains the ETag and sends If-Match; round activation sends the target version and expected active round.

## Specific dashboard integrations

### Team roster and uploads

Read TeamDetail once for the lock flags and both days' rosters. Use TeamRoster for the representative endpoint; AdminTeam supplies the already-fetched TeamDetail and refresh callback to TeamRosterEditor, preserving the selected day and feedback across updates. Keep exactly four constants in the submission, use the relevant day's roster, and use the latest team version. Use `useConfirmation()` from [confirmation.tsx](../src/components/confirmation.tsx) and await the boolean result before a constant lock, destructive action or discarding a draft. The root provider supplies a native keyboard-accessible modal. Handle File input with multipart and refresh the team detail after upload. Image URL is relative; use an unoptimized Next Image (as Leaderboard does) or normal browser image with same-origin requests.

### Admin operations

Use GET /api/admin/teams?approvalStatus=PENDING for registrations and GET /api/admin/payments?status=PENDING for review. Verify payment screenshot with the authorized evidence link before sending review. Day attendance read supplies available members and team version. Submit only changed marks and allow UNMARKED display. Use a normal link to /api/admin/attendance/export?day=1 for browser download. Round activation is a distinct action. Judge assignment PUT sends the complete desired mapping, including unaffected entries.

### Judge evaluation editor

The actual ScoreEditor fetches current round and evaluations for its ID. Display criterion max values and pre-fill an existing evaluation. Submit all scores, with version only when editing existing evaluation. Refresh on success and after active round changes. A stale round can close between form load and submit; handle ROUND_INACTIVE and load the new active round. Never calculate the official cumulative score in the browser.

### Leaderboard

Subscribe via GET /api/leaderboard using `LeaderboardEntry` and board visibility/update metadata. The public and admin component uses quiet background refresh while document.visibilityState is visible, with a settled request before the next periodic refresh. Transient errors preserve the last received board and retry with bounded exponential backoff. It handles LEADERBOARD_PRIVATE by showing unavailable with a manual availability check. Display safe logoUrl/name/rank/score, format score to two decimals and retain backend ordering. Admin toggle is PATCH /api/admin/settings/leaderboard. Avoid caching private board entries outside the current component; use the server response on refresh.

## Extending UI safely

Keep app API calls same-origin. Avoid importing `src/db`, `src/server` or provider secrets into client modules. Reuse hooks and DTOs where possible. Coordinate any new response fields with server owners, preserve role-specific projections, handle loading/empty/errors, design for mobile and test navigation guards, stale data and all event states. See [contributing](CONTRIBUTING.md) for test expectations and [project status](PROJECT_STATUS.md) for remaining UI work.

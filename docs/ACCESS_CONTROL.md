# Access control

How the cms-template decides what a user can see and do. Three independent gates that compose into one chain per request:

1. **User type** — "Can you reach this kind of page at all?" Provided by IDAM at login.
2. **Case access — capacity and party** — "On this specific case, what capacity do you hold, and which party are you?" Two lookups with disjoint authorities: capacity (case roles) from the Role Assignment Service (RAS); party membership from the service-owned `case_party` table. Both looked up per request.
3. **Field access** — "Given those role(s) and party membership, which rows and columns can you read or write?" Enforced by Postgres RLS and masking views. Detail in [`CASE_FIELD_ACCESS.md`](CASE_FIELD_ACCESS.md).

One question, one authority:

| Question | Authority | Mechanism |
|---|---|---|
| Can user U reach this kind of page? | IDAM | `userType` |
| Can user U open case C, and as what capacity? | RAS | case roles: `[CREATOR]`, `[SPONSOR]` |
| Which party on case C is user U? | **service** | `case_party` table, resolved per request into `app.party_ids` |
| What rows/columns can that capacity + party see? | Postgres | RLS: roles for columns/capacity rows, party ids for party rows |

Composition is AND-shaped and default-deny in both directions: a `[SPONSOR]` grant with no `case_party` row matches no party-tagged rows; a `case_party` row with no `[SPONSOR]` grant never passes gate 2's role check on the page guards. Case roles carry *capacity* only and are **never numbered** — which sponsor a user is is data the service owns, not a role. See [`role-rework/SPECIFICATION.md`](role-rework/SPECIFICATION.md).

Each gate is a narrowing filter that runs only after the previous one passed. **Only gate 3 ever touches user data; the first two decide whether gate 3 runs at all.** That separation is what keeps the database layer identity-free — policies reference roles, never user ids.

## The three gates

| Gate | Question | Authority | Input → Output | Granularity | Failure mode |
|---|---|---|---|---|---|
| 1. User type | "Authenticated? Citizen, solicitor, or caseworker?" | IDAM (OIDC) | IDAM roles → `userType` | URL / page | `302 /login` (anonymous), `403 _errors/forbidden` (wrong type) |
| 2. Case access | "What capacity on this case, and which party?" | RAS — `resolveRolesForCase(userId, caseId)` (capacity) + local `case_party` (membership) | `(userId, caseId)` → `caseRoles[]` + `partyIds[]` | Case | `404` (case not visible); empty role list → gate 3 sees no case-level grants; role without party row → capacity-level access only, no party rows |
| 3. Field access | "What rows and columns can these roles/parties read/write?" | Postgres RLS + masking views (see [`CASE_FIELD_ACCESS.md`](CASE_FIELD_ACCESS.md)) | `userRoles[]` + `partyIds[]` → permitted rows/columns | Row + field | Silent empty result on reads; `PrismaClientKnownRequestError` on disallowed writes |

Sequence through one request to `GET /caseworker/case/CMS-1`:

```
Browser              cms-template              IDAM            RAS         Postgres
   │   GET /caseworker/case/CMS-1
   ├──────────────────►│
   │                   │  setUser()           — req.user from session
   │                   │  requireRole("caseworker")            ── Gate 1
   │                   │    anonymous?       → 302 /login
   │                   │    wrong userType?  → 403 _errors/forbidden
   │                   │  prismaClient()
   │                   │    case.findUnique({ reference: "CMS-1" })
   │                   │    ─────────────────────────────────────────►│
   │                   │    ◄─────────── { id: uuid } ─────────────────┤
   │                   │    resolveRolesForCase(userId, uuid)  ── Gate 2 (capacity, RAS)
   │                   │    ───────────────►│
   │                   │    ◄── ["[CREATOR]"] ┤
   │                   │    caseParty.findMany({ caseId, userId }) ── Gate 2b (party, local)
   │                   │    ─────────────────────────────────────────►│
   │                   │    ◄─────────── [{ id: partyUuid }] ──────────┤
   │                   │    roles = ["CASEWORKER", "[CREATOR]"], parties = [partyUuid]
   │                   │    withCase(user, uuid, fn) ────────────────►│
   │                   │      BEGIN
   │                   │      set_config('app.user_id',    userId)
   │                   │      set_config('app.case_id',    uuid)
   │                   │      set_config('app.user_roles', 'CASEWORKER,[CREATOR]')
   │                   │      set_config('app.party_ids',  partyUuid)
   │                   │      handler runs SELECT/INSERT/...  ── Gate 3 (RLS + masking)
   │                   │      COMMIT
   │                   │    ◄────────────────────────────────────────────┤
   │◄──────────────────┤
```

## Role vocabulary

`app.user_roles` is a single comma-separated string. The database doesn't distinguish IDAM-derived roles from case roles — both are just strings the policies compare against. The application uses a textual convention so code reviews, audit-log searches, and policy authors can tell them apart at a glance:

| Convention | Origin | Examples |
|---|---|---|
| `SCREAMING_SNAKE` | Gate 1 — the user's `userType` uppercased | `CITIZEN`, `SOLICITOR`, `CASEWORKER` |
| `[SCREAMING_SNAKE]` | Gate 2 — case role returned by RAS (capacity only, **never numbered**) | `[CREATOR]`, `[SPONSOR]` |
| uuid | Gate 2b — `case_party.id` rows for (user, case), in `app.party_ids` | `9f3c…`, `a1b2…` |

Case roles are **capacity**: "you are a sponsor on this case". Party identity — *which* sponsor a user is — must **not** be encoded in role names; it lives in the service-owned `case_party` table and is passed to the database as `app.party_ids`, separate from `app.user_roles`. Numbered roles (`[SPONSOR_1]`) are forbidden: they smuggled row-membership into the role vocabulary and capped the party count at configuration time. See [`role-rework/SPECIFICATION.md`](role-rework/SPECIFICATION.md).

The brackets are part of the string the database receives — `app.user_roles` for a citizen on their own case looks like `CITIZEN,[CREATOR]`. Bracket-wrapping is a naming convention, not syntax interpreted by Postgres.

Policy authors pick whichever granularity their rule needs:

```sql
-- Only the sponsor whose case_party id tags the row sees it (party membership)
USING (case_id = app_case() AND party_id = ANY(app_parties()))

-- A capacity-tagged row (e.g. caseworker-only notes): match on role
USING (case_id = app_case() AND role = ANY(app_roles()))

-- A column visible to any caseworker, on any case
column_role_access (table_name, column_name, role,         crud)
  VALUES        ('case_data', 'date_of_birth', 'CASEWORKER', 'R')

-- A row visible only to caseworkers
USING (case_id = app_case() AND 'CASEWORKER' = ANY(app_roles()))
```

A single user typically carries one IDAM-derived role and zero-or-more case roles per case. The same person can have **different** case roles on different cases (citizen on case A as `[CREATOR]`, on case B as `[SPONSOR]`); RAS is re-consulted per request. Their party membership on each case is resolved separately from `case_party`.

## Per-gate detail

### Gate 1 — User type (IDAM)

| | |
|---|---|
| **What** | Authenticate the request and derive a canonical `userType` from the IDAM role list. |
| **Where** | `src/libs/oidc/` — `setupOidcClient` (boot), `setUser` (request), `requireRole` (per-route guard), `deriveUserType` (mapping). |
| **Source of truth** | IDAM. In local dev / E2E this is the `rse-idam-simulator`. |
| **Mounted as** | `app.use(setUser())` globally; `requireRole(...)` per-route in the handler array. |
| **`req` shape after** | `req.user: CmsUser` (`sub`, `email`, `name`, `userType`, `idamRoles`, `accessToken`, `idToken`, `refreshToken`). |
| **Failure modes** | Anonymous → `302 /login?returnTo=...`. Wrong `userType` → `403 _errors/forbidden`. Unrecognised IDAM roles → `deriveUserType` throws, request returns 500. |

`deriveUserType` mapping (full table in [`ticket-3/SPECIFICATION.md`](ticket-3/SPECIFICATION.md) §1):

| IDAM role present | `userType` |
|---|---|
| `caseworker-cms-solicitor` | `solicitor` |
| `caseworker-cms` (and not `…-solicitor`) | `caseworker` |
| `citizen` | `citizen` |

The `userType` is what gate 1 contributes to `app.user_roles` — uppercased to `CITIZEN` / `SOLICITOR` / `CASEWORKER`. The raw `idamRoles` list stays on `req.user` for handler use but is **not** passed verbatim to the database.

### Gate 2 — Case access: capacity (RAS) + party (`case_party`)

| | |
|---|---|
| **What** | Return the case-level *capacity* the user holds (case roles) and *which party* they are on the case. |
| **Where** | Capacity: `src/libs/ccd-client/role-resolver.ts` — `resolveRolesForCase(...)`. Party: `prismaClient()` reads `case_party` by `(caseId, userId)`. |
| **Source of truth** | Capacity — RAS (case roles cached on the session). Party membership — the service-owned `case_party` table, read unscoped per request. Disjoint authorities. |
| **Mounted as** | Both resolved in `prismaClient()` middleware before opening `withCase`. |
| **Output convention** | Capacity strings are bracket-wrapped and **never numbered** (`[CREATOR]`, `[SPONSOR]`). Party membership is a list of `case_party.id` uuids → `app.party_ids`. Empty role list → only the gate-1 user-type role applies; empty party list → no party-tagged rows are visible. |
| **Failure modes** | Case not found by the unscoped `case.findUnique` lookup → middleware skips `withCase` and the handler 404s. RAS returns empty → user gets only `CASEWORKER` / `SOLICITOR` / `CITIZEN` access. **Role without a party row → capacity-level access only, no party rows.** Ordering invariant: party rows are committed before the RAS grant; on removal, the role is revoked before the party row is deleted — either half missing fails closed. |

The `(userId, caseId)` lookups happen **before** `withCase` opens, so they run against the unscoped client. The reference→uuid lookup and the `case_party` read are the identity-aware steps of the chain; everything downstream is role/party-only.

A local `case_user_role` table is one valid source for `resolveRolesForCase` to consult — useful for citizen-owned capacities (`[CREATOR]`, `[SPONSOR]`) that don't live in RAS. The implementation may merge multiple sources. Party *identity* is never one of them — that is `case_party`, resolved separately.

### Gate 3 — Field access (RLS + masking views)

| | |
|---|---|
| **What** | Enforce row-level and column-level access using only the role list set on `app.user_roles`. |
| **Where** | `prisma/db-access.sql` (generated from `prisma/schema.prisma` annotations). Detail in [`CASE_FIELD_ACCESS.md`](CASE_FIELD_ACCESS.md). |
| **Source of truth** | Postgres — RLS policies, masking views, INSTEAD OF triggers, the `column_role_access` seed. |
| **Mounted as** | Implicit. `withCase()` opens a transaction, sets `app.user_id` / `app.case_id` / `app.user_roles` / `app.party_ids`, and every query inside the callback runs through the policies. |
| **Input** | `app.user_id`, `app.case_id`, `app.user_roles`, `app.party_ids`, `app.bypass_rls`. Set per transaction; commit / rollback clears them. |
| **Failure modes** | Row filtered by RLS → absent from `findUnique`/`findMany` results. Column filtered by view → returned as `NULL`. Disallowed write → `PrismaClientKnownRequestError` from policy or INSTEAD OF trigger. |

Gate 3 is the only gate that sees roles. It does not — and must never — read `app.user_id` from a policy. The user id exists in session vars only so the audit trigger can record "who did this?" alongside "in what capacity?".

## Composition in one request

The middleware that chains gates 2+3 is `prismaClient()` at `src/middleware/prisma-client.ts`. Gate 1 lives in `requireRole(...)` mounted per-route. Final shape (after ticket 4 supplies real RAS results):

```ts
export function prismaClient(): RequestHandler {
  return async (req, res, next) => {
    const caseRef = req.params.caseRef;
    const user = req.user;
    if (!caseRef || !user) return next();

    // Resolve the case reference to a uuid via an unscoped lookup. RLS still
    // enforces every read/write inside withCase().
    const caseRow = await prisma.case.findUnique({
      where: { reference: caseRef },
      select: { id: true }
    });
    if (!caseRow) return next();   // → 404 in the handler

    // Gate 1's contribution — user type uppercased.
    const userTypeRole = user.userType.toUpperCase();   // CITIZEN | SOLICITOR | CASEWORKER

    // Gate 2's contribution — bracketed case roles from RAS (capacity).
    const caseRoles = await resolveRolesForCase(user.sub, caseRow.id);

    // Gate 2b — the caller's case_party rows on this case (membership).
    // Service-owned local truth: one indexed unscoped read, no network call.
    const partyIds = (
      await prisma.caseParty.findMany({ where: { caseId: caseRow.id, userId: user.sub }, select: { id: true } })
    ).map((p) => p.id);

    // Union for the DB. Comma-joined inside withCase().
    const roles = [userTypeRole, ...caseRoles];

    await withCase({ id: user.sub, roles, parties: partyIds }, caseRow.id, async (db) => {
      req.db = db;
      // ... wait for response to finish (gate 3 enforces on every db.* call)
      next();
    });
  };
}
```

Ordering inside a handler's middleware array:

```ts
export const GET = [
  requireRole("caseworker"),   // Gate 1
  prismaClient(),              // Gates 2 + 3
  requireCaseState("DRAFT"),   // Routing concern (not a gate — see below)
  handler
];
```

`requireCaseState` is **not** an access-control gate. It reads `req.db` (already RLS-scoped) and 409s when a case is in the wrong state — a routing decision ("this page doesn't make sense in state X"), not a permission decision. It runs after `prismaClient()` precisely so the case lookup it does is itself subject to gate 3.

## Worked examples

A `Case` model with `first_name` and `last_name` visible to `[CREATOR]` and `CASEWORKER`, `date_of_birth` visible only to `[CREATOR]`. Seed:

```sql
INSERT INTO column_role_access VALUES
  ('case_data', 'first_name',    '[CREATOR]',  'R'),
  ('case_data', 'first_name',    'CASEWORKER', 'R'),
  ('case_data', 'last_name',     '[CREATOR]',  'R'),
  ('case_data', 'last_name',     'CASEWORKER', 'R'),
  ('case_data', 'date_of_birth', '[CREATOR]',  'R');
```

| Request | `userType` | RAS returns | `app.user_roles` | `app.party_ids` | Sees `date_of_birth`? | Sees a party-tagged statement? | Notes |
|---|---|---|---|---|---|---|---|
| Citizen Alex on their own case | `citizen` | `["[CREATOR]"]` | `CITIZEN,[CREATOR]` | `''` | yes | n/a | `[CREATOR]` matches the seed row |
| Caseworker Harper on the same case | `caseworker` | `[]` | `CASEWORKER` | `''` | no | no | `CASEWORKER` is not in the `date_of_birth` seed |
| Sponsor Sam on this case | `citizen` | `["[SPONSOR]"]` | `CITIZEN,[SPONSOR]` | `sam-party-uuid` | no | only their own | `[SPONSOR]` grants no `case_data` column; the statement row is filtered by `party_id = ANY(app_parties())` |
| Sponsor Sam **before** their party row exists | `citizen` | `["[SPONSOR]"]` | `CITIZEN,[SPONSOR]` | `''` | no | **no** | deny-by-default: a `[SPONSOR]` grant with no `case_party` row matches no party-tagged rows |
| Caseworker Harper on a case where she's also the [CREATOR] | `caseworker` | `["[CREATOR]"]` | `CASEWORKER,[CREATOR]` | `''` | yes | n/a | `[CREATOR]` grants `date_of_birth`; `CASEWORKER` grants the other two — both apply |

To give every caseworker default visibility on `date_of_birth` across all cases, add a single seed row — no policy change required:

```sql
INSERT INTO column_role_access VALUES
  ('case_data', 'date_of_birth', 'CASEWORKER', 'R');
```

That's the value of keeping the gate-3 layer role-agnostic: `CASEWORKER` and `[CREATOR]` are just strings to the policy planner; granting "all caseworkers see this column" is a one-row INSERT.

## Related

- [`PROJECT_SPECIFICATION.md`](PROJECT_SPECIFICATION.md) — product-level role model (user roles, case roles, journey)
- [`CASE_FIELD_ACCESS.md`](CASE_FIELD_ACCESS.md) — gate 3 in depth (RLS policies, masking views, INSTEAD OF triggers, audit trail, the Prisma generator)
- [`ticket-3/SPECIFICATION.md`](ticket-3/SPECIFICATION.md) — gate 1 implementation (login flow, `requireRole`, `requireCaseState`)
- [`role-rework/SPECIFICATION.md`](role-rework/SPECIFICATION.md) — gate 2 split into capacity (`[SPONSOR]`) + party membership (`case_party`)
- Ticket 4 (TBD) — gate 2 implementation (real RAS integration, role-union wiring in `prismaClient`)

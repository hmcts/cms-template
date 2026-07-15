# Role rework — single `[SPONSOR]` capacity + party membership

Replace the numbered case roles `[SPONSOR_1]` / `[SPONSOR_2]` with a single `[SPONSOR]` case role plus a service-owned party-membership table. Case roles go back to meaning *capacity* ("you are a sponsor on this case"); *which* sponsor a user is becomes data the service owns (`case_party`), mirroring the model pcs-api uses in the decentralised CCD world and removing the fixed two-sponsor ceiling.

## Motivation

The number in `[SPONSOR_1]` is not a capacity. The two roles carry identical column grants everywhere (`@access`, `AuthorisationCaseField`, CCD event auths); the suffix only ever discriminates *rows* — i.e. it encodes party membership, which is identity-shaped data smuggled into the role vocabulary. Consequences today:

- The party count is capped by configuration: adding a third sponsor means a new RAS role pattern, new CCD authorisation rows, new `@access` entries, new seed rows, and code changes in every place that enumerates the family (`SPONSOR_ROLES` constants in `statement.ts`, `index.ts`, `sponsor.ts`).
- Every consumer must handle a role *family* rather than a role (`sponsorRole()` slot-picking in `statement.ts:39-41`).
- RAS is made to answer two different questions with one string: "can this user touch this case, as what?" and "which slice of the case is theirs?".

## Target model

The three gates survive unchanged in spirit. Gate 2 splits into two lookups with disjoint authorities, and gate 3 gains a second discriminator:

| Question | Authority | Mechanism |
|---|---|---|
| Can user U reach this kind of page? | IDAM | `userType` (unchanged) |
| Can user U open case C, and as what capacity? | RAS | case roles: `[CREATOR]`, `[SPONSOR]` |
| Which party on case C is user U? | **service** | `case_party` table, resolved per request |
| What rows/columns can that capacity + party see? | Postgres | RLS: roles for columns/capacity rows, **party ids for party rows** |

Composition is AND-shaped and default-deny in both directions: a `[SPONSOR]` grant with no `case_party` row matches no party-tagged rows; a `case_party` row with no `[SPONSOR]` grant never gets past gate 2's role check on the page guards.

Role vocabulary after the rework:

| Convention | Origin | Examples |
|---|---|---|
| `SCREAMING_SNAKE` | Gate 1 — userType | `CITIZEN`, `SOLICITOR`, `CASEWORKER` |
| `[SCREAMING_SNAKE]` | Gate 2 — RAS case role (capacity only, never numbered) | `[CREATOR]`, `[SPONSOR]` |
| uuid | Gate 2b — `case_party.id` rows for (user, case) | `app.party_ids` session var |

### Rejected alternatives

- **Synthetic numbered roles derived locally** (RAS grants `[SPONSOR]`, resolver emits `[SPONSOR_1]` from a local table): minimal DB change but keeps the numbered vocabulary in policies and seeds — the mapping's source moves, its shape doesn't. Acceptable stepping stone; not the target.
- **Party discriminator in RAS assignment attributes**: RAS attributes aren't designed as party slots (AM uses `organisationId` for group access, not party identity), and the service still needs an attribute→data mapping — same coupling, bent abstraction.

## Changes by layer

### 1. Database primitives (`prisma/bootstrap.sql`)

- New helper, alongside `app_roles()`:

  ```sql
  CREATE OR REPLACE FUNCTION app_parties() RETURNS uuid[] LANGUAGE sql STABLE AS $$
    SELECT coalesce(
      string_to_array(NULLIF(current_setting('app.party_ids', true), ''), ',')::uuid[],
      ARRAY[]::uuid[]
    )
  $$;
  ```

- `audit_case_scoped_table()`: record the acting party alongside the acting roles — insert `app_parties()` into a new `case_event.actor_parties uuid[]` column. Forensics keep both "in what capacity?" (`actor_roles`) and "as which party?" (`actor_parties`), which the numbered roles previously gave us for free.
- Update the session-var comment block (`app.party_ids` joins `app.case_id` / `app.user_roles` / `app.user_id` / `app.bypass_rls`).

### 2. Prisma schema (`prisma/schema.prisma`)

New model — the party index:

```prisma
/// @case-scoped
model CaseParty {
  id     String @id @default(uuid()) @db.Uuid
  caseId String @map("case_id") @db.Uuid

  /// Party role within the case. Only 'SPONSOR' today.
  role String
  /// Display/order slot (Sponsor 1 of 2). Not an access-control input.
  rank Int

  /// IDAM uid of the member. Written by the creator at sponsor-selection
  /// time; read by the resolver (unscoped) to compute app.party_ids.
  /// @access CREATOR:CR
  userId String @map("user_id")

  case Case @relation(fields: [caseId], references: [id], onDelete: Cascade)

  @@unique([caseId, role, rank])
  @@unique([caseId, role, userId])
  @@index([userId])
  @@map("case_party")
}
```

Notes:
- `organisationId` is deliberately **not** added yet (out of scope, see below) — the model extends to org-membership by adding a nullable column, exactly as pcs-api's `LegalRepresentativeEntity` does.
- `@@unique([caseId, role, userId])` prevents one user holding two sponsor slots on the same case, which kills the `sponsorRole()` "prefer SPONSOR_1" ambiguity by construction.
- The resolver reads this table on the **unscoped** client before `withCase()` opens (same as the existing `case.findUnique` reference lookup — it is the identity-aware step of the chain). `@case-scoped` RLS still applies to handler reads via `req.db`.

Changed models:

- `SupportingStatement`: `role String /// @row-role` → `partyId String @map("party_id") @db.Uuid /// @row-party`, with a real FK to `CaseParty` and indexes updated to `([caseId, partyId])`. Add `@@unique([caseId, partyId])` — one statement per party — turning `saveStatement`'s read-then-write into a true upsert.
- `Application`: **drop `sponsor1UserId` / `sponsor2UserId`**. Sponsor selection writes `CaseParty` rows instead. Keeping the columns would re-create the split-brain the rework removes (party membership stored in two places).
- `Case`: add `parties CaseParty[]`.
- `CaseEvent`: add `actorParties String[] @map("actor_parties") @db.Uuid`.
- All `@access SPONSOR_1:R,SPONSOR_2:R` annotations collapse to `@access SPONSOR:R` (on `Application.experience`, `Applicant.firstName`, `Applicant.lastName`). The `column_role_access` seed halves accordingly — column grants are keyed by capacity, as they always effectively were.

### 3. Generator (`src/libs/prisma-db-access-generator`)

- `parse-annotations.ts`: new field annotation `@row-party`. At most one per model; mutually exclusive with `@row-role` (error if both). `@row-role` stays — it remains the right tool for capacity-tagged rows (e.g. caseworker-only notes).
- `emit-policies.ts`: `@row-party` appends `<col> = ANY(app_parties())` to every policy on the model (where `@row-role` appends `<col> = ANY(app_roles())`).
- Snapshot fixtures: add a `@row-party` fixture; update existing snapshots (`vitest -u` after review).
- Generator README/annotation docs: add the new row to the annotations table.

Generated `supporting_statement` read policy becomes:

```sql
USING (app_bypass() OR (case_id = app_case() AND party_id = ANY(app_parties())))
```

### 4. Scoped client (`src/libs/prisma-client`)

- `withCase(user, caseId, fn)`: the `user` argument grows `parties: string[]` alongside `roles`; set `app.party_ids` with the other session vars (empty list → set to `''`, which `app_parties()` reads as deny-all).
- `prismaClient()` middleware, after the existing reference→uuid lookup and session-cache role read:

  ```ts
  const partyIds = (await prisma.caseParty.findMany({
    where: { caseId: caseRow.id, userId: user.uid },
    select: { id: true }
  })).map((p) => p.id);
  ```

  Pass into `withCase`; expose as `req.parties` next to the existing `req.caseRoles`. One indexed unscoped read per request (`@@index([userId])` + `caseId` predicate); no network call, so no session cache needed — the party mapping is local truth, unlike the RAS roles.

### 5. RAS + CCD vocabulary

- `.docker/ras-roleconfig/role_dtsse.json`: replace the two entries with one `[SPONSOR]` definition (same pattern: `CASE`/`SPECIFIC`/`RESTRICTED`, mandatory `jurisdiction`/`caseType`/`caseId`).
- `src/libs/ccd-definition/*.json`: every `"UserRole": "[SPONSOR_1]"` / `"[SPONSOR_2]"` pair collapses to a single `[SPONSOR]` row — `AuthorisationCaseType`, `AuthorisationCaseState`, `AuthorisationCaseEvent` (`sponsorEndorsement`, `sponsorsComplete`), `AuthorisationCaseField` (`firstName`, `lastName`, `dateSubmitted`, `caseReferenceShort`). Update `ccd-definition/README.md` references.
- `role-writer.ts` docs: update the example role strings; the function itself is role-agnostic and unchanged.
- `role-resolver.ts` / `refresh-roles.ts`: no mechanical change (role names are opaque strings); update doc comments.

### 6. Journey and service code

- **Sponsor selection (creator journey)**: the sponsor-picker pages write two `CaseParty` rows (`role: 'SPONSOR'`, ranks 1 and 2) via `req.dbTx` instead of `Application.sponsor1UserId/sponsor2UserId`. Selection during DRAFT creates the party rows early; because the RAS grant only happens at submission, the chosen sponsors gain no access until then (AND-composition doing its job).
- **`application-service.ts`**:
  - `isApplicationComplete`: `sponsorsOk` = case has two `CaseParty` rows with `role: 'SPONSOR'`.
  - `ApplicationSubmission`: `sponsor1UserId/sponsor2UserId` → `sponsorUserIds: string[]` (read from party rows inside the transaction).
  - `syncApplicationToCcd`: `assignCaseRole(uid, ccdRef, "[SPONSOR]")` per sponsor. **Ordering invariant: party rows are committed (at selection/submission) before the RAS grant is made; on any future removal, revoke the RAS role before deleting the party row.** Either half missing fails closed.
- **`sponsor.ts`**:
  - `SPONSOR_ROLES` constant → `"[SPONSOR]"`.
  - `listSponsoredCases`: rows still driven by the session's RAS grants (which CCD ids carry `[SPONSOR]`); the "has the caller endorsed?" decoration switches from role-matching to party-matching — join `case_party` (caller's uid) to `supporting_statement.party_id` under the existing `withBypass`. Return `endorsedPartyIds`/`callerHasEndorsed` instead of `endorsedRoles`.
  - `sponsorEndorsementStatus` → count-based and N-ready: `{ endorsed: number, required: number, all: boolean }` = distinct `supporting_statement.party_id` vs `case_party` sponsor-row count.
- **`endorsement-service.ts`**: `commitEndorsement` takes the new status shape; the AWAITING_SPONSOR → AWAITING_REVIEW guarded `updateMany` and single-fire `sponsorsComplete` logic are unchanged. `saveStatement(db, caseId, partyId, content)` writes `partyId` from `req.parties[0]` — becomes a real `upsert` on `@@unique([caseId, partyId])`.
- **Pages**:
  - `statement.ts`: delete `sponsorRole()`; guard chain becomes `requireRole("citizen", ["[SPONSOR]"])` plus an explicit `req.parties.length > 0` check (belt and braces — RLS already denies the write).
  - `index.ts` (citizen dashboard): filter session grants on `"[SPONSOR]"`; `hasEndorsed` from the party-matched decoration.
  - `review.ts`, `check-answers.ts`, `confirmation.ts`: read sponsor names/slots from `CaseParty` rows (rank for display order); any "Sponsor 1 / Sponsor 2" display strings key off `rank`, not role names.
- **`require-role.ts`**: mechanism unchanged (case-role match against session cache); update the doc-comment examples.

### 7. Migration

This is a template with no deployed environments; the canonical path is the documented reset (`yarn db:bootstrap && yarn db:migrate:dev`) plus re-import of the CCD definition and RAS role config. For completeness, an adopter with live data would need, in order:

1. Schema migration: create `case_party`; add `supporting_statement.party_id` (nullable), `case_event.actor_parties`.
2. Data backfill: create party rows from `application.sponsor1_user_id`/`sponsor2_user_id` (ranks 1/2); map `supporting_statement.role` `[SPONSOR_1]`→rank-1 party id, `[SPONSOR_2]`→rank-2; then make `party_id` NOT NULL and drop `role` + the application columns.
3. RAS re-grant: per case, `assignCaseRole(uid, ccdRef, "[SPONSOR]")` for each party row, then remove the numbered assignments (grant-then-revoke, never a window with neither).
4. Import the updated CCD definition and RAS role config before step 3 (both accept additive `[SPONSOR]` alongside the numbered roles during the transition).

No standalone runbook doc — if a migration script is ever written it prints its own instructions.

## Documentation updates

Part of the deliverable, not an afterthought — each lands in the same PR as the change it describes.

### `docs/ACCESS_CONTROL.md`

- Three-gate framing stays; gate 2 is retitled "Case access — capacity and party" and documents the two lookups and their disjoint authorities (RAS = capacity; `case_party` = membership). Add the one-question-one-authority contract table from *Target model* above.
- "Role vocabulary": remove numbered examples; add the `app.party_ids` row; state explicitly that case roles are never numbered and that party identity must not be encoded in role names.
- Sequence diagram: add the `case_party` lookup and the fourth `set_config('app.party_ids', …)` line.
- Gate-2 detail table: source of truth becomes "RAS (capacity) + local `case_party` (membership)"; failure modes gain "role without party row → capacity-level access only, no party rows" and the grant/revoke ordering invariant.
- Worked examples: rewrite the sponsor rows (`RAS returns ["[SPONSOR]"]`, `app.party_ids` populated/empty) — including a row demonstrating the deny-by-default of a `[SPONSOR]` grant with no party row.
- "Related": link this spec.

### `docs/CASE_FIELD_ACCESS.md`

- Session-variables table + helper functions: add `app.party_ids` / `app_parties()`.
- Scenario 2 rewritten: "Row-level access by role-tagged children" → "Row-level access by party-tagged children", with `supporting_statement.party_id`, the new policy SQL, and psql demos using party uuids. Keep a short subsection noting `@row-role` still exists for capacity-tagged rows.
- Audit section: `actor_parties` column and updated trigger.
- "Role resolution lives in the application" → "Role *and party* resolution live in the application"; document that the party source is the service-owned `case_party` table, read unscoped pre-transaction, never joined by policies.
- Generator section: `@row-party` row in the annotations table; updated worked example; updated seed example without numbered roles.
- Verification checklist: replace items 2 (role-tagged filtering) with party-tagged equivalents; add "role-without-party sees no party rows" and "party-without-role never reaches gate 3".

### `docs/PROJECT_SPECIFICATION.md`

- Product narrative (§ sponsor selection/endorsement): sponsors receive the `[SPONSOR]` role; the service records which sponsor is which; "both sponsors" phrased as "all sponsor parties" (count from `case_party`).
- Role model section: replace the `[SPONSOR_1]`/`[SPONSOR_2]` list and the access examples with `[SPONSOR]` + party membership.

### `CLAUDE.md` (repo root)

- "Database access control" bullets: `withCase` now carries `parties`; session vars list gains `app.party_ids`; role examples drop the numbered brackets.
- Custom Prisma generator table: add `@row-party`.
- Project-structure tree: no change beyond doc filenames if any.

### Historical docs

`docs/ticket-{1,3,4,5,6,7,8}/SPECIFICATION.md` reference the numbered roles as designed at the time. Leave them untouched — they are historical records. This spec supersedes them where they conflict.

## Testing

- **Generator** (`src/libs/prisma-db-access-generator`): new `@row-party` fixture + snapshot; mutual-exclusion error test; updated existing snapshots.
- **Integration** (`test/integration/`):
  - `db-access.test.ts`: party-tagged row filtering (party A sees only its statement; a user with both party rows — cross-case — behaves per case); role-without-party and party-without-role deny cases; `actor_parties` recorded on writes; masked columns keyed by `SPONSOR`.
  - `sponsored-cases.test.ts`, `sponsor-endorsement.test.ts`: N-sponsor status counting, upsert-on-`(caseId, partyId)`, single-fire completion unchanged.
  - `ccd-client.test.ts`, `require-case-state.test.ts`: role-string updates.
- **Unit**: `statement.test.ts` (no `sponsorRole()`, party sourced from `req.parties`), `sponsor.test.ts`, `application-service.test.ts` (`sponsorUserIds`, party-row completeness), `role-writer.test.ts`, `role-resolver.test.ts`, `refresh-roles.test.ts`, `require-role.test.ts` (constant updates only).
- **E2E** (`test/e2e/`): `citizen-sponsor.spec.ts` and `citizen-dashboard.spec.ts` — full journey against the single role: select two sponsors, both endorse, state advances; dashboard shows provide/view correctly per sponsor.

## Implementation order

Each phase leaves the build green; phases 1–2 are inert until phase 3 flips the vocabulary.

1. **DB + generator primitives**: `app_parties()`, audit `actor_parties`, `@row-party` support, `CaseParty` model, `withCase` parties param, `prismaClient()` party lookup + `req.parties`. Numbered roles still in use; `supporting_statement` untouched.
2. **Journey data model**: sponsor selection writes `CaseParty`; `Application` sponsor columns dropped; services read party rows. Statements still role-tagged.
3. **Vocabulary flip**: `supporting_statement` → `@row-party`; `@access` annotations, CCD definition, RAS config, `role-writer` call sites, page constants all move to `[SPONSOR]`; delete `sponsorRole()`; endorsement status goes count-based. Reset path for local DBs.
4. **Docs**: the four documents above, in the same PR as (or immediately after) phase 3.

## Out of scope

- Organisation-level parties (PRD org ids on `case_party`, org-wide grants, Notice of Change). The schema is shaped to accept a nullable `organisationId` later; nothing else anticipates it (YAGNI).
- More than two sponsors as a product feature — the model supports N, the journey still collects exactly 2.
- Caseworker/solicitor journeys, reconciliation sagas, XUI workbasket changes. Note: after the flip, anything CCD-side sees one `[SPONSOR]` role and cannot distinguish sponsors — the CMS proxy case type exposes no per-sponsor fields today, so nothing regresses.

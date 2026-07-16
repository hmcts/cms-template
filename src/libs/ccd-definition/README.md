# CCD definition — `CMS` case type in `CMS` jurisdiction

> The jurisdiction id is `CMS` (not a team name) because CCD derives a caseworker's
> accessible jurisdiction from the second segment of their role — `caseworker-cms-*`
> → jurisdiction `cms`. If the jurisdiction id and that segment don't match, XUI's
> Create Case screen shows no jurisdiction for the user. See docs/ticket-10.

The minimum case-type definition needed for cms-template's case-list and workbasket to function. Rich data (form answers, motivation, reviewer notes) lives in the app's Postgres — these CCD fields exist only so cases show up in CCD's Global Search and workbasket UIs.

## Roles

User-type roles (granted by IDAM):

| Role | Used by |
|---|---|
| `citizen` | Applicants themselves (citizen journey) |
| `caseworker-cms-solicitor` | Recruitment agents — solicitor journey |
| `caseworker-cms` | HR reviewers — caseworker journey |

Case roles (granted by RAS — bracket-wrapped per `docs/ACCESS_CONTROL.md`):

| Role | Granted to |
|---|---|
| `[CREATOR]` | The user who started the application (CCD auto-assigns on `ext:createCase`) |
| `[SPONSOR]` | Each sponsor chosen at submit time (the cms-template calls `assignCaseRole` per sponsor from the submit handler). Capacity only — *which* sponsor a user is lives in the service-owned `case_party` table, not the role. See `docs/role-rework`. |

## States

`Draft` → `AwaitingSponsor` → `AwaitingReview` → `Approved` \| `Rejected`

(Matches the Prisma `CaseState` enum: `DRAFT`, `AWAITING_SPONSOR`, `AWAITING_REVIEW`, `APPROVED`, `REJECTED`. The cms-template `ccd-client` maps between the two forms.)

## Events

| Event | Pre → Post | Triggered by |
|---|---|---|
| `ext:createCase` | (none) → Draft | Citizen / solicitor starts an application. The `ext:` prefix makes XUI decentralise its Create Case flow to cms-template (see docs/ticket-10); still a real CCD event that creates the proxy. |
| `submitApplication` | Draft → AwaitingSponsor | Citizen submits with two sponsors chosen |
| `sponsorEndorsement` | AwaitingSponsor → * | A sponsor records their supporting statement (callback transitions to AwaitingReview when both are present) |
| `approveApplication` | AwaitingReview → Approved | Caseworker |
| `rejectApplication` | AwaitingReview → Rejected | Caseworker |

The app drives state transitions by writing to its own Postgres and mirroring the new state onto the CCD shell via `submitEvent` (from `src/libs/ccd-client/ccd.ts`).

## Local import

The `ccd-definition-importer` service in `docker-compose.yml` mounts this directory as `/definitions` and uploads on first boot. To force a re-import:

```bash
docker compose rm -fsv ccd-definition-importer
docker compose up -d ccd-definition-importer
```

## Manual import

```bash
zip -r CMS-v1.zip *.json
curl -X POST http://localhost:4451/import \
  -F "file=@CMS-v1.zip" \
  -H "Authorization: Bearer $(./scripts/idam-token ccd-import@dev.local)" \
  -H "ServiceAuthorization: Bearer $(./scripts/s2s-token ccd_gw)"
```

(`scripts/idam-token` and `scripts/s2s-token` are not shipped yet — add them when wiring up the local CCD stack end-to-end.)

## Validating before import

```bash
docker run --rm -v "$PWD:/in" \
  hmctspublic.azurecr.io/ccd/definition-processor:latest \
  ccd-definition-processor validate --input /in
```

## Notes

- `Searchable=true` is the default for every `CaseField` — that's deliberate; without it, Elasticsearch won't index the case and the workbasket stays empty.
- No `CaseTypeTab.json` is shipped: XUI's case view is replaced by cms-template's own page tree, so tabs would be unused chrome.
- No `CaseEventToFields.json` is shipped: it only defines XUI's event-*page* layout, which we never render — cms-template fires every event programmatically via CCD's V2 API. All field data is pushed in the event `data` payload, independent of any page mapping.

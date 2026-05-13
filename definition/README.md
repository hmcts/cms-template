# CCD definition — `CMS` case type in `DTSSE` jurisdiction

The minimum case-type definition needed for cms-template's case-list and workbasket to function. Rich data (form answers, motivation, reviewer notes) lives in the app's Postgres — these CCD fields exist only so cases show up in CCD's Global Search and workbasket UIs.

## Roles

| Role | Used by |
|---|---|
| `citizen` | Applicants themselves (citizen journey) |
| `caseworker-cms-solicitor` | Recruitment agents — solicitor journey |
| `caseworker-cms` | HR reviewers — caseworker journey |

## States

`Draft` → `Submitted` → (`UnderReview` →) `Approved` \| `Rejected`

## Events

Only one: `createCase`. The app drives state transitions by writing to its own Postgres and (when `ccd-client` is implemented) mirroring the new state onto the CCD shell via `updateCaseShell`.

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

(`scripts/idam-token` and `scripts/s2s-token` are not shipped yet — add them when wiring the real ccd-client.)

## Validating before import

```bash
docker run --rm -v "$PWD:/in" \
  hmctspublic.azurecr.io/ccd/definition-processor:latest \
  ccd-definition-processor validate --input /in
```

## Notes

- `Searchable=true` is the default for every `CaseField` — that's deliberate; without it, Elasticsearch won't index the case and the workbasket stays empty.
- No `CaseTypeTab.json` is shipped: XUI's case view is replaced by cms-template's own page tree, so tabs would be unused chrome.
- `CaseEventToFields` keeps all four summary fields optional. The app pushes them via `updateCaseShell` when the citizen reaches the `check-answers` step.

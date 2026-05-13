# cms-template

A demo HMCTS frontend that pairs a **minimal CCD case shell** with **custom citizen, solicitor and caseworker journeys**. It proves out the shape of a service team that wants CCD's case-list / workbasket / Global Search benefits without modelling every business field in CCD.

The story is a pseudo *Developer Onboarding* journey:

- **Citizens** apply to join HMCTS as a developer.
- **Recruitment agents** (the "solicitor" persona, dressed in XUI chrome) submit on behalf of candidates.
- **HR reviewers** (the "caseworker" persona) review the workbasket and approve or reject applications.

Rich application data lives in the app's own Postgres. A **minimal case shell** is stored in CCD so the case appears in CCD's Global Search and the standard workbasket — that's all the integration we need.

## Stack

| Layer | Choice |
|---|---|
| Runtime | Node 22 + Express 5 |
| Language | TypeScript (strict, ES modules, NodeNext) |
| Templating | Nunjucks + GOV.UK Frontend 6 |
| Routing | `@hmcts/simple-router` (file-system, `pages/(group)/page.ts`) |
| Cloud-native | `@hmcts/cloud-native-platform` (health, App Insights, Azure Key Vault) |
| GOV.UK + i18n | `@hmcts/express-govuk-starter` |
| Sessions | Redis (`connect-redis` + `express-session`) |
| Data | Postgres + Prisma 7 |
| Asset build | Vite |
| Unit tests | Vitest |
| E2E | Playwright |
| Lint/format | Biome |

The three `@hmcts/*` libraries are not yet on npm. They're vendored inline under [`src/lib/`](src/lib/) — see [`src/lib/README.md`](src/lib/README.md) for the replacement procedure once they publish.

## Getting started

### Prerequisites

- Node 22+ (`nvm use`)
- Yarn 4 (Corepack)
- Docker (for the local stack)

### Install

```bash
yarn install
```

### Two compose modes

`docker-compose.yml` brings up the full CCD + IDAM + S2S stack, which takes ~30 seconds and pulls a handful of HMCTS images. For day-to-day development, prefer the lighter file:

```bash
yarn deps:up:lite        # cms-postgres + redis only
```

When you want to talk to a real CCD locally:

```bash
yarn deps:up             # full stack — definition is auto-imported on first boot
```

The full stack exposes:

| Service | Port | Purpose |
|---|---|---|
| `cms-postgres` | 5432 | App's own database |
| `redis` | 6379 | Sessions |
| `ccd-postgres` | 5050 | CCD's own databases |
| `elasticsearch` | 9200 | CCD Global Search |
| `ccd-definition-store-api` | 4451 | Case-type definitions |
| `ccd-data-store-api` | 4452 | Case storage |
| `idam-simulator` | 5062 | Test users (`citizen@dev.local`, `recruiter@dev.local`, `hr@dev.local`) |
| `service-auth-provider` | 4502 | S2S tokens |

### Database

```bash
yarn db:generate         # Prisma client
yarn db:migrate:dev      # apply migrations to cms-postgres
```

### Dev loop

```bash
yarn dev                 # tsx-watch the server + vite-watch the assets
```

Open <http://localhost:3209>.

There's a stub auth shortcut: append `?signin=citizen@dev.local`, `?signin=recruiter@dev.local`, or `?signin=hr@dev.local` to any URL to fake-sign-in as that user. See [`src/main/middleware/stub-user.ts`](src/main/middleware/stub-user.ts). Real OIDC against `idam-simulator` is on the [follow-ups list](#follow-ups).

### Build and serve

```bash
yarn build               # tsc + tsc-alias + vite build → dist/
yarn start
```

### Tests

```bash
yarn test                # vitest, co-located *.test.ts
yarn lint                # biome check
yarn test:e2e            # playwright against http://localhost:3209
```

## Page structure

`src/main/pages/` is mounted by `@hmcts/simple-router`. `(group)` directories are stripped from URLs; `[param]` directories become Express params. Layouts and partials live under `_layouts/` and `_partials/` — they're added to the nunjucks search path but skipped by the router because they contain no `.ts` files.

```
pages/
  index.{ts,njk}                    /
  (global)/
    accessibility-statement/        /accessibility-statement
    cookies/                        /cookies
  (citizen)/
    apply-to-join-hmcts/
      (start)/                      /apply-to-join-hmcts/start
      (personal-details)/           /apply-to-join-hmcts/personal-details
      (experience)/                 /apply-to-join-hmcts/experience
      (check-answers)/              /apply-to-join-hmcts/check-answers
      (confirmation)/               /apply-to-join-hmcts/confirmation
  solicitor/                        /solicitor              [XUI chrome]
    apply-to-join-hmcts/...
    case/[caseRef]/                 /solicitor/case/:caseRef
  caseworker/                       /caseworker             [XUI chrome]
    review-application/             /caseworker/review-application
    case/[caseRef]/                 /caseworker/case/:caseRef
```

Citizen pages extend `_layouts/citizen.njk` (plain GOV.UK). Solicitor and caseworker pages extend `_layouts/xui.njk`, which adds the `cms-xui-header` chrome from `_partials/xui-header.njk` (a hand-rolled approximation of `@hmcts-cft/cft-ui-component-lib` — see [`src/main/pages/_partials/README.md`](src/main/pages/_partials/README.md)).

## CCD integration

The minimal case-type definition lives under [`definition/`](definition/) — see [`definition/README.md`](definition/README.md). When the full Docker stack is up, the `ccd-definition-importer` service uploads it on first boot. Verify:

```bash
curl http://localhost:4452/case-types/CMS
```

The app talks to CCD through the `@hmcts/cms-ccd-client` placeholder package ([`src/ccd-client/`](src/ccd-client/)). All four methods currently **throw `Error("ccd-client not implemented")`**. Service-layer call sites catch this and fall back to Postgres-only paths so the app boots without CCD running.

See [`src/ccd-client/README.md`](src/ccd-client/README.md) for the four candidate sync mechanisms (inline, outbox, Debezium, periodic reconciler) and our reasoning for the likely pick (outbox + in-process scheduler).

## Configuration

`config/` uses [`node-config`](https://github.com/node-config/node-config). Defaults live in `default.json`; environment variables are mapped via `custom-environment-variables.json`; per-`NODE_CONFIG_ENV` overrides land in `dev.json` / `test.json` / `production.json`. For machine-local overrides, copy `local.example.json` to `local.json` (gitignored).

Secrets in production are mounted as files via HMCTS's properties-volume convention and read by `@hmcts/cloud-native-platform`'s `getPropertiesVolumeSecrets`. The chart values declare which Key Vault secrets to mount — see [`charts/cms-template/values.yaml`](charts/cms-template/values.yaml).

## Deployment

Standard CFT shape:

- **Dockerfile** — multi-stage build → `runtime` image with no source, only `dist/`, views, config, prisma.
- **`Jenkinsfile_CNP`** — `nodejs` / `cms` / `template`. Loads secrets from `cms-${env}` Key Vault.
- **`Jenkinsfile_nightly`** — scheduled E2E runs against AAT or a chosen PR preview.
- **`charts/cms-template/`** — Helm chart with `nodejs`, `redis`, and `postgresql` dependencies.
- **`infrastructure/`** — Terraform for the Azure Cache for Redis.

## Follow-ups

The [plan](.) lists these as deferred:

1. **`@hmcts-cft/cft-ui-component-lib`** — swap the hand-rolled XUI partials for the published macros once the alpha is accessible.
2. **CCD sync mechanism** — pick one from `src/ccd-client/README.md` and implement.
3. **Real OIDC** — replace the stub user middleware with `idam-simulator`-backed OIDC (locally) and real IDAM (in deployed envs).
4. **Library publication** — replace `src/lib/{cloud-native-platform,express-govuk-starter,simple-router}/` with npm dependencies once published.

## License

MIT

# Local stack

The full stack — Postgres + Redis + IDAM-simulator + ccd-postgres + Elasticsearch + Logstash + service-auth-provider stub + ccd-definition-store-api + ccd-data-store-api + am-role-assignment-database + am-role-assignment-service — boots healthy via `yarn deps:up`. Boot budget ~60-90s; ES + the Java services dominate.

Three non-obvious mechanisms make this work; document for future maintenance.

## Mechanism 1 — Asymmetric OIDC issuer

`rse-idam-simulator`'s `getOpenIdConfig` controller returns the discovery doc's `issuer` field based on the caller's network. In-network callers (CCD inside Docker) see the in-network base URL; out-of-network callers (cms-template on the host, the browser) see the out-of-network base URL. The simulator detects which via `isRequestFromSameNetwork()` in `IdamSimulatorController` — a simple first-octet IP-prefix comparison.

We set:

```yaml
SIMULATOR_OPENID_BASE-URL: http://idam-simulator:5062            # in-network = CCD
SIMULATOR_OPENID_BASE-URL-OUTSIDE-NETWORK: http://localhost:5062 # host-side = cms-template, browser
```

CCD calls `http://idam-simulator:5062/o/.well-known/openid-configuration`. Spring Security validates: requested issuer `idam-simulator:5062/o`, advertised issuer `idam-simulator:5062/o` → match.

cms-template calls `http://localhost:5062/o/.well-known/openid-configuration`. `openid-client` validates: requested issuer `localhost:5062/o`, advertised issuer `localhost:5062/o` → match.

The same simulator instance serves both perspectives. This is the only way to make CCD-in-Docker and cms-template-on-host trust the same IDAM without running CCD in-JVM.

The JWT's `iss` claim is fixed (`SIMULATOR_JWT_ISSUER`); we set it to the host-side URL because that's what cms-template and the browser consume. CCD's inbound JWT validation goes via service-auth-provider's `/details` endpoint (signature-only, no iss-claim check), so the asymmetry doesn't bite there.

## Mechanism 2 — In-process S2S stub

The real `service-auth-provider` image requires each microservice + signing key registered via `MICROSERVICE_KEYS_X` env vars and validates TOTPs. The env-var contract in the published image doesn't match the names we tried, and unknown microservices return 401.

We replace it with a 70-line Node stub at `.docker/s2s-stub/server.js`, mounted into a `node:20-alpine` container. It mirrors what `rse-cft-lib`'s `S2S.java` does in-process for cftlib consumers:

- `POST /lease` — accepts any microservice, ignores the OTP, returns a JWT signed with `HMAC256("a secret")`.
- `GET /details` — decodes the JWT's `sub` claim and returns it. CCD's `service-auth-provider-java-client` calls this to validate inbound S2S tokens; signature verification isn't performed by the stub or by `/details`, so any JWT we issue is accepted by any consumer.
- `GET /health` — UP.

The shared signing key (`"a secret"`) doesn't appear anywhere on the CCD side because inbound validation just calls `/details` — CCD never holds the key. cftlib uses the same trick.

## Mechanism 3 — Disabling the CDAM health check

`ccd-data-store-api` registers a `caseDocumentManagement` health indicator that calls `${CASE_DOCUMENT_AM_URL}/health`. cms-template doesn't use CDAM, so we don't run it. We set:

```yaml
MANAGEMENT_HEALTH_CASE-DOCUMENT-AM-API_ENABLED: "false"
CASE_DOCUMENT_AM_URL: http://service-auth-provider:4502   # safe fallback if any code path uses it
```

The dash-separated form of the env var name matters — `case-document-am-api` is the actual property name from `application.properties:139`, not `caseDocumentManagement` (which is the JSON output bean name).

Add CDAM back if document flows land.

## Mechanism 4 — Case-role writes go through CCD, not RAS

cms-template assigns `[SPONSOR_1]`/`[SPONSOR_2]` via `assignCaseRole` (`libs/ccd-client/role-writer.ts`), which calls CCD's `POST /case-users` — **not** RAS directly.

RAS's Drools rules (`am-role-assignment-service` `validationrules/ccd/ccd-case-role-validation.drl`) only approve case-role *creation* when the calling S2S service is `ccd_data` or `aac_manage_case_assignment`. A direct `POST /am/role-assignments` from `cms_template` falls through to `reject_unapproved_create_role_assignments` (422). CCD's `/case-users` forwards to RAS under CCD's own `ccd_data` identity, which the rules accept — the same path AAC and XUI use. (`[CREATOR]` is auto-assigned by CCD at case-create; only `[SPONSOR_*]` need an explicit call.)

CCD gates `/case-users` on its own allow-list. We add `cms_template`:

```yaml
CCD_S2S_AUTHORISED_SERVICES_CASE_USER_ROLES: aac_manage_case_assignment,cms_template
```

RAS's validation step feign-calls CCD `/cases/{id}` back as its admin user (`cms-template-system@hmcts.net`) to load case data. That user therefore needs the `caseworker-cms` IDAM role so CCD's `AuthorisationCaseType` grants read on the CMS case type. Seeded at app boot by `setupOidcClient()` (and in the integration test's `beforeAll`); `SIMULATOR_OIDC_USERS_*_ROLES` only accepts one role, so the multi-role seed goes via `/testing-support/accounts`.

## Mechanism 5 — Injecting a DTSSE role catalogue into RAS

Even as `ccd_data`, RAS rejects `[SPONSOR_1]`/`[SPONSOR_2]` at its second validation stage (`validate_role_assignment_against_patterns`): it matches the requested role against a catalogue read from the `roleconfig/` classpath directory *inside its jar* (`JacksonUtils` static init, hard-coded `ROLES_DIR` — no env override). `[CREATOR]` is a universal CCD role present in `role_ccd.json` and passes; the sponsor roles are project-invented and appear in no catalogue.

`roleconfig` resolves as a single classpath location that RAS walks wholesale, so a mounted override directory would *shadow* `role_ccd.json` and break `[CREATOR]`. The file has to live inside the jar's own `roleconfig/`. `.docker/ras-roleconfig/Dockerfile` builds a derived image that splices `role_dtsse.json` (`[SPONSOR_1]`, `[SPONSOR_2]`, modelled on the `[CREATOR]`/CITIZEN pattern) into `BOOT-INF/classes/roleconfig/` via a JDK builder stage (the runtime image is distroless — no shell or `jar` tool). `docker-compose.yml` points `am-role-assignment-service` at this build. RAS logs `Loaded 226 roles from drool` at boot (up from 224) when it's picked up.

This is **local-only**. The production-correct equivalent is a `role_dtsse.json` PR into `am-role-assignment-service` (same as `role_civil.json`, `role_iac.json`, etc.); out of scope while this is a local exemplar.

## What's UP

| Service | Port | Endpoint to probe |
|---|---|---|
| cms-postgres | 5432 | `pg_isready -U hmcts -d cms_template` |
| ccd-postgres | 5050 | `pg_isready -U ccd` |
| am-role-assignment-database | 5451 | `pg_isready -U am -d role_assignment` |
| redis | 6379 | `redis-cli ping` |
| elasticsearch | 9200 | `GET /_cluster/health` (green or yellow) |
| logstash | — | logs only |
| idam-simulator | 5062 | `GET /health` |
| service-auth-provider (stub) | 4502 | `GET /health` |
| ccd-definition-store-api | 4451 | `GET /health` |
| ccd-data-store-api | 4452 | `GET /health` |
| am-role-assignment-service | 4096 | `GET /health` |

## What's deliberately stubbed or absent

- **CDAM** (`ccd-case-document-am-api`, port 4455). cms-template doesn't upload documents; not needed.
- **XUI manage-cases** (port 3000). cms-template replaces the XUI case view. Not needed for ticket 5.
- **CCD case-type import** runs via `scripts/import-ccd-definition.sh` (not the `ccd-definition-importer` image, which expects xlsx/URLs while our definitions are JSON). The script converts `src/libs/ccd-definition/*.json` → xlsx with `ccd-definition-processor`, registers the AccessProfiles (user types + case roles), and `POST`s to `http://localhost:4451/import`. Run it after `yarn deps:up`.

## Smoke test

After `yarn deps:up`:

```bash
curl -sf http://localhost:4451/health | grep -q '"status":"UP"'
curl -sf http://localhost:4452/health | grep -q '"status":"UP"'
curl -sf http://localhost:4096/health | grep -q '"status":"UP"'
curl -sf http://localhost:5062/health | grep -q '"status":"UP"'
curl -sf http://localhost:4502/health | grep -q '"status":"UP"'
```

All five should succeed. Brings the stack budget to ~90s on a warm box, ~3min cold.

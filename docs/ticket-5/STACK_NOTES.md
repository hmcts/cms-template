# Local CCD stack — known boot issues

`docker-compose.yml` is wired up to bring CCD + RAS + S2S online alongside the existing Postgres / Redis / IDAM-simulator services. The Postgres + ES + S2S + IDAM tier boots healthy. The Java services (`ccd-definition-store-api`, `ccd-data-store-api`, `am-role-assignment-service`) fail on first boot due to two issues that need platform-side resolution before the stack runs end-to-end.

## Issue 1 — IDAM issuer mismatch

```
The Issuer "http://localhost:5062/o" provided in the configuration metadata
did not match the requested issuer "http://idam-simulator:5062/o"
```

`rse-idam-simulator` advertises its OIDC issuer as the URL it was configured with (`http://localhost:5062/o`, via `SIMULATOR_JWT_ISSUER`). Java services running in the same Docker network reach the simulator at the internal hostname `http://idam-simulator:5062/o`. Spring Security strictly matches the discovery-doc `issuer` claim against the URL it called, and refuses to start.

Options to resolve:

1. **Single hostname for both sides.** Make `idam-simulator` resolve on the host too (via `host.docker.internal`, a `/etc/hosts` entry, or an iptables port-forward). Then `SIMULATOR_JWT_ISSUER` can be `http://idam-simulator:5062/o` everywhere. The cms-template app (running on host) would also need to call IDAM at that hostname.
2. **Run cms-template inside Docker.** Add a `cms-template` service to compose, with the IDAM URL set to the internal hostname.
3. **Disable strict issuer validation in CCD.** Possible via a Spring Security property but not exposed through the image's env vars by default.
4. **Use a different IDAM simulator** that supports separate in-network vs. out-of-network issuer URLs (rse-idam-simulator already has `SIMULATOR_OPENID_BASE-URL` vs `…-OUTSIDE-NETWORK` for some metadata, but the `issuer` claim isn't yet split).

Option 1 (with `/etc/hosts: 127.0.0.1 idam-simulator`) is the lightest. Option 2 changes the dev workflow significantly.

## Issue 2 — App Insights secret file

```
java.nio.file.NoSuchFileException: /mnt/secrets/ccd/app-insights-connection-string
```

The Java services expect a properties-volume file at `/mnt/secrets/ccd/app-insights-connection-string`. They should fall back to an env var when the file is absent, but our deployment doesn't set the env var either.

Resolve by:
- Creating an empty file: `mkdir -p /tmp/ccd-secrets && touch /tmp/ccd-secrets/app-insights-connection-string`
- Mounting it into each Java service: `volumes: ["/tmp/ccd-secrets:/mnt/secrets/ccd:ro"]`

Or set the env var directly (the exact key isn't documented — look in `cnp-helm-charts` for the chart's value for these images).

## Boot order

The Postgres / ES / S2S / IDAM tier and the `am-role-assignment-database` come up healthy. Java services depend on those plus each other. Once the two issues above are resolved, the existing `depends_on` + healthcheck graph should sequence boot correctly.

## What works without the stack

Unit tests (`yarn test`) — 63 pass. They mock `fetch` and don't touch the network.

Type-check (`yarn build:server`) — clean.

The cms-template app boots and serves the auth flow against the IDAM simulator (which is already in the working part of the stack) — but routes that mount `prismaClient()` will fail RAS lookups since `am-role-assignment-service` isn't reachable.

## Pointer

When tackling: cross-reference `https://github.com/hmcts/ccd-docker` and `apps/am/am-role-assignment-service/docker-compose.yml` for the current env-var contract. The simulator's behaviour is in `apps/dtsse/cms-template/docker-compose.yml` comments. Verify against any newer rse-idam-simulator releases — the in-network vs. out-of-network split may have been added since.

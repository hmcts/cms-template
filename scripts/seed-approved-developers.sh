#!/usr/bin/env bash
# Seed APPROVED developers so a citizen has sponsors to pick, and so those
# accounts can log in to endorse. Each developer gets BOTH an IDAM simulator
# account AND a local APPROVED case/applicant carrying that account's uid.
#
# Why this matters: on application submit the app grants [SPONSOR] to each
# sponsor's uid, and CCD looks that uid up via IDAM's /api/v1/users/{uid}. If
# the applicant.user_id doesn't correspond to a real IDAM account the lookup
# 500s and the whole /case-users call fails 502. This script keeps the DB uid
# and the IDAM account in lockstep (the simulator derives uid deterministically
# from the email) and aborts loudly if the IDAM account create doesn't return a
# uuid — rather than writing a dangling user_id that fails later at submit time.
#
# Prerequisites: docker/local stack up (`yarn deps:up`), migrations applied,
# curl + psql on PATH. Run from the project root (apps/dtsse/cms-template).
#
# Usage:
#   ./scripts/seed-approved-developers.sh                 # seeds dev1, dev2
#   ./scripts/seed-approved-developers.sh alice bob carol # seeds named devs
#   COUNT=3 ./scripts/seed-approved-developers.sh          # seeds dev1..dev3

set -euo pipefail

IDAM_URL=${IDAM_URL:-http://localhost:5062}
DATABASE_URL=${DATABASE_URL:-postgresql://hmcts@localhost:5432/cms_template}

# Build the list of local-part names to seed.
if [ "$#" -gt 0 ]; then
  NAMES=("$@")
else
  COUNT=${COUNT:-2}
  NAMES=()
  for i in $(seq 1 "$COUNT"); do NAMES+=("dev$i"); done
fi

seed_one() {
  local name="$1"
  local email="${name}@dev.local"
  local forename="Dev"
  local surname="${name}"

  # 1. Create (idempotent — the sim upserts) the IDAM account and capture the
  #    uuid it assigns. Fail loudly if we can't read a uuid back.
  local resp uid
  resp=$(curl -sS -X POST "${IDAM_URL}/testing-support/accounts" \
    -H 'content-type: application/json' \
    -d "{\"email\":\"${email}\",\"forename\":\"${forename}\",\"surname\":\"${surname}\",\"password\":\"password\",\"roles\":[{\"code\":\"citizen\"}]}")
  uid=$(printf '%s' "$resp" | sed -n 's/.*"uuid":"\([^"]*\)".*/\1/p')

  if [ -z "$uid" ]; then
    echo "ERROR: IDAM account create for ${email} returned no uuid. Response was:" >&2
    echo "  ${resp}" >&2
    echo "Aborting rather than writing a dangling applicant.user_id (would 502 at submit)." >&2
    exit 1
  fi

  # 2. Verify IDAM can resolve the uid — this is the exact lookup CCD does on
  #    /case-users. If it doesn't 200 now, the [SPONSOR] grant will fail later.
  #    The simulator 500s on an invalid/missing bearer token even for a real
  #    user, so mint a genuine token for this account before checking — otherwise
  #    the check gives a false-negative WARNING on accounts that are actually fine.
  local token lookup
  token=$(curl -sS -X POST "${IDAM_URL}/o/token" \
    -d "grant_type=password&username=${email}&password=password&client_id=cms-template&scope=openid" \
    | sed -n 's/.*"access_token":"\([^"]*\)".*/\1/p')
  lookup=$(curl -sS -o /dev/null -w '%{http_code}' "${IDAM_URL}/api/v1/users/${uid}" \
    -H "Authorization: Bearer ${token}" || true)
  if [ "$lookup" != "200" ]; then
    echo "WARNING: IDAM /api/v1/users/${uid} returned ${lookup} for ${email} (expected 200)." >&2
    echo "         CCD's [SPONSOR] grant may 502. Continuing, but investigate the simulator." >&2
  fi

  # 3. Insert the APPROVED case + applicant carrying THAT uid (bypass RLS to
  #    write across cases, mirroring an eventual caseworker approval).
  local reference="CMS-SEED-${name}-$RANDOM"
  psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -q >/dev/null <<SQL
BEGIN;
  SET LOCAL ROLE app_user;
  SELECT set_config('app.bypass_rls', 'true', true);
  WITH c AS (
    INSERT INTO case_data (id, reference, state, revision)
    VALUES (gen_random_uuid(), '${reference}', 'APPROVED', 0)
    RETURNING id
  )
  INSERT INTO applicant (id, case_id, first_name, last_name, user_id)
  SELECT gen_random_uuid(), c.id, '${forename}', '${surname}', '${uid}' FROM c;
COMMIT;
SQL

  echo "seeded ${email}  uid=${uid}  ref=${reference}"
}

for name in "${NAMES[@]}"; do
  seed_one "$name"
done

echo "Done. Log in as any of the above (password: 'password') to endorse."

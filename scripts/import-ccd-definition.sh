#!/usr/bin/env bash
# Convert src/libs/ccd-definition/*.json → CMS-CCD-Definition.xlsx and
# upload it to ccd-definition-store-api running locally.
#
# Prerequisites: docker, curl, jq. Run after `yarn deps:up`.
#
# Usage:
#   ./scripts/import-ccd-definition.sh

set -eu

DEFINITION_STORE_URL=${DEFINITION_STORE_URL:-http://localhost:4451}
IDAM_URL=${IDAM_URL:-http://localhost:5062}
S2S_URL=${S2S_URL:-http://localhost:4502}

CCD_IMPORT_USER=${CCD_IMPORT_USER:-ccd-import@dev.local}
CCD_IMPORT_PASSWORD=${CCD_IMPORT_PASSWORD:-password}
IDAM_CLIENT_ID=${IDAM_CLIENT_ID:-cms-template}
IDAM_CLIENT_SECRET=${IDAM_CLIENT_SECRET:-cms-template-idam-secret}

ROOT_DIR=$(cd "$(dirname "$0")/.." && pwd)
DEFINITION_DIR="$ROOT_DIR/src/libs/ccd-definition"
BUILD_DIR="$ROOT_DIR/build/ccd-definition"
XLSX_NAME="CMS-CCD-Definition.xlsx"

mkdir -p "$BUILD_DIR"

echo "==> Converting JSON → xlsx via ccd-definition-processor..."
docker run --rm \
  -v "$DEFINITION_DIR:/in:ro" \
  -v "$BUILD_DIR:/out" \
  --entrypoint sh \
  hmctspublic.azurecr.io/ccd/definition-processor:latest \
  -c "yarn json2xlsx -D /in -o /out/$XLSX_NAME"

if [[ ! -s "$BUILD_DIR/$XLSX_NAME" ]]; then
  echo "ERROR: definition processor produced no output at $BUILD_DIR/$XLSX_NAME" >&2
  exit 1
fi

echo "==> Ensuring $CCD_IMPORT_USER exists in the simulator..."
# rse-idam-simulator's SIMULATOR_OIDC_USERS_X env vars don't seed users —
# accounts must be created via /testing-support/accounts. cms-template's
# setupOidcClient() does this at app boot for citizen / recruiter / hr;
# we do it here for ccd-import which the app doesn't otherwise need.
curl -sf -X POST "$IDAM_URL/testing-support/accounts" \
  -H "Content-Type: application/json" \
  -d "$(cat <<EOF
{
  "email": "$CCD_IMPORT_USER",
  "forename": "Ccd",
  "surname": "Import",
  "password": "$CCD_IMPORT_PASSWORD",
  "roles": [{"code": "ccd-import"}, {"code": "caseworker"}]
}
EOF
)" > /dev/null || true   # 200 on create, 200 on re-create

echo "==> Acquiring IDAM token for $CCD_IMPORT_USER..."
IDAM_TOKEN=$(curl -sf -X POST "$IDAM_URL/o/token" \
  -H "Content-Type: application/x-www-form-urlencoded" \
  -d "grant_type=password" \
  -d "client_id=$IDAM_CLIENT_ID" \
  -d "client_secret=$IDAM_CLIENT_SECRET" \
  -d "username=$CCD_IMPORT_USER" \
  -d "password=$CCD_IMPORT_PASSWORD" \
  -d "scope=openid profile roles" \
  | jq -r .access_token)

if [[ -z "$IDAM_TOKEN" || "$IDAM_TOKEN" == "null" ]]; then
  echo "ERROR: failed to acquire IDAM token" >&2
  exit 1
fi

echo "==> Acquiring S2S token (ccd_gw)..."
S2S_TOKEN=$(curl -sf -X POST "$S2S_URL/lease" \
  -H "Content-Type: application/json" \
  -d '{"microservice":"ccd_gw","oneTimePassword":"000000"}')

if [[ -z "$S2S_TOKEN" ]]; then
  echo "ERROR: failed to acquire S2S token" >&2
  exit 1
fi

echo "==> Registering AccessProfiles (user types + case roles)..."
# Every role referenced in Authorisation* worksheets must exist in
# ccd-definition-store-api's user_role table. PUT /api/user-role creates
# or updates entries. Run before /import; otherwise the upload fails
# with "Invalid AccessProfile X for case type ...".
for role in citizen caseworker-cms-solicitor caseworker-cms "[CREATOR]" "[SPONSOR_1]" "[SPONSOR_2]"; do
  curl -sf -X PUT "$DEFINITION_STORE_URL/api/user-role" \
    -H "Authorization: Bearer $IDAM_TOKEN" \
    -H "ServiceAuthorization: Bearer $S2S_TOKEN" \
    -H "Content-Type: application/json" \
    -d "{\"role\": \"$role\", \"security_classification\": \"PUBLIC\"}" > /dev/null
done

echo "==> POST $DEFINITION_STORE_URL/import..."
HTTP_STATUS=$(curl -s -o /tmp/ccd-import-response.txt -w "%{http_code}" \
  -X POST "$DEFINITION_STORE_URL/import" \
  -H "Authorization: Bearer $IDAM_TOKEN" \
  -H "ServiceAuthorization: Bearer $S2S_TOKEN" \
  -F "file=@$BUILD_DIR/$XLSX_NAME")

if [[ "$HTTP_STATUS" -ge 200 && "$HTTP_STATUS" -lt 300 ]]; then
  echo "==> Imported. HTTP $HTTP_STATUS"
  cat /tmp/ccd-import-response.txt
  echo
else
  echo "ERROR: import failed with HTTP $HTTP_STATUS" >&2
  cat /tmp/ccd-import-response.txt >&2
  echo >&2
  exit 1
fi

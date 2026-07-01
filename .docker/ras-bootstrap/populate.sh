#!/bin/sh
# Seed organisation-level role assignments into the RAS database.
#
# Mirrors what cftlib does via lib.configureRoleAssignments(json) (see
# libs/rse-cft-lib/cftlib/lib/runtime/src/main/resources/cftlib-populate-am.sql)
# — writes directly to RAS Postgres rather than going through the HTTP
# API, which bypasses the Drools validator that doesn't have our
# role rules loaded. Case-level assignments ([CREATOR], [SPONSOR_*])
# are created at runtime by cms-template via libs/ccd-client/role-writer.ts.
#
# Idempotent: deletes any existing org-level assignments for the known
# actors before re-inserting.
#
# The UUIDs below are deterministic — rse-idam-simulator computes
# user ids as UUID.nameUUIDFromBytes(email.getBytes()) (i.e. UUIDv3 over
# MD5 of the bytes, no namespace). Recompute with:
#   node -e 'const c=require("crypto");function u(n){const h=c.createHash("md5").update(Buffer.from(n)).digest();h[6]=(h[6]&0x0f)|0x30;h[8]=(h[8]&0x3f)|0x80;const s=h.toString("hex");return `${s.slice(0,8)}-${s.slice(8,12)}-${s.slice(12,16)}-${s.slice(16,20)}-${s.slice(20)}`}console.log(u("citizen@dev.local"))'

set -eu

# Known users and their deterministic UUIDs.
CITIZEN_UID="df427fea-8c8a-394e-9b41-5e31a2702a88"      # citizen@dev.local
RECRUITER_UID="e48d475c-d088-34a7-9ea2-e049dbb14dea"    # recruiter@dev.local
HR_UID="fca330e7-7b74-3211-8bd0-9debb307578b"           # hr@dev.local
SYSTEM_UID="eacbd466-0a37-3922-91c6-2231538f3fba"       # cms-template-system@hmcts.net
TEST_CITIZEN_UID="e4e45f99-b890-38e9-900e-2b1b27f23ecf" # test-citizen@dev.local
TEST_SPONSOR_UID="c4bac33a-4e6b-3ae5-a449-ea9c3f54a451" # test-sponsor@dev.local

echo "==> Seeding RAS org-level role assignments..."

export PGPASSWORD=am
psql -h am-role-assignment-database -U am -d role_assignment <<SQL
  DELETE FROM role_assignment
  WHERE actor_id IN ('$CITIZEN_UID', '$RECRUITER_UID', '$HR_UID', '$SYSTEM_UID',
                     '$TEST_CITIZEN_UID', '$TEST_SPONSOR_UID')
    AND role_type = 'ORGANISATION';

  INSERT INTO role_assignment (
    id, actor_id_type, actor_id, role_type, role_name, classification,
    grant_type, role_category, read_only, begin_time, end_time, attributes, created
  ) VALUES
    (gen_random_uuid(), 'IDAM', '$CITIZEN_UID',      'ORGANISATION', 'citizen',                    'PUBLIC', 'STANDARD', 'CITIZEN',          false, now(), now() + interval '10 years', '{}'::jsonb, now()),
    (gen_random_uuid(), 'IDAM', '$RECRUITER_UID',    'ORGANISATION', 'caseworker-cms-solicitor',   'PUBLIC', 'STANDARD', 'PROFESSIONAL',     false, now(), now() + interval '10 years', '{}'::jsonb, now()),
    (gen_random_uuid(), 'IDAM', '$HR_UID',           'ORGANISATION', 'caseworker-cms',             'PUBLIC', 'STANDARD', 'LEGAL_OPERATIONS', false, now(), now() + interval '10 years', '{}'::jsonb, now()),
    (gen_random_uuid(), 'IDAM', '$SYSTEM_UID',       'ORGANISATION', 'caseworker',                 'PUBLIC', 'STANDARD', 'LEGAL_OPERATIONS', false, now(), now() + interval '10 years', '{}'::jsonb, now()),
    (gen_random_uuid(), 'IDAM', '$SYSTEM_UID',       'ORGANISATION', 'caseworker-ras-validation',  'PUBLIC', 'STANDARD', 'LEGAL_OPERATIONS', false, now(), now() + interval '10 years', '{}'::jsonb, now()),
    (gen_random_uuid(), 'IDAM', '$TEST_CITIZEN_UID', 'ORGANISATION', 'citizen',                    'PUBLIC', 'STANDARD', 'CITIZEN',          false, now(), now() + interval '10 years', '{}'::jsonb, now()),
    (gen_random_uuid(), 'IDAM', '$TEST_SPONSOR_UID', 'ORGANISATION', 'citizen',                    'PUBLIC', 'STANDARD', 'CITIZEN',          false, now(), now() + interval '10 years', '{}'::jsonb, now());

  INSERT INTO actor_cache_control (actor_id, etag, json_response)
  VALUES
    ('$CITIZEN_UID',      1, '{}'::jsonb),
    ('$RECRUITER_UID',    1, '{}'::jsonb),
    ('$HR_UID',           1, '{}'::jsonb),
    ('$SYSTEM_UID',       1, '{}'::jsonb),
    ('$TEST_CITIZEN_UID', 1, '{}'::jsonb),
    ('$TEST_SPONSOR_UID', 1, '{}'::jsonb)
  ON CONFLICT (actor_id) DO UPDATE SET etag = actor_cache_control.etag + 1;
SQL

echo "==> RAS bootstrap complete"

import { randomUUID } from "node:crypto";
import pg from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { listSponsoredCases } from "#case";

const DB_URL = process.env.DATABASE_URL ?? "postgresql://hmcts@localhost:5432/cms_template";

const admin = new pg.Pool({ connectionString: DB_URL });

// Two AWAITING_SPONSOR cases with an applicant + ccd mirror; the caller is a
// sponsor party on both. On CASE-B the caller has filed a statement; on CASE-C
// they have not — so callerHasEndorsed differs.
const CASE_B = randomUUID();
const CASE_C = randomUUID();
const CCD_B = `ccd-${randomUUID()}`;
const CCD_C = `ccd-${randomUUID()}`;
const CALLER_UID = randomUUID();
const PARTY_B = randomUUID();
const PARTY_C = randomUUID();

beforeAll(async () => {
  await admin.query("DELETE FROM supporting_statement WHERE case_id = ANY($1::uuid[])", [[CASE_B, CASE_C]]);
  await admin.query("DELETE FROM case_party WHERE case_id = ANY($1::uuid[])", [[CASE_B, CASE_C]]);
  await admin.query("DELETE FROM applicant WHERE case_id = ANY($1::uuid[])", [[CASE_B, CASE_C]]);
  await admin.query("DELETE FROM ccd_case_view WHERE case_id = ANY($1::uuid[])", [[CASE_B, CASE_C]]);
  await admin.query("DELETE FROM case_data WHERE id = ANY($1::uuid[])", [[CASE_B, CASE_C]]);

  await admin.query(
    `INSERT INTO case_data (id, reference, state, revision) VALUES
       ($1, 'SPON-B', 'AWAITING_SPONSOR', 0),
       ($2, 'SPON-C', 'AWAITING_SPONSOR', 0)`,
    [CASE_B, CASE_C]
  );
  await admin.query(
    `INSERT INTO applicant (id, case_id, first_name, last_name, user_id) VALUES
       ($1, $2, 'Robin', 'Sponsor', $3),
       ($4, $5, 'Sam', 'Backer', $6)`,
    [randomUUID(), CASE_B, randomUUID(), randomUUID(), CASE_C, randomUUID()]
  );
  await admin.query(
    `INSERT INTO ccd_case_view (id, case_id, first_name, last_name, state, ccd_ref) VALUES
       ($1, $2, 'Robin', 'Sponsor', 'AWAITING_SPONSOR', $3),
       ($4, $5, 'Sam', 'Backer', 'AWAITING_SPONSOR', $6)`,
    [randomUUID(), CASE_B, CCD_B, randomUUID(), CASE_C, CCD_C]
  );
  // The caller is a sponsor party on both cases.
  await admin.query(
    `INSERT INTO case_party (id, case_id, role, rank, user_id) VALUES
       ($1, $2, 'SPONSOR', 1, $3),
       ($4, $5, 'SPONSOR', 1, $3)`,
    [PARTY_B, CASE_B, CALLER_UID, PARTY_C, CASE_C]
  );
  // On CASE-B the caller has already CONFIRMED (submitted_at set); on CASE-C
  // they have not. callerHasEndorsed counts confirmations, not drafts (F6).
  await admin.query("INSERT INTO supporting_statement (id, case_id, party_id, content, submitted_at) VALUES ($1, $2, $3, 'my statement', now())", [
    randomUUID(),
    CASE_B,
    PARTY_B
  ]);
});

afterAll(async () => {
  await admin.query("DELETE FROM supporting_statement WHERE case_id = ANY($1::uuid[])", [[CASE_B, CASE_C]]);
  await admin.query("DELETE FROM case_party WHERE case_id = ANY($1::uuid[])", [[CASE_B, CASE_C]]);
  await admin.query("DELETE FROM applicant WHERE case_id = ANY($1::uuid[])", [[CASE_B, CASE_C]]);
  await admin.query("DELETE FROM ccd_case_view WHERE case_id = ANY($1::uuid[])", [[CASE_B, CASE_C]]);
  await admin.query("DELETE FROM case_data WHERE id = ANY($1::uuid[])", [[CASE_B, CASE_C]]);
  await admin.end();
});

describe("listSponsoredCases (withBypass over RLS)", () => {
  it("should return only the cases the caller sponsors, with applicant name, state, and party-matched endorsement", async () => {
    const cases = await listSponsoredCases(CALLER_UID, [CCD_B]);
    expect(cases).toEqual([{ reference: "SPON-B", applicantName: "Robin Sponsor", state: "AWAITING_SPONSOR", ccdRef: CCD_B, callerHasEndorsed: true }]);
  });

  it("should resolve multiple sponsored ccd ids, skip unknown ones, and reflect per-case endorsement", async () => {
    const cases = await listSponsoredCases(CALLER_UID, [CCD_B, CCD_C, "ccd-does-not-exist"]);
    expect(cases).toEqual([
      { reference: "SPON-B", applicantName: "Robin Sponsor", state: "AWAITING_SPONSOR", ccdRef: CCD_B, callerHasEndorsed: true },
      { reference: "SPON-C", applicantName: "Sam Backer", state: "AWAITING_SPONSOR", ccdRef: CCD_C, callerHasEndorsed: false }
    ]);
  });
});

import { randomUUID } from "node:crypto";
import pg from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { listSponsoredCases } from "#case";

const DB_URL = process.env.DATABASE_URL ?? "postgresql://hmcts@localhost:5432/cms_template";

const admin = new pg.Pool({ connectionString: DB_URL });

// Two APPROVED cases with an applicant + ccd mirror; the citizen sponsors B only.
const CASE_B = randomUUID();
const CASE_C = randomUUID();
const CCD_B = `ccd-${randomUUID()}`;
const CCD_C = `ccd-${randomUUID()}`;

beforeAll(async () => {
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
});

afterAll(async () => {
  await admin.query("DELETE FROM applicant WHERE case_id = ANY($1::uuid[])", [[CASE_B, CASE_C]]);
  await admin.query("DELETE FROM ccd_case_view WHERE case_id = ANY($1::uuid[])", [[CASE_B, CASE_C]]);
  await admin.query("DELETE FROM case_data WHERE id = ANY($1::uuid[])", [[CASE_B, CASE_C]]);
  await admin.end();
});

describe("listSponsoredCases (withBypass over RLS)", () => {
  it("should return only the cases the citizen sponsors, with applicant name and state", async () => {
    const cases = await listSponsoredCases([CCD_B]);
    expect(cases).toEqual([{ reference: "SPON-B", applicantName: "Robin Sponsor", state: "AWAITING_SPONSOR", ccdRef: CCD_B, endorsedRoles: [] }]);
  });

  it("should resolve multiple sponsored ccd ids and skip unknown ones", async () => {
    const cases = await listSponsoredCases([CCD_B, CCD_C, "ccd-does-not-exist"]);
    expect(cases).toEqual([
      { reference: "SPON-B", applicantName: "Robin Sponsor", state: "AWAITING_SPONSOR", ccdRef: CCD_B, endorsedRoles: [] },
      { reference: "SPON-C", applicantName: "Sam Backer", state: "AWAITING_SPONSOR", ccdRef: CCD_C, endorsedRoles: [] }
    ]);
  });
});

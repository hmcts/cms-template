import { randomUUID } from "node:crypto";
import pg from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { loadStatementContent, saveStatement, sponsorEndorsementStatus } from "#case";
import { withCase } from "#prisma-client";

const DB_URL = process.env.DATABASE_URL ?? "postgresql://hmcts@localhost:5432/cms_template";

const admin = new pg.Pool({ connectionString: DB_URL });

// One AWAITING_SPONSOR case with two sponsors. SPONSOR_1 writes through the app
// code path; SPONSOR_2 seeds directly. Row-role RLS must keep each sponsor's
// statement private to them.
const CASE = randomUUID();
const CCD = `ccd-${randomUUID()}`;
const SPONSOR_1_UID = randomUUID();
const SPONSOR_2_UID = randomUUID();
const CREATOR_UID = randomUUID();

beforeAll(async () => {
  await admin.query("DELETE FROM case_event WHERE case_id = $1", [CASE]);
  await admin.query("DELETE FROM supporting_statement WHERE case_id = $1", [CASE]);
  await admin.query("DELETE FROM ccd_case_view WHERE case_id = $1", [CASE]);
  await admin.query("DELETE FROM case_data WHERE id = $1", [CASE]);

  await admin.query("INSERT INTO case_data (id, reference, state, revision) VALUES ($1, 'SPON-END', 'AWAITING_SPONSOR', 0)", [CASE]);
  await admin.query(
    "INSERT INTO ccd_case_view (id, case_id, first_name, last_name, state, ccd_ref) VALUES ($1, $2, 'Alex', 'Applicant', 'AWAITING_SPONSOR', $3)",
    [randomUUID(), CASE, CCD]
  );
});

afterAll(async () => {
  await admin.query("DELETE FROM case_event WHERE case_id = $1", [CASE]);
  await admin.query("DELETE FROM supporting_statement WHERE case_id = $1", [CASE]);
  await admin.query("DELETE FROM ccd_case_view WHERE case_id = $1", [CASE]);
  await admin.query("DELETE FROM case_data WHERE id = $1", [CASE]);
  await admin.end();
});

describe("sponsor endorsement (RLS row-role, via app code path)", () => {
  it("should let SPONSOR_1 save and read back their own statement", async () => {
    await withCase({ id: SPONSOR_1_UID, roles: ["CITIZEN", "[SPONSOR_1]"] }, CASE, (db) =>
      saveStatement(db, CASE, "[SPONSOR_1]", "Sponsor one supporting statement.")
    );

    const content = await withCase({ id: SPONSOR_1_UID, roles: ["CITIZEN", "[SPONSOR_1]"] }, CASE, (db) => loadStatementContent(db));
    expect(content).toBe("Sponsor one supporting statement.");
  });

  it("should hide SPONSOR_1's statement from SPONSOR_2 and vice versa", async () => {
    await withCase({ id: SPONSOR_2_UID, roles: ["CITIZEN", "[SPONSOR_2]"] }, CASE, (db) =>
      saveStatement(db, CASE, "[SPONSOR_2]", "Sponsor two supporting statement.")
    );

    const asSponsor2 = await withCase({ id: SPONSOR_2_UID, roles: ["CITIZEN", "[SPONSOR_2]"] }, CASE, (db) => loadStatementContent(db));
    expect(asSponsor2).toBe("Sponsor two supporting statement.");

    const asSponsor1 = await withCase({ id: SPONSOR_1_UID, roles: ["CITIZEN", "[SPONSOR_1]"] }, CASE, (db) => loadStatementContent(db));
    expect(asSponsor1).toBe("Sponsor one supporting statement.");
  });

  it("should show the [CREATOR] no supporting statements (no sponsor role)", async () => {
    const asCreator = await withCase({ id: CREATOR_UID, roles: ["CITIZEN", "[CREATOR]"] }, CASE, (db) => loadStatementContent(db));
    expect(asCreator).toBeNull();
  });

  it("should count both sponsors as endorsed via sponsorEndorsementStatus (withBypass)", async () => {
    const status = await sponsorEndorsementStatus(CASE);
    expect(status).toEqual({ sponsor1: true, sponsor2: true, both: true });
  });
});

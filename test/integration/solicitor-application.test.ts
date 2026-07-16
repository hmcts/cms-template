import { randomUUID } from "node:crypto";
import pg from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { CaseState, withCase } from "#prisma-client";

const DB_URL = process.env.DATABASE_URL ?? "postgresql://hmcts@localhost:5432/cms_template";

const admin = new pg.Pool({ connectionString: DB_URL });

// A solicitor-created DRAFT case: the solicitor is the [CREATOR] (they write
// every applicant + firm field), the applicant has no userId (the developer is
// not an IDAM identity in this flow), and two sponsor parties are chosen.
const CASE = randomUUID();
const CCD = `ccd-${randomUUID()}`;
const SOLICITOR_UID = randomUUID();
const OTHER_UID = randomUUID();
const SPONSOR_1_UID = randomUUID();
const SPONSOR_2_UID = randomUUID();

const CREATOR = { id: SOLICITOR_UID, roles: ["SOLICITOR", "[CREATOR]"], parties: [] };

beforeAll(async () => {
  await admin.query("DELETE FROM case_event WHERE case_id = $1", [CASE]);
  await admin.query("DELETE FROM review WHERE case_id = $1", [CASE]);
  await admin.query("DELETE FROM case_party WHERE case_id = $1", [CASE]);
  await admin.query("DELETE FROM applicant WHERE case_id = $1", [CASE]);
  await admin.query("DELETE FROM application WHERE case_id = $1", [CASE]);
  await admin.query("DELETE FROM solicitor_details WHERE case_id = $1", [CASE]);
  await admin.query("DELETE FROM address WHERE case_id = $1", [CASE]);
  await admin.query("DELETE FROM ccd_case_view WHERE case_id = $1", [CASE]);
  await admin.query("DELETE FROM case_data WHERE id = $1", [CASE]);

  // The shell a solicitor create produces: Case + CcdCaseView + Applicant
  // (userId null) + Application linked to SolicitorDetails.
  await admin.query("INSERT INTO case_data (id, reference, state, revision) VALUES ($1, 'SOL-APP', 'DRAFT', 0)", [CASE]);
  await admin.query("INSERT INTO ccd_case_view (id, case_id, state, ccd_ref) VALUES ($1, $2, 'DRAFT', $3)", [randomUUID(), CASE, CCD]);
  await admin.query("INSERT INTO applicant (id, case_id, user_id) VALUES ($1, $2, NULL)", [randomUUID(), CASE]);
  const sd = await admin.query("INSERT INTO solicitor_details (id, case_id, solicitor_user_id) VALUES ($1, $2, $3) RETURNING id", [
    randomUUID(),
    CASE,
    SOLICITOR_UID
  ]);
  await admin.query("INSERT INTO application (id, case_id, solicitor_details_id) VALUES ($1, $2, $3)", [randomUUID(), CASE, sd.rows[0].id]);
});

afterAll(async () => {
  await admin.query("DELETE FROM case_event WHERE case_id = $1", [CASE]);
  await admin.query("DELETE FROM review WHERE case_id = $1", [CASE]);
  await admin.query("DELETE FROM case_party WHERE case_id = $1", [CASE]);
  await admin.query("DELETE FROM applicant WHERE case_id = $1", [CASE]);
  await admin.query("DELETE FROM application WHERE case_id = $1", [CASE]);
  await admin.query("DELETE FROM solicitor_details WHERE case_id = $1", [CASE]);
  await admin.query("DELETE FROM address WHERE case_id = $1", [CASE]);
  await admin.query("DELETE FROM ccd_case_view WHERE case_id = $1", [CASE]);
  await admin.query("DELETE FROM case_data WHERE id = $1", [CASE]);
  await admin.end();
});

describe("solicitor application (RLS as [CREATOR], via app code path)", () => {
  it("should let the [CREATOR] solicitor write and read back the full applicant, address and firm graph", async () => {
    await withCase(CREATOR, CASE, async (db) => {
      await db.applicant.update({ where: { caseId: CASE }, data: { firstName: "Ada", lastName: "Lovelace", dateOfBirth: new Date(Date.UTC(1990, 0, 1)) } });
      const address = await db.address.create({ data: { caseId: CASE, line1: "1 High Street", town: "London", postcode: "SW1A 1AA" } });
      await db.applicant.update({ where: { caseId: CASE }, data: { addressId: address.id } });
      await db.application.update({ where: { caseId: CASE }, data: { experience: "Ten years building public-sector services." } });
      await db.solicitorDetails.updateMany({ where: { caseId: CASE }, data: { firmName: "Lovelace & Co", sraNumber: "123456" } });
    });

    const readBack = await withCase(CREATOR, CASE, async (db) => ({
      applicant: await db.applicant.findFirst({
        select: { firstName: true, lastName: true, userId: true, address: { select: { line1: true, postcode: true } } }
      }),
      solicitorDetails: await db.solicitorDetails.findFirst({ select: { firmName: true, sraNumber: true, solicitorUserId: true } })
    }));

    expect(readBack.applicant).toMatchObject({
      firstName: "Ada",
      lastName: "Lovelace",
      userId: null,
      address: { line1: "1 High Street", postcode: "SW1A 1AA" }
    });
    expect(readBack.solicitorDetails).toMatchObject({ firmName: "Lovelace & Co", sraNumber: "123456", solicitorUserId: SOLICITOR_UID });
  });

  it("should write two sponsor party rows the submission can later read", async () => {
    await withCase(CREATOR, CASE, async (db) => {
      await db.caseParty.create({ data: { caseId: CASE, role: "SPONSOR", rank: 1, userId: SPONSOR_1_UID } });
      await db.caseParty.create({ data: { caseId: CASE, role: "SPONSOR", rank: 2, userId: SPONSOR_2_UID } });
    });

    const parties = await withCase(CREATOR, CASE, (db) =>
      db.caseParty.findMany({ where: { role: "SPONSOR" }, select: { userId: true, rank: true }, orderBy: { rank: "asc" } })
    );
    expect(parties).toEqual([
      { userId: SPONSOR_1_UID, rank: 1 },
      { userId: SPONSOR_2_UID, rank: 2 }
    ]);
  });

  it("should not expose this case's applicant to a transaction scoped to a different case (case-scoped RLS)", async () => {
    // Case-scoped tables gate on case_id = app_case(): a transaction scoped to
    // another case id sees none of this case's rows, whoever opens it.
    const otherCaseId = randomUUID();
    const applicant = await withCase({ id: OTHER_UID, roles: ["SOLICITOR", "[CREATOR]"], parties: [] }, otherCaseId, (db) =>
      db.applicant.findFirst({ where: { caseId: CASE }, select: { firstName: true } })
    );
    expect(applicant).toBeNull();
  });

  it("should keep the case in DRAFT until submission", async () => {
    const caseRow = await withCase(CREATOR, CASE, (db) => db.case.findFirst({ select: { state: true } }));
    expect(caseRow?.state).toBe(CaseState.DRAFT);
  });

  it("should let the [CREATOR] read the review decision once a caseworker has decided (case-view)", async () => {
    // Seed a Review as the caseworker would (ticket 12). The solicitor case
    // view reads it under the case [CREATOR] scope — Review carries no @access,
    // so the case-scoped policy alone governs it.
    await admin.query("INSERT INTO review (id, case_id, outcome, outcome_reason, decided_by_user_id) VALUES ($1, $2, 'APPROVED', 'Strong candidate', $3)", [
      randomUUID(),
      CASE,
      randomUUID()
    ]);

    const review = await withCase(CREATOR, CASE, (db) => db.review.findFirst({ select: { outcome: true, outcomeReason: true } }));
    expect(review).toEqual({ outcome: "APPROVED", outcomeReason: "Strong candidate" });

    await admin.query("DELETE FROM review WHERE case_id = $1", [CASE]);
  });
});

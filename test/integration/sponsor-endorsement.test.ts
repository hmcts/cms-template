import { randomUUID } from "node:crypto";
import pg from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { confirmEndorsement, loadStatementContent, saveStatement, sponsorEndorsementStatus } from "#case";
import { withCase } from "#prisma-client";

const DB_URL = process.env.DATABASE_URL ?? "postgresql://hmcts@localhost:5432/cms_template";

const admin = new pg.Pool({ connectionString: DB_URL });

// One AWAITING_SPONSOR case with two sponsor parties. Sponsor 1 writes through
// the app code path; sponsor 2 seeds directly. @row-party RLS must keep each
// sponsor's statement private to them (their own case_party id in app.party_ids).
const CASE = randomUUID();
const CCD = `ccd-${randomUUID()}`;
const PARTY_1 = randomUUID();
const PARTY_2 = randomUUID();
const SPONSOR_1_UID = randomUUID();
const SPONSOR_2_UID = randomUUID();
const CREATOR_UID = randomUUID();

beforeAll(async () => {
  await admin.query("DELETE FROM case_event WHERE case_id = $1", [CASE]);
  await admin.query("DELETE FROM supporting_statement WHERE case_id = $1", [CASE]);
  await admin.query("DELETE FROM case_party WHERE case_id = $1", [CASE]);
  await admin.query("DELETE FROM ccd_case_view WHERE case_id = $1", [CASE]);
  await admin.query("DELETE FROM case_data WHERE id = $1", [CASE]);

  await admin.query("INSERT INTO case_data (id, reference, state, revision) VALUES ($1, 'SPON-END', 'AWAITING_SPONSOR', 0)", [CASE]);
  await admin.query(
    "INSERT INTO ccd_case_view (id, case_id, first_name, last_name, state, ccd_ref) VALUES ($1, $2, 'Alex', 'Applicant', 'AWAITING_SPONSOR', $3)",
    [randomUUID(), CASE, CCD]
  );
  await admin.query(
    `INSERT INTO case_party (id, case_id, role, rank, user_id) VALUES
       ($1, $2, 'SPONSOR', 1, $3),
       ($4, $2, 'SPONSOR', 2, $5)`,
    [PARTY_1, CASE, SPONSOR_1_UID, PARTY_2, SPONSOR_2_UID]
  );
});

afterAll(async () => {
  await admin.query("DELETE FROM case_event WHERE case_id = $1", [CASE]);
  await admin.query("DELETE FROM supporting_statement WHERE case_id = $1", [CASE]);
  await admin.query("DELETE FROM case_party WHERE case_id = $1", [CASE]);
  await admin.query("DELETE FROM ccd_case_view WHERE case_id = $1", [CASE]);
  await admin.query("DELETE FROM case_data WHERE id = $1", [CASE]);
  await admin.end();
});

describe("sponsor endorsement (RLS @row-party, via app code path)", () => {
  it("should let sponsor 1 save and read back their own statement", async () => {
    await withCase({ id: SPONSOR_1_UID, roles: ["CITIZEN", "[SPONSOR]"], parties: [PARTY_1] }, CASE, (db) =>
      saveStatement(db, CASE, PARTY_1, "Sponsor one supporting statement.")
    );

    const content = await withCase({ id: SPONSOR_1_UID, roles: ["CITIZEN", "[SPONSOR]"], parties: [PARTY_1] }, CASE, (db) => loadStatementContent(db));
    expect(content).toBe("Sponsor one supporting statement.");
  });

  it("should hide sponsor 1's statement from sponsor 2 and vice versa", async () => {
    await withCase({ id: SPONSOR_2_UID, roles: ["CITIZEN", "[SPONSOR]"], parties: [PARTY_2] }, CASE, (db) =>
      saveStatement(db, CASE, PARTY_2, "Sponsor two supporting statement.")
    );

    const asSponsor2 = await withCase({ id: SPONSOR_2_UID, roles: ["CITIZEN", "[SPONSOR]"], parties: [PARTY_2] }, CASE, (db) => loadStatementContent(db));
    expect(asSponsor2).toBe("Sponsor two supporting statement.");

    const asSponsor1 = await withCase({ id: SPONSOR_1_UID, roles: ["CITIZEN", "[SPONSOR]"], parties: [PARTY_1] }, CASE, (db) => loadStatementContent(db));
    expect(asSponsor1).toBe("Sponsor one supporting statement.");
  });

  it("should show the [CREATOR] no supporting statements (holds no sponsor party)", async () => {
    const asCreator = await withCase({ id: CREATOR_UID, roles: ["CITIZEN", "[CREATOR]"], parties: [] }, CASE, (db) => loadStatementContent(db));
    expect(asCreator).toBeNull();
  });

  it("should not count drafted-but-unconfirmed statements as endorsed", async () => {
    // Both sponsors have saved drafts (prior tests) but neither has confirmed —
    // completion counts confirmations only (F6), so nothing is endorsed yet.
    const status = await sponsorEndorsementStatus(CASE);
    expect(status).toEqual({ endorsed: 0, required: 2, all: false });
  });

  it("should count both sponsor parties as endorsed once both have CONFIRMED", async () => {
    await withCase({ id: SPONSOR_1_UID, roles: ["CITIZEN", "[SPONSOR]"], parties: [PARTY_1] }, CASE, (db) => confirmEndorsement(db, CASE, PARTY_1));
    await withCase({ id: SPONSOR_2_UID, roles: ["CITIZEN", "[SPONSOR]"], parties: [PARTY_2] }, CASE, (db) => confirmEndorsement(db, CASE, PARTY_2));

    const status = await sponsorEndorsementStatus(CASE);
    expect(status).toEqual({ endorsed: 2, required: 2, all: true });
  });

  it("should drop a confirmed statement back to unconfirmed when its content is edited", async () => {
    // Sponsor 1 (confirmed by the prior test) edits their statement. saveStatement
    // clears submittedAt, so their endorsement no longer counts until reconfirmed
    // — closing the edited-but-never-reconfirmed hole (F6, docs/role-rework).
    await withCase({ id: SPONSOR_1_UID, roles: ["CITIZEN", "[SPONSOR]"], parties: [PARTY_1] }, CASE, (db) =>
      saveStatement(db, CASE, PARTY_1, "Sponsor one REVISED supporting statement.")
    );

    const status = await sponsorEndorsementStatus(CASE);
    expect(status).toEqual({ endorsed: 1, required: 2, all: false });
  });
});

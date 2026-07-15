import { randomUUID } from "node:crypto";
import pg from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

const DB_URL = process.env.DATABASE_URL ?? "postgresql://hmcts@localhost:5432/cms_template";

// One admin pool (superuser, BYPASSRLS) for setup/teardown; one app pool that
// SET ROLE app_user per transaction so RLS applies.
const admin = new pg.Pool({ connectionString: DB_URL });

const CASE_A = "11111111-1111-1111-1111-111111111111";
const CASE_B = "22222222-2222-2222-2222-222222222222";
const USER_A = "aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa";
// Sponsor party ids (case_party.id) — the app.party_ids that @row-party gates on.
const PARTY_1 = "00000000-0000-0000-0000-0000000000a1";
const PARTY_2 = "00000000-0000-0000-0000-0000000000a2";
const SPONSOR_1_UID = "aaaaaaaa-0000-0000-0000-000000000001";
const SPONSOR_2_UID = "aaaaaaaa-0000-0000-0000-000000000002";
const SS_1 = "00000000-0000-0000-0000-000000000001";
const SS_2 = "00000000-0000-0000-0000-000000000002";

beforeAll(async () => {
  // Clean slate.
  await admin.query("DELETE FROM case_event");
  await admin.query("DELETE FROM supporting_statement");
  await admin.query("DELETE FROM case_party");
  await admin.query("DELETE FROM applicant");
  await admin.query("DELETE FROM application");
  await admin.query("DELETE FROM ccd_case_view");
  await admin.query("DELETE FROM review");
  await admin.query("DELETE FROM case_data");

  await admin.query(
    `INSERT INTO case_data (id, reference, state, revision) VALUES
       ($1, 'CASE-A', 'DRAFT', 0),
       ($2, 'CASE-B', 'DRAFT', 0)`,
    [CASE_A, CASE_B]
  );

  await admin.query(
    `INSERT INTO applicant (id, case_id, first_name, last_name, date_of_birth) VALUES
       ($1, $2, 'Pat', 'Morgan', '1980-01-15')`,
    [randomUUID(), CASE_A]
  );

  // Two sponsor parties on CASE-A. Membership is the case_party row id, not a role.
  await admin.query(
    `INSERT INTO case_party (id, case_id, role, rank, user_id) VALUES
       ($1, $2, 'SPONSOR', 1, $3),
       ($4, $2, 'SPONSOR', 2, $5)`,
    [PARTY_1, CASE_A, SPONSOR_1_UID, PARTY_2, SPONSOR_2_UID]
  );

  await admin.query(
    `INSERT INTO supporting_statement (id, case_id, party_id, content) VALUES
       ($1, $2, $3, 'first sponsor statement'),
       ($4, $2, $5, 'second sponsor statement')`,
    [SS_1, CASE_A, PARTY_1, SS_2, PARTY_2]
  );
});

afterAll(async () => {
  await admin.end();
});

async function asApp<T>(vars: { userId: string; caseId: string; roles: string; parties?: string }, fn: (client: pg.PoolClient) => Promise<T>): Promise<T> {
  const client = await admin.connect();
  try {
    await client.query("BEGIN");
    await client.query("SET LOCAL ROLE app_user");
    await client.query("SELECT set_config('app.user_id',    $1, true)", [vars.userId]);
    await client.query("SELECT set_config('app.case_id',    $1, true)", [vars.caseId]);
    await client.query("SELECT set_config('app.user_roles', $1, true)", [vars.roles]);
    await client.query("SELECT set_config('app.party_ids',  $1, true)", [vars.parties ?? ""]);
    const result = await fn(client);
    await client.query("ROLLBACK");
    return result;
  } catch (err) {
    try {
      await client.query("ROLLBACK");
    } catch {
      // ignore — the connection may already be aborted
    }
    throw err;
  } finally {
    client.release();
  }
}

async function asAppCommit<T>(
  vars: { userId: string; caseId: string; roles: string; parties?: string },
  fn: (client: pg.PoolClient) => Promise<T>
): Promise<T> {
  const client = await admin.connect();
  try {
    await client.query("BEGIN");
    await client.query("SET LOCAL ROLE app_user");
    await client.query("SELECT set_config('app.user_id',    $1, true)", [vars.userId]);
    await client.query("SELECT set_config('app.case_id',    $1, true)", [vars.caseId]);
    await client.query("SELECT set_config('app.user_roles', $1, true)", [vars.roles]);
    await client.query("SELECT set_config('app.party_ids',  $1, true)", [vars.parties ?? ""]);
    const result = await fn(client);
    await client.query("COMMIT");
    return result;
  } catch (err) {
    await client.query("ROLLBACK");
    throw err;
  } finally {
    client.release();
  }
}

describe("RLS: case scope", () => {
  it("denies a forged case_id", async () => {
    const rows = await asApp({ userId: USER_A, caseId: CASE_B, roles: "CREATOR" }, async (c) => {
      const r = await c.query("SELECT id FROM case_data WHERE id = $1", [CASE_A]);
      return r.rows;
    });
    expect(rows).toHaveLength(0);
  });

  it("denies all reads when session vars are unset", async () => {
    const client = await admin.connect();
    try {
      await client.query("BEGIN");
      await client.query("SET LOCAL ROLE app_user");
      const r = await client.query("SELECT id FROM case_data");
      expect(r.rows).toHaveLength(0);
      await client.query("ROLLBACK");
    } finally {
      client.release();
    }
  });
});

describe("RLS: party tagging on supporting_statement (@row-party)", () => {
  it("party 1 sees only their statement", async () => {
    const rows = await asApp({ userId: SPONSOR_1_UID, caseId: CASE_A, roles: "CITIZEN,[SPONSOR]", parties: PARTY_1 }, async (c) => {
      const r = await c.query("SELECT party_id FROM supporting_statement ORDER BY content");
      return r.rows.map((row) => row.party_id);
    });
    expect(rows).toEqual([PARTY_1]);
  });

  it("party 2 sees only their statement", async () => {
    const rows = await asApp({ userId: SPONSOR_2_UID, caseId: CASE_A, roles: "CITIZEN,[SPONSOR]", parties: PARTY_2 }, async (c) => {
      const r = await c.query("SELECT party_id FROM supporting_statement ORDER BY content");
      return r.rows.map((row) => row.party_id);
    });
    expect(rows).toEqual([PARTY_2]);
  });

  it("a caller holding both party ids sees both statements", async () => {
    const rows = await asApp({ userId: USER_A, caseId: CASE_A, roles: "CITIZEN,[SPONSOR]", parties: `${PARTY_1},${PARTY_2}` }, async (c) => {
      const r = await c.query("SELECT party_id FROM supporting_statement ORDER BY content");
      return r.rows.map((row) => row.party_id);
    });
    expect(rows).toEqual([PARTY_1, PARTY_2]);
  });

  it("role without a party row sees no party-tagged rows (default-deny)", async () => {
    const rows = await asApp({ userId: USER_A, caseId: CASE_A, roles: "CITIZEN,[SPONSOR]", parties: "" }, async (c) => {
      const r = await c.query("SELECT party_id FROM supporting_statement");
      return r.rows;
    });
    expect(rows).toHaveLength(0);
  });
});

// The masking view keys off column_role_access, which the @access annotation
// seeds with UNBRACKETED capacity names (CREATOR, SPONSOR) — so these vars use
// the seed's form, matching the generated seed rather than the runtime brackets.
describe("Column masking: applicant_v keyed by SPONSOR capacity", () => {
  it("CREATOR sees first_name and date_of_birth", async () => {
    const row = await asApp({ userId: USER_A, caseId: CASE_A, roles: "CREATOR" }, async (c) => {
      const r = await c.query("SELECT first_name, date_of_birth FROM applicant_v");
      return r.rows[0];
    });
    expect(row.first_name).toBe("Pat");
    expect(row.date_of_birth).toBeInstanceOf(Date);
  });

  it("SPONSOR sees first_name but date_of_birth is NULL", async () => {
    const row = await asApp({ userId: SPONSOR_1_UID, caseId: CASE_A, roles: "SPONSOR", parties: PARTY_1 }, async (c) => {
      const r = await c.query("SELECT first_name, date_of_birth FROM applicant_v");
      return r.rows[0];
    });
    expect(row.first_name).toBe("Pat");
    expect(row.date_of_birth).toBeNull();
  });

  it("SPONSOR update to date_of_birth raises 'no write permission'", async () => {
    await expect(
      asApp({ userId: SPONSOR_1_UID, caseId: CASE_A, roles: "SPONSOR", parties: PARTY_1 }, async (c) => {
        await c.query("UPDATE applicant_v SET date_of_birth = '1999-01-01'");
      })
    ).rejects.toThrow(/no write permission on applicant.date_of_birth/);
  });
});

describe("Audit", () => {
  it("records actor, actor_roles and actor_parties on a party-scoped write", async () => {
    const newId = randomUUID();
    const newPartyStatement = randomUUID();
    // A fresh party + statement committed as that party, so app.party_ids is recorded.
    await admin.query("INSERT INTO case_party (id, case_id, role, rank, user_id) VALUES ($1, $2, 'SPONSOR', 3, $3)", [newPartyStatement, CASE_A, USER_A]);
    await asAppCommit({ userId: USER_A, caseId: CASE_A, roles: "CITIZEN,[SPONSOR]", parties: newPartyStatement }, async (c) => {
      await c.query("INSERT INTO supporting_statement (id, case_id, party_id, content) VALUES ($1, $2, $3, 'audit test')", [newId, CASE_A, newPartyStatement]);
    });

    const eventRows = await admin.query("SELECT op, actor, actor_roles, actor_parties, table_name, after FROM case_event WHERE row_id = $1", [newId]);
    expect(eventRows.rows).toHaveLength(1);
    expect(eventRows.rows[0].op).toBe("I");
    expect(eventRows.rows[0].actor).toBe(USER_A);
    expect(eventRows.rows[0].actor_roles).toEqual(["CITIZEN", "[SPONSOR]"]);
    expect(eventRows.rows[0].actor_parties).toEqual([newPartyStatement]);
    expect(eventRows.rows[0].table_name).toBe("supporting_statement");
    expect(eventRows.rows[0].after.content).toBe("audit test");

    const caseRow = await admin.query("SELECT revision FROM case_data WHERE id = $1", [CASE_A]);
    expect(Number(caseRow.rows[0].revision)).toBeGreaterThan(0);

    // Cleanup so other tests aren't confused.
    await admin.query("DELETE FROM case_event WHERE row_id = $1", [newId]);
    await admin.query("DELETE FROM supporting_statement WHERE id = $1", [newId]);
    await admin.query("DELETE FROM case_party WHERE id = $1", [newPartyStatement]);
  });
});

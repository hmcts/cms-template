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
const SS_1 = "00000000-0000-0000-0000-000000000001";
const SS_2 = "00000000-0000-0000-0000-000000000002";

beforeAll(async () => {
  // Clean slate.
  await admin.query("DELETE FROM case_event");
  await admin.query("DELETE FROM supporting_statement");
  await admin.query("DELETE FROM applicant");
  await admin.query("DELETE FROM application");
  await admin.query("DELETE FROM ccd_case_view");
  await admin.query("DELETE FROM review");
  await admin.query("DELETE FROM case_data");

  await admin.query(
    `INSERT INTO case_data (id, reference, state, revision) VALUES
       ($1, 'CASE-A', 'DRAFT', 0),
       ($2, 'CASE-B', 'DRAFT', 0)`,
    [CASE_A, CASE_B],
  );

  await admin.query(
    `INSERT INTO applicant (id, case_id, first_name, last_name, date_of_birth) VALUES
       ($1, $2, 'Pat', 'Morgan', '1980-01-15')`,
    [randomUUID(), CASE_A],
  );

  await admin.query(
    `INSERT INTO supporting_statement (id, case_id, role, content) VALUES
       ($1, $2, 'SPONSOR_1', 'first sponsor statement'),
       ($3, $2, 'SPONSOR_2', 'second sponsor statement')`,
    [SS_1, CASE_A, SS_2],
  );
});

afterAll(async () => {
  await admin.end();
});

async function asApp<T>(
  vars: { userId: string; caseId: string; roles: string },
  fn: (client: pg.PoolClient) => Promise<T>,
): Promise<T> {
  const client = await admin.connect();
  try {
    await client.query("BEGIN");
    await client.query("SET LOCAL ROLE app_user");
    await client.query("SELECT set_config('app.user_id',    $1, true)", [vars.userId]);
    await client.query("SELECT set_config('app.case_id',    $1, true)", [vars.caseId]);
    await client.query("SELECT set_config('app.user_roles', $1, true)", [vars.roles]);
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
  vars: { userId: string; caseId: string; roles: string },
  fn: (client: pg.PoolClient) => Promise<T>,
): Promise<T> {
  const client = await admin.connect();
  try {
    await client.query("BEGIN");
    await client.query("SET LOCAL ROLE app_user");
    await client.query("SELECT set_config('app.user_id',    $1, true)", [vars.userId]);
    await client.query("SELECT set_config('app.case_id',    $1, true)", [vars.caseId]);
    await client.query("SELECT set_config('app.user_roles', $1, true)", [vars.roles]);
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

describe("RLS: row-role tagging on supporting_statement", () => {
  it("SPONSOR_1 sees only their row", async () => {
    const rows = await asApp({ userId: USER_A, caseId: CASE_A, roles: "SPONSOR_1" }, async (c) => {
      const r = await c.query("SELECT role FROM supporting_statement ORDER BY role");
      return r.rows.map((row) => row.role);
    });
    expect(rows).toEqual(["SPONSOR_1"]);
  });

  it("SPONSOR_2 sees only their row", async () => {
    const rows = await asApp({ userId: USER_A, caseId: CASE_A, roles: "SPONSOR_2" }, async (c) => {
      const r = await c.query("SELECT role FROM supporting_statement ORDER BY role");
      return r.rows.map((row) => row.role);
    });
    expect(rows).toEqual(["SPONSOR_2"]);
  });

  it("holding both roles sees both rows", async () => {
    const rows = await asApp(
      { userId: USER_A, caseId: CASE_A, roles: "SPONSOR_1,SPONSOR_2" },
      async (c) => {
        const r = await c.query("SELECT role FROM supporting_statement ORDER BY role");
        return r.rows.map((row) => row.role);
      },
    );
    expect(rows).toEqual(["SPONSOR_1", "SPONSOR_2"]);
  });
});

describe("Column masking: applicant_v", () => {
  it("CREATOR sees first_name and date_of_birth", async () => {
    const row = await asApp({ userId: USER_A, caseId: CASE_A, roles: "CREATOR" }, async (c) => {
      const r = await c.query("SELECT first_name, date_of_birth FROM applicant_v");
      return r.rows[0];
    });
    expect(row.first_name).toBe("Pat");
    expect(row.date_of_birth).toBeInstanceOf(Date);
  });

  it("SPONSOR_1 sees first_name but date_of_birth is NULL", async () => {
    const row = await asApp({ userId: USER_A, caseId: CASE_A, roles: "SPONSOR_1" }, async (c) => {
      const r = await c.query("SELECT first_name, date_of_birth FROM applicant_v");
      return r.rows[0];
    });
    expect(row.first_name).toBe("Pat");
    expect(row.date_of_birth).toBeNull();
  });

  it("SPONSOR_1 update to date_of_birth raises 'no write permission'", async () => {
    await expect(
      asApp({ userId: USER_A, caseId: CASE_A, roles: "SPONSOR_1" }, async (c) => {
        await c.query("UPDATE applicant_v SET date_of_birth = '1999-01-01'");
      }),
    ).rejects.toThrow(/no write permission on applicant.date_of_birth/);
  });
});

describe("Audit", () => {
  it("writes a case_event row on every successful insert and bumps case_data.revision", async () => {
    // Commit a supporting_statement insert as a SPONSOR_1 user so it persists for inspection.
    const newId = randomUUID();
    await asAppCommit({ userId: USER_A, caseId: CASE_A, roles: "SPONSOR_1" }, async (c) => {
      await c.query(
        "INSERT INTO supporting_statement (id, case_id, role, content) VALUES ($1, $2, 'SPONSOR_1', 'audit test')",
        [newId, CASE_A],
      );
    });

    const eventRows = await admin.query(
      "SELECT op, actor, actor_roles, table_name, after FROM case_event WHERE row_id = $1",
      [newId],
    );
    expect(eventRows.rows).toHaveLength(1);
    expect(eventRows.rows[0].op).toBe("I");
    expect(eventRows.rows[0].actor).toBe(USER_A);
    expect(eventRows.rows[0].actor_roles).toEqual(["SPONSOR_1"]);
    expect(eventRows.rows[0].table_name).toBe("supporting_statement");
    expect(eventRows.rows[0].after.content).toBe("audit test");

    const caseRow = await admin.query("SELECT revision FROM case_data WHERE id = $1", [CASE_A]);
    expect(Number(caseRow.rows[0].revision)).toBeGreaterThan(0);

    // Cleanup so other tests aren't confused.
    await admin.query("DELETE FROM case_event WHERE row_id = $1", [newId]);
    await admin.query("DELETE FROM supporting_statement WHERE id = $1", [newId]);
  });
});

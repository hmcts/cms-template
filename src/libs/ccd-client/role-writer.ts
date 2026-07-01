import config from "config";
import pg from "pg";

let pool: pg.Pool | undefined;

function getPool(): pg.Pool {
  if (!pool) {
    pool = new pg.Pool({ connectionString: config.get<string>("ras.databaseUrl") });
  }
  return pool;
}

/**
 * Test-only — close the pool so vitest doesn't hang on open handles.
 */
export async function closeRoleWriterPool(): Promise<void> {
  if (pool) {
    await pool.end();
    pool = undefined;
  }
}

/**
 * Create a case-role assignment by writing directly to RAS's Postgres,
 * bypassing the HTTP API.
 *
 * Why direct DB writes:
 * RAS's Drools rules restrict case-role creation to S2S identities
 * `ccd_data` (via CCD's auto-assign) and `aac_manage_case_assignment`
 * (the case-assignment gateway). Direct writes from `cms_template`
 * via POST /am/role-assignments are rejected by the Drools layer with
 * `reject_unapproved_create_role_assignments` (422).
 *
 * Same approach as cftlib (`libs/rse-cft-lib`)'s
 * `lib.configureRoleAssignments(json)`, which writes the same SQL via
 * `cftlib-populate-am.sql`. The org-level seeding sidecar at
 * `.docker/ras-bootstrap/populate.sh` follows the same pattern; this
 * is the runtime equivalent for per-case roles.
 *
 * Trade-off: cms-template is now coupled to RAS's database schema.
 * The `actor_cache_control.etag` bump is needed so RAS invalidates its
 * in-process cache and re-reads the new row on the next /actors/{id}
 * GET (used by CCD when computing case-role grants on read).
 */
export async function assignCaseRole(actorId: string, caseId: string, role: string): Promise<void> {
  const caseTypeId = config.get<string>("ccd.caseTypeId");
  const jurisdictionId = config.get<string>("ccd.jurisdictionId");

  const attributes = JSON.stringify({
    caseId,
    caseType: caseTypeId,
    jurisdiction: jurisdictionId,
    substantive: "N"
  });

  const client = await getPool().connect();
  try {
    await client.query("BEGIN");
    // Idempotency: a duplicate (actor, case, role) is a no-op rather than
    // an error. RAS's HTTP API also surfaces duplicates as 422; mirror
    // that here by skipping the insert.
    const existing = await client.query(
      `SELECT 1 FROM role_assignment
       WHERE actor_id = $1 AND role_name = $2 AND attributes->>'caseId' = $3
       LIMIT 1`,
      [actorId, role, caseId]
    );
    if (existing.rowCount === 0) {
      await client.query(
        `INSERT INTO role_assignment (
          id, actor_id_type, actor_id, role_type, role_name, classification,
          grant_type, role_category, read_only, begin_time, end_time,
          attributes, created
        ) VALUES (
          gen_random_uuid(), 'IDAM', $1, 'CASE', $2, 'RESTRICTED',
          'SPECIFIC', 'CITIZEN', false, now(), null,
          $3::jsonb, now()
        )`,
        [actorId, role, attributes]
      );
    }
    await client.query(
      `INSERT INTO actor_cache_control (actor_id, etag, json_response)
       VALUES ($1, 1, '{}'::jsonb)
       ON CONFLICT (actor_id) DO UPDATE SET etag = actor_cache_control.etag + 1`,
      [actorId]
    );
    await client.query("COMMIT");
  } catch (err) {
    await client.query("ROLLBACK");
    throw err;
  } finally {
    client.release();
  }
}

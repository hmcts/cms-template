import type { ParsedModel } from "./parse-annotations.js";

export function emitPolicies(model: ParsedModel): string {
  if (!model.caseScoped) {
    return "";
  }

  const t = model.tableName;
  const scopeExpr = `${model.caseScoped.scopeColumn} = app_case()`;
  const rowExpr = model.rowRoleField
    ? ` AND ${model.rowRoleField} = ANY(app_roles())`
    : model.rowPartyField
      ? ` AND ${model.rowPartyField} = ANY(app_parties())`
      : "";
  // @owner-role gates every policy on a required capacity, so only that role
  // (e.g. [CREATOR]) may read or mutate the rows. Used for the case_party
  // membership table, which is part of the access-control TCB and must not be
  // writable by an ordinary [SPONSOR] session. See docs/CASE_FIELD_ACCESS.md.
  const ownerExpr = model.ownerRole ? ` AND '${model.ownerRole}' = ANY(app_roles())` : "";
  const using = `app_bypass() OR (${scopeExpr}${rowExpr}${ownerExpr})`;
  const insertWithCheck = model.insertWithCheckTrue ? "true" : using;

  return [
    `ALTER TABLE ${t} ENABLE ROW LEVEL SECURITY;`,
    `DROP POLICY IF EXISTS ${t}_read ON ${t};`,
    `CREATE POLICY ${t}_read ON ${t} FOR SELECT USING (${using});`,
    `DROP POLICY IF EXISTS ${t}_insert ON ${t};`,
    `CREATE POLICY ${t}_insert ON ${t} FOR INSERT WITH CHECK (${insertWithCheck});`,
    `DROP POLICY IF EXISTS ${t}_update ON ${t};`,
    `CREATE POLICY ${t}_update ON ${t} FOR UPDATE USING (${using}) WITH CHECK (${using});`,
    `DROP POLICY IF EXISTS ${t}_delete ON ${t};`,
    `CREATE POLICY ${t}_delete ON ${t} FOR DELETE USING (${using});`
  ].join("\n");
}

export function emitGrants(model: ParsedModel): string {
  if (!model.caseScoped) {
    return "";
  }
  return `GRANT SELECT, INSERT, UPDATE, DELETE ON ${model.tableName} TO app_user;`;
}

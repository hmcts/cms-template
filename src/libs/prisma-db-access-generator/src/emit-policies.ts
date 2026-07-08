import type { ParsedModel } from "./parse-annotations.js";

export function emitPolicies(model: ParsedModel): string {
  if (!model.caseScoped) {
    return "";
  }

  const t = model.tableName;
  const scopeExpr = `${model.caseScoped.scopeColumn} = app_case()`;
  const roleExpr = model.rowRoleField ? ` AND ${model.rowRoleField} = ANY(app_roles())` : "";
  const using = `app_bypass() OR (${scopeExpr}${roleExpr})`;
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

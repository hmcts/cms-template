import type { ParsedModel } from "./parse-annotations.js";

export function emitAuditTrigger(model: ParsedModel): string {
  if (!model.caseScoped || model.auditTriggerSkip) {
    return "";
  }
  const t = model.tableName;
  return [
    `DROP TRIGGER IF EXISTS audit_${t} ON ${t};`,
    `CREATE TRIGGER audit_${t} AFTER INSERT OR UPDATE OR DELETE ON ${t}`,
    `FOR EACH ROW EXECUTE FUNCTION audit_case_scoped_table();`
  ].join("\n");
}

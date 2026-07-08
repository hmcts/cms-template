import { hasAccessAnnotations } from "./emit-view.js";
import type { ParsedModel } from "./parse-annotations.js";

export function emitColumnSeed(model: ParsedModel): string {
  if (!hasAccessAnnotations(model)) {
    return "";
  }
  const t = model.tableName;
  const rows: string[] = [];
  for (const f of model.fields) {
    for (const grant of f.access) {
      for (const op of ["R", "U"] as const) {
        if (grant.ops.has(op)) {
          rows.push(`  ('${t}', '${f.columnName}', '${grant.role}', '${op}')`);
        }
      }
    }
  }
  if (rows.length === 0) {
    return `DELETE FROM column_role_access WHERE table_name='${t}';`;
  }
  return [
    `DELETE FROM column_role_access WHERE table_name='${t}';`,
    `INSERT INTO column_role_access (table_name, column_name, role, crud) VALUES`,
    `${rows.join(",\n")};`
  ].join("\n");
}

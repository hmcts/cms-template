import type { ParsedField, ParsedModel } from "./parse-annotations.js";

export function hasAccessAnnotations(model: ParsedModel): boolean {
  return model.fields.some((f) => f.access.length > 0);
}

export function emitView(model: ParsedModel): string {
  if (!hasAccessAnnotations(model)) {
    return "";
  }
  const t = model.tableName;
  const projections = model.fields.map((f) => projectField(t, f));
  return [
    `CREATE OR REPLACE VIEW ${t}_v AS SELECT`,
    `  ${projections.join(",\n  ")}`,
    `FROM ${t};`,
    `GRANT SELECT, INSERT, UPDATE, DELETE ON ${t}_v TO app_user;`
  ].join("\n");
}

function projectField(tableName: string, field: ParsedField): string {
  const hasRead = field.access.some((g) => g.ops.has("R"));
  if (!hasRead) {
    return `${field.columnName}`;
  }
  return `CASE WHEN role_can_column('${tableName}', '${field.columnName}', 'R') THEN ${field.columnName} END AS ${field.columnName}`;
}

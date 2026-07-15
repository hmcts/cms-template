import { hasAccessAnnotations } from "./emit-view.js";
import type { ParsedModel } from "./parse-annotations.js";

export function emitInsteadOfTrigger(model: ParsedModel): string {
  if (!hasAccessAnnotations(model)) {
    return "";
  }
  const t = model.tableName;
  // Every @access column needs a guard. A column with a U grant defers to
  // role_can_column (which allows the bypass path). A column with @access but
  // NO U grant for any role is update-denied for everyone except bypass —
  // without this branch such a column would be silently updatable through the
  // masking view. See docs/CASE_FIELD_ACCESS.md.
  const checks = model.fields
    .filter((f) => f.access.length > 0)
    .map((f) => {
      const guard = f.access.some((g) => g.ops.has("U")) ? `NOT role_can_column('${t}', '${f.columnName}', 'U')` : "NOT app_bypass()";
      return `  IF NEW.${f.columnName} IS DISTINCT FROM OLD.${f.columnName}\n     AND ${guard} THEN\n    RAISE EXCEPTION 'no write permission on ${t}.${f.columnName}';\n  END IF;`;
    });
  const setClauses = model.fields.map((f) => `    ${f.columnName} = NEW.${f.columnName}`).join(",\n");

  return [
    `CREATE OR REPLACE FUNCTION ${t}_v_update() RETURNS trigger`,
    `LANGUAGE plpgsql AS $$`,
    `BEGIN`,
    ...checks,
    `  UPDATE ${t}`,
    `  SET`,
    `${setClauses}`,
    `  WHERE id = OLD.id;`,
    `  RETURN NEW;`,
    `END;`,
    `$$;`,
    `DROP TRIGGER IF EXISTS ${t}_v_iou ON ${t}_v;`,
    `CREATE TRIGGER ${t}_v_iou INSTEAD OF UPDATE ON ${t}_v`,
    `FOR EACH ROW EXECUTE FUNCTION ${t}_v_update();`
  ].join("\n");
}

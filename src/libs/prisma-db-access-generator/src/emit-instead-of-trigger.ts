import { hasAccessAnnotations } from "./emit-view.js";
import type { ParsedModel } from "./parse-annotations.js";

export function emitInsteadOfTrigger(model: ParsedModel): string {
  if (!hasAccessAnnotations(model)) {
    return "";
  }
  const t = model.tableName;
  const checks = model.fields
    .filter((f) => f.access.some((g) => g.ops.has("U")))
    .map(
      (f) =>
        `  IF NEW.${f.columnName} IS DISTINCT FROM OLD.${f.columnName}\n     AND NOT role_can_column('${t}', '${f.columnName}', 'U') THEN\n    RAISE EXCEPTION 'no write permission on ${t}.${f.columnName}';\n  END IF;`
    );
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

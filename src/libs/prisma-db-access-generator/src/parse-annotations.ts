export interface ParsedField {
  name: string;
  columnName: string;
  isRowRole: boolean;
  access: AccessGrant[];
}

export interface AccessGrant {
  role: string;
  ops: Set<"C" | "R" | "U">;
}

export interface ParsedModel {
  name: string;
  tableName: string;
  fields: ParsedField[];
  caseScoped: { scopeColumn: "case_id" | "id" } | null;
  rowRoleField: string | null;
  insertWithCheckTrue: boolean;
  auditTriggerSkip: boolean;
}

export interface RawField {
  name: string;
  dbName?: string | null | undefined;
  documentation?: string | null | undefined;
}

export interface RawModel {
  name: string;
  dbName?: string | null | undefined;
  documentation?: string | null | undefined;
  fields: readonly RawField[];
}

export function parseModels(models: readonly RawModel[]): ParsedModel[] {
  return models.map(parseModel);
}

function parseModel(model: RawModel): ParsedModel {
  const docLines = (model.documentation ?? "").split(/\r?\n/);
  let caseScoped: ParsedModel["caseScoped"] = null;
  let insertWithCheckTrue = false;
  let auditTriggerSkip = false;

  for (const line of docLines) {
    const m = line.match(/^\s*@case-scoped(?:\s+via=(\w+))?\s*$/);
    if (m) {
      const via = m[1];
      if (via && via !== "id") {
        throw new Error(`${model.name}: @case-scoped via=${via} not supported (only "id" is recognised)`);
      }
      caseScoped = { scopeColumn: via === "id" ? "id" : "case_id" };
      continue;
    }
    if (/^\s*@insert-with-check\s+true\s*$/.test(line)) {
      insertWithCheckTrue = true;
    }
    if (/^\s*@no-audit\s*$/.test(line)) {
      auditTriggerSkip = true;
    }
  }

  const fields = model.fields.map(parseField);
  const rowRoleFields = fields.filter((f) => f.isRowRole);
  if (rowRoleFields.length > 1) {
    throw new Error(`${model.name}: at most one field may carry @row-role (found ${rowRoleFields.length})`);
  }
  const rowRoleField = rowRoleFields[0]?.columnName ?? null;

  return {
    name: model.name,
    tableName: model.dbName ?? model.name,
    fields,
    caseScoped,
    rowRoleField,
    insertWithCheckTrue,
    auditTriggerSkip,
  };
}

function parseField(field: RawField): ParsedField {
  const docLines = (field.documentation ?? "").split(/\r?\n/);
  let isRowRole = false;
  const access: AccessGrant[] = [];

  for (const line of docLines) {
    if (/^\s*@row-role\s*$/.test(line)) {
      isRowRole = true;
      continue;
    }
    const m = line.match(/^\s*@access\s+(.+)\s*$/);
    if (m) {
      access.push(...parseAccessClause(field.name, m[1]!));
    }
  }

  return {
    name: field.name,
    columnName: field.dbName ?? field.name,
    isRowRole,
    access,
  };
}

function parseAccessClause(fieldName: string, clause: string): AccessGrant[] {
  return clause.split(",").map((part) => {
    const trimmed = part.trim();
    const m = trimmed.match(/^([A-Z][A-Z0-9_]*):([CRU]+)$/);
    if (!m) {
      throw new Error(`@access on ${fieldName}: cannot parse "${trimmed}" — expected ROLE:LETTERS where LETTERS ⊆ CRU`);
    }
    const role = m[1]!;
    const ops = new Set<"C" | "R" | "U">();
    for (const ch of m[2]!) {
      ops.add(ch as "C" | "R" | "U");
    }
    return { role, ops };
  });
}

import { readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { getDMMF } from "@prisma/internals";
import { describe, expect, it } from "vitest";
import { emitSql } from "./emit-sql.js";
import { parseModels } from "./parse-annotations.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));

async function parseFromFixture(fixture: string) {
  const schema = await readFile(path.join(__dirname, "__fixtures__", fixture), "utf-8");
  return parseFromSchema(schema);
}

async function parseFromSchema(schema: string) {
  const dmmf = await getDMMF({ datamodel: schema });
  const rawModels = dmmf.datamodel.models.map((m) => ({
    name: m.name,
    dbName: m.dbName,
    documentation: m.documentation,
    fields: m.fields.filter((f) => f.kind === "scalar" || f.kind === "enum").map((f) => ({ name: f.name, dbName: f.dbName, documentation: f.documentation }))
  }));
  return rawModels;
}

async function run(fixture: string): Promise<string> {
  return emitSql(parseModels(await parseFromFixture(fixture)));
}

describe("emitSql", () => {
  it("basic @case-scoped", async () => {
    expect(await run("basic.prisma")).toMatchSnapshot();
  });

  it("@case-scoped + @row-role", async () => {
    expect(await run("row-role.prisma")).toMatchSnapshot();
  });

  it("@case-scoped + @row-party", async () => {
    expect(await run("row-party.prisma")).toMatchSnapshot();
  });

  it("@case-scoped via=id + @access", async () => {
    expect(await run("column-access.prisma")).toMatchSnapshot();
  });

  it("@owner-role + a CR-only (no-U) @access column", async () => {
    expect(await run("owner-role.prisma")).toMatchSnapshot();
  });
});

describe("@owner-role", () => {
  it("should gate every policy on the owner capacity so only that role reads or mutates the table", async () => {
    const sql = await run("owner-role.prisma");
    for (const op of ["read", "insert", "update", "delete"]) {
      expect(sql).toContain(`case_party_${op}`);
    }
    // Every case_party policy carries the owner-role clause; no policy is left
    // gated on case scope alone (that was the F1 escalation hole).
    const policyLines = sql.split("\n").filter((l) => l.includes("POLICY case_party_") && l.includes("USING") === false && l.includes("CREATE"));
    for (const line of policyLines) {
      expect(line).toContain("'[CREATOR]' = ANY(app_roles())");
    }
  });
});

describe("@access column with no U grant (F2)", () => {
  it("should deny updates to a CR-only column for everyone except bypass", async () => {
    const sql = await run("owner-role.prisma");
    // The INSTEAD OF trigger must guard user_id (which has @access but no U
    // grant) — without this it was silently updatable through the masking view.
    expect(sql).toContain("IF NEW.user_id IS DISTINCT FROM OLD.user_id");
    expect(sql).toContain("AND NOT app_bypass() THEN");
    expect(sql).toContain("RAISE EXCEPTION 'no write permission on case_party.user_id'");
  });
});

describe("parseModels mutual exclusion", () => {
  it("should reject a model carrying both @row-role and @row-party", () => {
    const rawModels = [
      {
        name: "Bad",
        dbName: "bad",
        documentation: "@case-scoped",
        fields: [
          { name: "id", dbName: null, documentation: null },
          { name: "caseId", dbName: "case_id", documentation: null },
          { name: "role", dbName: null, documentation: "@row-role" },
          { name: "partyId", dbName: "party_id", documentation: "@row-party" }
        ]
      }
    ];
    expect(() => parseModels(rawModels)).toThrow(/@row-role and @row-party are mutually exclusive/);
  });
});

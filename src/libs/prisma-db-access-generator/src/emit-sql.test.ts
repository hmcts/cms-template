import { readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { getDMMF } from "@prisma/internals";
import { describe, expect, it } from "vitest";
import { emitSql } from "./emit-sql.js";
import { parseModels } from "./parse-annotations.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));

async function run(fixture: string): Promise<string> {
  const schema = await readFile(path.join(__dirname, "__fixtures__", fixture), "utf-8");
  const dmmf = await getDMMF({ datamodel: schema });
  const rawModels = dmmf.datamodel.models.map((m) => ({
    name: m.name,
    dbName: m.dbName,
    documentation: m.documentation,
    fields: m.fields
      .filter((f) => f.kind === "scalar" || f.kind === "enum")
      .map((f) => ({ name: f.name, dbName: f.dbName, documentation: f.documentation })),
  }));
  return emitSql(parseModels(rawModels));
}

describe("emitSql", () => {
  it("basic @case-scoped", async () => {
    expect(await run("basic.prisma")).toMatchSnapshot();
  });

  it("@case-scoped + @row-role", async () => {
    expect(await run("row-role.prisma")).toMatchSnapshot();
  });

  it("@case-scoped via=id + @access", async () => {
    expect(await run("column-access.prisma")).toMatchSnapshot();
  });
});

#!/usr/bin/env node
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import pkg from "@prisma/generator-helper";

const { generatorHandler } = pkg;

import { emitSql } from "./emit-sql.js";
import { parseModels } from "./parse-annotations.js";

generatorHandler({
  onManifest: () => ({
    version: "0.1.0",
    defaultOutput: "../prisma/db-access.sql",
    prettyName: "DB Access SQL"
  }),
  onGenerate: async (options) => {
    const out = options.generator.output?.value;
    if (!out) {
      throw new Error("@hmcts-cft/prisma-db-access-generator: generator `output` is required");
    }

    const rawModels = options.dmmf.datamodel.models.map((m) => ({
      name: m.name,
      dbName: m.dbName,
      documentation: m.documentation,
      fields: m.fields
        .filter((f) => f.kind === "scalar" || f.kind === "enum")
        .map((f) => ({
          name: f.name,
          dbName: f.dbName,
          documentation: f.documentation
        }))
    }));

    const parsed = parseModels(rawModels);
    const sql = emitSql(parsed);

    await mkdir(path.dirname(out), { recursive: true });
    await writeFile(out, sql, "utf-8");
  }
});

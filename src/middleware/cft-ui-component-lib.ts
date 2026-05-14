import path from "node:path";
import { fileURLToPath } from "node:url";
import { buildFooterModel, buildHeaderModel } from "@hmcts-cft/cft-ui-component-lib";
import type { Express, NextFunction, Request, Response } from "express";
import express from "express";
import type { CmsSession } from "./stub-oidc.js";

/**
 * Wire up everything that `@hmcts-cft/cft-ui-component-lib` needs:
 *
 *   1. Mount the lib's stylesheets at `/styles`.
 *   2. Add the lib's Nunjucks macro directory to the configured Nunjucks
 *      env's search path so templates can `{% from "xui-header/macro.njk" %}`.
 *   3. Register a per-request middleware that populates
 *      `res.locals.xuiHeaderModel` / `res.locals.xuiFooterModel`.
 *
 * Call this AFTER `configureGovuk(app, ...)` — step 2 needs the Nunjucks env
 * that configureGovuk attaches to the app via `app.set("nunjucksEnv", ...)`.
 */
export function configureCftUiComponentLib(app: Express): void {
  const libRoot = path.dirname(fileURLToPath(import.meta.resolve("@hmcts-cft/cft-ui-component-lib")));

  app.use("/styles", express.static(path.join(libRoot, "../src/styles")));

  const nunjucksEnv = app.get("nunjucksEnv");
  if (nunjucksEnv) {
    // biome-ignore lint: nunjucks types don't expose loaders
    ((nunjucksEnv as any).loaders[0] as { searchPaths: string[] }).searchPaths.push(path.join(libRoot, "../src/nunjucks"));
  }

  app.use((req: Request, res: Response, next: NextFunction) => {
    const session = req.session as CmsSession;
    const xuiBaseUrl: string = app.get("nunjucksEnv")?.getGlobal("xuiBaseUri") || "https://manage-case.aat.platform.hmcts.net";
    const roles = session.user?.role ? [session.user.role] : [];

    res.locals.xuiHeaderModel = buildHeaderModel({
      xuiBaseUrl,
      user: { roles, displayName: session.user?.name },
    });
    res.locals.xuiFooterModel = buildFooterModel();

    next();
  });
}

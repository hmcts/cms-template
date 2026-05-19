import path from "node:path";
import { fileURLToPath } from "node:url";
import { getPropertiesVolumeSecrets, hc, healthcheck, monitoringMiddleware } from "@hmcts-cft/cloud-native-platform";
import { configureCookieManager, configureGovuk, configureHelmet, configureNonce, errorHandler, notFoundHandler } from "@hmcts-cft/express-govuk-starter";
import { createSimpleRouter } from "@hmcts-cft/simple-router";
import cookieParser from "cookie-parser";
import type { Express } from "express";
import express from "express";
import { configureCftUiComponentLib } from "./middleware/cft-ui-component-lib.js";
import { setupOidcClient } from "./middleware/oidc.js";
import { configurePrismaClient } from "./middleware/prisma-client.js";
import { configureRedis } from "./middleware/redis.js";
import { setUser } from "./middleware/set-user.js";
import { validateExpectedSub } from "./middleware/validate-expected-sub.js";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const chartPath = path.join(__dirname, "../../charts/cms-template/values.yaml");

export async function createApp(): Promise<Express> {
  await getPropertiesVolumeSecrets({ chartPath, omit: ["DATABASE_URL", "REDIS_URL"] });

  const { default: config } = await import("config");
  const isDev = process.env.NODE_ENV !== "production";
  const app = express();

  app.set("trust proxy", 1);
  app.use(express.urlencoded({ extended: true }));
  app.use(cookieParser());
  app.use(monitoringMiddleware(config.get("applicationInsights")));
  app.use(configureNonce());
  app.use(configureHelmet());

  await configureRedis(app, config);
  configurePrismaClient(app);
  await setupOidcClient();
  app.use(
    healthcheck({
      checks: {
        redis: hc.raw(() => app.locals.redis.ping()),
        postgres: hc.raw(async () => {
          await app.locals.unscopedDb.$queryRaw`select 1`;
          return "UP";
        })
      }
    })
  );

  await configureGovuk(app, [__dirname], {
    nunjucksGlobals: {
      serviceName: config.get("service.name"),
      xuiBaseUri: config.get("xui.baseUri"),
      caseTypeId: config.get("ccd.caseTypeId"),
      jurisdictionId: config.get("ccd.jurisdictionId")
    },
    assetOptions: isDev
      ? {
          viteConfigFile: path.join(__dirname, "../vite.config.ts"),
          entries: {
            index_js: "/src/assets/js/main.ts",
            index_css: "/src/assets/css/index.scss",
            xui_css: "/src/assets/css/xui.scss"
          }
        }
      : { distPath: path.join(__dirname, "../../dist") }
  });

  await configureCookieManager(app, {
    categories: {
      essential: ["connect.sid"],
      analytics: [],
      preferences: ["language"]
    }
  });

  app.use(setUser());
  app.use(validateExpectedSub());
  configureCftUiComponentLib(app);

  app.use(await createSimpleRouter({ path: path.join(__dirname, "pages") }));
  app.use(notFoundHandler());
  app.use(errorHandler());

  return app;
}

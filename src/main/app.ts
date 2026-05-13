import path from "node:path";
import { fileURLToPath } from "node:url";
import { getPropertiesVolumeSecrets, hc, healthcheck, monitoringMiddleware } from "@hmcts-cft/cloud-native-platform";
import { configureCookieManager, configureGovuk, configureHelmet, configureNonce, errorHandler, notFoundHandler } from "@hmcts-cft/express-govuk-starter";
import { expressSessionRedis } from "@hmcts-cft/express-session-redis";
import { createSimpleRouter } from "@hmcts-cft/simple-router";
import cookieParser from "cookie-parser";
import type { Express } from "express";
import express from "express";
import { createClient } from "redis";
import { headerModelMiddleware } from "./middleware/header-model.js";
import { stubUserMiddleware } from "./middleware/stub-user.js";
import { prisma } from "./services/prisma.js";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const chartPath = path.join(__dirname, "../../charts/cms-template/values.yaml");

export async function createApp(): Promise<Express> {
  await getPropertiesVolumeSecrets({ chartPath, omit: ["DATABASE_URL", "REDIS_URL"] });

  const { default: config } = await import("config");
  const redisConnection = await getRedisClient(config);
  const app = express();

  app.set("trust proxy", 1);
  app.use(express.urlencoded({ extended: true }));
  app.use(cookieParser());
  app.use(monitoringMiddleware(config.get("applicationInsights")));
  app.use(configureNonce());
  app.use(configureHelmet());
  app.use(
    "/assets",
    express.static(path.join(__dirname, "../../dist/assets"), {
      setHeaders: (res) => {
        res.removeHeader("Content-Length");
      }
    })
  );
  app.use("/styles", express.static(path.join(__dirname, "../../libs/cft-ui-component-lib/src/styles")));
  app.use(expressSessionRedis({ redisConnection }));
  app.use(
    healthcheck({
      checks: {
        redis: hc.raw(() => redisConnection.ping()),
        postgres: hc.raw(async () => {
          await prisma.$queryRaw`select 1`;
          return "UP";
        })
      }
    })
  );

  const uiComponentLibNjkPath = path.join(path.dirname(fileURLToPath(import.meta.resolve("@hmcts-cft/cft-ui-component-lib"))), "../src/nunjucks");

  const nunjucksEnv = await configureGovuk(app, [__dirname], {
    nunjucksGlobals: {
      serviceName: config.get("service.name"),
      xuiBaseUri: config.get("xui.baseUri"),
      caseTypeId: config.get("ccd.caseTypeId"),
      jurisdictionId: config.get("ccd.jurisdictionId")
    },
    assetOptions: {
      distPath: path.join(__dirname, "../../dist")
    }
  });

  // biome-ignore lint: nunjucks types don't expose loaders
  ((nunjucksEnv as any).loaders[0] as { searchPaths: string[] }).searchPaths.push(uiComponentLibNjkPath);

  await configureCookieManager(app, {
    categories: {
      essential: ["connect.sid"],
      analytics: [],
      preferences: ["language"]
    }
  });

  app.use(stubUserMiddleware());
  app.use(headerModelMiddleware());

  app.use(await createSimpleRouter({ path: path.join(__dirname, "pages") }));
  app.use(notFoundHandler());
  app.use(errorHandler());

  return app;
}

async function getRedisClient(config: { get(key: string): string }) {
  const redisClient = createClient({ url: config.get("redis.url") });
  redisClient.on("error", (err) => console.error("Redis Client Error", err));
  await redisClient.connect();
  return redisClient;
}

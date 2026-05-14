import { expressSessionRedis } from "@hmcts-cft/express-session-redis";
import type { Express } from "express";
import { type RedisClientType, createClient } from "redis";

declare module "express-serve-static-core" {
  interface Locals {
    redis: RedisClientType;
  }
}

/**
 * Connect a Redis client, expose it as `app.locals.redis` for downstream
 * consumers (healthcheck, etc.), and mount the session-store middleware.
 *
 * Returns the client so the caller can also hold a direct reference if it
 * prefers — but `app.locals.redis` is the canonical lookup.
 */
export async function configureRedis(app: Express, config: { get(key: string): string }): Promise<RedisClientType> {
  const client = createClient({ url: config.get("redis.url") }) as RedisClientType;
  client.on("error", (err) => console.error("Redis Client Error", err));
  await client.connect();

  app.locals.redis = client;
  app.use(expressSessionRedis({ redisConnection: client }));

  return client;
}

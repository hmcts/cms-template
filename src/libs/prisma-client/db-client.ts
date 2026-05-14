import { type Prisma, prisma } from "./prisma.js";

export type ScopedClient = Prisma.TransactionClient;

export interface CaseScopedUser {
  id: string;
  roles: string[];
}

/**
 * Open a case-scoped transaction.
 *
 *   `SET LOCAL ROLE app_user` so RLS applies for the duration of the txn
 *   `set_config('app.user_id',    user.id,           true)`
 *   `set_config('app.case_id',    caseId,            true)`
 *   `set_config('app.user_roles', user.roles join ',', true)`
 *
 * Everything `fn` does on `db` is filtered and audited by Postgres.
 *
 * Do NOT call the unscoped `prisma` from inside `fn` — that acquires a
 * separate connection and skips the role/config setup.
 */
export async function withCase<T>(
  user: CaseScopedUser,
  caseId: string,
  fn: (db: ScopedClient) => Promise<T>,
): Promise<T> {
  return prisma.$transaction(async (tx) => {
    await tx.$executeRawUnsafe("SET LOCAL ROLE app_user");
    await tx.$executeRaw`SELECT set_config('app.user_id', ${user.id}, true)`;
    await tx.$executeRaw`SELECT set_config('app.case_id', ${caseId}, true)`;
    await tx.$executeRaw`SELECT set_config('app.user_roles', ${user.roles.join(",")}, true)`;
    return fn(tx);
  });
}

/**
 * Open a bypass transaction. RLS is short-circuited via `app.bypass_rls=true`.
 * Reserved for admin/cron paths and tests — never use from request handlers.
 */
export async function withBypass<T>(fn: (db: ScopedClient) => Promise<T>): Promise<T> {
  return prisma.$transaction(async (tx) => {
    await tx.$executeRaw`SELECT set_config('app.bypass_rls', 'true', true)`;
    return fn(tx);
  });
}

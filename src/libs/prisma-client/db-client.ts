import { type Prisma, prisma } from "./prisma.js";

/**
 * A case-scoped client — an in-flight `withCase` transaction. `$transaction` is
 * removed from the type on purpose: nesting it grabs a FRESH pool connection
 * outside the `withCase` scope, so `SET LOCAL ROLE app_user` and the `app.*`
 * session vars don't apply — RLS is silently skipped and the audit trigger
 * records a null actor. Batch multiple writes with `Promise.all` on this client
 * instead; they share the one connection and commit/roll back with the scope.
 */
export type ScopedClient = Omit<Prisma.TransactionClient, "$transaction">;

export interface CaseScopedUser {
  id: string;
  roles: string[];
  // The caller's `case_party` row ids on this case (gate 2b — service-owned
  // party membership, not RAS). Empty list → `app.party_ids=''`, which
  // `app_parties()` reads as deny-all. See docs/ACCESS_CONTROL.md.
  parties: string[];
}

/**
 * Open a case-scoped transaction.
 *
 *   `SET LOCAL ROLE app_user` so RLS applies for the duration of the txn
 *   `set_config('app.user_id',    user.id,             true)`
 *   `set_config('app.case_id',    caseId,              true)`
 *   `set_config('app.user_roles', user.roles join ',', true)`
 *   `set_config('app.party_ids',  user.parties join ',', true)`
 *
 * Everything `fn` does on `db` is filtered and audited by Postgres.
 *
 * Do NOT call the unscoped `prisma` from inside `fn` — that acquires a
 * separate connection and skips the role/config setup.
 */
export async function withCase<T>(user: CaseScopedUser, caseId: string, fn: (db: ScopedClient) => Promise<T>): Promise<T> {
  return prisma.$transaction(async (tx) => {
    await tx.$executeRawUnsafe("SET LOCAL ROLE app_user");
    await tx.$executeRaw`SELECT set_config('app.user_id', ${user.id}, true)`;
    await tx.$executeRaw`SELECT set_config('app.case_id', ${caseId}, true)`;
    await tx.$executeRaw`SELECT set_config('app.user_roles', ${user.roles.join(",")}, true)`;
    await tx.$executeRaw`SELECT set_config('app.party_ids', ${user.parties.join(",")}, true)`;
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

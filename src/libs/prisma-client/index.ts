export type { CaseScopedUser, ScopedClient } from "./db-client.js";
export { withBypass, withCase } from "./db-client.js";
export type { Address, Applicant, Application } from "./generated/client.js";
// CaseState is re-exported as both a value and a type: `CaseState.DRAFT` is the
// canonical state constant (generated from the schema.prisma enum, so it can't
// drift from the DB), and `CaseState` the type still narrows. Prefer these over
// bare string literals for state guards and transitions.
export { CaseState } from "./generated/client.js";
export type { DbTxRunner, RequestWithScopedDb } from "./middleware/prisma-client.js";
export { configurePrismaClient, prismaClient } from "./middleware/prisma-client.js";
export type { RequestWithCaseState } from "./middleware/require-case-state.js";
export { requireCaseState } from "./middleware/require-case-state.js";
export type { PrismaClient } from "./prisma.js";
export { prisma } from "./prisma.js";

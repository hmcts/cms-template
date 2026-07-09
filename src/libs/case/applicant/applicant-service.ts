import type { Address, Applicant, ScopedClient } from "#prisma-client";

/** An `Applicant` with its `address` relation loaded (see `loadApplicant`). */
export type ApplicantWithAddress = Applicant & { address: Address | null };

/** The applicant's personal details for this case (RLS-scoped, via `req.dbTx`). */
export function loadApplicant(db: ScopedClient): Promise<ApplicantWithAddress | null> {
  return db.applicant.findFirst({ include: { address: true } });
}

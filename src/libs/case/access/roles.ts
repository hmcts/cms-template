/**
 * Case roles (capacity) as they appear in `app.user_roles`. Bracketed by
 * convention so RLS policies can distinguish "the creator of this specific
 * case" from an IDAM user-type role like CITIZEN. These are the values RAS
 * returns and that `withCase`/`requireRole` compare against — see
 * docs/ACCESS_CONTROL.md gate 2.
 *
 * Capacity only: which sponsor a user is lives in `case_party`, never in a
 * numbered role (docs/role-rework).
 */
export const CREATOR = "[CREATOR]";
export const SPONSOR = "[SPONSOR]";

export type CaseRole = typeof CREATOR | typeof SPONSOR;

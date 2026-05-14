/**
 * Resolve the case-level roles a user holds on a given case.
 *
 * Stubbed in ticket 1 — returns []. Ticket 3/4 wires this up to the Role
 * Assignment Service plus any locally-stored case_user_role table. The DB
 * layer is identity-free; this function is the only thing that knows how
 * to translate "this user, on this case" into a role list.
 */
export async function resolveRolesForCase(_userId: string, _caseId: string): Promise<string[]> {
  return [];
}

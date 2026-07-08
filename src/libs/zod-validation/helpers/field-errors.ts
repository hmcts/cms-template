import type { ZodError } from "zod";

// Flattens a ZodError into a { field: message } map keyed by the first path
// segment. When a schema uses content keys as its messages (e.g.
// .min(1, "firstNameRequired")), the values are keys that translateErrors()
// resolves against the page content at render time.
export function fieldErrors(error: ZodError): Record<string, string> {
  return Object.fromEntries(error.issues.map((issue) => [String(issue.path[0]), issue.message]));
}

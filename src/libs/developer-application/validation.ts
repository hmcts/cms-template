// TODO: DELETE
import { z } from "zod";

export const personalDetailsSchema = z.object({
  applicantName: z.string().min(1, "Enter your name"),
  applicantEmail: z.string().min(1, "Enter your email address").email("Enter a valid email address"),
  githubUsername: z.string().min(1, "Enter your GitHub username"),
  location: z.string().min(1, "Enter the city or town you'd be based in")
});

export const experienceSchema = z.object({
  yearsExperience: z.coerce.number().int().min(0, "Enter a number of 0 or more").max(60, "Enter a realistic number of years"),
  primaryLanguage: z.string().min(1, "Choose your primary programming language"),
  frameworks: z
    .union([z.string(), z.array(z.string())])
    .transform((v) => (Array.isArray(v) ? v : [v]))
    .pipe(z.array(z.string()).min(1, "Choose at least one framework")),
  motivation: z.string().min(20, "Tell us a little more — at least 20 characters").max(500, "Keep your motivation under 500 characters")
});

export const reviewDecisionSchema = z.object({
  reviewerDecision: z.enum(["Approved", "Rejected"], { message: "Choose approve or reject" }),
  reviewerNotes: z.string().min(1, "Add some notes for the applicant")
});

export type PersonalDetailsInput = z.infer<typeof personalDetailsSchema>;
export type ExperienceInput = z.infer<typeof experienceSchema>;
export type ReviewDecisionInput = z.infer<typeof reviewDecisionSchema>;

export interface FieldError {
  text: string;
  href: string;
}

export function zodErrorsToFieldErrors(error: z.ZodError): { summary: FieldError[]; fields: Record<string, { text: string }> } {
  const summary: FieldError[] = [];
  const fields: Record<string, { text: string }> = {};
  for (const issue of error.issues) {
    const field = String(issue.path[0]);
    if (!fields[field]) {
      fields[field] = { text: issue.message };
      summary.push({ text: issue.message, href: `#${field}` });
    }
  }
  return { summary, fields };
}

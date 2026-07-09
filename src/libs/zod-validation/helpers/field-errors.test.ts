import { describe, expect, it } from "vitest";
import { z } from "zod";
import { fieldErrors, singleFieldError } from "./field-errors.js";

describe("fieldErrors", () => {
  it("should map each field to its first-path key message", () => {
    const schema = z.object({
      firstName: z.string().min(1, "firstNameRequired"),
      lastName: z.string().min(1, "lastNameRequired")
    });

    const result = schema.safeParse({ firstName: "", lastName: "" });

    expect(result.success).toBe(false);
    if (!result.success) {
      expect(fieldErrors(result.error)).toEqual({ firstName: "firstNameRequired", lastName: "lastNameRequired" });
    }
  });

  it("should keep the first issue when a field has multiple", () => {
    const schema = z.object({ value: z.string().min(1, "required").max(3, "tooLong") });

    const result = schema.safeParse({ value: "" });

    expect(result.success).toBe(false);
    if (!result.success) {
      expect(fieldErrors(result.error)).toEqual({ value: "required" });
    }
  });
});

describe("singleFieldError", () => {
  it("should return the first issue's message key", () => {
    const schema = z.object({ statement: z.string().min(10, "tooShort") });

    const result = schema.safeParse({ statement: "short" });

    expect(result.success).toBe(false);
    if (!result.success) {
      expect(singleFieldError(result.error)).toBe("tooShort");
    }
  });
});

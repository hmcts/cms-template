import { describe, expect, it } from "vitest";
import { deriveUserType } from "./session-user.js";

describe("deriveUserType", () => {
  it("should return solicitor when caseworker-cms-solicitor is present", () => {
    expect(deriveUserType(["caseworker-cms-solicitor"])).toBe("solicitor");
  });

  it("should return solicitor when caseworker-cms-solicitor appears alongside caseworker-cms", () => {
    expect(deriveUserType(["caseworker-cms", "caseworker-cms-solicitor"])).toBe("solicitor");
  });

  it("should return caseworker when only caseworker-cms is present", () => {
    expect(deriveUserType(["caseworker-cms"])).toBe("caseworker");
  });

  it("should return citizen when only citizen is present", () => {
    expect(deriveUserType(["citizen"])).toBe("citizen");
  });

  it("should throw when no supported role is present", () => {
    expect(() => deriveUserType([])).toThrow(/Unsupported IDAM role list/);
    expect(() => deriveUserType(["caseworker-unknown"])).toThrow(/Unsupported IDAM role list/);
  });
});

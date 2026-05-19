import { describe, expect, it } from "vitest";
import { xuiCaseDetailsUrl } from "./return-url.js";

describe("xuiCaseDetailsUrl", () => {
  it("should compose the XUI case-details URL from the base URI and case reference", () => {
    expect(xuiCaseDetailsUrl("CMS-1234", "https://manage-case.aat.platform.hmcts.net")).toBe(
      "https://manage-case.aat.platform.hmcts.net/cases/case-details/CMS-1234"
    );
  });
});

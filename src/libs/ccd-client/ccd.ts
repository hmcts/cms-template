import config from "config";
import type { CmsUser } from "#oidc";
import { ccdRequest } from "./http.js";

/**
 * The subset of the local Case / CcdCaseView that is mirrored into the
 * CCD proxy case. Rich data (applicant address, application answers,
 * supporting statements, etc.) stays in local Postgres — CCD only
 * needs enough to power the workbasket and Global Search.
 *
 * Keep this aligned with the `CcdCaseView` Prisma model.
 */
export interface CcdCaseViewData {
  firstName?: string;
  lastName?: string;
  applicantEmail?: string;
  dateSubmitted?: string;
  caseReferenceShort?: string;
}

interface EventToken {
  token: string;
}

interface CcdCaseResource {
  id: string;
  reference?: string;
  state?: string;
}

// CCD's V2 external API mime types (apps/ccd/ccd-data-store-api V2.java).
const MIME_START_CASE_EVENT = "application/vnd.uk.gov.hmcts.ccd-data-store-api.start-case-trigger.v2+json;charset=UTF-8";
const MIME_START_EVENT = "application/vnd.uk.gov.hmcts.ccd-data-store-api.start-event-trigger.v2+json;charset=UTF-8";
const MIME_CREATE_CASE = "application/vnd.uk.gov.hmcts.ccd-data-store-api.create-case.v2+json;charset=UTF-8";
const MIME_CREATE_EVENT = "application/vnd.uk.gov.hmcts.ccd-data-store-api.create-event.v2+json;charset=UTF-8";

/**
 * Create the CCD proxy case. Two-phase per CCD's contract:
 *   1. GET event-trigger → returns an event token
 *   2. POST the case with the token + initial data
 *
 * Returns the CCD numeric id and the human-readable case reference.
 * `[CREATOR]` is auto-assigned by CCD to the requesting user as a
 * side-effect; callers should `refreshCaseRoles(req, ccdId)` afterwards
 * (see `./refresh-roles.ts`) so the local session picks the role up.
 */
export async function createCase(user: CmsUser, shellData: CcdCaseViewData): Promise<{ caseRef: string; ccdId: string }> {
  const caseTypeId = config.get<string>("ccd.caseTypeId");
  const dataStoreUrl = config.get<string>("ccd.dataStoreUrl");

  // The create event is `ext:createCase` — the ext: prefix makes XUI treat it
  // as a decentralised event (its Create Case flow redirects here rather than
  // rendering a CCD form). It's still a real CCD event; cms-template fires it
  // to create the proxy case. See ccd-definition/CaseEvent.json + docs/ticket-10.
  const tokenResp = await ccdRequest<EventToken>(`${dataStoreUrl}/case-types/${caseTypeId}/event-triggers/ext:createCase`, {
    method: "GET",
    userAccessToken: user.accessToken,
    accept: MIME_START_CASE_EVENT
  });
  if (!tokenResp) {
    throw new Error("CCD event-trigger returned no body");
  }

  const caseResp = await ccdRequest<CcdCaseResource>(`${dataStoreUrl}/case-types/${caseTypeId}/cases`, {
    method: "POST",
    userAccessToken: user.accessToken,
    accept: MIME_CREATE_CASE,
    body: JSON.stringify({
      data: shellData,
      event: { id: "ext:createCase", summary: "Application started", description: "Shell case created by cms-template" },
      event_token: tokenResp.token,
      ignore_warning: true
    })
  });
  if (!caseResp) {
    throw new Error("CCD case-create returned no body");
  }

  return { ccdId: caseResp.id, caseRef: caseResp.reference ?? caseResp.id };
}

/**
 * Submit a CCD event against an existing case — state transitions
 * (`submitApplication`, `approveApplication`, …) and field updates
 * both go through here. Two-phase like `createCase`.
 */
export async function submitEvent(user: CmsUser, ccdId: string, eventId: string, dataDelta: Partial<CcdCaseViewData>, summary?: string): Promise<void> {
  const dataStoreUrl = config.get<string>("ccd.dataStoreUrl");

  const tokenResp = await ccdRequest<EventToken>(`${dataStoreUrl}/cases/${ccdId}/event-triggers/${eventId}`, {
    method: "GET",
    userAccessToken: user.accessToken,
    accept: MIME_START_EVENT
  });
  if (!tokenResp) {
    throw new Error(`CCD event-trigger ${eventId} returned no body`);
  }

  await ccdRequest<CcdCaseResource>(`${dataStoreUrl}/cases/${ccdId}/events`, {
    method: "POST",
    userAccessToken: user.accessToken,
    accept: MIME_CREATE_EVENT,
    body: JSON.stringify({
      data: dataDelta,
      event: { id: eventId, summary: summary ?? eventId, description: `${eventId} submitted by cms-template` },
      event_token: tokenResp.token,
      ignore_warning: true
    })
  });
}

export { CcdClientError } from "./http.js";

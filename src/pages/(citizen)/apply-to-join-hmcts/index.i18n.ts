import type { CaseState } from "#prisma-client";

// Citizen-facing status labels. DRAFT never reaches the dashboard (it
// redirects to start), so only the four submitted states are covered.
type StatusLabels = Record<Exclude<CaseState, "DRAFT">, string>;

const statusEn: StatusLabels = {
  AWAITING_SPONSOR: "Waiting for your sponsors to respond",
  AWAITING_REVIEW: "Under review by a caseworker",
  APPROVED: "Approved",
  REJECTED: "Not successful"
};

const statusCy: StatusLabels = {
  AWAITING_SPONSOR: "Yn aros i'ch noddwyr ymateb",
  AWAITING_REVIEW: "Yn cael ei adolygu gan weithiwr achos",
  APPROVED: "Cymeradwywyd",
  REJECTED: "Aflwyddiannus"
};

export const en = {
  title: "Your applications",
  statusHeading: "Your application",
  referenceLabel: "Your reference number",
  statusLabel: "Status",
  status: statusEn,
  viewLink: "View your application",
  sponsorHeading: "Applications you've been asked to sponsor",
  sponsorEmpty: "You have not been asked to sponsor any applications.",
  sponsorApplicant: "Applicant",
  sponsorStatus: "Status",
  sponsorAction: "Action",
  sponsorProvide: "Provide supporting statement",
  sponsorView: "View your statement",
  sponsorSubmitted: "Statement submitted"
};

export const cy = {
  title: "Eich ceisiadau",
  statusHeading: "Eich cais",
  referenceLabel: "Eich rhif cyfeirnod",
  statusLabel: "Statws",
  status: statusCy,
  viewLink: "Gweld eich cais",
  sponsorHeading: "Ceisiadau y gofynnwyd i chi eu noddi",
  sponsorEmpty: "Ni ofynnwyd i chi noddi unrhyw geisiadau.",
  sponsorApplicant: "Ymgeisydd",
  sponsorStatus: "Statws",
  sponsorAction: "Gweithred",
  sponsorProvide: "Darparu datganiad ategol",
  sponsorView: "Gweld eich datganiad",
  sponsorSubmitted: "Datganiad wedi'i gyflwyno"
};

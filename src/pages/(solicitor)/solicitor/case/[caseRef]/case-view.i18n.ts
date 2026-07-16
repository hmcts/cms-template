import type { CaseState } from "#prisma-client";

// Solicitor-facing status labels for all five states. Unlike the citizen
// dashboard (ticket 7), a DRAFT case CAN reach this read-only view, so every
// state is covered. No shared status module (consistent with tickets 7/8) —
// the map is colocated with the page that renders it.
const statusEn: Record<CaseState, string> = {
  DRAFT: "In progress",
  AWAITING_SPONSOR: "Waiting for sponsors to respond",
  AWAITING_REVIEW: "Under review by a caseworker",
  APPROVED: "Approved",
  REJECTED: "Not successful"
};

const statusCy: Record<CaseState, string> = {
  DRAFT: "Ar y gweill",
  AWAITING_SPONSOR: "Yn aros i noddwyr ymateb",
  AWAITING_REVIEW: "Yn cael ei adolygu gan weithiwr achos",
  APPROVED: "Cymeradwywyd",
  REJECTED: "Aflwyddiannus"
};

export const en = {
  title: "Application",
  statusLabel: "Status",
  status: statusEn,
  notProvided: "Not provided",
  yes: "Yes",
  no: "No",
  reviewHeading: "Review decision",
  outcomeLabel: "Outcome",
  outcomeReasonLabel: "Reason",
  outcomeApproved: "Approved",
  outcomeRejected: "Rejected",
  returnLink: "Return to your cases in XUI",
  rows: {
    reference: "Case reference",
    name: "Name",
    dateOfBirth: "Date of birth",
    address: "Home address",
    previouslyWorked: "Previously worked at HMCTS",
    employmentDates: "Dates of previous employment",
    experience: "Experience",
    firmName: "Firm name",
    sraNumber: "SRA number",
    sponsor1: "First sponsor",
    sponsor2: "Second sponsor"
  }
};

export const cy = {
  title: "Cais",
  statusLabel: "Statws",
  status: statusCy,
  notProvided: "Heb ei ddarparu",
  yes: "Ydw",
  no: "Nac ydw",
  reviewHeading: "Penderfyniad yr adolygiad",
  outcomeLabel: "Canlyniad",
  outcomeReasonLabel: "Rheswm",
  outcomeApproved: "Cymeradwywyd",
  outcomeRejected: "Gwrthodwyd",
  returnLink: "Dychwelyd i'ch achosion yn XUI",
  rows: {
    reference: "Cyfeirnod yr achos",
    name: "Enw",
    dateOfBirth: "Dyddiad geni",
    address: "Cyfeiriad cartref",
    previouslyWorked: "Wedi gweithio yn HMCTS o'r blaen",
    employmentDates: "Dyddiadau cyflogaeth flaenorol",
    experience: "Profiad",
    firmName: "Enw'r cwmni",
    sraNumber: "Rhif SRA",
    sponsor1: "Noddwr cyntaf",
    sponsor2: "Ail noddwr"
  }
};

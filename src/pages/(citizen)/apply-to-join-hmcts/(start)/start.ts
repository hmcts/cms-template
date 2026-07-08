import type { Request, Response } from "express";
import { createDraftCase, findDraftCaseForCitizen } from "#case";
import { requireRole } from "#oidc";

const en = {
  title: "Apply to join HMCTS as a developer",
  intro: "Use this service to apply to join HMCTS as a developer. You will need to name two current HMCTS developers who will sponsor your application.",
  needHeading: "Before you start",
  needIntro: "You will need:",
  needs: [
    "your home address",
    "the dates of any previous employment at HMCTS",
    "the names of two HMCTS developers with an approved application who will sponsor you"
  ],
  start: "Start now",
  resumeTitle: "You have an application in progress",
  resumeIntro: "You started an application to join HMCTS. You can continue where you left off.",
  resume: "Continue your application"
};

const cy = {
  title: "Gwneud cais i ymuno â HMCTS fel datblygwr",
  intro:
    "Defnyddiwch y gwasanaeth hwn i wneud cais i ymuno â HMCTS fel datblygwr. Bydd angen i chi enwi dau ddatblygwr presennol yn HMCTS a fydd yn noddi eich cais.",
  needHeading: "Cyn i chi ddechrau",
  needIntro: "Bydd angen y canlynol arnoch:",
  needs: [
    "eich cyfeiriad cartref",
    "dyddiadau unrhyw gyflogaeth flaenorol yn HMCTS",
    "enwau dau ddatblygwr HMCTS sydd â chais wedi'i gymeradwyo a fydd yn eich noddi"
  ],
  start: "Dechrau nawr",
  resumeTitle: "Mae gennych gais ar y gweill",
  resumeIntro: "Fe wnaethoch chi ddechrau cais i ymuno â HMCTS. Gallwch barhau lle gwnaethoch chi adael.",
  resume: "Parhau â'ch cais"
};

const getHandler = async (req: Request, res: Response) => {
  const draftRef = await findDraftCaseForCitizen(req.user?.uid);
  res.render("start", { en, cy, draftRef });
};

const postHandler = async (req: Request, res: Response) => {
  const user = req.user;
  if (!user) {
    return res.redirect(302, "/login");
  }

  // Refresh (don't create twice) if a draft already exists — guards
  // against a double-submit / browser refresh of the start form.
  const existing = await findDraftCaseForCitizen(user.uid);
  if (existing) {
    return res.redirect(302, `/apply-to-join-hmcts/${existing}/check-answers`);
  }

  const { caseRef } = await createDraftCase(req, user);

  res.redirect(302, `/apply-to-join-hmcts/${caseRef}/name`);
};

export const GET = [requireRole("citizen"), getHandler];
export const POST = [requireRole("citizen"), postHandler];

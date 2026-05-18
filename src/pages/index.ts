import type { Request, Response } from "express";

const en = {
  title: "Apply to join HMCTS as a developer",
  useThisService: "Use this service to:",
  serviceList: ["apply to become a developer at HMCTS", "provide a supporting statement for another developer's application"],
  beforeYouStart: "Before you start",
  youWillNeed: "You'll need:",
  needsList: [
    "your name, date of birth, and address",
    "details of any previous employment at HMCTS",
    "a summary of your development experience",
    "two existing HMCTS developers who can sponsor your application"
  ],
  startButton: "Start now"
};

const cy = {
  title: "Gwneud cais i ymuno â HMCTS fel datblygwr",
  useThisService: "Defnyddiwch y gwasanaeth hwn i:",
  serviceList: ["wneud cais i ddod yn ddatblygwr yn HMCTS", "darparu datganiad cefnogi ar gyfer cais datblygwr arall"],
  beforeYouStart: "Cyn i chi ddechrau",
  youWillNeed: "Bydd angen:",
  needsList: [
    "eich enw, dyddiad geni, a chyfeiriad",
    "manylion unrhyw gyflogaeth flaenorol yn HMCTS",
    "crynodeb o'ch profiad datblygu",
    "dau ddatblygwr HMCTS presennol a all noddi eich cais"
  ],
  startButton: "Dechrau nawr"
};

export const GET = (_req: Request, res: Response) => {
  res.render("index", { en, cy });
};

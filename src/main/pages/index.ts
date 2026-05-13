import type { Request, Response } from "express";

const en = {
  title: "Apply to join HMCTS",
  intro: "Use this service to apply for a developer role at HMCTS, or to manage existing applications.",
  startButton: "Start application",
  signIn: {
    heading: "If you already have an account",
    description: "Sign in to manage your existing application or submit one on behalf of someone else.",
    linkText: "Sign in"
  }
};

const cy = {
  title: "Gwneud cais i ymuno â HMCTS",
  intro: "Defnyddiwch y gwasanaeth hwn i wneud cais am rôl datblygwr yn HMCTS, neu i reoli ceisiadau presennol.",
  startButton: "Dechrau cais",
  signIn: {
    heading: "Os oes gennych gyfrif yn barod",
    description: "Mewngofnodwch i reoli eich cais presennol neu gyflwyno un ar ran rhywun arall.",
    linkText: "Mewngofnodi"
  }
};

export const GET = async (_req: Request, res: Response) => {
  res.render("index", { en, cy });
};

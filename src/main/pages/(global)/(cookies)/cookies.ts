import type { Request, Response } from "express";

const en = {
  title: "Cookies",
  intro: "We use essential cookies to make this service work. Other cookies are only set with your consent."
};

const cy = {
  title: "Cwcis",
  intro: "Rydym yn defnyddio cwcis hanfodol i wneud i'r gwasanaeth hwn weithio. Dim ond gyda'ch caniatâd y caiff cwcis eraill eu gosod."
};

export const GET = async (_req: Request, res: Response) => {
  res.render("cookies", { en, cy });
};

import type { Request, Response } from "express";

/**
 * Dev-only landing for `idam.useStub = true`. Stands in for both the XUI
 * `/auth/logout` chain and the IDAM `/o/endSession` URL so the logout flow
 * can be exercised locally without those services running.
 */
export const GET = (_req: Request, res: Response) => {
  res.redirect(302, "/auth/logged-out");
};

import { buildFooterModel, buildHeaderModel } from "@hmcts-cft/cft-ui-component-lib";
import type { NextFunction, Request, Response } from "express";
import type { CmsSession } from "../services/session.js";

export interface HeaderModel {
  user: { name: string; role: string } | null;
}

export function headerModelMiddleware() {
  return (req: Request, res: Response, next: NextFunction) => {
    const session = req.session as CmsSession;
    const headerModel: HeaderModel = {
      user: session.user ? { name: session.user.name, role: session.user.role } : null
    };
    res.locals.headerModel = headerModel;

    const xuiBaseUrl: string = req.app.get("nunjucksEnv")?.getGlobal("xuiBaseUri") || "https://manage-case.aat.platform.hmcts.net";
    const roles = session.user?.role ? [session.user.role] : [];

    res.locals.xuiHeaderModel = buildHeaderModel({
      xuiBaseUrl,
      user: { roles, displayName: session.user?.name }
    });

    res.locals.xuiFooterModel = buildFooterModel();

    next();
  };
}

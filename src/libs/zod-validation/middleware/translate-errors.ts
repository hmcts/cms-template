import type { NextFunction, Request, Response } from "express";
import { resolveErrorKeys } from "../helpers/resolve-error-keys.js";

// Patches res.render so that a page's `errors` map — whose values are content
// keys produced by fieldErrors() — is resolved to messages using the selected
// locale content before rendering. Must be registered AFTER configureGovuk so
// it wraps (runs before) the starter's locale interceptor: we resolve keys,
// then hand off resolved options for en/cy selection.
//
// Locale selection here mirrors the starter: the en/cy entry may be a plain
// object or a function taking the view model as interpolation context.
export function translateErrors() {
  return (_req: Request, res: Response, next: NextFunction) => {
    const originalRender = res.render.bind(res);

    res.render = (view: string, options?: object, callback?: (err: Error, html: string) => void) => {
      if (options && typeof options === "object" && "errors" in options && "en" in options && "cy" in options) {
        const { en, cy, errors, ...otherContent } = options as RenderOptions;
        const locale = res.locals.locale || "en";
        const picked = (locale === "cy" ? cy : en) ?? en;
        const context = { ...res.locals, ...otherContent };
        const content = typeof picked === "function" ? picked(context) : picked;

        if (errors && content?.errors) {
          return originalRender(view, { ...options, errors: resolveErrorKeys(errors, content.errors) }, callback);
        }
      }
      return originalRender(view, options, callback);
    };

    next();
  };
}

type LocaleContent = { errors?: Record<string, string> };
type LocaleEntry = LocaleContent | ((context: Record<string, unknown>) => LocaleContent);

interface RenderOptions {
  en?: LocaleEntry;
  cy?: LocaleEntry;
  errors?: Record<string, string>;
  [key: string]: unknown;
}

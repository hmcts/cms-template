import type { Request, Response } from "express";
import express from "express";
import request from "supertest";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { translateErrors } from "./translate-errors.js";

const en = { errors: { firstNameRequired: "Enter your first name" } };
const cy = { errors: { firstNameRequired: "Rhowch eich enw cyntaf" } };

function setup(locale: string) {
  const originalRender = vi.fn();
  const res = { locals: { locale }, render: originalRender } as unknown as Response;
  translateErrors()({} as Request, res, vi.fn());
  return { res, originalRender };
}

describe("translateErrors", () => {
  beforeEach(() => vi.clearAllMocks());

  it("should resolve error keys against the selected locale content", () => {
    const { res, originalRender } = setup("en");

    res.render("name", { en, cy, errors: { firstName: "firstNameRequired" } });

    expect(originalRender).toHaveBeenCalledWith("name", expect.objectContaining({ errors: { firstName: "Enter your first name" } }), undefined);
  });

  it("should resolve against Welsh content when locale is cy", () => {
    const { res, originalRender } = setup("cy");

    res.render("name", { en, cy, errors: { firstName: "firstNameRequired" } });

    expect(originalRender).toHaveBeenCalledWith("name", expect.objectContaining({ errors: { firstName: "Rhowch eich enw cyntaf" } }), undefined);
  });

  it("should call function-form content with the view model as context", () => {
    const { res, originalRender } = setup("en");
    const enFn = (m: { maxLength: number }) => ({ errors: { tooLong: `Max ${m.maxLength}` } });
    const cyFn = (m: { maxLength: number }) => ({ errors: { tooLong: `Uchafswm ${m.maxLength}` } });

    res.render("name", { en: enFn, cy: cyFn, maxLength: 100, errors: { field: "tooLong" } });

    expect(originalRender).toHaveBeenCalledWith("name", expect.objectContaining({ errors: { field: "Max 100" } }), undefined);
  });

  it("should leave options untouched when there are no errors", () => {
    const { res, originalRender } = setup("en");
    const options = { en, cy };

    res.render("name", options);

    expect(originalRender).toHaveBeenCalledWith("name", options, undefined);
  });

  it("should leave options untouched when there is no locale content", () => {
    const { res, originalRender } = setup("en");
    const options = { errors: { firstName: "firstNameRequired" } };

    res.render("name", options);

    expect(originalRender).toHaveBeenCalledWith("name", options, undefined);
  });

  // Exercises the real Express res.render pipeline (not a mock) to prove keys
  // are resolved to messages in the response — the path page unit tests, which
  // stub res.render, cannot cover.
  it("should resolve keys through the real render pipeline for each locale", async () => {
    const app = express();
    app.use((req, res, next) => {
      res.locals.locale = typeof req.query.lng === "string" ? req.query.lng : "en";
      next();
    });
    app.use(translateErrors());
    // Custom View that skips filesystem lookup and serialises the errors so the
    // assertion sees exactly what reached the renderer.
    class JsonView {
      name: string;
      path = "virtual"; // truthy so Express does not treat the view as missing
      constructor(name: string) {
        this.name = name;
      }
      render(options: { errors: unknown }, cb: (err: Error | null, html: string) => void) {
        cb(null, JSON.stringify(options.errors));
      }
    }
    app.set("view", JsonView);
    app.get("/", (_req, res) => {
      res.render("view", {
        en: { errors: { firstName: "Enter your first name" } },
        cy: { errors: { firstName: "Rhowch eich enw cyntaf" } },
        errors: { firstName: "firstName" }
      });
    });

    const enResponse = await request(app).get("/");
    const cyResponse = await request(app).get("/?lng=cy");

    expect(JSON.parse(enResponse.text)).toEqual({ firstName: "Enter your first name" });
    expect(JSON.parse(cyResponse.text)).toEqual({ firstName: "Rhowch eich enw cyntaf" });
  });
});

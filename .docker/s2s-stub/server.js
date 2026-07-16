// Minimal HMCTS service-auth-provider stub for local dev.
//
// Mirrors what rse-cft-lib does for cftlib-based services:
// - POST /lease (or /testing-support/lease): accepts any microservice,
//   ignores the one-time password, returns a JWT signed with HMAC256("a secret").
// - GET /details: decodes the JWT and returns the `sub` (microservice name)
//   without verifying signature. CCD uses this endpoint to validate inbound
//   S2S tokens via the service-auth-provider-java-client library.
// - GET /health: liveness/readiness.
//
// The real service-auth-provider image requires registered microservices
// (via MICROSERVICE_KEYS_X env vars) and validates TOTPs, which is overkill
// for local dev. Reference: cftlib S2S controller at
// libs/rse-cft-lib/cftlib/lib/runtime/src/main/java/uk/gov/hmcts/rse/ccd/lib/controller/S2S.java

import { createHmac } from "node:crypto";
import { createServer } from "node:http";

const PORT = 4502;
const SECRET = "a secret";

const b64url = (buf) => Buffer.from(buf).toString("base64url");

function signJwt(microservice) {
  const header = b64url(JSON.stringify({ alg: "HS256", typ: "JWT" }));
  const now = Math.floor(Date.now() / 1000);
  const payload = b64url(
    JSON.stringify({ sub: microservice, iat: now, nbf: now, exp: now + 86400 * 100 })
  );
  const sig = b64url(createHmac("sha256", SECRET).update(`${header}.${payload}`).digest());
  return `${header}.${payload}.${sig}`;
}

function readJson(req) {
  return new Promise((resolve, reject) => {
    let body = "";
    req.on("data", (c) => {
      body += c;
    });
    req.on("end", () => {
      try {
        resolve(body ? JSON.parse(body) : {});
      } catch (e) {
        reject(e);
      }
    });
    req.on("error", reject);
  });
}

createServer(async (req, res) => {
  try {
    if (req.method === "GET" && req.url === "/health") {
      res.writeHead(200, { "content-type": "application/json" });
      res.end(JSON.stringify({ status: "UP" }));
      return;
    }

    if (req.method === "POST" && (req.url === "/lease" || req.url === "/testing-support/lease")) {
      const body = await readJson(req).catch(() => ({}));
      const microservice = body.microservice || "unknown";
      res.writeHead(200, { "content-type": "text/plain" });
      res.end(signJwt(microservice));
      return;
    }

    if (req.method === "GET" && req.url === "/details") {
      const auth = req.headers.authorization || "";
      const token = auth.replace(/^Bearer\s+/i, "");
      const parts = token.split(".");
      if (parts.length !== 3) {
        res.writeHead(401);
        res.end();
        return;
      }
      const payload = JSON.parse(Buffer.from(parts[1], "base64url").toString());
      res.writeHead(200, { "content-type": "text/plain" });
      res.end(payload.sub || "unknown");
      return;
    }

    // ccd-user-profile-api stub. ccd-definition-store-api PUTs after every
    // import to set workbasket defaults (we just 200 it). The data-store GETs
    // it to resolve a user's jurisdictions/default case type — this is what
    // powers XUI's Create Case screen. Without a real user-profile-api we
    // return every user the single CMS jurisdiction + CMS default so any
    // signed-in professional can create a case. Response shape matches CCD's
    // UserDefault contract (user_profiles[].jurisdictions + work_basket_default_*).
    if (req.url === "/user-profile/users" || req.url.startsWith("/user-profile/users?")) {
      if (req.method === "PUT") {
        await readJson(req).catch(() => ({}));
        res.writeHead(200, { "content-type": "application/json" });
        res.end("{}");
        return;
      }
      if (req.method === "GET") {
        // CCD passes the target user in the `email-ids-users-to-find` header.
        const userId = req.headers["email-ids-users-to-find"] || "unknown@dev.local";
        res.writeHead(200, { "content-type": "application/json" });
        res.end(
          JSON.stringify({
            user_profiles: [
              {
                id: userId,
                jurisdictions: [{ id: "CMS", name: "Case Management System" }],
                work_basket_default_jurisdiction: "CMS",
                work_basket_default_case_type: "CMS",
                work_basket_default_state: "Draft"
              }
            ]
          })
        );
        return;
      }
    }

    res.writeHead(404);
    res.end();
  } catch (err) {
    res.writeHead(500, { "content-type": "application/json" });
    res.end(JSON.stringify({ error: String(err) }));
  }
}).listen(PORT, () => {
  console.log(`S2S stub listening on :${PORT}`);
});

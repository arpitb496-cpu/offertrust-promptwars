import test from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { exportJWK, generateKeyPair, SignJWT } from "jose";
import googleReturn from "../api/google-return.js";

async function request(handler, req) {
  const headers = {};
  let body;
  const res = {
    statusCode: 200,
    setHeader(name, value) {
      headers[name] = value;
    },
    end(value) {
      body = value;
    },
  };
  await handler(req, res);
  return { status: res.statusCode, body, headers };
}
function returned(credential, csrfCookie = "browser-check") {
  return request(googleReturn, {
    method: "POST",
    headers: {
      cookie: "g_csrf_token=" + csrfCookie,
      "content-type": "application/x-www-form-urlencoded",
    },
    body: new URLSearchParams({
      credential,
      g_csrf_token: "browser-check",
    }).toString(),
  });
}

test("Google return requires matching CSRF values and POST", async () => {
  assert.equal((await returned("one.two.three", "different")).status, 403);
  assert.equal((await returned("")).status, 400);
  assert.equal(
    (await request(googleReturn, { method: "GET", headers: {} })).status,
    405,
  );
});

test("redirect sign-in creates and reopens the registered seat using a signed test identity", async (t) => {
  const temp = await mkdtemp(join(tmpdir(), "offertrust-redirect-"));
  t.after(() => rm(temp, { recursive: true, force: true }));
  process.env.DATA_DIR = temp;
  process.env.GOOGLE_CLIENT_ID = "fixture-client";
  delete process.env.VERCEL;
  delete process.env.OFFERTRUST_BUCKET;
  delete process.env.BLOB_READ_WRITE_TOKEN;
  const { privateKey, publicKey } = await generateKeyPair("RS256");
  const jwk = { ...(await exportJWK(publicKey)), alg: "RS256", kid: "fixture" };
  t.mock.method(globalThis, "fetch", async (url) => {
    assert.equal(String(url), "https://www.googleapis.com/oauth2/v3/certs");
    return Response.json({ keys: [jwk] });
  });
  const { default: room } = await import("../api/room.js");
  async function signIn(fields) {
    const challenge = await request(room, {
      method: "GET",
      url: "/api/room?google=1",
      headers: {},
    });
    const { nonce, clientId } = JSON.parse(challenge.body);
    const token = await new SignJWT({ nonce })
      .setProtectedHeader({ alg: "RS256", kid: "fixture" })
      .setIssuer("https://accounts.google.com")
      .setSubject("test-seat")
      .setAudience(clientId)
      .setIssuedAt()
      .setExpirationTime("5m")
      .sign(privateKey);
    const redirect = await returned(token);
    assert.equal(redirect.status, 303);
    assert.equal(redirect.headers.Location, "/google-return.html");
    assert.match(redirect.headers["Set-Cookie"], /HttpOnly/);
    const pending = redirect.headers["Set-Cookie"].split(";")[0];
    return request(room, {
      method: "POST",
      url: "/api/room",
      headers: {
        "content-type": "application/json",
        "x-offertrust-action": "1",
        cookie: "ot_google=" + nonce + "; " + pending,
      },
      body: { ...fields, googleReturn: true },
    });
  }
  const created = await signIn({ action: "create", name: "Example Reviewer" });
  assert.equal(created.status, 201, created.body);
  const { workspace } = JSON.parse(created.body);
  const loggedIn = await signIn({
    action: "login",
    workspace,
    role: "Reviewer",
  });
  assert.equal(loggedIn.status, 200, loggedIn.body);
  assert.equal(JSON.parse(loggedIn.body).access.name, "Example Reviewer");
  const cookie = loggedIn.headers["Set-Cookie"]
    .slice(0, 2)
    .map((value) => value.split(";")[0])
    .join("; ");
  const dashboard = await request(room, {
    method: "GET",
    url: "/api/room",
    headers: { cookie },
  });
  assert.equal(dashboard.status, 200);
  assert.equal(JSON.parse(dashboard.body).workspace, workspace);
});

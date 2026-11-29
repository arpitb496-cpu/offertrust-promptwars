import test from "node:test";
import assert from "node:assert/strict";
import { generateKeyPair, SignJWT } from "jose";
import { googleSubject } from "../lib/google.js";
import { account, checkPassword } from "../lib/accounts.js";

test("Google sessions require a signed identity for the configured client and current browser challenge", async () => {
  const { publicKey, privateKey } = await generateKeyPair("RS256");
  const nonce = "a".repeat(64),
    client = "example-client";
  const token = await new SignJWT({ nonce })
    .setProtectedHeader({ alg: "RS256" })
    .setIssuer("https://accounts.google.com")
    .setSubject("subject-a")
    .setAudience(client)
    .setIssuedAt()
    .setExpirationTime("5m")
    .sign(privateKey);
  assert.equal(
    await googleSubject(token, nonce, client, publicKey),
    "subject-a",
  );
  await assert.rejects(googleSubject(token, "b".repeat(64), client, publicKey));
  await assert.rejects(googleSubject(token, nonce, "other-client", publicKey));
  const seat = await account("Asha Rao", undefined, "subject-a");
  assert.equal(seat.googleSub, "subject-a");
  await assert.rejects(
    checkPassword(seat, "some-password"),
    (e) => e.status === 401,
  );
});

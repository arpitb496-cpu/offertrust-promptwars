import { createRemoteJWKSet, jwtVerify } from "jose";
import { requireThat } from "./domain.js";

const keys = createRemoteJWKSet(
  new URL("https://www.googleapis.com/oauth2/v3/certs"),
);
export async function googleSubject(
  credential,
  nonce,
  clientId,
  signingKeys = keys,
) {
  requireThat(
    clientId &&
      typeof credential === "string" &&
      credential.length < 10000 &&
      /^[0-9a-f]{64}$/.test(nonce || ""),
    "Reopen the sign-in panel and try again.",
    401,
  );
  try {
    const { payload } = await jwtVerify(credential, signingKeys, {
      issuer: ["https://accounts.google.com", "accounts.google.com"],
      audience: clientId,
      algorithms: ["RS256"],
      requiredClaims: ["sub", "exp", "iat", "nonce"],
    });
    requireThat(
      payload.nonce === nonce &&
        typeof payload.sub === "string" &&
        payload.sub.length > 0,
      "Google sign-in failed.",
      401,
    );
    return payload.sub;
  } catch {
    requireThat(
      false,
      "Google sign-in could not be verified. Reopen the panel and retry.",
      401,
    );
  }
}

const maxBody = 16384;
export const pendingCookie = (value = "") =>
  "ot_google_return=" +
  value +
  "; Path=/api/room; HttpOnly; SameSite=Strict; Max-Age=" +
  (value ? 120 : 0) +
  (process.env.VERCEL || process.env.K_SERVICE ? "; Secure" : "");

async function fields(req, type) {
  if (Number(req.headers["content-length"]) > maxBody) throw new Error();
  let body = req.body;
  if (body === undefined) {
    const chunks = [];
    let length = 0;
    for await (const chunk of req) {
      length += chunk.length;
      if (length > maxBody) throw new Error();
      chunks.push(chunk);
    }
    body = Buffer.concat(chunks).toString("utf8");
  }
  if (typeof body === "string") {
    if (body.length > maxBody) throw new Error();
    return type === "application/json"
      ? JSON.parse(body)
      : Object.fromEntries(new URLSearchParams(body));
  }
  return body || {};
}

export default async function googleReturn(req, res) {
  res.setHeader("Cache-Control", "private, no-store");
  res.setHeader("Referrer-Policy", "no-referrer");
  res.setHeader("X-Content-Type-Options", "nosniff");
  function fail(status, message) {
    res.statusCode = status;
    res.setHeader("Content-Type", "text/html; charset=utf-8");
    res.end(
      '<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Google sign-in | OfferTrust</title><link rel="stylesheet" href="/style.css"><main class="wrap"><h1>Google sign-in</h1><p>' +
        message +
        '</p><p><a href="/">Return to OfferTrust</a></p></main></html>',
    );
  }
  if (req.method !== "POST") {
    res.setHeader("Allow", "POST");
    return fail(405, "Start Google sign-in from OfferTrust.");
  }
  const type = req.headers["content-type"]?.split(";")[0].trim();
  if (!["application/x-www-form-urlencoded", "application/json"].includes(type))
    return fail(415, "Open OfferTrust and start sign-in again.");
  try {
    const { credential, g_csrf_token } = await fields(req, type);
    const csrfCookie = (req.headers.cookie || "").match(
      /(?:^|;\s*)g_csrf_token=([^;]+)/,
    )?.[1];
    if (!csrfCookie || csrfCookie !== g_csrf_token)
      return fail(
        403,
        "Your browser could not confirm this sign-in. Open OfferTrust directly in your browser and try again.",
      );
    if (
      typeof credential !== "string" ||
      credential.length > 3800 ||
      !/^[\w-]+\.[\w-]+\.[\w-]+$/.test(credential)
    )
      return fail(
        400,
        "Google did not return a usable credential. Please try again.",
      );
    // Keep the ID token on the server side of the browser's cookie boundary.
    // The same-origin completion request checks the signature and original nonce.
    res.setHeader("Set-Cookie", pendingCookie(credential));
    res.statusCode = 303;
    res.setHeader("Location", "/google-return.html");
    res.end();
  } catch {
    return fail(
      400,
      "The sign-in response could not be read. Please try again.",
    );
  }
}

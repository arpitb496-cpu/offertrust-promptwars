import { randomBytes } from "node:crypto";
import { seed, act, project, letter, requireThat } from "../lib/domain.js";
import { read, save } from "../lib/store.js";

export default async function handler(req, res) {
  res.setHeader("Cache-Control", "private, no-store");
  res.setHeader("X-Content-Type-Options", "nosniff");
  const send = (status, data) => {
    res.statusCode = status;
    res.setHeader("Content-Type", "application/json");
    res.end(JSON.stringify(data));
  };
  try {
    const url = new URL(req.url, "http://localhost"),
      id = (req.headers.cookie || "").match(
        /(?:^|; *)ot_room=([a-f0-9]{64})(?:;|$)/,
      )?.[1];
    requireThat(
      ["POST", "GET"].includes(req.method),
      "Method unavailable.",
      405,
    );
    let body;
    if (req.method === "POST") {
      requireThat(
        req.headers["x-offertrust-action"] === "1" &&
          req.headers["content-type"]?.startsWith("application/json"),
        "Invalid request.",
        403,
      );
      requireThat(
        !req.headers.origin ||
          new URL(req.headers.origin).host === req.headers.host,
        "Invalid origin.",
        403,
      );
      if (req.body !== undefined)
        body = typeof req.body === "string" ? JSON.parse(req.body) : req.body;
      else {
        const chunks = [];
        let n = 0;
        for await (const buf of req) {
          n += buf.length;
          requireThat(n < 710000, "File too large.", 413);
          chunks.push(buf);
        }
        body = JSON.parse(Buffer.concat(chunks));
      }
      requireThat(
        body && typeof body === "object",
        "A request object is required.",
      );
      if (body.action === "start") {
        const key = randomBytes(32).toString("hex"),
          s = seed();
        await save(key, s);
        res.setHeader(
          "Set-Cookie",
          "ot_room=" +
            key +
            "; Path=/; HttpOnly; SameSite=Strict; Max-Age=86400" +
            (process.env.VERCEL || process.env.K_SERVICE ? "; Secure" : ""),
        );
        return send(201, project(s));
      }
    }
    const row = await read(id);
    requireThat(
      row && row.state.expires > Date.now(),
      "Start a fresh demo to continue.",
      401,
    );
    if (req.method === "GET" && url.searchParams.has("pdf")) {
      requireThat(
        ["Candidate", "Issuer"].includes(row.state.actor),
        "Document unavailable.",
        403,
      );
      const o = row.state.offers.find(
        (x) => x.id === url.searchParams.get("id"),
      );
      requireThat(o, "Document unavailable.", 404);
      const changed = url.searchParams.get("pdf") === "changed";
      res.setHeader("Content-Type", "application/pdf");
      res.setHeader(
        "Content-Disposition",
        'attachment; filename="' + o.id + (changed ? "-altered" : "") + '.pdf"',
      );
      return res.end(letter(o, changed));
    }
    if (req.method === "POST") {
      act(row.state, body);
      await save(id, row.state, row.etag);
    }
    send(200, project(row.state));
  } catch (e) {
    const status = e.status || (e instanceof SyntaxError ? 400 : 500);
    if (status === 500) console.error("Storage/API failure", e.name);
    send(status, {
      error: e.status
        ? e.message
        : status === 400
          ? "Invalid JSON."
          : "Storage unavailable. Please retry.",
    });
  }
}

import { seed, act, project, letter, requireThat } from "../lib/domain.js";
import { googleSubject } from "../lib/google.js";
import { pendingCookie } from "./google-return.js";
import { read, save, storeEvidence, evidence } from "../lib/store.js";

import {
  account,
  checkPassword,
  identify,
  invite,
  key,
  participants,
  redeem,
  session,
  signout,
} from "../lib/accounts.js";
function cookie(res, id, token) {
  const options =
    "; Path=/; HttpOnly; SameSite=Strict; Max-Age=" +
    (id ? 86400 : 0) +
    (process.env.VERCEL || process.env.K_SERVICE ? "; Secure" : "");
  res.setHeader("Set-Cookie", [
    "ot_room=" + (id || "") + options,
    "ot_session=" + (token || "") + options,
    "ot_google=; Path=/; HttpOnly; SameSite=Strict; Max-Age=0",
    pendingCookie(),
  ]);
}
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
    const clientId = process.env.GOOGLE_CLIENT_ID;
    if (req.method === "GET" && url.searchParams.has("google")) {
      if (!clientId) return send(200, { enabled: false });
      const nonce = key();
      res.setHeader("Set-Cookie", [
        pendingCookie(),
        "ot_google=" +
          nonce +
          "; Path=/; HttpOnly; SameSite=Strict; Max-Age=600" +
          (process.env.VERCEL || process.env.K_SERVICE ? "; Secure" : ""),
      ]);
      return send(200, { enabled: true, clientId, nonce });
    }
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
      const credential = body.googleReturn
        ? (req.headers.cookie || "").match(
            /(?:^|; *)ot_google_return=([^;]+)/,
          )?.[1]
        : body.credential;
      const verifiedSub =
        (body.googleReturn || credential) &&
        ["create", "join", "login"].includes(body.action)
          ? await googleSubject(
              credential,
              (req.headers.cookie || "").match(
                /(?:^|; *)ot_google=([a-f0-9]{64})(?:;|$)/,
              )?.[1],
              clientId,
            )
          : undefined;
      if (body.action === "create") {
        const room = key(),
          s = seed();
        s.members = {
          Reviewer: await account(body.name, body.password, verifiedSub),
        };
        s.actor = "Reviewer";
        s.invites = {};
        s.orgApproved = false;
        s.expires = Date.now() + 30 * 86400000;
        s.events = [];
        s.offers = [];
        const token = session(s.members.Reviewer);
        await save(room, s);
        cookie(res, room, token);
        return send(201, { ...project(s), workspace: room });
      }
      if (body.action === "join" || body.action === "login") {
        const entry = await read(body.workspace);
        requireThat(
          entry?.state.members && entry.state.expires > Date.now(),
          "Workspace unavailable.",
          401,
        );
        const s = entry.state;
        requireThat(
          ["Reviewer", ...participants].includes(body.role),
          "Invalid role.",
        );
        if (body.action === "join")
          await redeem(s, body, Date.now(), verifiedSub);
        else {
          const attempts = (s.attempts ||= {});
          const recent = (attempts[body.role] || []).filter(
            (t) => t > Date.now() - 600000,
          );
          requireThat(
            recent.length < 8,
            "Too many attempts. Try again in ten minutes.",
            429,
          );
          try {
            if (verifiedSub)
              requireThat(
                s.members[body.role]?.googleSub === verifiedSub,
                "This Google account is not registered for this seat.",
                401,
              );
            else await checkPassword(s.members[body.role], body.password);
          } catch (error) {
            attempts[body.role] = [...recent, Date.now()];
            await save(body.workspace, s, entry.etag);
            throw error;
          }
          attempts[body.role] = [];
        }
        const token = session(s.members[body.role]);
        s.actor = body.role;
        await save(body.workspace, s, entry.etag);
        cookie(res, body.workspace, token);
        return send(200, { ...project(s), workspace: body.workspace });
      }
      if (body.action === "start") {
        const room = key(),
          s = seed();
        await save(room, s);
        cookie(res, room);
        return send(201, project(s));
      }
    }
    const row = await read(id);
    requireThat(
      row && row.state.expires > Date.now(),
      "Open a workspace to continue.",
      401,
    );
    const s = row.state;
    const token = (req.headers.cookie || "").match(
      /(?:^|; *)ot_session=([a-f0-9]{64})(?:;|$)/,
    )?.[1];
    if (s.members) {
      s.actor = identify(s, token);
      requireThat(s.actor, "Sign in to your workspace.", 401);
    }
    const view = () => ({
      ...project(s),
      ...(s.members ? { workspace: id } : {}),
    });
    if (body?.action === "logout") {
      if (s.members) {
        signout(s, token);
        await save(id, s, row.etag);
      }
      cookie(res);
      return send(200, { signedOut: true });
    }
    if (body?.action === "invite") {
      requireThat(s.members, "Invitations need a registered workspace.", 403);
      const ticket = invite(s, body.role);
      await save(id, s, row.etag);
      return send(200, {
        ...view(),
        invitation: { role: body.role, token: ticket },
      });
    }
    if (req.method === "GET" && url.searchParams.has("evidence")) {
      const digest = url.searchParams.get("evidence");
      requireThat(
        s.members && ["Issuer", "Candidate", "Reviewer"].includes(s.actor),
        "Evidence unavailable.",
        403,
      );
      requireThat(
        /^[a-f0-9]{64}$/.test(digest) &&
          s.offers.some((o) =>
            o.files.some((f) => f.digest === digest && f.retained),
          ),
        "Evidence unavailable.",
        404,
      );
      res.setHeader("Content-Type", "application/octet-stream");
      res.setHeader(
        "Content-Disposition",
        'attachment; filename="offer-evidence.pdf"',
      );
      return res.end(await evidence(id, digest));
    }
    if (req.method === "GET" && url.searchParams.has("pdf")) {
      requireThat(
        ["Candidate", "Issuer"].includes(row.state.actor),
        "Document unavailable.",
        403,
      );
      const o = row.state.offers.find(
        (x) => x.id === url.searchParams.get("id"),
      );
      requireThat(o && !o.submitted, "Document unavailable.", 404);
      const changed = url.searchParams.get("pdf") === "changed";
      requireThat(
        !changed || !s.members,
        "Altered samples are only available in the demo.",
        403,
      );
      res.setHeader("Content-Type", "application/pdf");
      res.setHeader(
        "Content-Disposition",
        'attachment; filename="' + o.id + (changed ? "-altered" : "") + '.pdf"',
      );
      return res.end(letter(o, changed));
    }
    if (req.method === "POST") {
      act(s, body);
      if (["verify", "submitLetter"].includes(body.action) && s.members) {
        const receipt = (
          body.action === "submitLetter"
            ? s.offers.at(-1)
            : s.offers.find((o) => o.id === body.id)
        ).files.at(-1);
        await storeEvidence(
          id,
          receipt.digest,
          Buffer.from(body.file, "base64"),
        );
        receipt.retained = true;
      }
      await save(id, row.state, row.etag);
    }
    send(200, view());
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

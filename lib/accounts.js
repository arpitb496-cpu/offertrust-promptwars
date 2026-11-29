import { randomBytes, createHash, scrypt, timingSafeEqual } from "node:crypto";
import { promisify } from "node:util";
import { requireThat } from "./domain.js";
const derive = promisify(scrypt);
const hash = (value) => createHash("sha256").update(value).digest("hex");
export const key = () => randomBytes(32).toString("hex");
export const participants = ["Candidate", "Issuer", "Recruiter", "Coordinator"];
export function displayName(name) {
  requireThat(
    typeof name === "string" &&
      /^[A-Za-z0-9][A-Za-z0-9 .&'-]{1,59}$/.test(name),
    "Use 2–60 letters, spaces or common punctuation for the name.",
  );
  return name.trim();
}
export async function account(name, password, verifiedSub) {
  if (verifiedSub)
    return { name: displayName(name), googleSub: verifiedSub, sessions: [] };
  requireThat(
    typeof password === "string" &&
      password.length >= 12 &&
      password.length <= 128,
    "Use a password between 12 and 128 characters.",
  );
  const salt = key(),
    digest = (await derive(password, salt, 64)).toString("hex");
  return { name: displayName(name), salt, digest, sessions: [] };
}
export async function checkPassword(member, password) {
  requireThat(
    typeof password === "string" && password.length <= 128,
    "Sign-in details did not match.",
    401,
  );
  const digest = await derive(
    password,
    member?.salt || "unknown-membership",
    64,
  );
  requireThat(
    member?.digest &&
      timingSafeEqual(digest, Buffer.from(member.digest, "hex")),
    "Sign-in details did not match.",
    401,
  );
}
export function session(member, now = Date.now()) {
  const token = key();
  member.sessions = member.sessions.filter((s) => s.until > now).slice(-4);
  member.sessions.push({ digest: hash(token), until: now + 86400000 });
  return token;
}
export function identify(state, token, now = Date.now()) {
  if (!token) return;
  const digest = hash(token);
  return Object.keys(state.members).find((role) =>
    state.members[role].sessions.some(
      (s) => s.until > now && s.digest === digest,
    ),
  );
}
export function invite(s, role, now = Date.now()) {
  requireThat(
    s.actor === "Reviewer" && participants.includes(role) && !s.members[role],
    "Invitation unavailable.",
    403,
  );
  const token = key();
  s.invites[role] = { digest: hash(token), until: now + 86400000 };
  return token;
}
export async function redeem(s, b, now = Date.now(), verifiedSub) {
  requireThat(
    participants.includes(b.role) &&
      typeof b.token === "string" &&
      b.token.length === 64,
    "Invalid invitation.",
    403,
  );
  const grant = s.invites[b.role];
  requireThat(
    !s.members[b.role] &&
      grant &&
      grant.until > now &&
      grant.digest === hash(b.token),
    "Invitation invalid or expired.",
    403,
  );
  s.members[b.role] = await account(b.name, b.password, verifiedSub);
  delete s.invites[b.role];
}
export function signout(s, token) {
  s.members[s.actor].sessions = s.members[s.actor].sessions.filter(
    (x) => x.digest !== hash(token),
  );
}

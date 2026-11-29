import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
const url = new URL("/api/room", process.argv[2] || "http://localhost:8080");
const password = randomBytes(25).toString("hex"),
  sessions = {};
async function send(as, data, expected = 200) {
  const r = await fetch(url, {
    method: data ? "POST" : "GET",
    headers: {
      Cookie: sessions[as] || "",
      "Content-Type": "application/json",
      "X-OfferTrust-Action": "1",
    },
    body: data ? JSON.stringify(data) : undefined,
  });
  const out = await r.json();
  assert.equal(
    r.status,
    expected,
    "Expected " +
      expected +
      " for " +
      (data?.action || "read") +
      " got " +
      r.status +
      " " +
      (out.error || ""),
  );
  if (r.headers.getSetCookie().length)
    sessions[as] = r.headers
      .getSetCookie()
      .map((c) => c.split(";")[0])
      .join("; ");
  return out;
}
const { workspace } = await send(
  "Reviewer",
  { action: "create", name: "Test Reviewer", password },
  201,
);
for (const role of ["Issuer", "Candidate", "Recruiter", "Coordinator"]) {
  const { invitation } = await send("Reviewer", { action: "invite", role });
  await send(role, {
    action: "join",
    role,
    token: invitation.token,
    workspace,
    name: "Test " + role,
    password,
  });
  await send(
    "outsider",
    {
      action: "join",
      role,
      token: invitation.token,
      workspace,
      name: "Other Person",
      password,
    },
    403,
  );
}
sessions.outsider = "ot_room=" + workspace;
await send("outsider", null, 401);
await send("Candidate", { action: "switch", role: "Reviewer" }, 403);
const input = { title: "Systems Engineer", fixed: 1100000, variable: 200000 };
await send("Issuer", { action: "issue", ...input }, 409);
await send("Issuer", {
  action: "orgSubmit",
  reference: "Synthetic organization evidence, fixture A.",
});
await send("Reviewer", {
  action: "orgDecide",
  outcome: "Approved",
  reason: "Fixture checked by designated reviewer.",
});
const issued = (await send("Issuer", { action: "issue", ...input })).offers[0];
const id = issued.id;
const get = async (as, query) =>
  fetch(url + "?" + query, { headers: { Cookie: sessions[as] } });
const pdf = Buffer.from(
  await (await get("Candidate", "pdf=original&id=" + id)).arrayBuffer(),
);
const result = await send("Candidate", {
  action: "verify",
  id,
  file: pdf.toString("base64"),
});
const digest = result.offers[0].files[0].digest;
assert.deepEqual(
  Buffer.from(
    await (await get("Reviewer", "evidence=" + digest)).arrayBuffer(),
  ),
  pdf,
);
assert.equal((await get("Recruiter", "evidence=" + digest)).status, 403);
await send("Issuer", { action: "listOffer", id });
await send("Issuer", {
  action: "publishBand",
  title: input.title,
  low: 1000000,
  high: 1750000,
});
const placement = await send("Coordinator");
assert.equal(placement.summary.verified, 1);
assert.deepEqual(placement.directory, [
  { company: "Test Issuer", role: input.title },
]);
assert.equal(placement.bands.length, 1);
assert.equal(placement.offers, undefined);
await send("Candidate", { action: "grant", id, fields: ["fixed"], hours: 1 });
assert.deepEqual((await send("Recruiter")).offers[0].amounts, {
  fixed: input.fixed,
});
await send("Candidate", { action: "revoke", id });
assert.deepEqual((await send("Recruiter")).offers, []);
const extra = Buffer.from(
  pdf.toString("ascii").replace("Systems Engineer", "Senior Engineer "),
);
const submitted = (
  await send("Candidate", {
    action: "submitLetter",
    ...input,
    file: extra.toString("base64"),
  })
).offers.at(-1);
assert.equal(submitted.status, "Pending Verification");
const reviewed = (
  await send("Issuer", {
    action: "reviewFile",
    id: submitted.id,
    digest: submitted.files[0].digest,
    outcome: "Verified",
    reason: "Reviewed submitted PDF and amounts against issuer files.",
  })
).offers.at(-1);
assert.equal(reviewed.status, "Verified");
await send("Candidate", { action: "profile", bio: "Graduate engineer" });
const oldCookie = sessions.Candidate;
await send("Candidate", { action: "logout" });
sessions.old = oldCookie;
await send("old", null, 401);
await send(
  "Candidate",
  {
    action: "login",
    workspace,
    role: "Candidate",
    password: "incorrect password",
  },
  401,
);
const signedIn = await send("Candidate", {
  action: "login",
  workspace,
  role: "Candidate",
  password,
});
assert.equal(signedIn.access.bio, "Graduate engineer");
console.log(
  "PASS · five authenticated seats, single-use invites, approval gate, private evidence, verified directory, field grants, revocation, external review, profile and session invalidation",
);

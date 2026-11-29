import test from "node:test";
import assert from "node:assert/strict";
import {
  account,
  checkPassword,
  invite,
  redeem,
  session,
  identify,
  signout,
} from "../lib/accounts.js";
import { seed, project, act } from "../lib/domain.js";

test("signed-in roles cannot switch; tokens expire and signout invalidates them", async () => {
  const s = seed();
  const reviewer = await account(
    "Placement lead",
    "a lengthy fixture password",
  );
  s.members = { Reviewer: reviewer };
  s.actor = "Reviewer";
  const token = session(reviewer, 100);
  assert.equal(identify(s, token, 101), "Reviewer");
  assert.equal(identify(s, token, 86400100), undefined);
  assert.throws(() => act(s, { action: "switch", role: "Issuer" }));
  signout(s, token);
  assert.equal(identify(s, token, 101), undefined);
  await assert.rejects(checkPassword(reviewer, "different password"));
});
test("one-time invitation binds a registration to its designated role and expiry", async () => {
  const s = { actor: "Reviewer", members: {}, invites: {} };
  const token = invite(s, "Candidate", 100);
  const body = {
    token,
    role: "Candidate",
    name: "Asha Rao",
    password: "a lengthy fixture password",
  };
  await assert.rejects(redeem(s, { ...body, role: "Issuer" }, 110));
  await assert.rejects(redeem(s, body, 86400100));
  await redeem(s, body, 110);
  await assert.rejects(redeem(s, body, 111));
});
test("placement projection omits individual offers, private cases and audit descriptions", () => {
  const s = seed();
  s.actor = "Coordinator";
  const result = project(s);
  assert.equal(result.summary.issued, 1);
  for (const field of ["offers", "cases", "events", "members"])
    assert.equal(result[field], undefined);
});

import test from "node:test";
import assert from "node:assert/strict";
import { seed, letter, act, project } from "../lib/domain.js";
function setup() {
  const s = seed(100),
    o = s.offers[0];
  const doAct = (action, data = {}, t = 200) =>
    act(s, { action, id: o.id, ...data }, t);
  const switchTo = (role) => doAct("switch", { role });
  const verify = () => doAct("verify", { file: letter(o).toString("base64") });
  const grant = () => doAct("grant", { fields: ["fixed"], hours: 1 });
  return { s, o, doAct, switchTo, verify, grant };
}
test("issuer copy verifies and a duplicate creates no record", () => {
  const { o, verify } = setup();
  verify();
  assert.equal(o.verified, true);
  assert.throws(verify, /Duplicate/);
  assert.equal(o.files.length, 1);
});
test("a recruiter receives only the allowed fields; expired and revoked grants disclose nothing", () => {
  const { s, verify, grant, switchTo, doAct } = setup();
  switchTo("Recruiter");
  assert.deepEqual(project(s, 200).offers, []);
  switchTo("Candidate");
  verify();
  grant();
  switchTo("Recruiter");
  assert.deepEqual(project(s, 201).offers[0].amounts, { fixed: 1200000 });
  assert.deepEqual(project(s, 3600200).offers, []);
  switchTo("Candidate");
  doAct("revoke");
  switchTo("Recruiter");
  assert.deepEqual(project(s, 201).offers, []);
});
test("expired parent no longer discloses any pay", () => {
  const { s, o, verify, grant, switchTo } = setup();
  verify();
  grant();
  o.due = 201;
  switchTo("Recruiter");
  assert.deepEqual(project(s, 201).offers, []);
});
test("an altered PDF requires review and an upheld case may be reversed on appeal", () => {
  const { s, o, doAct, switchTo, verify, grant } = setup();
  verify();
  doAct("verify", { file: letter(o, true).toString("base64") });
  const f = o.files[1];
  assert.equal(f.status, "Pending Verification");
  doAct("report", {
    digest: f.digest,
    reason: "The fixed pay figure differs.",
  });
  assert.throws(grant, /active verified/);
  const caseId = s.cases[0].id;
  const decision = { caseId, reason: "Reviewed both document receipts." };
  assert.throws(
    () => doAct("resolve", { ...decision, outcome: "Upheld" }),
    /Reviewer/,
  );
  switchTo("Reviewer");
  doAct("resolve", { ...decision, outcome: "Upheld" });
  switchTo("Issuer");
  doAct("appeal", decision);
  switchTo("Reviewer");
  doAct("resolve", { ...decision, outcome: "Reversed" });
  assert.equal(s.cases[0].history.length, 3);
  switchTo("Candidate");
  grant();
});
test("role checks, validation, and withdrawn status apply to grants", () => {
  const { o, doAct, switchTo, verify, grant } = setup();
  assert.throws(() => doAct("verify", { file: "eA==" }), /PDF/);
  assert.throws(grant);
  verify();
  switchTo("Recruiter");
  assert.throws(grant);
  switchTo("Issuer");
  doAct("stage", { stage: "Withdrawn" });
  switchTo("Candidate");
  assert.throws(grant);
  assert.equal(o.stage, "Withdrawn");
});
test("issued letters have separate ids and byte fingerprints", () => {
  const { s, switchTo, doAct } = setup();
  switchTo("Issuer");
  doAct("issue", { title: "Data Analyst", fixed: 900000, variable: 120000 });
  assert.equal(s.offers[1].ctc, 1020000);
  assert.notDeepEqual(letter(s.offers[0]), letter(s.offers[1]));
});

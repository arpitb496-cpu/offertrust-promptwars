import assert from "node:assert/strict";
const url = new URL("/api/room", process.argv[2] || "http://localhost:8080");
let cookie = "";
async function call(body, expected = 200) {
  const res = await fetch(url, {
    method: body ? "POST" : "GET",
    headers: {
      Cookie: cookie,
      "Content-Type": "application/json",
      "X-OfferTrust-Action": "1",
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  const data = await res.json();
  assert.equal(
    res.status,
    expected,
    "HTTP " + res.status + " " + JSON.stringify(data.error),
  );
  if (res.headers.get("set-cookie"))
    cookie = res.headers.get("set-cookie").split(";")[0];
  return data;
}
await call(null, 401);
const room = await call({ action: "start" }, 201),
  id = room.offers[0].id,
  first = cookie;
const pdf = await fetch(url + "?pdf=original&id=" + id, {
  headers: { Cookie: cookie },
});
assert.equal(pdf.headers.get("content-type"), "application/pdf");
const file = Buffer.from(await pdf.arrayBuffer()).toString("base64");
const verified = await call({ action: "verify", id, file });
assert.equal(verified.offers[0].status, "Verified");
await call({ action: "verify", id, file }, 409);
await call({ action: "grant", id, fields: ["fixed"], hours: 1 });
const shared = await call({ action: "switch", role: "Recruiter" });
assert.deepEqual(shared.offers[0].amounts, { fixed: 1200000 });
assert.equal(
  (await fetch(url + "?pdf=original&id=" + id, { headers: { Cookie: cookie } }))
    .status,
  403,
);
await call({ action: "switch", role: "Candidate" });
await call({ action: "revoke", id });
assert.deepEqual(
  (await call({ action: "switch", role: "Recruiter" })).offers,
  [],
);
cookie = "";
const second = await call({ action: "start" }, 201);
assert.notEqual(second.offers[0].id, id);
await call({ action: "stage", id, stage: "Accepted" }, 404);
cookie = first;
assert.equal((await call()).actor, "Recruiter");
console.log(
  "PASS · signed-out access, PDF verification, duplicate, fixed-only disclosure, private download denial, revocation, room isolation",
);

import test from "node:test";
import assert from "node:assert/strict";
import { createBucketStore } from "../lib/gcs.js";
test("Cloud Storage reads preserve generations and writes reject stale changes", async () => {
  let stored,
    gen = 0,
    authCalls = 0;
  const bucket = createBucketStore("fixture-bucket", async (url, options) => {
    if (url.startsWith("http://metadata.")) {
      authCalls++;
      assert.equal(options.headers["Metadata-Flavor"], "Google");
      return Response.json({ access_token: "fixture", expires_in: 3600 });
    }
    assert.equal(options.headers.Authorization, "Bearer fixture");
    if (options.method === "PUT") {
      if (options.headers["x-goog-if-generation-match"] !== String(gen))
        return new Response(null, { status: 412 });
      gen++;
      stored = options.body;
      return new Response(null);
    }
    return stored
      ? new Response(stored, { headers: { "x-goog-generation": String(gen) } })
      : new Response(null, { status: 404 });
  });
  assert.equal(await bucket.read("rooms/a.json"), null);
  await bucket.write("rooms/a.json", "{}", "application/json", 0);
  assert.equal((await bucket.read("rooms/a.json")).version, "1");
  await assert.rejects(
    bucket.write("rooms/a.json", "{}", "application/json", 0),
    (e) => e.status === 409,
  );
  assert.equal(authCalls, 1);
});

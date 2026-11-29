// Cloud Run's metadata server supplies short-lived credentials for the runtime identity.
import { requireThat } from "./domain.js";
export function createBucketStore(bucket, request = fetch) {
  let token,
    refreshAt = 0;
  async function object(name, init = {}) {
    if (Date.now() >= refreshAt) {
      const r = await request(
        "http://metadata.google.internal/computeMetadata/v1/instance/service-accounts/default/token",
        {
          headers: { "Metadata-Flavor": "Google" },
          signal: AbortSignal.timeout(5000),
        },
      );
      if (!r.ok) throw Error("Cloud Run identity unavailable");
      const credentials = await r.json();
      token = credentials.access_token;
      refreshAt = Date.now() + (credentials.expires_in - 60) * 1000;
    }
    const path = name.split("/").map(encodeURIComponent).join("/");
    return request("https://storage.googleapis.com/" + bucket + "/" + path, {
      ...init,
      redirect: "error",
      signal: AbortSignal.timeout(15000),
      headers: { Authorization: "Bearer " + token, ...init.headers },
    });
  }
  return {
    async read(name) {
      const r = await object(name);
      if (r.status === 404) return null;
      if (!r.ok) throw Error("Private object read failed");
      const version = r.headers.get("x-goog-generation");
      if (!version) throw Error("Object version missing");
      return { bytes: Buffer.from(await r.arrayBuffer()), version };
    },
    async write(name, body, contentType, version) {
      const headers = {
        "Content-Type": contentType,
        "Cache-Control": "private, no-store",
      };
      if (version !== undefined)
        headers["x-goog-if-generation-match"] = String(version);
      const r = await object(name, { method: "PUT", body, headers });
      requireThat(
        r.status !== 412,
        "Another session made a change. Refresh and try again.",
        409,
      );
      if (!r.ok) throw Error("Private object write failed");
    },
  };
}

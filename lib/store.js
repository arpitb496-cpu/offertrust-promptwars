import { mkdir, readFile, writeFile, rename } from "node:fs/promises";
import { randomUUID } from "node:crypto";
import { get, put, BlobPreconditionFailedError } from "@vercel/blob";
import { requireThat } from "./domain.js";

import { createBucketStore } from "./gcs.js";
const bucket = process.env.OFFERTRUST_BUCKET
  ? createBucketStore(process.env.OFFERTRUST_BUCKET)
  : null;
const cloud = Boolean(process.env.VERCEL || process.env.BLOB_READ_WRITE_TOKEN);
const root = process.env.DATA_DIR || ".data";
const writing = new Set();
export async function read(id) {
  if (!/^[a-f0-9]{64}$/.test(id || "")) return null;
  if (bucket) {
    const r = await bucket.read("rooms/" + id + ".json");
    return r
      ? { state: JSON.parse(r.bytes.toString("utf8")), etag: r.version }
      : null;
  }
  if (cloud) {
    // Match the stored bytes so conditional writes use the original object ETag.
    const result = await get("rooms/" + id + ".json", {
      headers: { "Accept-Encoding": "identity" },
      access: "private",
      useCache: false,
    });
    return result
      ? {
          state: await new Response(result.stream).json(),
          etag: result.blob.etag,
        }
      : null;
  }
  try {
    return JSON.parse(await readFile(root + "/" + id + ".json", "utf8"));
  } catch (e) {
    if (e.code === "ENOENT") return null;
    throw e;
  }
}
export async function save(id, state, etag) {
  if (bucket)
    return bucket.write(
      "rooms/" + id + ".json",
      JSON.stringify(state),
      "application/json",
      etag ?? 0,
    );
  if (cloud) {
    try {
      await put("rooms/" + id + ".json", JSON.stringify(state), {
        access: "private",
        addRandomSuffix: false,
        ...(etag ? { ifMatch: etag } : {}),
        contentType: "application/json",
      });
    } catch (e) {
      if (e instanceof BlobPreconditionFailedError)
        requireThat(
          false,
          "Another tab updated this room. Refresh and try again.",
          409,
        );
      throw e;
    }
    return;
  }
  requireThat(!writing.has(id), "Room is busy. Try again.", 409);
  writing.add(id);
  try {
    await mkdir(root, { recursive: true, mode: 0o700 });
    requireThat(
      (await read(id))?.etag === etag,
      "Room changed. Refresh and try again.",
      409,
    );
    const tmp = root + "/" + id + ".tmp";
    await writeFile(tmp, JSON.stringify({ state, etag: randomUUID() }), {
      mode: 0o600,
    });
    await rename(tmp, root + "/" + id + ".json");
  } finally {
    writing.delete(id);
  }
}

// Document keys are made exclusively from validated random room IDs and SHA-256 digests.
export async function storeEvidence(id, digest, bytes) {
  const name = "evidence/" + id + "/" + digest + ".pdf";
  if (bucket) return bucket.write(name, bytes, "application/pdf");
  if (cloud) {
    await put(name, bytes, {
      access: "private",
      contentType: "application/pdf",
      allowOverwrite: true,
      addRandomSuffix: false,
    });
  } else {
    await mkdir(root + "/evidence/" + id, { recursive: true, mode: 0o700 });
    await writeFile(root + "/" + name, bytes, { mode: 0o600 });
  }
}
export async function evidence(id, digest) {
  const name = "evidence/" + id + "/" + digest + ".pdf";
  if (bucket) {
    const r = await bucket.read(name);
    requireThat(r, "Evidence unavailable.", 404);
    return r.bytes;
  }
  if (cloud) {
    const result = await get(name, { access: "private", useCache: false });
    requireThat(result, "Evidence unavailable.", 404);
    return Buffer.from(await new Response(result.stream).arrayBuffer());
  }
  return readFile(root + "/" + name);
}

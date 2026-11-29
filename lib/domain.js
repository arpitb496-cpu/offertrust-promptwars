import { createHash, randomUUID } from "node:crypto";

export const roles = ["Candidate", "Issuer", "Recruiter", "Reviewer"];
export const fields = ["fixed", "variable", "ctc"];
export const money = (n) =>
  new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
    maximumFractionDigits: 0,
  }).format(n);
export const hash = (bytes) => createHash("sha256").update(bytes).digest("hex");
const day = 86400000;
export function requireThat(ok, message, status = 400) {
  if (!ok) throw Object.assign(new Error(message), { status });
}
function note(s, text, now) {
  requireThat(
    s.events.length < 200,
    "This practice room is full. Start a new demo.",
    409,
  );
  s.events.push({ actor: s.actor, text, at: now });
}
function offer(role, fixed, variable, now) {
  return {
    id: "OT-" + randomUUID().slice(0, 8).toUpperCase(),
    role,
    fixed,
    variable,
    ctc: fixed + variable,
    employer: "Juniper Labs",
    holder: "Asha Rao",
    due: now + 30 * day,
    stage: "Offered",
    verified: false,
    files: [],
    grant: null,
    request: false,
  };
}
export function seed(now = Date.now()) {
  return {
    actor: "Candidate",
    orgApproved: true,
    expires: now + day,
    offers: [offer("Product Engineer", 1200000, 200000, now)],
    cases: [],
    events: [
      {
        actor: "Issuer",
        text: "Juniper Labs issued a letter to Asha Rao.",
        at: now,
      },
    ],
  };
}
// Produce a conventional PDF with a cross-reference table. All fields use ASCII.
export function letter(o, changed = false) {
  const lines = [
    "JUNIPER LABS",
    "Recruitment offer / fictional sample",
    o.id,
    "Candidate: " + o.holder,
    "Position: " + o.role,
    "Fixed (INR): " + (o.fixed + (changed ? 300000 : 0)),
    "Variable (INR): " + o.variable,
    "Annual CTC (INR): " + (o.ctc + (changed ? 300000 : 0)),
    "Valid until: " + new Date(o.due).toISOString().slice(0, 10),
  ];
  const stream =
    "BT /F1 18 Tf 50 760 Td 26 TL " +
    lines
      .map(
        (s, i) =>
          (i ? "T* " : "") + "(" + s.replace(/[()\\]/g, "\\$&") + ") Tj",
      )
      .join("\n") +
    " ET";
  const objs = [
    "<< /Type /Catalog /Pages 2 0 R >>",
    "<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
    "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R >>",
    "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>",
    "<< /Length " +
      Buffer.byteLength(stream) +
      " >>\nstream\n" +
      stream +
      "\nendstream",
  ];
  let pdf = "%PDF-1.4\n",
    offsets = [0];
  objs.forEach((s, i) => {
    offsets.push(pdf.length);
    pdf += i + 1 + " 0 obj\n" + s + "\nendobj\n";
  });
  const start = pdf.length;
  pdf +=
    "xref\n0 6\n0000000000 65535 f \n" +
    offsets
      .slice(1)
      .map((x) => String(x).padStart(10, "0") + " 00000 n \n")
      .join("") +
    "trailer\n<< /Size 6 /Root 1 0 R >>\nstartxref\n" +
    start +
    "\n%%EOF";
  return Buffer.from(pdf);
}
function roleIs(s, r) {
  requireThat(s.actor === r, "This action belongs to the " + r + " view.", 403);
}
function verified(o, now) {
  return o.verified && now < o.due && o.stage !== "Withdrawn";
}
const description = (v) => {
  requireThat(
    typeof v === "string" && v.trim().length >= 8 && v.trim().length <= 400,
    "Enter a reason between 8 and 400 characters.",
  );
  return v.trim();
};
export function act(s, b, now = Date.now()) {
  if (b.action === "switch") {
    requireThat(roles.includes(b.role), "Unknown role.");
    s.actor = b.role;
    return;
  }
  if (b.action === "issue") {
    roleIs(s, "Issuer");
    requireThat(
      s.orgApproved && s.offers.length < 10,
      "Issuance unavailable.",
      409,
    );
    requireThat(
      typeof b.title === "string" && /^[A-Za-z0-9 -]{2,48}$/.test(b.title),
      "Use a short role title.",
    );
    requireThat(
      [b.fixed, b.variable].every(
        (n) => Number.isSafeInteger(n) && n >= 0 && n <= 100000000,
      ) && b.fixed > 0,
      "Enter valid annual amounts.",
    );
    s.offers.push(offer(b.title, b.fixed, b.variable, now));
    note(s, "Issued a new offer for " + b.title, now);
    return;
  }
  if (b.action === "request") {
    roleIs(s, "Recruiter");
    s.offers.forEach((o) => (o.request = true));
    return;
  }
  const o = s.offers.find((x) => x.id === b.id);
  requireThat(o, "Offer unavailable.", 404);
  const blocked = s.cases.some(
    (c) =>
      c.offer === o.id &&
      ["Investigating", "Upheld", "Appealed", "Upheld on appeal"].includes(
        c.status,
      ),
  );
  switch (b.action) {
    case "verify": {
      roleIs(s, "Candidate");
      requireThat(
        typeof b.file === "string" && b.file.length < 700000,
        "Upload a PDF under 500 KiB.",
      );
      const bytes = Buffer.from(b.file, "base64");
      requireThat(
        bytes.length <= 512000 &&
          bytes.subarray(0, 5).toString() === "%PDF-" &&
          bytes.subarray(-1024).includes("%%EOF"),
        "Invalid PDF.",
      );
      const digest = hash(bytes);
      requireThat(
        !s.offers.some((row) => row.files.some((f) => f.digest === digest)),
        "Duplicate PDF. The first receipt is already on file.",
        409,
      );
      requireThat(o.files.length < 12, "Upload limit reached.", 409);
      const match = digest === hash(letter(o));
      o.files.push({
        digest,
        match,
        status: match ? "Verified" : "Pending Verification",
        at: now,
      });
      if (match) o.verified = true;
      note(
        s,
        match
          ? "Issuer fingerprint matched. Letter verified."
          : "Fingerprint differs. Issuer review requested.",
        now,
      );
      break;
    }
    case "reviewFile": {
      roleIs(s, "Issuer");
      const f = o.files.find(
        (x) => x.digest === b.digest && x.status === "Pending Verification",
      );
      requireThat(f, "Pending receipt unavailable.", 409);
      f.status = "Rejected";
      f.reason = description(b.reason);
      note(s, "Issuer rejected the unmatched receipt: " + f.reason, now);
      break;
    }
    case "grant": {
      roleIs(s, "Candidate");
      requireThat(
        verified(o, now) && !blocked,
        "An active verified offer is required.",
        409,
      );
      requireThat(
        Array.isArray(b.fields) &&
          b.fields.length &&
          b.fields.every((f) => fields.includes(f)),
        "Choose fields to share.",
      );
      requireThat([1, 24, 72].includes(b.hours), "Choose a valid expiry.");
      o.grant = {
        recipient: "Lumen Recruiting",
        fields: [...new Set(b.fields)],
        until: now + b.hours * 3600000,
      };
      note(s, "Granted Lumen access to " + o.grant.fields.join(", "), now);
      break;
    }
    case "revoke":
      roleIs(s, "Candidate");
      o.grant = null;
      note(s, "Revoked recruiter access.", now);
      break;
    case "stage": {
      const allowed =
        s.actor === "Candidate"
          ? { Offered: ["Accepted", "Declined"], Accepted: ["Joined"] }
          : s.actor === "Issuer"
            ? { Offered: ["Withdrawn"], Accepted: ["Withdrawn"] }
            : {};
      requireThat(
        allowed[o.stage]?.includes(b.stage),
        "Transition unavailable.",
        409,
      );
      o.stage = b.stage;
      if (["Declined", "Withdrawn"].includes(b.stage)) o.grant = null;
      note(s, "Offer status changed to " + b.stage, now);
      break;
    }
    case "report": {
      roleIs(s, "Candidate");
      const f = o.files.find((x) => x.digest === b.digest && !x.match);
      requireThat(f, "Select an unmatched document receipt.");
      requireThat(
        !s.cases.some((c) => c.digest === f.digest),
        "This receipt already has a case.",
        409,
      );
      s.cases.push({
        id: randomUUID(),
        offer: o.id,
        digest: f.digest,
        subject: "Juniper Labs",
        reason: description(b.reason),
        status: "Investigating",
        history: [],
      });
      o.grant = null;
      note(s, "Evidence submitted for independent review.", now);
      break;
    }
    case "resolve":
    case "appeal": {
      const c = s.cases.find((x) => x.id === b.caseId && x.offer === o.id);
      requireThat(c, "Case unavailable.", 404);
      if (b.action === "appeal") {
        roleIs(s, "Issuer");
        requireThat(c.status === "Upheld", "Appeal unavailable.", 409);
        b.outcome = "Appealed";
      } else {
        roleIs(s, "Reviewer");
        requireThat(
          {
            Investigating: ["Upheld", "Dismissed"],
            Appealed: ["Upheld on appeal", "Reversed"],
          }[c.status]?.includes(b.outcome),
          "Decision unavailable.",
          409,
        );
      }
      const reason = description(b.reason);
      c.history.push({ at: now, outcome: b.outcome, reason });
      c.status = b.outcome;
      note(s, "Case decision: " + b.outcome, now);
      break;
    }
    default:
      requireThat(false, "Unknown action.");
  }
}
export function project(s, now = Date.now()) {
  if (s.actor === "Recruiter") {
    const shared = s.offers.filter(
      (o) =>
        verified(o, now) &&
        o.grant?.recipient === "Lumen Recruiting" &&
        o.grant.until > now &&
        !s.cases.some(
          (c) =>
            c.offer === o.id &&
            [
              "Investigating",
              "Upheld",
              "Appealed",
              "Upheld on appeal",
            ].includes(c.status),
        ),
    );
    return {
      actor: s.actor,
      offers: shared.map((o) => ({
        id: o.id,
        employer: o.employer,
        role: o.role,
        until: o.grant.until,
        amounts: Object.fromEntries(o.grant.fields.map((f) => [f, o[f]])),
      })),
    };
  }
  return {
    actor: s.actor,
    offers: s.offers.map((o) => ({
      ...o,
      status:
        now >= o.due
          ? "Expired"
          : o.verified
            ? "Verified"
            : "Pending Verification",
    })),
    cases: s.cases,
    events: s.events.slice(-20).reverse(),
  };
}

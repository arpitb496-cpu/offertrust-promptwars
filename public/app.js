import { market } from "./market.js";
const ws = document.querySelector("#workspace"),
  home = document.querySelector("#welcome");
const labels = {
  fixed: "Annual fixed pay",
  variable: "Variable pay",
  ctc: "Total CTC",
};
const roles = ["Candidate", "Issuer", "Recruiter", "Reviewer"];
const captions = {
  Candidate: "Verify your letters and manage recruiter access.",
  Issuer: "Issue recruitment letters and review unmatched receipts.",
  Recruiter:
    "View the compensation fields Asha has shared with Lumen Recruiting.",
  Reviewer: "Investigate evidence and record reasoned decisions.",
};
const esc = (v) =>
  String(v ?? "").replace(
    /[&<>"']/g,
    (c) =>
      ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[
        c
      ],
  );
const money = (n) => "₹" + Number(n).toLocaleString("en-IN");
const when = (t) => new Date(t).toLocaleString();
const btn = (action, text, extra = "", css = "") =>
  '<button class="' +
  css +
  '" data-act="' +
  action +
  '" ' +
  extra +
  ">" +
  text +
  "</button>";
const reason =
  '<label>Reason or explanation<br><textarea name="reason" minlength="8" maxlength="400" required></textarea></label>';
let state,
  busy = false,
  noticeTimer;
function notice(text) {
  document.querySelector("#notice").textContent = text;
  clearTimeout(noticeTimer);
  noticeTimer = setTimeout(
    () => (document.querySelector("#notice").textContent = ""),
    8000,
  );
}
async function call(body) {
  const res = await fetch(
    "/api/room",
    body
      ? {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "X-OfferTrust-Action": "1",
          },
          body: JSON.stringify(body),
          cache: "no-store",
        }
      : { cache: "no-store" },
  );
  const value = await res.json();
  if (!res.ok)
    throw Object.assign(new Error(value.error || "Request failed."), {
      status: res.status,
    });
  return value;
}
function form(action, inner, extra = "") {
  return '<form data-form="' + action + '" ' + extra + ">" + inner + "</form>";
}
function samples(o) {
  const base = "/api/room?id=" + encodeURIComponent(o.id) + "&amp;pdf=";
  return (
    '<p class="small"><a href="' +
    base +
    'original">Download original PDF</a> &nbsp;·&nbsp; <a href="' +
    base +
    'changed">Download altered sample</a></p>'
  );
}
function amounts(obj) {
  return (
    "<dl>" +
    Object.entries(obj)
      .map(([k, v]) => "<dt>" + labels[k] + "</dt><dd>" + money(v) + "</dd>")
      .join("") +
    "</dl>"
  );
}
function upload(o) {
  return (
    "<h3>Verify a PDF</h3><p>Use a fictional letter. Only its fingerprint is retained.</p>" +
    samples(o) +
    form(
      "verify",
      '<label>Offer letter (PDF, up to 500 KiB)<br><input type="file" name="pdf" accept="application/pdf" required></label><button>Verify uploaded PDF</button>',
    ) +
    btn("sample", "Verify original sample", "", "secondary")
  );
}
function receipts(o) {
  return o.files
    .map(
      (f) =>
        "<details><summary>" +
        esc(f.status) +
        " · " +
        esc(f.digest.slice(0, 12)) +
        "…</summary><p>SHA-256<br><code>" +
        esc(f.digest) +
        "</code></p>" +
        (f.reason ? "<p>" + esc(f.reason) + "</p>" : "") +
        (!f.match && state.actor === "Candidate"
          ? form(
              "report",
              reason + "<button>Report discrepancy</button>",
              'data-digest="' + esc(f.digest) + '"',
            )
          : "") +
        (!f.match &&
        state.actor === "Issuer" &&
        f.status === "Pending Verification"
          ? form(
              "reviewFile",
              reason + "<button>Reject unmatched copy</button>",
              'data-digest="' + esc(f.digest) + '"',
            )
          : "") +
        "</details>",
    )
    .join("");
}
function sharing(o) {
  const active = o.grant && o.grant.until > Date.now();
  return (
    "<section><h3>Recruiter consent</h3><p>" +
    (o.request
      ? "Lumen Recruiting requested access."
      : "Recipient · Lumen Recruiting") +
    "</p>" +
    (active
      ? '<p class="note">Sharing ' +
        o.grant.fields.map((f) => labels[f]).join(", ") +
        " until " +
        when(o.grant.until) +
        "</p>" +
        btn("revoke", "Revoke access")
      : '<p class="muted">No active grant.</p>') +
    (o.status === "Verified"
      ? form(
          "grant",
          "<fieldset><legend>Fields to disclose</legend>" +
            Object.entries(labels)
              .map(
                ([k, v]) =>
                  '<label><input type="checkbox" name="fields" value="' +
                  k +
                  '" ' +
                  (active && o.grant.fields.includes(k) ? "checked" : "") +
                  "> " +
                  v +
                  "</label>",
              )
              .join("") +
            '</fieldset><label>Access duration <select name="hours"><option value="1">1 hour</option><option value="24">24 hours</option><option value="72">3 days</option></select></label><button>Save consent</button>',
        )
      : '<p class="muted">Verify the letter to enable sharing.</p>') +
    "</section>"
  );
}
function card(o) {
  const stageActions =
    state.actor === "Candidate"
      ? { Offered: ["Accepted", "Declined"], Accepted: ["Joined"] }[o.stage] ||
        []
      : state.actor === "Issuer" && ["Offered", "Accepted"].includes(o.stage)
        ? ["Withdrawn"]
        : [];
  return (
    '<article class="card" data-id="' +
    o.id +
    '"><div class="row offerhead"><b class="kicker">' +
    o.id +
    '</b><span class="tag">' +
    esc(o.status) +
    "</span></div><h2>" +
    esc(o.role) +
    "</h2><p>" +
    esc(o.employer) +
    " · " +
    esc(o.holder) +
    " · " +
    esc(o.stage) +
    "</p>" +
    amounts({ fixed: o.fixed, variable: o.variable, ctc: o.ctc }) +
    (state.actor === "Candidate"
      ? '<div class="grid"><section>' +
        upload(o) +
        "</section>" +
        sharing(o) +
        "</div>"
      : state.actor === "Issuer"
        ? samples(o)
        : "") +
    receipts(o) +
    (stageActions.length
      ? '<details><summary>Update employment status</summary><div class="actions">' +
        stageActions
          .map((x) => btn("stage", x, 'data-stage="' + x + '"', "secondary"))
          .join("") +
        "</div></details>"
      : "") +
    "</article>"
  );
}
function cases() {
  return (
    '<section class="card"><h2>Investigation register</h2>' +
    (state.cases.length
      ? state.cases
          .map((c) => {
            const outcomes =
              state.actor !== "Reviewer"
                ? []
                : c.status === "Investigating"
                  ? ["Dismissed", "Upheld"]
                  : c.status === "Appealed"
                    ? ["Reversed", "Upheld on appeal"]
                    : [];
            return (
              '<section data-id="' +
              c.offer +
              '"><h3>' +
              esc(c.subject) +
              " · " +
              esc(c.status) +
              "</h3><p>" +
              esc(c.reason) +
              "</p><p>Evidence receipt <code>" +
              esc(c.digest) +
              "</code></p>" +
              (["Upheld", "Appealed", "Upheld on appeal"].includes(c.status)
                ? '<p class="note">Active sandbox blacklist entry</p>'
                : "") +
              c.history
                .map(
                  (h) =>
                    "<p>" + esc(h.outcome) + " · " + esc(h.reason) + "</p>",
                )
                .join("") +
              (outcomes.length
                ? form(
                    "resolve",
                    '<label>Decision <select name="outcome">' +
                      outcomes
                        .map((v) => "<option>" + v + "</option>")
                        .join("") +
                      "</select></label>" +
                      reason +
                      "<button>Record decision</button>",
                    'data-case="' + c.id + '"',
                  )
                : "") +
              (c.status === "Upheld" && state.actor === "Issuer"
                ? form(
                    "appeal",
                    reason + "<button>Appeal decision</button>",
                    'data-case="' + c.id + '"',
                  )
                : "") +
              "</section>"
            );
          })
          .join("")
      : "<p>No reports in this room. An unmatched receipt can be reported from the candidate view.</p>") +
    "</section>"
  );
}
function render() {
  home.hidden = true;
  const actor = state.actor;
  const tabs =
    '<nav class="tabs" aria-label="Demo role">' +
    roles
      .map((r) =>
        btn(
          "switch",
          r,
          'data-role="' + r + '" aria-pressed="' + (r === actor) + '"',
        ),
      )
      .join("") +
    "</nav>";
  const header =
    '<div class="page"><p class="eyebrow">Isolated demo room · Fictional identities</p><h1>' +
    actor +
    " workspace</h1><p>" +
    captions[actor] +
    "</p></div>";
  const recruiter =
    '<section class="card"><h2>Compensation access</h2><p>Request disclosure from Asha Rao.</p>' +
    btn("request", "Request access") +
    "</section>";
  const issue =
    '<details class="card"><summary>Issue an official offer</summary>' +
    form(
      "issue",
      '<p>Verified demo issuer · Juniper Labs &nbsp; / &nbsp; Candidate · Asha Rao</p><label>Job title <input name="title" required maxlength="48"></label><label>Annual fixed INR <input name="fixed" type="number" min="1" required></label><label>Variable INR <input name="variable" type="number" min="0" value="0" required></label><button>Issue letter</button>',
    ) +
    "</details>";
  const ledger =
    actor === "Recruiter"
      ? recruiter +
        (state.offers.length
          ? state.offers
              .map(
                (o) =>
                  '<section class="card"><span class="tag">Verified · authorized disclosure</span><h2>' +
                  esc(o.role) +
                  "</h2><p>" +
                  esc(o.employer) +
                  "</p>" +
                  amounts(o.amounts) +
                  "<small>Expires " +
                  when(o.until) +
                  "</small></section>",
              )
              .join("")
          : '<p class="note">No details shared with Lumen Recruiting.</p>')
      : (actor === "Issuer" ? issue : "") +
        state.offers.map(card).join("") +
        cases() +
        '<details class="card"><summary>Activity and notifications</summary><ol class="timeline">' +
        state.events
          .map(
            (e) =>
              "<li>" +
              esc(e.text) +
              "<br><small>" +
              esc(e.actor) +
              " · " +
              when(e.at) +
              "</small></li>",
          )
          .join("") +
        "</ol></details>";
  ws.innerHTML =
    header +
    tabs +
    ledger +
    (actor === "Candidate" || actor === "Reviewer"
      ? '<div id="market">' + market() + "</div>"
      : "");
}
async function run(fn) {
  if (busy) return;
  busy = true;
  document.body.setAttribute("aria-busy", "true");
  try {
    const [body, msg] = await fn();
    state = await call(body);
    render();
    notice(msg);
  } catch (e) {
    notice(e.message);
  } finally {
    busy = false;
    document.body.removeAttribute("aria-busy");
  }
}
document.querySelector("#start").onclick = () =>
  run(async () => [{ action: "start" }, "Private demo room ready."]);
async function encode(blob) {
  if (blob.size > 512000) throw new Error("Select a PDF under 500 KiB.");
  return new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(r.result.split(",")[1]);
    r.onerror = () => reject(new Error("File could not be read."));
    r.readAsDataURL(blob);
  });
}
ws.onclick = (e) => {
  const b = e.target.closest("[data-act]");
  if (!b) return;
  run(async () => {
    const id = b.closest("[data-id]")?.dataset.id;
    if (b.dataset.act === "sample") {
      const r = await fetch(
        "/api/room?pdf=original&id=" + encodeURIComponent(id),
      );
      if (!r.ok) throw new Error("Sample unavailable.");
      return [
        { action: "verify", id, file: await encode(await r.blob()) },
        "Issuer fingerprint matched.",
      ];
    }
    return [
      {
        action: b.dataset.act,
        id,
        role: b.dataset.role,
        stage: b.dataset.stage,
      },
      {
        request: "Request sent.",
        revoke: "Recruiter access revoked.",
        switch: "Opened " + b.dataset.role + " view.",
      }[b.dataset.act] || "Status updated.",
    ];
  });
};
ws.onsubmit = (e) => {
  e.preventDefault();
  const f = e.target;
  run(async () => {
    const d = new FormData(f);
    const body = {
      ...Object.fromEntries(d),
      action: f.dataset.form,
      id: f.closest("[data-id]")?.dataset.id,
      digest: f.dataset.digest,
      caseId: f.dataset.case,
    };
    if (body.action === "verify") {
      body.file = await encode(d.get("pdf"));
      delete body.pdf;
    }
    if (body.action === "grant") {
      body.fields = d.getAll("fields");
      body.hours = Number(body.hours);
    }
    if (body.action === "issue") {
      body.fixed = Number(body.fixed);
      body.variable = Number(body.variable);
    }
    return [body, "Changes saved."];
  });
};
try {
  state = await call();
  render();
} catch (e) {
  if (e.status !== 401) notice(e.message);
}

ws.addEventListener("change", (e) => {
  if (e.target.id === "marketRole") {
    document.querySelector("#market").innerHTML = market(e.target.value);
    document.querySelector("#marketRole").focus();
  }
});

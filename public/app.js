import { initAccounts, membership } from "./access.js";
import { market } from "./market.js";
const $ = (q) => document.querySelector(q);
const ws = $("#workspace"),
  home = $("#welcome");
const labels = {
  fixed: "Annual fixed pay",
  variable: "Variable pay",
  ctc: "Total CTC",
};
const esc = (v) =>
  String(v ?? "").replace(
    /[&<>"']/g,
    (c) =>
      ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[
        c
      ],
  );
const money = (v) => "₹" + Number(v).toLocaleString("en-IN");
const when = (t) => new Date(t).toLocaleString();
const button = (action, label, attrs = "", cls = "") =>
  `<button data-act="${action}" class="${cls}" ${attrs}>${label}</button>`;
const form = (action, body, attrs = "") =>
  `<form data-form="${action}" ${attrs}>${body}</form>`;
const reason =
  '<label>Reason or explanation<textarea name="reason" required minlength="8" maxlength="400"></textarea></label>';
const job =
  '<label>Job title <input name="title" required maxlength="48"></label>';
const amountsInputs =
  job +
  '<label>Annual fixed INR <input type="number" min="1" name="fixed" required></label><label>Variable INR <input type="number" min="0" name="variable" value="0" required></label>';
const pdfInput =
  '<label>Offer PDF (up to 500 KiB) <input type="file" name="pdf" accept="application/pdf" required></label>';
const roles = ["Candidate", "Issuer", "Recruiter", "Reviewer", "Coordinator"];
const captions = {
  Candidate: "Verify a letter and choose who can read your pay details.",
  Issuer: "Issue official offers and review submitted documents.",
  Recruiter: "Request compensation details and read authorized disclosures.",
  Reviewer: "Review organizations, inspect evidence and record case decisions.",
  Coordinator: "Track placement progress and compare published pay bands.",
};
let state,
  busy = false,
  timer;
function notice(msg) {
  $("#notice").textContent = msg;
  clearTimeout(timer);
  timer = setTimeout(() => ($("#notice").textContent = ""), 9000);
}
async function call(body) {
  const r = await fetch(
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
  const value = await r.json();
  if (!r.ok)
    throw Object.assign(new Error(value.error || "Request failed."), {
      status: r.status,
    });
  return value;
}
const demo = () => state.access.mode === "demo";
const recipient = () =>
  esc(
    state.access.recruiter ||
      (demo() ? "Lumen Recruiting" : "the invited recruiter"),
  );
function amounts(obj) {
  return (
    "<dl>" +
    Object.entries(obj)
      .map(([k, v]) => `<dt>${labels[k]}</dt><dd>${money(v)}</dd>`)
      .join("") +
    "</dl>"
  );
}
function samples(o) {
  if (o.submitted) return "";
  const base = "/api/room?id=" + o.id + "&amp;pdf=";
  return `<p class="small"><a href="${base}original">Download original PDF</a>${demo() ? ` · <a href="${base}changed">Download altered sample</a>` : ""}</p>`;
}
function receipts(o) {
  return o.files
    .map((f) => {
      const delta = f.comparison
        ? `<table class="diff"><caption>Changes in the altered sample</caption><thead><tr><th>Field</th><th>Issuer</th><th>Submitted</th></tr></thead><tbody>${Object.entries(
            f.comparison,
          )
            .map(
              ([k, v]) =>
                `<tr><th>${labels[k]}</th><td>${money(o[k])}</td><td>${money(v)}</td></tr>`,
            )
            .join("")}</tbody></table>`
        : "";
      const report =
        !f.match && !state.cases.some((c) => c.digest === f.digest)
          ? form(
              "report",
              '<label>Report concerns about <select name="subjectRole"><option>Issuer</option><option>Candidate</option><option>Recruiter</option></select></label>' +
                reason +
                "<button>Report discrepancy</button>",
              `data-digest="${f.digest}"`,
            )
          : "";
      const review =
        state.actor === "Issuer" && f.status === "Pending Verification"
          ? form(
              "reviewFile",
              (o.submitted && f.retained
                ? '<label>After inspecting the document and amounts <select name="outcome"><option>Rejected</option><option>Verified</option></select></label>'
                : "") +
                reason +
                "<button>Record receipt decision</button>",
              `data-digest="${f.digest}"`,
            )
          : "";
      return `<details class="receipt"><summary>${esc(f.status)} · ${f.digest.slice(0, 12)}…</summary><p>SHA-256<br><code>${f.digest}</code></p>${delta}${f.retained ? `<a href="/api/room?evidence=${f.digest}">Download private evidence PDF</a>` : ""}${f.reason ? `<p>${esc(f.reason)}</p>` : ""}${review}${report}</details>`;
    })
    .join("");
}
function share(o) {
  const active = o.grant && o.grant.until > Date.now();
  const fields = Object.entries(labels)
    .map(
      ([k, v]) =>
        `<label><input type="checkbox" name="fields" value="${k}" ${active && o.grant.fields.includes(k) ? "checked" : ""}> ${v}</label>`,
    )
    .join("");
  return `<section><h3>Recruiter consent</h3><p>${o.request ? recipient() + " requested access." : "Recipient · " + recipient()}</p>${active ? `<p class="note">${o.grant.fields.map((f) => labels[f]).join(", ")} · until ${when(o.grant.until)}</p>` + button("revoke", "Revoke access") : '<p class="muted">No active grant.</p>'}${o.status === "Verified" ? form("grant", `<fieldset><legend>Fields to disclose</legend>${fields}</fieldset><label>Duration <select name="hours"><option value="1">1 hour</option><option value="24">24 hours</option><option value="72">3 days</option></select></label><button>Save consent</button>`) : "<p>Verify the letter to enable sharing.</p>"}</section>`;
}
function card(o) {
  const stageActions =
    state.actor === "Candidate"
      ? { Offered: ["Accepted", "Declined"], Accepted: ["Joined"] }[o.stage] ||
        []
      : state.actor === "Issuer" && ["Offered", "Accepted"].includes(o.stage)
        ? ["Withdrawn"]
        : [];
  const upload = `<section><h3>Verify a PDF</h3><p>${demo() ? "Use a fictional PDF. Only the fingerprint is retained." : "The submitted PDF is kept privately for review."}</p>${samples(o)}${form("verify", pdfInput + "<button>Verify uploaded PDF</button>")}${demo() ? `<div class="actions samples">${button("sample", "Verify original sample", "", "secondary")} ${button("altered", "Check altered sample", "", "secondary")}</div>` : ""}</section>`;
  return `<article class="card" data-id="${o.id}"><div class="row offerhead"><b class="kicker">${o.id}</b><span class="tag" data-state="${esc(o.status)}">${esc(o.status)}</span></div><h2>${esc(o.role)}</h2><p>${esc(o.employer)} · ${esc(o.holder)} · ${esc(o.stage)}</p>${amounts({ fixed: o.fixed, variable: o.variable, ctc: o.ctc })}${state.actor === "Candidate" ? `<div class="grid">${upload}${share(o)}</div>` : state.actor === "Issuer" ? samples(o) + (o.status === "Verified" ? button("listOffer", o.listed ? "Remove directory listing" : "Publish company and role", "", "secondary") : "") : ""}${receipts(o)}${stageActions.length ? `<details><summary>Update employment status</summary><div class="actions">${stageActions.map((x) => button("stage", x, `data-stage="${x}"`, "secondary")).join("")}</div></details>` : ""}</article>`;
}
function caseCard(c) {
  const outcomes =
    state.actor !== "Reviewer"
      ? []
      : {
          Investigating: ["Upheld", "Dismissed"],
          Appealed: ["Reversed", "Upheld on appeal"],
        }[c.status] || [];
  const attrs = `data-case="${esc(c.id)}"`;
  return `<section data-id="${esc(c.offer)}"><h3>${esc(c.subject)} · ${esc(c.status)}</h3><p>${esc(c.reason)}</p>${c.digest ? `<p>Evidence receipt <code>${esc(c.digest)}</code></p>` : ""}${["Upheld", "Appealed", "Upheld on appeal"].includes(c.status) ? '<p class="note">Active workspace blacklist entry</p>' : ""}${c.history.map((h) => `<p>${when(h.at)} · ${esc(h.outcome)} · ${esc(h.reason)}</p>`).join("")}${outcomes.length ? form("resolve", `<label>Decision <select name="outcome">${outcomes.map((x) => `<option>${x}</option>`).join("")}</select></label>` + reason + "<button>Record decision</button>", attrs) : ""}${c.status === "Upheld" && state.actor === (c.subjectRole || "Issuer") ? form("appeal", reason + "<button>Appeal decision</button>", attrs) : ""}</section>`;
}
function workspaceBody() {
  const { actor, offers } = state;
  if (actor === "Coordinator")
    return `<section class="card"><h2>Placement overview</h2><div class="metrics">${Object.entries(
      state.summary,
    )
      .map(
        ([k, v]) =>
          `<div><b>${v}</b>${{ issued: "Offer records", verified: "Verified offers", joined: "Joined", openCases: "Open cases" }[k]}</div>`,
      )
      .join("")}</div></section>`;
  if (actor === "Recruiter")
    return `<section class="card"><h2>Compensation access</h2><p>Request disclosure from ${esc(state.access.candidate || (demo() ? "Asha Rao" : "the candidate"))}.</p>${button("request", "Request access")}</section>${offers.length ? offers.map((o) => `<section class="card"><span class="tag">Authorized disclosure</span><h2>${esc(o.role)}</h2><p>${esc(o.employer)}</p>${amounts(o.amounts)}<small>Expires ${when(o.until)}</small></section>`).join("") : `<p class="note">No details shared with ${recipient()}.</p>`}${state.appeals?.map(caseCard).join("") || ""}`;
  let tools = "";
  if (actor === "Issuer" && (demo() || state.access.orgApproved)) {
    tools =
      '<details class="card"><summary>Issue an official offer</summary>' +
      form("issue", amountsInputs + "<button>Issue letter</button>") +
      '</details><details class="card"><summary>Publish a salary range</summary>' +
      form(
        "publishBand",
        "<p>Publish an organization-wide CTC band independently of candidate records.</p>" +
          job +
          '<label>Minimum annual INR <input type="number" name="low" min="1" required></label><label>Maximum annual INR <input type="number" name="high" min="1" required></label><button>Publish range</button>',
      ) +
      "</details>";
  }
  if (actor === "Candidate" && !demo() && state.access.orgApproved)
    tools =
      '<details class="card"><summary>Submit an external offer letter</summary>' +
      form(
        "submitLetter",
        "<p>The issuer will inspect the PDF and confirm or reject these amounts.</p>" +
          amountsInputs +
          pdfInput +
          "<button>Submit letter for review</button>",
      ) +
      "</details>";
  return (
    tools +
    offers.map(card).join("") +
    `<section class="card"><h2>Investigation register</h2>${state.cases.map(caseCard).join("") || "<p>No reports filed. An unmatched receipt can be reported from the offer record.</p>"}</section><details class="card"><summary>Activity and notifications</summary><ol class="timeline">${state.events.map((e) => `<li>${esc(e.text)}<br><small>${esc(e.actor)} · ${when(e.at)}</small></li>`).join("")}</ol></details>`
  );
}
function render() {
  home.hidden = true;
  const actor = state.actor;
  const top = $("#account-button");
  top.textContent = "Leave workspace";
  top.onclick = () => run(async () => [{ action: "logout" }, "Signed out."]);
  const nav = demo()
    ? `<nav class="tabs" aria-label="Demo role">${roles.map((r) => button("switch", r, `data-role="${r}" aria-pressed="${r === actor}"`)).join("")}</nav>`
    : "";
  ws.innerHTML = `<div class="page"><p class="eyebrow">${demo() ? "Practice room · Fictional identities" : "Private workspace · " + esc(state.access.name)}</p><h1 tabindex="-1">${actor} workspace</h1><p>${captions[actor]}</p></div>${nav}${membership(state, form, reason)}${workspaceBody()}${actor !== "Recruiter" ? `<div id="market">${market(state.bands, demo(), undefined, state.directory)}</div>` : ""}`;
}
async function run(fn) {
  if (busy) return;
  busy = true;
  document.body.setAttribute("aria-busy", "true");
  try {
    const [body, msg] = await fn();
    const result = await call(body);
    if (result.signedOut) {
      location.assign("/");
      return;
    }
    state = result;
    render();
    if (body.action === "switch" || body.action === "start")
      ws.querySelector("h1").focus();
    if (body.action === "verify") {
      const row = ws.querySelector(`[data-id="${body.id}"]`);
      row?.querySelector(".tag")?.classList.add("fresh-receipt");
      const receipt =
        row?.querySelector(".receipt:last-of-type") ||
        row?.querySelectorAll(".receipt")[
          row.querySelectorAll(".receipt").length - 1
        ];
      if (receipt) {
        receipt.open = true;
        receipt.querySelector("summary").focus({ preventScroll: true });
      }
    }
    notice(msg);
  } catch (e) {
    notice(e.message);
  } finally {
    busy = false;
    document.body.removeAttribute("aria-busy");
  }
}
async function encode(file) {
  if (file.size > 512000) throw Error("Select a PDF under 500 KiB.");
  return new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(r.result.split(",")[1]);
    r.onerror = () => reject(Error("Could not read file."));
    r.readAsDataURL(file);
  });
}
$("#start").onclick = () =>
  run(async () => [{ action: "start" }, "Private demo room ready."]);
ws.onclick = (e) => {
  const b = e.target.closest("[data-act]");
  if (!b) return;
  run(async () => {
    const id = b.closest("[data-id]")?.dataset.id;
    if (["sample", "altered"].includes(b.dataset.act)) {
      const changed = b.dataset.act === "altered";
      const r = await fetch(
        `/api/room?pdf=${changed ? "changed" : "original"}&id=${id}`,
      );
      if (!r.ok) throw Error("Sample unavailable.");
      return [
        { action: "verify", id, file: await encode(await r.blob()) },
        changed
          ? "Mismatch found. Inspect the changed amounts in the receipt."
          : "Issuer fingerprint matched.",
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
        switch: "Opened " + b.dataset.role + " view.",
        request: "Request sent.",
        revoke: "Recruiter access revoked.",
      }[b.dataset.act] || "Status updated.",
    ];
  });
};
ws.onsubmit = (e) => {
  e.preventDefault();
  const f = e.target;
  run(async () => {
    const d = new FormData(f),
      body = {
        ...Object.fromEntries(d),
        action: f.dataset.form,
        id: f.closest("[data-id]")?.dataset.id,
        digest: f.dataset.digest,
        caseId: f.dataset.case,
      };
    if (d.has("pdf")) {
      body.file = await encode(d.get("pdf"));
      delete body.pdf;
    }
    if (body.action === "grant") body.fields = d.getAll("fields");
    for (const k of ["low", "high", "hours", "fixed", "variable"])
      if (d.has(k)) body[k] = Number(d.get(k));
    return [body, "Changes saved."];
  });
};
ws.onchange = (e) => {
  if (e.target.id === "marketRole") {
    $("#market").innerHTML = market(
      state.bands,
      demo(),
      e.target.value,
      state.directory,
    );
    $("#marketRole").focus();
  }
};
initAccounts(call, (s) => {
  state = s;
  render();
});
document.querySelectorAll("[data-spec]").forEach(
  (b) =>
    (b.onclick = () => {
      const changed = b.dataset.spec === "changed";
      if (!window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
        const paper = $(".specimen .paper");
        let line = paper.querySelector(".scan-line");
        if (!line) {
          line = document.createElement("span");
          line.className = "scan-line";
          line.setAttribute("aria-hidden", "true");
          paper.append(line);
        }
        line.getAnimations().forEach((animation) => animation.cancel());
        line.animate(
          [
            { top: "4%", opacity: 0 },
            { top: "12%", opacity: 0.9, offset: 0.15 },
            { top: "88%", opacity: 0.9, offset: 0.85 },
            { top: "97%", opacity: 0 },
          ],
          { duration: 760, easing: "ease-in-out" },
        );
        $("#spec-pay").animate(
          [
            { transform: "translateY(4px)", opacity: 0.55 },
            { transform: "translateY(0)", opacity: 1 },
          ],
          { duration: 320 },
        );
      }
      $(".desk").classList.toggle("changed", changed);
      $("#spec-pay").textContent = changed ? "₹15,00,000" : "₹12,00,000";
      $("#spec-status").textContent = changed
        ? "! Fixed pay differs by ₹3,00,000"
        : "✓ Matches issuer copy";
      document
        .querySelectorAll("[data-spec]")
        .forEach((x) => x.setAttribute("aria-pressed", String(x === b)));
    }),
);
try {
  state = await call();
  render();
} catch (e) {
  if (e.status !== 401) notice(e.message);
}

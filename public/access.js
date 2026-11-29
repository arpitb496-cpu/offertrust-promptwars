const esc = (v) =>
  String(v ?? "").replace(
    /[&<>"']/g,
    (c) =>
      ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[
        c
      ],
  );
const seats = ["Reviewer", "Candidate", "Issuer", "Recruiter", "Coordinator"];
const dlg = document.querySelector("#auth");
let sdk;
function loadGoogle() {
  if (!sdk)
    sdk = new Promise((resolve, reject) => {
      const script = document.createElement("script");
      script.src = "https://accounts.google.com/gsi/client";
      script.async = true;
      script.onload = () => resolve(window.google.accounts.id);
      script.onerror = () => {
        sdk = undefined;
        script.remove();
        reject(new Error("Google sign-in could not load in this browser."));
      };
      document.head.append(script);
    });
  return sdk;
}
async function googleButton(form, action, link) {
  const response = await fetch("/api/room?google=1", { cache: "no-store" });
  if (!response.ok) return;
  const options = await response.json();
  if (!options.enabled) return;
  const identity = await loadGoogle();
  if (!form.isConnected || !dlg.open) return;
  const container = document.createElement("div");
  container.className = "google-signin";
  const hint = document.createElement("p");
  const field = form.elements.namedItem(
    action === "login" ? "workspace" : "name",
  );
  hint.textContent =
    "Enter your " +
    (action === "login"
      ? "workspace ID"
      : field.labels[0].textContent.toLowerCase()) +
    " above to continue with Google.";
  form.after(hint, container);
  function prepare() {
    container.hidden = !field.validity.valid;
    hint.hidden = !container.hidden;
    if (container.hidden) {
      sessionStorage.removeItem("offertrust.google");
      return;
    }
    const fields = { ...link, action };
    for (const name of ["name", "workspace", "role"]) {
      const input = form.elements.namedItem(name);
      if (input) fields[name] = input.value.trim();
    }
    sessionStorage.setItem("offertrust.google", JSON.stringify(fields));
  }
  prepare();
  form.addEventListener("input", prepare);
  form.addEventListener("change", prepare);
  dlg.addEventListener(
    "close",
    () => sessionStorage.removeItem("offertrust.google"),
    { once: true },
  );
  identity.initialize({
    client_id: options.clientId,
    nonce: options.nonce,
    auto_select: false,
    ux_mode: "redirect",
    login_uri: location.origin + "/api/google-return",
  });
  identity.renderButton(container, {
    type: "standard",
    theme: "outline",
    size: "large",
    text: "continue_with",
    shape: "rectangular",
  });
}
export function initAccounts(call, enter) {
  function panel(action, link = {}) {
    const newMember = action !== "login";
    const heading = {
      create: "Create a private workspace",
      join: "Accept your invitation",
      login: "Sign in to your workspace",
    }[action];
    const text = {
      create:
        "Register as the reviewer. You can invite one candidate, issuing company, recruiter and placement coordinator. Workspaces expire after 30 days.",
      join: "Register for the " + link.role + " seat in this workspace.",
      login: "Use the workspace ID provided by your reviewer.",
    }[action];
    const content = document.querySelector("#auth-content");
    content.innerHTML =
      "<h2>" +
      heading +
      "</h2><p>" +
      esc(text) +
      '</p><form id="credentials">' +
      (action === "login"
        ? '<label>Workspace ID<input name="workspace" required minlength="64" maxlength="64" pattern="[a-f0-9]{64}" autocomplete="off" value="' +
          esc(link.workspace || "") +
          '"></label><label>Role <select name="role">' +
          seats.map((r) => "<option>" + r + "</option>").join("") +
          "</select></label>"
        : "") +
      (newMember
        ? "<label>" +
          (link.role === "Issuer" || link.role === "Recruiter"
            ? "Organization name"
            : "Display name") +
          '<input name="name" autocomplete="name" required minlength="2" maxlength="60"></label>'
        : "") +
      '<label>Password<input type="password" name="password" required minlength="12" maxlength="128" autocomplete="' +
      (newMember ? "new-password" : "current-password") +
      '"></label><small>For password sign-in, use at least 12 characters. Google sign-in only needs the fields above the password.</small><p role="alert"></p><button>' +
      {
        create: "Create workspace",
        join: "Register and enter",
        login: "Sign in",
      }[action] +
      "</button></form>";
    if (!dlg.open) dlg.showModal();
    content.querySelector("input").focus();
    const f = content.querySelector("form");
    async function complete(fields) {
      const submit = f.querySelector("button");
      if (submit.disabled) return;
      submit.disabled = true;
      try {
        const result = await call({ ...link, ...fields, action });
        dlg.close();
        content.replaceChildren();
        history.replaceState(null, "", location.pathname);
        enter(result);
      } catch (err) {
        f.querySelector("[role=alert]").textContent = err.message;
        submit.disabled = false;
      }
    }
    f.onsubmit = (e) => {
      e.preventDefault();
      complete(Object.fromEntries(new FormData(f)));
    };
    googleButton(f, action, link).catch(() => {
      if (f.isConnected)
        f.querySelector("[role=alert]").textContent =
          "Google sign-in is unavailable in this browser. Password sign-in is available.";
    });
  }
  document.querySelector("#create").onclick = () => panel("create");
  document.querySelector("#account-button").onclick = () => panel("login");
  const params = new URLSearchParams(location.hash.slice(1));
  if (params.has("invite")) {
    const link = {
      workspace: params.get("workspace"),
      role: params.get("role"),
      token: params.get("invite"),
    };
    if (
      seats.includes(link.role) &&
      [link.token, link.workspace].every((v) => /^[a-f0-9]{64}$/.test(v))
    )
      panel("join", link);
  }
}
export function membership(s, form, reason) {
  const a = s.access;
  if (a.mode !== "account") return "";
  const options = (r) =>
    r.map((v) => "<option>" + esc(v) + "</option>").join("");
  let contents =
    '<details class="card"><summary>Account · ' +
    esc(a.name) +
    "</summary><p>Workspace ID (save for sign-in)</p><code>" +
    esc(s.workspace) +
    "</code>";
  if (s.actor === "Candidate")
    contents += form(
      "profile",
      '<label>Profile summary<textarea name="bio" maxlength="160">' +
        esc(a.bio) +
        "</textarea></label><button>Save profile</button>",
    );
  if (s.actor === "Reviewer") {
    const available = seats.filter((r) => !a.enrolled.includes(r));
    contents +=
      "<p>Registered seats · " + a.enrolled.map(esc).join(", ") + "</p>";
    if (available.length)
      contents += form(
        "invite",
        '<label>Invite role <select name="role">' +
          options(available) +
          "</select></label><button>Create one-time invitation</button>",
      );
  }
  contents += "</details>";
  if (s.invitation) {
    const url = new URL(location.pathname, location.origin);
    url.hash = new URLSearchParams({
      invite: s.invitation.token,
      workspace: s.workspace,
      role: s.invitation.role,
    });
    contents +=
      '<section class="card"><h2>Invitation for ' +
      esc(s.invitation.role) +
      '</h2><label>Private registration link<input aria-label="Private registration link" readonly value="' +
      esc(url.href) +
      '"></label><p>Send directly to the invitee. This link works once and expires in 24 hours.</p></section>';
  }
  if (["Issuer", "Reviewer"].includes(s.actor)) {
    const r = a.orgReview || {};
    contents +=
      '<section class="card"><h2>Organization review</h2><p>' +
      esc(a.issuer || "Awaiting issuer registration") +
      " · " +
      esc(r.status || "Evidence required") +
      "</p>" +
      (r.reference
        ? "<p>Evidence reference: " + esc(r.reference) + "</p>"
        : "") +
      (r.reason ? "<p>Decision: " + esc(r.reason) + "</p>" : "") +
      (s.actor === "Issuer" && !a.orgApproved
        ? form(
            "orgSubmit",
            '<label>Independent company or domain evidence reference<textarea required minlength="8" maxlength="400" name="reference"></textarea></label><button>Submit for review</button>',
          )
        : "") +
      (s.actor === "Reviewer" && r.status === "Awaiting review"
        ? form(
            "orgDecide",
            '<p>Check the organization and representative independently before approving issuance.</p><label>Decision <select name="outcome"><option>Approved</option><option>Rejected</option></select></label>' +
              reason +
              "<button>Record organization decision</button>",
          )
        : "") +
      "</section>";
  }
  return contents;
}

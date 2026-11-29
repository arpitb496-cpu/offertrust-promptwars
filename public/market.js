const examples = [
  {
    company: "Juniper Labs",
    role: "Product Engineer",
    low: 1200000,
    high: 1600000,
  },
  {
    company: "Lumen Systems",
    role: "Product Engineer",
    low: 1100000,
    high: 1500000,
  },
  { company: "Juniper Labs", role: "Data Analyst", low: 800000, high: 1100000 },
  { company: "Morrow Works", role: "Data Analyst", low: 900000, high: 1200000 },
];
const esc = (v) =>
  v.replace(
    /[&<>"']/g,
    (c) =>
      ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[
        c
      ],
  );
export function market(bands = [], demo = false, selected, directory = []) {
  const index = new Map();
  for (const row of [...(demo ? examples : []), ...bands])
    index.set(JSON.stringify([row.company, row.role]), row);
  const rows = [...index.values()],
    roles = [...new Set(rows.map((x) => x.role))];
  const role = roles.includes(selected) ? selected : roles[0];
  return (
    '<section class="card"><h2>Compare published offers</h2><p>' +
    (demo
      ? "Fictional issuer-published annual CTC bands."
      : "Annual CTC bands explicitly published by the approved issuer.") +
    "</p>" +
    (rows.length
      ? '<label>Compare role <select id="marketRole">' +
        roles
          .map(
            (r) =>
              "<option " +
              (r === role ? "selected" : "") +
              ">" +
              esc(r) +
              "</option>",
          )
          .join("") +
        "</select></label><dl>" +
        rows
          .filter((x) => x.role === role)
          .map(
            (x) =>
              "<dt>" +
              esc(x.company) +
              "</dt><dd>₹" +
              (x.low / 100000).toLocaleString("en-IN") +
              "–" +
              (x.high / 100000).toLocaleString("en-IN") +
              " lakh</dd>",
          )
          .join("") +
        "</dl>"
      : "<p>No ranges published in this workspace yet.</p>") +
    "<h3>Verified offers by company and role</h3>" +
    (directory.length
      ? "<ul>" +
        directory
          .map((o) => "<li>" + esc(o.company) + " · " + esc(o.role) + "</li>")
          .join("") +
        "</ul>"
      : "<p>When an issuer lists a verified offer, its company and role appear here.</p>") +
    "</section>"
  );
}

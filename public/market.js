// Issuer-published fictional bands, separate from private candidate records.
const directory = [
  { company: "Juniper Labs", role: "Product Engineer", low: 12, high: 16 },
  { company: "Lumen Systems", role: "Product Engineer", low: 11, high: 15 },
  { company: "Juniper Labs", role: "Data Analyst", low: 8, high: 11 },
  { company: "Morrow Works", role: "Data Analyst", low: 9, high: 12 },
];
export function market(role = "Product Engineer") {
  const rows = directory.filter((o) => o.role === role);
  return (
    '<section class="card"><h2>Compare published offers</h2><p>Fictional issuer-published annual CTC bands. Private compensation is excluded.</p><label>Compare role <select id="marketRole">' +
    ["Product Engineer", "Data Analyst"]
      .map(
        (x) =>
          "<option " + (x === role ? "selected" : "") + ">" + x + "</option>",
      )
      .join("") +
    "</select></label><dl>" +
    rows
      .map(
        (o) =>
          "<dt>" +
          o.company +
          "</dt><dd>₹" +
          o.low +
          "–" +
          o.high +
          " lakh</dd>",
      )
      .join("") +
    "</dl></section>"
  );
}

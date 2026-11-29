try {
  const fields = JSON.parse(sessionStorage.getItem("offertrust.google"));
  sessionStorage.removeItem("offertrust.google");
  if (!["create", "login", "join"].includes(fields?.action))
    throw new Error(
      "Start sign-in again in the tab where you opened OfferTrust. For an invitation, reopen the original link.",
    );
  const response = await fetch("/api/room", {
    method: "POST",
    headers: { "Content-Type": "application/json", "X-OfferTrust-Action": "1" },
    body: JSON.stringify({ ...fields, googleReturn: true }),
  });
  if (!response.ok) {
    const result = await response.json();
    throw new Error(
      result.error || "Please return to OfferTrust and try again.",
    );
  }
  location.replace("/");
} catch (error) {
  document.querySelector("#status").textContent = error.message;
}

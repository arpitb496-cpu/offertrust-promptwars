# OfferTrust

A recruitment verification demo for PromptWars 2026. Compare a candidate’s PDF with the issuing company’s record, then let the candidate choose exactly which compensation fields another recruiter may see.

[Open the guided demo](https://offertrust-promptwars.vercel.app)

![OfferTrust demo landing page](interface.png)

## Try it in 90 seconds

1. Open a guided demo. As candidate Asha Rao, choose **Verify original sample**. This downloads the issuer PDF and submits its bytes through the same endpoint as a manual upload. Try again to see duplicate detection.
2. Select **Annual fixed pay**, choose an expiry, and save consent. Open **Recruiter**. Lumen sees only the selected amount.
3. Switch to **Candidate**, revoke access and reopen **Recruiter**. The server now returns an empty offers list.
4. For a second case, download the altered sample, upload it and expand its pending receipt. Report the discrepancy with a reason. As **Reviewer**, inspect the receipt and record a decision. As **Issuer**, appeal an upheld case. The reviewer can reverse the flag. See the history in the investigation register.

The issuer can also create a new letter and withdraw an outstanding offer. Candidates can accept, decline or record joining. Published salary bands in the comparison panel are illustrative and separate from private records.

## Run and test

Requires Node 20 or newer and npm.

```sh
npm ci
npm test
npm start
```

Open http://localhost:8080. To exercise the live HTTP path while the server runs, use `node scripts/smoke.mjs http://localhost:8080`. The same command accepts a deployed origin. The smoke test creates two fictional practice rooms.

## Architecture and security

- Browser UI uses accessible HTML forms, keyboard-operable controls and a live status region. User-entered values are escaped before rendering.
- One Node API enforces persona permissions, offer status, recipient, expiry, case holds and consent. The recruiter response is built from an explicit field allowlist.
- Private Vercel Blob stores one document per room. Reads bypass the CDN and writes use the previous ETag to prevent lost updates. Local development uses atomic file replacement. Local storage supports a single process.
- A random 256-bit room cookie is HttpOnly, SameSite=Strict and Secure on Vercel. Rooms become inaccessible after 24 hours. State-changing browser requests require JSON and a custom header. Responses containing room data are never cached.
- Upload size and PDF structure are checked before hashing. Original uploads are discarded after hashing. A receipt records the SHA-256 fingerprint, time and review state. An unmatched letter needs review, and a duplicate alone cannot trigger blacklisting.
- Compensation values are annual INR. For these fictional offers CTC is the sum of fixed pay and variable pay.

## Deployment

The Vercel project serves static files from public/ and a Node function from api/room.js. Connect a **private** Blob store to the production environment before deploying. Credentials belong in deployment environment variables. The Dockerfile supports running the same Node HTTP service on another container host. A multi-instance container deployment needs a shared private store.

## Antigravity contribution

Google Antigravity CLI produced acceptance criteria for field-level consent, expiration, duplicate handling, post-revocation reads and evidence-backed appeals. These informed the domain tests and HTTP smoke test. Codex implemented and deployed the application.

## Scope of the demo

All four personas are intentionally switchable inside a visitor’s isolated room. The named organization and identities are fictional and pre-approved. The demo does not onboard or authenticate real people or companies. Do not upload real offer letters. A fingerprint match proves byte equality with this sandbox’s issuer record. The app does not independently authenticate arbitrary external PDFs or determine fraud automatically. Reviewers of unknown uploads have the hash and reporter's statement, not retained original documents. Audit history is application-managed. Room expiry disables access; automatic deletion from storage is not implemented.

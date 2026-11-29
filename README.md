# OfferTrust

A recruitment verification desk for PromptWars 2026. The issuing organization checks the letter, the candidate controls disclosure, and a reviewer can trace a fraud decision back to its evidence.

[Open OfferTrust on Vercel](https://offertrust-promptwars.vercel.app)

![OfferTrust’s interactive letter comparison](interface.png)

## A 90-second walkthrough

1. On the landing page, toggle **Altered**. The fictional fixed pay jumps from ₹12 lakh to ₹15 lakh. Open the guided demo.
2. Choose **Verify original sample**. The browser submits an actual generated PDF for server-side fingerprint verification. A second upload of the same bytes produces a duplicate warning.
3. Share **Annual fixed pay**, open **Recruiter**, and inspect the authorized amount. Revoke from **Candidate**, then return to **Recruiter** to see the disclosure disappear.
4. Choose **Check altered sample**. The pending receipt shows the changed values for this known fixture. Report the discrepancy, add a reason, and switch to **Reviewer** to decide the case. The subject can appeal; the reviewer can reverse the flag.

## Registered workspaces

Choose **Create workspace** to register as the reviewer of a private placement group. Expand **Account** to save the workspace ID and generate individual invitations. Invitees open their links in separate browser profiles, register a password, and thereafter sign in with workspace ID, role and password. The prototype supports one person per role per workspace.

| Role | What to try |
| --- | --- |
| Reviewer / admin | Invite members, check an issuer's evidence reference independently, approve or reject issuance authority, inspect case evidence and resolve appeals. |
| Issuer / company HR | Submit organization evidence, issue a PDF with fixed pay and variable pay, inspect private candidate-submitted PDFs, confirm or reject receipts, publish roles and salary ranges, or withdraw an offer. |
| Candidate | Register a profile, upload an existing external PDF for review, track verification and employment status, select disclosure fields and expiry, revoke, and view activity notifications. |
| Requesting recruiter | Request access from the candidate and view only the granted fields of currently eligible offers. |
| Placement coordinator | See counts of offer records, verified offers, joined candidates and open cases. Compare organization-published pay ranges and browse explicitly listed roles. |

An official issuer-generated PDF can be matched byte-for-byte. An external PDF with candidate-declared amounts requires issuer inspection and a reasoned decision. A mismatch starts a review. Only an upheld decision creates a workspace blacklist entry. Reports can name the candidate, issuer or requesting recruiter.

## Data boundaries

- The switchable guided demo uses fictional identities and discards uploaded bytes after computing SHA-256. Its side-by-side salary comparison recognizes the known modified sample by its fingerprint. Other uploads do not receive an invented field-level diagnosis.
- Registered workspaces use salted scrypt passwords, role-bound expiring sessions, one-time invitations and server-side authorization. Sessions are stored as token hashes. Sign-out invalidates the session. Private PDFs are available as attachments to the candidate, issuer and workspace reviewer. Coordinators and requesting recruiters cannot download them.
- Applicant salary and evidence stay out of the published directory. Only an issuer can explicitly list a verified company/role pair or publish a separate pay band. Access to an individual's compensation requires consent at read time.
- Room state uses a private Vercel Blob store with conditional writes and uncached reads. Local mode uses atomic file replacement in a single Node process. JSON mutations require a custom header, origin checks for browsers and SameSite cookies. Audit history is application-managed.
- Demo sessions expire after 24 hours; registered groups expire after 30 days. Expiry disables access. Automatic storage deletion, independent accreditation, email delivery, malware scanning, and account recovery are outside this prototype. Use fictional documents for evaluation.

## Run and test

Requires Node 20 or newer.

```sh
npm ci
npm test
npm start
```

Open http://localhost:8080. With the server running, execute both HTTP suites.

```sh
node scripts/smoke.mjs http://localhost:8080
node scripts/accounts-smoke.mjs http://localhost:8080
```

The first suite checks the guided flow. The second creates five isolated sessions and tests registration, organization approval, private evidence access, selective disclosure, logout, manual verification, the directory and coordinator visibility. Both scripts accept a deployed origin.

## Hosting and tool use

The Vercel app uses a private Blob store. The Cloud Run container uses a separate private Google Cloud Storage bucket and its runtime service account. Accounts and practice rooms belong to the deployment on which they were created.

### Google sign-in

Registered workspace creation, invitation redemption and returning sign-in support Google Identity Services. For a new workspace enter your display name. For a returning seat enter your workspace ID and select your role. The Google button opens account selection in the same tab. Use the same method on subsequent visits. Existing password seats keep password sign-in. To enable Google on another deployment, register its exact HTTPS origin and the full authorized redirect URI `https://<your-host>/api/google-return` in a Google OAuth web client, then set the server environment variable `GOOGLE_CLIENT_ID`. The backend verifies Google’s signature, audience, issuer, expiry and a short-lived browser nonce before issuing an application session.

### Deploy from Google Cloud Shell

Select your billing-enabled hackathon project, activate Cloud Shell, and run these commands from its terminal.

```bash
git clone https://github.com/arpitb496-cpu/offertrust-promptwars.git
cd offertrust-promptwars
bash scripts/deploy-cloud-run.sh
```

The script prints the selected project, asks you to type its ID, enables the required APIs, creates identities for the build and runtime, configures private object storage and deploys a public web service. It caps the service at two instances and permits scale to zero. Google billing or credits apply. Running it requires permission to create resources and grant the documented project and bucket roles. It runs the public demo smoke test against the new URL. Submit the URL on the final verified line. If the repository is already cloned in Cloud Shell, run `git pull --ff-only` inside it before the script.

Google Antigravity CLI supplied acceptance criteria for verification, field-level disclosure, duplicate detection, expiry, revocation and fraud appeals. Codex implemented the application and exercised the live workflows. The Hack2Skill submission form specifically requests a Cloud Run URL.

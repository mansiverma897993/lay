# Lay

Lay is an outreach workspace for students and early-career engineers exploring Indian startups. Import a CV or enter a profile, see why each founder ranks, review a personalized email, and track a test delivery and follow-up.

## Run locally

Requires Node.js 22.18 or later in the 22.x release line and npm. The app runs on Windows, macOS, or Linux.

```sh
npm ci
npm run build
npm start
```

Open [Lay](http://127.0.0.1:4317). Choose **Create workspace** to set the local owner account. SQLite seeds the sourced directory and stores your profile, bookmarks, drafts, and outreach history. Sign out in the sidebar and use the same account to return to your saved work. `npm run dev` runs the development server with Vite.

## Deploy on Vercel

1. Create a Turso database and a database auth token with write access. Copy the database URL and auth token into Vercel’s environment settings. [Turso database quickstart](https://docs.turso.tech/quickstart)
2. Import the GitHub repo in Vercel with the repo root, **Vite** framework preset, and **Node.js 22.x**. `vercel.json` sets the build command and routes `/api/*` on the same domain to the Express function.
3. Configure the variables below for Production, then deploy. If you enable Preview deployments, use a separate database and token for Preview.
4. Open the production URL. Check that `/api/health` returns `{"ok":true}`. On the homepage, choose **Create workspace**, enter your private setup code, and create the owner account. Follow the walkthrough below to check that the draft and test receipt survive a sign-out and sign-in.

| Variable | Value |
| --- | --- |
| `TURSO_DATABASE_URL` | Turso database URL |
| `TURSO_AUTH_TOKEN` | Turso database auth token with write access |
| `WORKSPACE_SETUP_TOKEN` | A private setup code of at least 16 characters |
| `MAILBOX_KEY_BASE64` | Optional 32-byte encryption key for connecting Gmail |

Generate the optional key privately with `node -e "console.log(require('node:crypto').randomBytes(32).toString('base64'))"`. Keep the same key across deployments so Lay can open the saved Gmail credential. Test capture works without the key. The hosted workspace supports one owner and starts with a fresh database. It seeds the public founder directory automatically.

## Two-minute walkthrough

1. Open **My profile**. Upload a text-based PDF or TXT CV or enter your background manually. Review the extracted projects and links, enter a target role, and save. Add LinkedIn, GitHub, X, and a portfolio URL to include them in your signature.
2. Open **Discover founders** and select a founder. Their profile shows the facts contributing to the ranking and links to their first-party sources.
3. Create an email draft. It picks résumé projects for the role and company and adds the saved links. Edit the subject or body, or use **Regenerate** to change the role and refresh an earlier draft. Choose **Test send** and confirm.
4. In the outreach record, choose an outcome, add a note, and save it. Reload the page to see the persisted receipt, outcome, and activity history.

## Test delivery

Test capture works without mail credentials. For Gmail self-send, open **Mail settings** and connect a Gmail account using a Google app password. The app verifies the SMTP connection and stores the app password encrypted using the local key file or the hosted `MAILBOX_KEY_BASE64` key. Gmail tests go to the connected address, and **Disconnect Gmail** removes the saved credential. Keep the encryption key and database private. [Google app-password requirements](https://support.google.com/accounts/answer/185833)

For another SMTP provider, copy `.env.example` to `.env`, provide your SMTP settings, and set `TEST_RECIPIENT` to your address. Restart the app. Delivery uses the configured test destination and prefixes the subject with `[Lay test]`. Never commit `.env` or live credentials.

A completed receipt means the SMTP server accepted the test. For ambiguous SMTP failures, the app retains the pending marker to avoid an automatic duplicate. Inspect the configured inbox before making any operational recovery. Follow-up outcomes are recorded manually.

## Data and matching

[`data/startups.json`](data/startups.json) contains 12 India-founded or India-operating startup and scaleup companies and 15 founder profiles. The directory includes first-party company and founder references. Product and skill tags are curated relevance labels. `npm run audit:directory` checks public MX records for the company domains. MX shows domain-level mail routing, while mailbox status and suitability require separate checks.

Matching uses normalized exact overlap and a small alias map. The score adds up to 100 points across skills (44), product interests (18), shared education (14), overlapping past employers (12), and city (12). Each match exposes its contributing facts, and drafts use one grounded angle, the company’s documented product, and the candidate’s own goal. Without overlap, the draft uses a company fact.

## Implementation and checks

- **Frontend** uses React, Vite, Lucide, and locally bundled fonts.
- **Backend** uses Express, PDF.js for text extraction, and Nodemailer for optional test SMTP.
- **Storage** uses Node’s `node:sqlite` locally and Turso/libSQL on Vercel. The sourced company and founder directory is loaded from the repository. The database stores profiles, drafts, test deliveries, and outcome events.
- **Account access** uses a single owner account, a salted scrypt password hash, and revocable HTTP-only sessions stored in SQLite. Install on loopback by default. A non-loopback installation requires an HTTPS reverse proxy and the setup token and secure-cookie settings in `.env.example`.
- **Tests** run with `npm test`. They cover sign-in and sign-out, a real directory record, TXT and PDF extraction, rank changes, edit conflicts, capture, duplicate protection, a loopback SMTP transaction, persistence, and the Vercel entry point with embedded libSQL.

The app uses no hosted model or API key by default. Public multi-user deployment would require workspace isolation, per-user delivery controls, and retention rules.

The separate [methodology document](docs/Lay%20Methodology.docx) follows the Proofr brief and can be opened in Google Docs. It covers the real-domain email audit, sample contact classification, and the estimated cost per 1,000 founder lookups.

## Submission note

Lay includes 12 Indian startup and scaleup companies and 15 founders, sourced from first-party team pages, founder bios, and company announcements. The real-domain audit found MX records for all 12 companies. The email approach starts with explicitly published professional contacts, records evidence and purpose, and uses mailbox verification only when appropriate. Hunter Starter’s 2,000-credit monthly plan provides a $49 scenario for 1,000 successful lookups and a separate verification pass, before tax and analyst time. The assignment demo uses local test capture.

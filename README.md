# Lay

Lay helps students and early-career engineers find relevant founders at Indian startups and write a personalized first email. Import your CV, see the evidence behind each match, and review your draft before sending a test to your own inbox. The directory includes 15 founders across 12 companies, with links to first-party sources.

## Run locally

### 1. Check your tools

Use Git and Node.js **22.18 or newer within the 22.x release line**. npm comes with Node.js. The commands below work in PowerShell, macOS Terminal, and Linux shells. The default setup uses a local SQLite database and captures test emails in Lay, so you can start without creating a database or connecting a mailbox.

```sh
git --version
node --version
npm --version
```

### 2. Clone, install, and start

```sh
git clone https://github.com/mansiverma897993/lay.git
cd lay
npm ci
npm run build
npm start
```

Keep the terminal open and visit [http://127.0.0.1:4317](http://127.0.0.1:4317). Lay creates `var/founderrelay.sqlite` on first run and loads the founder directory. To stop the server, press `Ctrl+C`. To reopen the workspace later, run `npm start` from the `lay` folder. The owner account, profile, saved founders, and outreach history are stored in that database.

### 3. Try the full workflow

1. Choose **Create workspace** and set up the local owner account. Use the same email and password to sign in on later visits.
2. Open **My profile**. Upload a text-based PDF or a TXT CV up to 4 MB. PDFs can have up to 12 pages. You can also enter your profile by hand. Review the extracted projects, enter your target role, and save. Add LinkedIn, GitHub, X, or portfolio URLs to include them in your signature.
3. Open **Discover founders**, select a founder, and review the match evidence and source links. Choose **Create email draft** and edit the subject or body. Use **Regenerate** to refresh the draft for a different role.
4. Choose **Test send** and confirm. In the default **Local capture** mode, the test receipt appears in the outreach record. You can also save a follow-up outcome and note there.

## Develop and test

Stop any running copy of Lay before starting it in development mode. After `npm ci`, use `npm run dev` to run the frontend and API on the same local URL with frontend hot reload and backend file watching.

| Command | What it does |
| --- | --- |
| `npm run dev` | Start the development server at port 4317 |
| `npm run build` | Build the frontend into `dist/` |
| `npm start` | Serve the built frontend and API together |
| `npm test` | Check account access, CV parsing, matching, drafts, test delivery, and the Vercel API entry point |
| `npm run audit:directory` | Check public MX records for the company domains |

### Troubleshooting

| If you see this | Try this |
| --- | --- |
| Node version or engine error | Run `node --version` and use Node.js 22.18 or later within 22.x. Reopen your terminal after changing versions. |
| Server asks you to build first | Run `npm run build`, then `npm start`. |
| Port 4317 is already in use | Stop the other server, or create a `.env` file in the project root with `PORT=4318` and restart. Open `http://127.0.0.1:4318`. |
| **Create workspace** is missing | A local owner already exists. Choose **Sign in** and use the account you created for this database. |
| A scanned résumé has little selectable text | Upload a text-based PDF or TXT, or enter your profile manually. |

## Connect a mailbox locally (optional)

Open **Mail settings** and connect Gmail using a Google app password. Lay verifies the connection before storing the credential encrypted in SQLite with a local key file. Approved tests go to the connected Gmail address. Choose **Disconnect Gmail** to remove the saved credential. [Google app-password setup](https://support.google.com/accounts/answer/185833)

For another SMTP provider, copy [`.env.example`](.env.example) to `.env`, fill in the `SMTP_*` values, and set `TEST_RECIPIENT` to a mailbox you control. Restart Lay after saving the file. SMTP tests use that fixed destination and prefix the subject with `[Lay test]`. Keep `.env`, the database, and the mailbox key private.

A completed SMTP receipt means the mail server accepted the test. If SMTP fails with an uncertain result, Lay keeps the draft pending to avoid a duplicate. Check the test inbox before retrying. Follow-up outcomes are recorded manually.

## Deploy on Vercel

### Reviewer access (default)

Import the GitHub repo in Vercel with the repo root, **Vite** framework preset, and **Node.js 22.x**. Deploy and choose **Try workspace** on the homepage. The reviewer workspace works without database credentials or an account. Profiles, saved founders, drafts, and test receipts are saved in the current browser. The Vercel API extracts PDF or TXT content in memory. Reviewers can complete the draft and test-capture workflow, and their workspace is available when they return in the same browser. Clearing the site's browser data clears the workspace.

`/api/health` returns `{"ok":true,"storage":"browser"}` in reviewer mode. Set `LAY_WORKSPACE_MODE=browser` to keep the deployment in reviewer mode even when Turso variables are present.

### Private workspace with shared storage across your devices

1. Create a Turso database and a database auth token with write access. Copy the database URL and auth token into Vercel’s environment settings. [Turso database quickstart](https://docs.turso.tech/quickstart)
2. Configure the variables below for Production, remove `LAY_WORKSPACE_MODE=browser` if you set it, and redeploy. If you enable Preview deployments, use a separate database and token for Preview.
3. Open the production URL. Check that `/api/health` returns `{"ok":true}`. On the homepage, choose **Create workspace**, enter your private setup code, and create the owner account. Follow the [walkthrough](#3-try-the-full-workflow) to check persistence. If private database initialization fails, the site opens in reviewer mode and the Vercel function logs the setup error.

| Variable | Value |
| --- | --- |
| `TURSO_DATABASE_URL` | Turso database URL |
| `TURSO_AUTH_TOKEN` | Turso database auth token with write access |
| `WORKSPACE_SETUP_TOKEN` | A private setup code of at least 16 characters |
| `MAILBOX_KEY_BASE64` | Optional 32-byte encryption key for connecting Gmail |

Generate the optional key privately with `node -e "console.log(require('node:crypto').randomBytes(32).toString('base64'))"`. Keep the same key across deployments so Lay can open the saved Gmail credential. Test capture works without the key. The hosted workspace supports one owner and starts with a fresh database. It seeds the public founder directory automatically.

## How Lay works

The founder directory is curated from first-party company and founder references. Product and skill tags describe what each company works on. The directory audit checks which company domains have mail routing configured through public MX records.

Matching uses normalized exact overlap and a small alias map. The score adds up to 100 points across skills (44), product interests (18), shared education (14), overlapping past employers (12), and city (12). Each founder profile shows which facts contributed to the score.

Drafts are generated using the company’s documented work, the candidate’s profile, and role-relevant résumé projects. Lay uses code-based matching and draft generation, so the local workflow runs without a hosted model or model API key. Account access uses a single owner, a salted scrypt password hash, and revocable HTTP-only sessions. For local access beyond loopback, configure HTTPS and the secure-cookie and setup-code settings in [`.env.example`](.env.example).

| Path | What it contains |
| --- | --- |
| [`src/`](src/) | React interface built with Vite |
| [`server/`](server/) | Express API, local SQLite storage, PDF.js parsing, matching, and Nodemailer delivery |
| [`api/backend.js`](api/backend.js) | Vercel function that runs the Express API with Turso/libSQL |
| [`data/startups.json`](data/startups.json) | Founder and company directory with source links |
| [`test/`](test/) | Workspace and API integration tests |

The [Proofr methodology document](docs/Lay%20Methodology.docx) covers startup sourcing, email verification, and the estimated cost per 1,000 founder lookups.

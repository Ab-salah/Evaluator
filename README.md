# Visibility Evaluator

Reseller-shop visibility audits, scored the same way every time. Field users
photograph a shop front from their phone or laptop; every operator's branding
in the photo is counted against the Visibility Matrix, scored, and ranked.
This replaces the old manual process: subjective scoring, manual effort and
inconsistent rankings.

It is also the team's **reseller survey** tool: the per-wave questionnaire
(branding, sign board, SIMs, registration devices, most sold connection,
coverage, Voice of Reseller) is filled in per shop, and the wave report is
built from the answers, ready to print or export.

- **Field users** sign in, take or upload a photo, and move on. Scoring runs
  in the background. They also fill in the reseller survey for each shop.
- **Admins** confirm or correct the AI's counts, score photos by hand when AI
  is off or fails, edit the matrix, and manage user accounts.
- Works on phones (bottom tab bar, camera-first flow) and on desktop
  (sidebar, side-by-side photo and scores).

## Try the demo

The quickest way to see everything working, with no Docker, database or API
key: it starts an embedded database, loads 13 sample shops with 19 audits
plus five reseller survey waves across about 95 shops, and simulates the AI.

```bash
npm install
npm run demo
```

Open http://localhost:3000 and sign in with one click as the demo admin
(Noor Hassan) or a field rep (Ali Ahmed). Every demo account uses the
password `demo1234`. On **New audit**, pick one of the sample shop photos:
the simulated AI reads the shop's name and scores it exactly as drawn. Your
own photos also work; they get a realistic but made-up result.

- Demo data is kept in `.demo/` between runs. Start again from scratch with
  `npm run demo -- --reset`, or use **Reset demo data** under Settings.
- `npm run demo -- --port=4000` picks another port; `--open` opens the browser.
- With Docker, set `DEMO_MODE=true` in `.env` instead. Never turn demo mode
  on for real audits: it replaces the AI with a simulation.
- The sample photos in `public/demo/` are drawn from
  `src/lib/demo/catalog.ts` by `npm run demo:photos`.

## The Visibility Matrix

Scoring is fixed by the business matrix, not by the AI. The AI only counts
what it sees; a deterministic function (`src/lib/scoring.ts`) turns counts
into points.

| Element | Points / unit | Max units counted | Capped max |
|---|---|---|---|
| Signage | 10 | 1 | 10 |
| Full stickers | 7 | 2 | 14 |
| Generic posters | 2.5 | 3 | 7.5 |
| Strips | 1 | 3 | 3 |
| Approved reseller | 0.5 | 1 | 0.5 |
| Push/Pull | 0.25 | 1 | 0.25 |
| **Max per operator** | | | **35.25** |

Admins edit elements, points and caps in-app at **Visibility matrix**.

## How an audit flows

1. **New audit**: take or upload a photo, then crop or rotate it. The shop name
   is read off the sign automatically, and GPS is captured quietly.
2. **Scoring** runs in the background (`src/lib/scoring-job.ts`). Claude finds
   **every operator** in the photo (Zain, stc, Batelco…) and counts each
   one's elements separately. It also reads the shop name again as a safety
   net, so a shop is never left unnamed.
3. **Review queue** (admins) shows everything waiting on an admin:
   - *Needs check*: AI-scored and not yet confirmed, least-confident first.
     One tap confirms; the +/− steppers correct counts.
   - *Manual scoring*: AI failed or is switched off. Enter the counts by hand.
   - *Scoring now* and *Recently confirmed*.
4. **Dashboard**: operator standings and how they moved week by week, where
   an operator loses points, and the top shops, ranked by total or by any one
   operator, using each shop's latest audit. **Shops to win back** lists
   every shop where a rival out-scores Zain, quickest wins first.
5. **Shops**: every audited shop with Zain's score, the change since its
   previous audit and who leads there, filterable by "Zain leads", "Zain
   behind" and "No Zain". Each shop has its own page with the latest photo,
   its action plan, a score history chart and every audit, plus **Audit
   again** to re-photograph it with its details filled in.
6. **Zain action plan** on every scored audit: exactly what to add at that
   shop and how many points each item is worth under the current matrix,
   plus the fewest items that would put Zain ahead of the leading rival.
   Set `HOME_BRAND` to plan for a different operator.

## Reseller survey

The survey replaces the Google Form and the hand-built wave deck.

- **Waves** (admins, under Survey, Waves): one round of visits, for example
  *Wave 3 2026*, with its dates. Field users answer in open waves; closing a
  wave keeps it in the report but stops new answers.
- **New survey** (phone first, also on desktop): set the wave, date and area
  once, then answer per shop with taps: branding per operator (full, generic
  or none), sign board, SIMs available, registration device (MRS) per
  operator sold, most sold connection and why, coverage per operator, a Zain
  sign board in future, what would help sell Zain more (asked only where Zain
  is sold but isn't the most sold), cause of any decline, and the Voice of
  Reseller. **Save and next shop** keeps the wave and area. Answering a shop
  twice in one wave replaces its earlier answers instead of counting it twice.
  Shops from the previous wave not surveyed yet in the chosen area show as
  one-tap picks, and unsaved answers stay on the device (offered back after a
  refresh or a dropped connection) until they are saved.
- **Wave progress**: shops from the previous wave surveyed again, by area and
  by surveyor, and the list still to visit, each with a **Survey** button.
- **Survey report**: the wave report, compared with the previous wave and
  filterable by area. Key findings in plain sentences; shops covered per
  area; SIM availability and branding across waves; branding type and sign
  boards; registration device ratings; most sold connection and the reasons;
  coverage ratings; Zain sign board interest and what would help sell more;
  **Shops to follow up** (no Zain SIMs, device requests, want a Zain sign
  board); a table by area; and the **Voice of Reseller**, grouped into topics
  (registration device, commission, network, offers, visits, targets,
  outdoor kiosks, SIM stock) marked new, more often, less often or stable.
  **What changed** lists, shop by shop, where Zain SIMs, the most sold
  connection, Zain branding and the Zain device rating went up or down since
  the previous wave. **Observations and priority actions** is the team's
  write-up of the wave: admins draft it with AI (or from the numbers when AI
  is off), edit it and save it, and it prints with the report.
  **Print** gives a clean A4 report (or a PDF through Save as PDF), and
  **KPI table** downloads every figure in the report, wave by wave, for the
  charts in the wave deck.
- **Import** (admins, Waves page): the Google Form CSV of an earlier wave.
  Check the file first to see what would be added; rows are matched to shops
  by name and area, answers in the resellers' own words are kept as written,
  and importing the same file twice adds nothing.
- **Export**: every answer as a CSV in the Google Form column layout, so
  existing sheets keep working, with the wave, shop code and who surveyed
  added at the end. An exported file can be imported again.
- Each shop's page shows its latest survey answers and the history across
  waves next to its photo audits. Survey topics live in
  `src/lib/survey/themes.ts` and the answer options in
  `src/lib/survey/questions.ts`.

## Hosting (self-hosted with Docker)

**Going live? Follow [docs/GO-LIVE.md](docs/GO-LIVE.md)**: server, HTTPS,
first sign-in, importing past survey waves, backups and updates, step by step.

Everything runs from one `docker compose` file: the app, PostgreSQL, and a
volume for photos. It works on any Linux server, an Azure/AWS VM, or a laptop.

```bash
cp .env.example .env      # then edit: POSTGRES_PASSWORD, ADMIN_EMAIL, ADMIN_PASSWORD, ANTHROPIC_API_KEY
docker compose up -d --build
```

Open `http://<server>:3000` and sign in with `ADMIN_EMAIL` / `ADMIN_PASSWORD`.
The first admin is created automatically on that first sign-in. Change the
password under **Account**, then add people under **Users**.

- Database migrations run automatically every time the container starts.
- Photos are stored in the `uploads` volume, the database in `pgdata`.
  Back up both.
- HTTPS: `docker compose --profile https up -d --build` adds a Caddy front
  door that gets a free certificate for `DOMAIN` on its own. Or put it behind
  your usual reverse proxy (nginx, IIS/ARR, Azure App Gateway…). Either way set
  `APP_URL=https://…` so sign-in cookies are marked Secure.
- Backups: `sh scripts/backup.sh` saves the database and photos under
  `backups/`; run it nightly from cron.
- Sign-in is throttled (5 wrong passwords per email in 15 minutes), photos
  over 15 MB are refused, and browser security headers are sent on every page.
- Health check: `GET /api/health`.
- To use the official Zain logo in the header, add `public/logo.svg` (or
  `.png`) and rebuild.

### AI scoring

Sign in as an admin and open **Settings** (sidebar on desktop, account menu
on phones). Paste the Anthropic API key, pick the model (Claude Opus 5.5 by
default, or Sonnet 5.5 for faster, cheaper scoring) and press **Save**. The
app tests the key straight away and shows any problem, such as a rejected key
or a blocked network. Once a key is in, shop names are read off the sign as
soon as a photo is added, and photos are scored automatically.

You can instead set `ANTHROPIC_API_KEY` (and optionally `AI_MODEL`) in
`.env`; a key saved in Settings takes priority. Without any key the app still
works fully: every photo goes to *Manual scoring* in the review queue.

The server needs outbound HTTPS to `api.anthropic.com`. Behind a corporate
proxy, set `HTTPS_PROXY` in `.env` (the Docker image already sets
`NODE_USE_ENV_PROXY=1`; without Docker, set it yourself).

## Running without Docker

Needs Node 20.9+ and PostgreSQL.

```bash
npm install
cp .env.example .env      # set DATABASE_URL, ADMIN_EMAIL, ADMIN_PASSWORD
npm run db:migrate
npm run dev               # or: npm run build && npm start
```

## Upgrading from the Vercel version

The migration `20261109120000_auth_and_self_hosting` adds accounts and
sessions. Accounts created implicitly by the old login-less version are kept,
so their audits stay linked. Old field reps and reviewers become field users,
and admins stay admins. None of them has a password yet; an admin sets one
under **Users**. Photos stored in Vercel Blob are not copied automatically:
download them and place them under `UPLOAD_DIR/submissions/` with the same
file names.

## Stack

Next.js 16 (App Router, standalone output) · TypeScript · Tailwind 4 · Prisma +
PostgreSQL · local-disk photo storage · Anthropic API (Claude vision) · Zain
brand font and palette.

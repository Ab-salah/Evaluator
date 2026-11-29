# Going live

Step by step, from an empty server to the team signing in. About 30 minutes
for someone who has run Docker before.

## 1. What you need

- **A server** with Docker Engine and the Compose plugin. Ubuntu 22.04 or
  24.04 is simplest; any Linux VM works (company data centre, Azure, AWS).
  Size: 2 vCPU, 4 GB RAM, 40 GB disk. Photos are about 0.5 MB each.
- **Internet access out** to `api.anthropic.com` on port 443, for AI scoring.
  Behind a company proxy, see step 7.
- **A way in for phones in the field.** Either:
  - a public name such as `evaluator.example.com` pointing at the server, with
    ports 80 and 443 open (the app then gets its own free HTTPS certificate), or
  - your company's existing HTTPS reverse proxy or VPN in front of port 3000.
- **An Anthropic API key** (optional). Without it the app still works and
  photos wait in the review queue for manual scoring.

## 2. Install

```bash
sudo git clone https://github.com/Ab-salah/Evaluator.git /opt/evaluator
cd /opt/evaluator
sudo git checkout <release branch>
sudo cp .env.example .env
sudo chmod 600 .env
sudo nano .env
```

Set these in `.env`:

| Setting | Value |
|---|---|
| `POSTGRES_PASSWORD` | A long random string, for example from `openssl rand -base64 24` |
| `ADMIN_EMAIL`, `ADMIN_NAME` | The first admin, usually the channel manager |
| `ADMIN_PASSWORD` | A temporary password, changed at first sign-in |
| `APP_URL` | The address people will open, for example `https://evaluator.example.com` |
| `DOMAIN` | Only with built-in HTTPS: the same name without `https://` |
| `APP_PORT` | `"127.0.0.1:3000"` with built-in HTTPS, so the app is only reached through it |
| `TZ` | `Asia/Bahrain` |

Leave `DEMO_MODE` unset: demo mode replaces the AI with a simulation.

Then start it:

```bash
# With built-in HTTPS (public name, ports 80 and 443 open):
sudo docker compose --profile https up -d --build

# Or behind your own HTTPS proxy, which forwards to port 3000:
sudo docker compose up -d --build
```

The first build takes a few minutes. Database changes are applied
automatically every time the app starts.

## 3. Check it

```bash
sudo docker compose ps                                  # all services "healthy" or "running"
curl -fsS https://evaluator.example.com/api/health      # {"ok":true}
sudo docker compose logs --tail 50 app                  # no errors
```

## 4. First sign-in (admin)

1. Open the site and sign in with `ADMIN_EMAIL` and `ADMIN_PASSWORD`. The
   account is created on that first sign-in. Change the password under
   **Account** straight away.
2. **Settings**: paste the Anthropic API key and press **Save**. It is tested
   on the spot and any problem is shown in plain words.
3. **Users**: add everyone. Field users submit photo audits and surveys;
   admins also review scores and manage waves, users and settings. Give each
   person their temporary password.
4. **Survey, Waves**: the current wave is filled in for you; press **Create
   wave**. For earlier waves, create each one with its dates, then use
   **Import answers from a CSV** with that wave's Google Form export. Press
   **Check the file** first to see what will be added.
5. Optional: adjust the **Visibility matrix**, and add the official logo as
   `public/logo.svg` (then run the start command again to rebuild).

## 5. Backups

Run the backup every night and keep a copy off the server:

```bash
sudo crontab -e
# add:
0 2 * * * cd /opt/evaluator && sh scripts/backup.sh >> backups/backup.log 2>&1
```

Each run saves the database and the photos under `backups/<date>/` and keeps
the latest 14. How to restore is at the top of `scripts/backup.sh`.

## 6. Updating to a new version

```bash
cd /opt/evaluator
sudo sh scripts/backup.sh
sudo git pull
sudo docker compose --profile https up -d --build   # or without --profile https
```

## 7. Good to know

- **Security built in**: passwords are hashed; sessions are stored on the
  server; sign-in locks for 15 minutes after 5 wrong passwords for an email
  (or 20 from one address); photos over 15 MB are refused; standard browser
  security headers are sent on every page.
- Keep `.env` private (`chmod 600`): it holds the database password and the
  first admin's password. Once real admins exist, the first-admin settings
  are only used again if every admin account is gone.
- **Company proxy**: set `HTTPS_PROXY` in `.env` so AI scoring can reach
  `api.anthropic.com`.
- **Locked out?** Wait 15 minutes, or an admin resets the password under
  **Users**.
- **Logs**: `sudo docker compose logs -f app`. HTTPS certificate problems
  show in `sudo docker compose logs https`; usually the name doesn't point
  at the server yet, or ports 80 and 443 are blocked.

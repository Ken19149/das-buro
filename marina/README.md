# Holbæk Marina – crane booking

Booking system for crane slots at Holbæk Marina. Replaces the Booking Portal iframe.
Built with [Wasp](https://wasp.sh) (React + Node + Prisma + Postgres), started from the
[Open SaaS](https://opensaas.sh) template and stripped down to what we need.

The app lives in [`app/`](app/).

## How booking works (domain summary)

- Customers pick a **date** and **morning or afternoon**, never an exact time.
- Each crane has its own **queue per block** (e.g. Tuesday morning, small crane, 08:00–12:00).
  A booking is a position in that queue; time = block start + position × slot length (~30 min).
- Until the **change deadline** (default 72 h before), customers can change/cancel and the
  queue compacts, so there are never gaps. At the deadline the block **locks**, exact times are
  assigned and emailed.
- **Crane size** is decided from the boat's weight/length vs. each crane's limits (staff can override).
- **Price**: members free in main season, non-members pay; in off-season everyone pays.
  Paid bookings go through Stripe Checkout with MobilePay only.
- **Membership** records are imported separately and linked to user accounts by email, or by a
  member-number claim that staff approve.

Every business rule (hours, slot length, seasons, prices, deadlines, crane limits) is data in the
database, editable by staff. Nothing marina-specific should be hard-coded.

## Local development

Requirements: Node 22+, Docker, Wasp 0.26 (`curl -sSL https://get.wasp.sh/installer.sh | sh`).

```bash
cd app
cp .env.server.example .env.server   # then fill in ADMIN_EMAILS and RESEND_API_KEY
cp .env.client.example .env.client
npm run db:up                        # Postgres via ../docker-compose.yml (port 5433, restarts on reboot)
wasp db migrate-dev                  # apply migrations
wasp db seed                         # placeholder cranes, schedule, prices, members, test users
npm run dev                          # http://localhost:3000 (also runs db:up)
```

Postgres runs from `docker-compose.yml` (not `wasp db start`), so the database keeps running
in the background. Stop it with `docker compose down` in `marina/`; data stays in the volume.

Always start the app through the npm scripts. They strip an `npm_config_allow_scripts` variable
that npm passes to child processes, which otherwise makes Wasp's internal `npm install` fail
with `EALLOWSCRIPTS`.

Seeded test logins (password `Marina1234!`): `admin@`, `operator@`, `member@`, `guest@`,
`pending@marina.test`. With `SKIP_EMAIL_VERIFICATION_IN_DEV=true` new signups don't need to
click the email link (it's printed in the server log anyway).

### Staging: marina.beready.agency

A Cloudflare tunnel forwards `marina.beready.agency` → `localhost:3000` on the dev VM.
Only port 3000 is exposed, so Vite proxies `/api/*` to the Wasp server (port 3001):

```bash
npm run dev:tunnel
```

That sets the client/server URLs to the tunnel host; see `app/vite.config.ts`.
The site sends `noindex` and `robots.txt` blocks crawlers. Remove both at launch.

## Project layout (app/src)

| Folder | What |
|---|---|
| `admin/` | Harbour office area (`/admin`): day view, users, later settings |
| `auth/` | Email + password login, signup, verification and reset pages |
| `user/` | Account page, user queries and role management |
| `shared/roles.ts` | `isStaff` / `isAdmin`; server-side guards are in `server/auth.ts` |
| `server/scripts/dbSeeds.ts` | Dev seed data (placeholders, never for production) |
| `../schema.prisma` | Data model; read its header comments for the conventions |

Roles: `CUSTOMER`, `OPERATOR` (day view, book on behalf), `ADMIN` (everything).
`ADMIN_EMAILS` in `.env.server` makes those emails admins at signup.

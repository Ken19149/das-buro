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
- **Crane** is the smallest active crane whose weight, width and (optional) length limits fit
  the boat (staff can override). Per the marina's website: yellow crane < 8 t and max 3.75 m wide,
  red crane < 20 t and max 4.65 m wide. Bigger boats need an external crane company.
- **Price** (tariff sheet 2026): residents ("hjemmehørende" = members paying port fee) get free
  lifts per calendar year — 2 with full port fee, 1 with half — inside the lifting seasons
  (1 Apr–31 May, 1 Oct–30 Nov, repeating yearly). Further lifts cost the extra-lift price
  (600 kr.). Non-residents pay the crane's price (yellow 2.000 kr., red 3.000 kr.). A no-show
  records a fee (600 kr.) that the office collects. Paid bookings go through Stripe Checkout with
  MobilePay only. Admins change all of this on **Priser og regler** (`/admin/prices`); customers
  see it on `/prices`.
- **Membership** records are imported separately and linked to user accounts by email, or by a
  member-number claim that an admin approves (approving a number that isn't on the list creates
  a manual member record).
- **Opening hours**: a weekly schedule per crane (`/admin/schedule`). Operators change single
  days in the day view (other hours, closed, or open an extra half-day) without touching it.
- **Emails**: booking confirmation when a booking is confirmed (free, paid or booked by staff),
  then the exact time at the change deadline, and a cancellation email when the office cancels.
- **Cancelling**: customers until the change deadline; admins any time (weather, breakdown),
  always with a refund of online payments. Customers see cancelled bookings and their full
  history under "Mine bookinger".
- **Users** (`/admin/users/:id`): admins edit contact details (changing the email changes the
  login), boats and membership, and see/cancel bookings and the history. Every user has a
  permanent customer number (`User.customerNumber`, from 1001) to quote and search for.
- **Activity log** (`/admin/log`): every change to bookings, payments, memberships, users, boats,
  cranes, opening hours and prices, with who did it. Removing an account deactivates it (login
  deleted, history kept). The person can sign up again with the same email; that creates a new
  account (new customer number) and the old history stays on the removed one.
- **Contact details** (phone, email, address) are settings under Prices and rules and are
  shown in the footer of every customer page and in emails.

Every business rule (hours, slot length, seasons, prices, deadlines, crane limits) is data in the
database, editable by staff. Nothing marina-specific should be hard-coded.

### Slot engine (`app/src/booking/`)

| File | Role |
|---|---|
| `engine.ts` | Pure rules: schedule → block, queue offsets, compaction, deadlines, availability, prices. Unit-tested in `engine.test.ts` |
| `time.ts` | Dates in the marina time zone (DST-safe), no extra libraries |
| `queue.ts` | DB side: get-or-create a block safely, row-lock it, expire holds, compact |
| `operations.ts` | `getAvailability`, `createBooking`, `cancelBooking`, `getMyBookings` |
| `jobs.ts` | `expireHoldsJob` (every minute), `lockBlocksJob` (every 5 min: freeze queue at the deadline, assign times, email customers) |

Every change to a queue happens inside a transaction that first locks the block row
(`SELECT … FOR UPDATE`), so concurrent bookings can't take the same place. Unpaid bookings
hold their place for `Settings.holdMinutes`. `Crane.slotsPerBooking` sets how many slots one
booking takes on that crane.

Run the unit tests with `npm run test:unit`.

## Local development

Requirements: Node 22+, Docker, Wasp 0.26 (`curl -sSL https://get.wasp.sh/installer.sh | sh`).

```bash
cd app
cp .env.server.example .env.server   # then fill in ADMIN_EMAILS and RESEND_API_KEY
cp .env.client.example .env.client
npm run db:up                        # Postgres via ../docker-compose.yml (port 5433, restarts on reboot)
wasp db migrate-dev                  # apply migrations
wasp db seed                         # cranes, schedule, seasons (tariff 2026), members, test users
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

### Testing from other devices (dev, over Tailscale)

```bash
npm run dev:remote        # http://<tailscale-ip>:3100, hot reload, API proxied under /api
```

Use this for your own phone/iPad while developing (the device needs the Tailscale app).
Never put the dev server behind the public tunnel: it serves ~130 unbundled files and
restarts on every code change, so phones get blank pages.

### Staging: marina.beready.agency

The public URL serves a **production build** (the same Docker setup that will run on the
EU VPS). It only changes when you deploy:

```bash
npm run staging:deploy    # build current code → update containers (≈1–2 min)
npm run staging:logs      # follow server/web/db logs
```

- `deploy/staging/compose.yml`: `web` (Caddy: website + `/api` proxy, port 3000 for the
  Cloudflare tunnel), `server` (image from `wasp build`, runs migrations on start), `db`
  (own Postgres volume, separate from dev).
- `deploy/staging/.env.staging`: secrets (copy from `.env.staging.example`, never commit).
- `deploy/staging/deploy.sh` builds from a snapshot copy in `.staging-build/`, so it can run
  while the dev server is running. Website assets are content-hashed and kept for 14 days,
  so pages opened before a deploy keep working.
- `deploy/staging/copy-config-from-dev.sh`: one-off fill of an **empty** staging DB with the
  booking configuration and member list from dev (no users or bookings).

The site sends `noindex` and `robots.txt` blocks crawlers. Remove both at launch.

## Payments (MobilePay via Stripe Checkout)

- Paid bookings are created as `HELD`; `startCheckout` opens a Stripe Checkout session with
  **MobilePay only** (DKK). The booking becomes `CONFIRMED`/`PAID` only when Stripe's webhook
  `POST /payments/stripe-webhook` reports the payment (`src/payment/webhook.ts`). Each event is
  applied exactly once (`ProcessedWebhookEvent`, same DB transaction).
- Checkout sessions must stay open ≥30 min (Stripe rule), so starting checkout extends the
  hold to 36 min. Abandoned/failed payments release the place (`checkout.session.expired`).
- Cancel: unpaid checkout is closed; paid bookings are refunded when **staff** cancel, and for
  customers only if `Settings.refundPolicy = FULL_BEFORE_DEADLINE` (default `NONE`).
- A payment that arrives after the place was released is refunded automatically.

**Dev:** run the listener (uses the app's own key, so it listens to the right Stripe account,
even if `stripe login` points at another sandbox):

```bash
npm run stripe:listen   # forwards to the dev server on :3101
```

`STRIPE_WEBHOOK_SECRET` in `.env.server` must match `stripe listen --api-key <key> --print-secret`.

**Staging:** a test-mode webhook endpoint in the Stripe dashboard points to
`https://marina.beready.agency/api/payments/stripe-webhook`; its signing secret is in
`deploy/staging/.env.staging`. **Production** will use the marina's own Stripe account (live
keys, its own endpoint).

Test payments: on Stripe's MobilePay test page, choose "Authorize test payment" (or "Fail").

## Project layout (app/src)

| Folder | What |
|---|---|
| `admin/` | Staff layout (sidebar, header) and the users page |
| `office/` | Harbour office: day view (`/admin`), book for a customer (`/admin/book`), membership claims (`/admin/members`), cranes, weekly schedule, prices and rules, activity log, user page and account removal |
| `booking/` | Slot engine, customer booking pages, jobs (see "Slot engine" above) |
| `payment/` | Stripe Checkout (MobilePay), webhook, refunds |
| `onboarding/` | First-login flow and shared validation schemas |
| `auth/` | Email + password login, signup, verification and reset pages |
| `user/` | Account page, user queries and role management |
| `shared/roles.ts` | `isStaff` / `isAdmin`; server-side guards are in `server/auth.ts` |
| `server/scripts/dbSeeds.ts` | Dev seed data (placeholders, never for production) |
| `../schema.prisma` | Data model; read its header comments for the conventions |

Roles: `CUSTOMER`, `OPERATOR` (day view, book on behalf), `ADMIN` (everything).
`ADMIN_EMAILS` in `.env.server` makes those emails admins at signup.

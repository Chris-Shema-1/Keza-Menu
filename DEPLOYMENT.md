# Keza-Menu — beta deployment

This runbook takes the app from local-only to a URL you can share with a
Kigali restaurant for beta testing. Free-tier stack, about one afternoon of
setup. Nothing in it touches the production card or bank rails — the one
paid piece is the Dodo $0.10/month subscription that the manager of each
restaurant pays to keep their dashboard active.

---

## The stack

| Piece          | Provider             | Free? |
| -------------- | -------------------- | ----- |
| PostgreSQL     | **Neon**             | Yes — 0.5 GB, autosuspend |
| API + sockets  | **Railway** (or Fly) | ~$5/mo after trial credit |
| Frontend       | **Vercel** (or Netlify) | Yes |
| Billing        | **Dodo Payments** test mode | $0.10 per test charge |

Render's free web service sleeps the process, and a sleeping Socket.IO
server loses every connected customer/waiter/chef. That's why the API
lives on Railway or Fly, not Render.

---

## Order of operations

The only order that matters:

1. Postgres first — the API can't boot without the URL.
2. API second — the frontend bakes the API URL into its production bundle.
3. Frontend third.
4. Dodo last — once the API has a public URL, the webhook callback has a
   place to point.

---

## 1. Postgres on Neon

1. Sign up at [neon.tech](https://neon.tech).
2. Create a project. Call it `keza-menu-beta`. Region closest to where the
   restaurants are (Frankfurt, or us-east-1 if you're in Rwanda on fibre).
3. Copy the **pooled** connection string. It looks like
   `postgresql://user:pass@ep-xxx-pooler.region.aws.neon.tech/neondb?sslmode=require`.
4. Keep the unpooled URL handy too — `prisma migrate deploy` wants a
   direct connection.

Prisma driver-adapter in this project works fine with Neon — the
connection string is the only thing you change.

---

## 2. API on Railway

1. Sign in at [railway.app](https://railway.app) with GitHub.
2. New project → **Deploy from GitHub** → pick `Keza-Menu` → choose the
   `dev` branch.
3. When it asks which service, point it at the `server/` folder.
4. Set these variables:

   ```
   DATABASE_URL       = <Neon pooled URL>
   PORT               = 5000
   CLIENT_URL         = https://<your-vercel-domain>
   APP_URL            = https://<your-vercel-domain>
   JWT_SECRET         = <32+ random chars — openssl rand -hex 48>
   JWT_EXPIRES_IN     = 15m
   BILLING_TRIAL_DAYS = 14
   BILLING_GRACE_DAYS = 3
   # Fill these after step 4 (Dodo):
   DODO_API_KEY       = (leave blank for now)
   DODO_PRODUCT_ID    = (leave blank for now)
   DODO_WEBHOOK_SECRET= (leave blank for now)
   ```

5. Override the start command to apply migrations on boot:

   ```
   npx prisma migrate deploy && node dist/server.js
   ```

   and the build command to:

   ```
   npm ci && npm run build
   ```

6. Railway generates a public URL like `https://keza-menu-api.up.railway.app`.
   Note it — the frontend needs it.

### Cookie hardening for HTTPS

The refresh cookie is `SameSite=Lax` without `Secure` in dev so HTTP works
on the LAN. In production with HTTPS it has to be `Secure` and, because
the frontend is on a different origin (Vercel) than the API (Railway), it
needs `SameSite=None` as well. There's one place to change — the
`setRefreshCookie` helper in `server/src/modules/auth/auth.controller.ts`.
Do this before the first real deploy.

---

## 3. Frontend on Vercel

1. Sign in at [vercel.com](https://vercel.com) with GitHub.
2. **Add new → Project** → pick `Keza-Menu` → root directory `client`.
3. Framework preset: **Vite**. Build command stays `npm run build`, output
   directory `dist`.
4. Environment variable:

   ```
   VITE_API_URL = https://<your-railway-api-url>
   ```

5. Deploy. Vercel gives you `https://keza-menu.vercel.app`.
6. Go back to Railway and update `CLIENT_URL` and `APP_URL` to this
   exact URL, then redeploy the API so CORS + the checkout redirect URL
   both match.

### QR codes encode the origin

Every table QR encodes the origin that existed when it was generated.
Any QR printed during LAN testing still points at `10.63.x.x`. After the
move to the real domain, sign in as a restaurant manager, open **Tables
& QR**, and regenerate the QR for each table in use.

---

## 4. Dodo Payments

The actual integration is already in the codebase. You just need to
create the account and plug in three values.

1. Sign up at [dodopayments.com](https://dodopayments.com).
2. Stay in **Test Mode** for beta.
3. Create a subscription product:
   - Name: `Keza-Menu standard`
   - Price: `USD 0.10`
   - Billing period: `monthly`
   - Payment methods: whatever Dodo allows in your test dashboard
4. Copy the **Product ID**.
5. Under **Developers → API Keys**, create a test secret key. Copy it.
6. Under **Developers → Webhooks**, add an endpoint:
   - URL: `https://<your-railway-api-url>/api/billing/webhook`
   - Events: all `subscription.*` and `payment.*`
   - Copy the signing secret.
7. Put these into Railway env:

   ```
   DODO_API_KEY        = <test secret>
   DODO_PRODUCT_ID     = <product id>
   DODO_WEBHOOK_SECRET = <signing secret>
   ```

   Redeploy.
8. Test end-to-end:
   - Register a new restaurant in the app.
   - In the manager sidebar, **Billing** → Subscribe.
   - Pay with Dodo's test card (usually `4242 4242 4242 4242`).
   - The page picks up `?checkout=success`. The webhook flips the status
     to `ACTIVE` once Dodo confirms.

### If `DODO_API_KEY` is empty

The server still boots. `/api/billing/status` still works and shows the
14-day trial. The Subscribe button returns a 503 with a clear message
instead of a crash. That's deliberate — billing is optional for dev.

---

## 5. Admin + smoke test

1. First boot of the API will seed the platform admin using
   `PLATFORM_ADMIN_EMAIL` / `PLATFORM_ADMIN_PASSWORD`. Set these in
   Railway before the first deploy, or fall back to the defaults:

   ```
   admin@keza-menu.com / KezaAdmin@2026!
   ```

2. Go to `https://<your-vercel-domain>/admin/login`. Change the admin
   password via the API (no UI yet — use the `PATCH /api/auth/password`
   route while signed in as the admin; see the backend routes for the
   exact shape).
3. Create a test restaurant from **Admin → New restaurant**.
4. Open the restaurant's manager sign-in link.
5. Add one category, one menu item, one table. Regenerate the QR.
6. Open the QR URL on your phone. The menu should load.
7. Place an order. Sign in as the waiter. Confirm payment. Close the
   session.
8. Back to the manager → **Billing** → Subscribe. Pay with the Dodo test
   card. Watch the webhook log.

If any step fails, check:

- Railway logs — most deploy issues are obvious there.
- Neon project → **SQL Editor** — run `SELECT * FROM "Restaurant"` to
  confirm the database is populated.
- Browser devtools **Network** tab on any failing request.

---

## Running it locally

```powershell
# 1. Install once at the root
npm install

# 2. Fill server/.env (DATABASE_URL, JWT_SECRET minimum)
#    Dodo keys are optional for dev — leave them empty and billing shows
#    "not configured" in the Billing page.

# 3. Apply migrations
cd server
npx prisma migrate deploy
npx prisma generate
cd ..

# 4. Run both servers
npm run dev
```

Vite will pick up `VITE_API_URL` from `client/.env`. If you change it,
wipe the cache: `rm -rf client/node_modules/.vite` then `npm run dev`.

---

## What's not in beta

These are deliberately deferred — call them Phase 10:

- Reset-password and change-password UI for the platform admin.
- Restaurant-billed Dodo subscriptions for the diner (card checkout
  through Dodo on behalf of each restaurant). Today the diner pays the
  restaurant in cash or MoMo and the waiter confirms.
- Email on subscription state changes.
- Usage-based billing tiers.

None of these block beta testing.

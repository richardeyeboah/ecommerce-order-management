# Repository audit

**Scope:** `/Users/richyeff/Desktop/ecommerce-ios` → GitHub `richardeyeboah/ecommerce-order-management`  
**Audited against:** local `main` at `f087d2d` (merge of PR #13) plus uncommitted fulfillment repair follow-up  
**Method:** source inspection, package manifests, migrations, CI config, Playwright inventory, Swift test runner, git history  
**Rule:** findings cite evidence; unimplemented or unverified claims are marked explicitly

---

## 0. Scope note

Public repo for a live retail business (`kintampoafricanmarket.com`). Findings cite source only. This audit does **not** add Ruby/Rails, GraphQL, Go, Kotlin, or a second backend—those are absent; adding them for keyword optics would weaken the architecture.

---

## 1. Languages, frameworks, libraries, services (implemented)

| Layer | Evidence | Status |
|------|----------|--------|
| **TypeScript / JavaScript** | `package.json`, `tsconfig.json`, almost all `app/`, `lib/`, `scripts/` | Primary |
| **React 19 + Next.js 16** App Router | `package.json` (`next`, `react`), `app/` | Primary |
| **Swift / SwiftUI** | `apple/KintampoMarket/`, `apple/KintampoManager/`, `apple/KintampoMarketWatch/` | Primary native |
| **PostgreSQL (Supabase)** | `supabase/*.sql`, `supabase/migrations/` | Primary data store |
| **Stripe** | `stripe`, `@stripe/react-stripe-js`, webhook + Payment Element + iOS PaymentSheet | Payments |
| **Supabase Auth + SSR** | `@supabase/supabase-js`, `@supabase/ssr`, `lib/supabase/` | Auth / DB client |
| **Upstash Redis** | `@upstash/redis`, `lib/security/login-rate-limit.ts` | Optional rate limit |
| **Postmark / Nodemailer** | `postmark`, `nodemailer`, `lib/email/` | Email |
| **Tailwind CSS 4** | `tailwindcss`, `@tailwindcss/postcss` | Styling |
| **Playwright** | `@playwright/test`, `tests/*.spec.ts` | Automated tests |
| **Vercel Analytics** | `@vercel/analytics` | Light telemetry |
| **Java (Capacitor shell)** | `mobile/android/.../MainActivity.java` | Ancillary; not the primary mobile product |
| **Python** | `apple/sync_xcode_project.py` only | Tooling, not a product service |

**Not present (searched):** Ruby/Rails, GraphQL schema/clients, Go services, Kotlin app code.

---

## 2. Frontend architecture (web)

**Routing:** Next.js App Router under `app/` — storefront pages, `/admin/*`, `/auth/*`, API under `app/api/*`.

**Client state:**

- Cart: `context/CartContext.tsx`
- Recently viewed: `context/RecentlyViewedContext.tsx`
- Toasts: `context/ToastContext.tsx`

**UI composition:** `components/shop`, `components/store`, `components/admin`, `components/account`, shared `components/ui`.

**API integration pattern:** browser calls same-origin `/api/*` routes; catalog also uses Supabase client where appropriate (`lib/supabase/`). Checkout never trusts client prices — see `lib/order-pricing.ts`, `lib/checkout-totals.ts`, `app/api/checkout/payment-intent/route.ts`.

**Edge / request gating:** `proxy.ts` redirects unauthenticated users away from protected surfaces (account/checkout/admin) per project docs; security headers in `next.config.ts`.

---

## 3. Backend architecture

The “backend” is **Next.js Route Handlers** plus **Postgres RPCs**, not a separate Nest/Rails service.

Major domains:

| Domain | Key paths |
|--------|-----------|
| Checkout / PaymentIntent | `app/api/checkout/payment-intent`, `app/api/checkout/status`, `lib/checkout-totals.ts` |
| Stripe webhooks | `app/api/stripe/webhook/route.ts` → `lib/orders/fulfill-payment-intent.ts`, `fulfill-stripe-checkout.ts` |
| Mobile checkout | `app/api/mobile/checkout/*` (shares pricing/fulfillment concepts with web) |
| Admin / staff | `app/api/admin/**`, guards in `lib/auth/require-admin-api.ts` |
| Catalog / search | `app/api/products`, `app/api/search` |
| Address | `app/api/address/*`, `lib/address/` |
| Tax | `lib/tax/sales-tax.ts` |
| Refunds | `lib/orders/partial-refund.ts`, `app/api/admin/orders/[id]/refund` |
| Phone / staff orders | `lib/orders/create-phone-order.ts` |

Business logic lives primarily in `lib/` with thin HTTP adapters in `app/api/`.

---

## 4. Database

**Canonical migrations (versioned):**

- `supabase/migrations/20261122220000_commerce_reliability.sql` — `tax_class`, tax snapshots on orders/items, `create_paid_order_atomic`, `restock_order_inventory`, unique PaymentIntent index, RLS lockdown on order tables, `schema_migrations`
- `supabase/migrations/20261123120000_staff_accounts.sql` — `profiles.role` includes `staff`

**Legacy / bootstrap SQL** (many one-off scripts still in `supabase/*.sql`): `bootstrap.sql`, `orders.sql`, `checkout-snapshots.sql`, `grocery-ops.sql`, etc. CI verifies migrations via `npm run verify:migrations`.

**Notable relationships (from migrations + order code):**

- `products` ← `order_items.product_id`
- `orders` ← `order_items.order_id`, `order_status_logs.order_id`
- `checkout_snapshots` used as frozen quote for PaymentIntent metadata
- Unique partial index on `orders.stripe_payment_intent_id`

**Access pattern:** service role (`lib/supabase-admin.ts`) for fulfillment and admin mutations; anon/authenticated clients subject to RLS.

---

## 5. Authentication and authorization

| Path | Mechanism | Evidence |
|------|-----------|----------|
| Customer | Supabase Auth (email/password; OAuth mentioned in docs) | `app/api/auth/*`, `lib/supabase/server` |
| Guest checkout | Synthetic guest user id + mode flags | `lib/orders/guest-checkout.ts` |
| Staff / admin (web + Manager app) | HMAC-signed `admin_session` cookie and/or staff profile role | `lib/auth/admin-session.ts`, `require-admin-api.ts`, staff migration |
| Profile privilege escalation | DB trigger forces non–service-role role writes to `customer` | `protect_profiles_role` in commerce migration |
| Admin role bypass | Dev-oriented Supabase admin bypass gated | `lib/auth/admin-access-mode.ts` |

---

## 6. Commerce workflows (implemented)

**Cart → pay → order (web):**

1. Client cart state  
2. `POST /api/checkout/payment-intent` — sanitize cart, DB prices, shipping, Ohio tax classes, create Stripe PaymentIntent + checkout snapshot  
3. Stripe Payment Element  
4. `payment_intent.succeeded` webhook → `fulfillOrderFromPaymentIntent` → `create_paid_order_atomic`  
5. Emails / optional merchant SMS  

**iOS:** Stripe PaymentSheet against `/api/mobile/checkout/payment-intent` and status polling (`apple/README.md`, `APIClient.swift`).

**Inventory:** Atomic fulfillment decrements `stock_quantity` inside `create_paid_order_atomic`. Phone orders still use optimistic `decrementStockForOrder` (`lib/orders/decrement-stock.ts`). Products with null `stock_quantity` rely on boolean `in_stock`.

**Refunds / shortfalls:** `lib/orders/partial-refund.ts` + admin refund routes; covered by `tests/partial-refund.spec.ts`.

**Legacy path:** Hosted Checkout Session fulfillment still supported (`fulfill-stripe-checkout.ts`, webhook `checkout.session.completed`).

---

## 7. Swift iOS architecture

Two app targets in one Xcode project (`apple/KintampoMarket.xcodeproj`):

| App | Role |
|-----|------|
| **KintampoMarket** | Customer storefront |
| **KintampoManager** | Staff order tools (separate bundle; no staff UI in customer app) |

**Services (customer):** `APIClient`, `SupabaseService`, `CartStore`, `CatalogStore`, `SessionVault`, `AppRouter`, `ImageCache`, etc. under `apple/KintampoMarket/Services/`.

**Tests:** `apple/Tests/MobileRegression.swift` + `run.sh` — mock `URLProtocol`, cart stock caps, checkout status decoding, auth refresh behavior. Not XCTest UI automation of full journeys.

**Honest status** (from `apple/README.md`): usable customer beta; App Store packaging / live keys / Apple Pay merchant ID still operational follow-ups.

---

## 8. Web ↔ iOS ↔ backend communication

```text
KintampoMarket (Swift) --HTTPS--> Next.js /api/mobile/* + /api/* + Supabase
KintampoManager (Swift) --HTTPS--> Next.js /api/admin/* (admin_session cookie)
Browser --HTTPS--> Next.js pages + /api/* + Supabase SSR
Next.js --service role--> Supabase Postgres
Next.js --API--> Stripe, Postmark/SMTP, optional Upstash, address providers
```

There is **no separate mobile BFF** and **no GraphQL gateway**.

---

## 9. Deployment, CI, monitoring

| Concern | Evidence | Notes |
|---------|----------|-------|
| Hosting | Vercel (README / `.vercelignore`, live domain in README) | Production storefront |
| CI | `.github/workflows/ci.yml` | lint, typecheck, migration verify, npm audit, logic Playwright subset, env check, build, full Playwright, macOS native build + Swift regression |
| Local CI mirror | `scripts/ci.mjs` | Subset of GH workflow |
| Monitoring | `@vercel/analytics`; `console.error` in fulfillment paths | No dedicated APM/Sentry found in dependencies |
| Ops scripts | `scripts/ops/reconcile-stripe-orders.mjs`, `scripts/check-env.mjs` | Manual / ops |

**Known delivery risk:** GitHub Actions may fail at account/billing level even when local `npm run ci` passes (operational, not code). Documented historically in engineering notes; re-verify on next push.

---

## 10. Tests and documentation already present

**Playwright:** 68 tests in 14 files (`npx playwright test --list`). Strong pure-logic coverage: tax, partial refunds, receipts/PDF, order pricing, fulfillment short-circuit policy. Browser/integration specs exist (`checkout`, `cart`, `admin-api`, etc.) but require env/services for full meaning.

**Swift:** `MobileRegression` runnable via `bash apple/Tests/run.sh`.

**Docs:** `README.md`, `docs/PROJECT.md`, `docs/PORTFOLIO.md`, `docs/VERIFICATION.md`, `docs/ADMIN.md`, ops manuals, `AGENTS.md` design rules, `apple/README.md`.

**Verification.md** last recorded 61 tests / Oct 2026 baseline — superseded by current 66-test inventory; see Phase 4 updates.

---

## 11. Feature maturity matrix

| Area | Maturity |
|------|----------|
| Catalog, search, cart (web) | Implemented |
| Guest + account checkout + Stripe Payment Element | Implemented |
| Ohio grocery vs taxable tax classes | Implemented + tested |
| Atomic Stripe PI fulfillment + unique PI | Implemented |
| Partial refunds / shortfalls | Implemented + tested |
| Staff web admin + Manager iOS app | Implemented |
| Staff accounts (`staff` role) | Implemented (migration + auth) |
| iOS customer checkout | Implemented (beta packaging) |
| Capacitor Android | Scaffold / secondary |
| Apple Pay merchant | Optional / incomplete setup |
| GraphQL / Rails / Go services | Not present |
| Full production observability | Partial |

---

## 12. High-signal weaknesses (preview; details in TECHNICAL_DEBT)

| ID | Severity | Finding | Evidence |
|----|----------|---------|----------|
| W1 | High | PI fulfillment historically short-circuited on any existing order row, skipping empty-order repair in `create_paid_order_atomic` | `fulfill-payment-intent.ts` early return vs SQL repair path — **mitigated** with item-count gate |
| W2 | High | No stock reservation; RPC clamps with `greatest(0, …)` → concurrent oversell to zero | Commerce migration + payment-intent checks |
| W3 | Medium | Dual inventory strategies (RPC atomic vs phone-order optimistic decrement) | `create_paid_order_atomic` vs `decrement-stock.ts` |
| W4 | Medium | No Stripe `event.id` persistence for webhook dedup | `app/api/stripe/webhook/route.ts` |
| W5 | Medium | Checkout/search largely un-rate-limited | Contrast `login-rate-limit.ts` |
| W6 | Medium | Large legacy SQL surface outside `migrations/` | `supabase/*.sql` count |
| W7 | Medium | E2E browser suite not fully proven in CI against real test backends | Placeholder env in CI |
| W8 | Low–Med | Observability is mostly logs + Vercel Analytics | No Sentry in `package.json` |
| W9 | Low | iOS: unused `searchProducts`, unused `PushRegistration`; Capacitor Android WebView shell | `APIClient.swift`, `mobile/` |

---

## 13. Stack summary

| Present | Not present as product code |
|---------|------------------------------|
| TypeScript, JavaScript, React, Next.js, Swift, PostgreSQL/Supabase, Stripe | Ruby/Rails, GraphQL, Go, Kotlin; Java only as Capacitor shell; Python only as Xcode sync helper |

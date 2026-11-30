# E-Commerce & Order Management System

Production commerce platform for a grocery retailer: storefront, checkout, payments, inventory, and staff fulfillment—web and native.

[**Live store**](https://kintampoafricanmarket.com) · [Architecture](docs/architecture/SYSTEM_OVERVIEW.md) · [Engineering walkthrough](docs/PORTFOLIO.md) · [Verification](docs/VERIFICATION.md)

```text
Next.js 16 · React 19 · TypeScript · PostgreSQL (Supabase) · Stripe · SwiftUI · Playwright
```

---

## Overview

Customers browse the catalog, check out as guests or signed-in users, and pay through Stripe. Staff manage products, orders, refunds, and shipping from a protected dashboard and a dedicated iOS manager app.

| Surface | Role |
|---------|------|
| Web storefront | Catalog, cart, checkout, account, order tracking |
| Staff dashboard (`/admin`) | Inventory, orders, refunds, labels, staff accounts |
| **KintampoMarket** (Swift) | Native customer shopping + PaymentSheet |
| **KintampoManager** (Swift) | Native staff order queue (separate app target) |

Server code owns prices, tax, and order creation. Clients never dictate what gets charged.

---

## Commerce guarantees

- **Price authority** — totals are computed from database product rows before a PaymentIntent is created (`lib/checkout-totals.ts`, `lib/order-pricing.ts`).
- **Frozen quotes** — checkout snapshots bind the cart, tax, and shipping used for payment.
- **Webhook authenticity** — Stripe signatures are verified before fulfillment (`app/api/stripe/webhook`).
- **Idempotent fulfillment** — unique PaymentIntent constraint + `create_paid_order_atomic`; complete orders short-circuit; empty shells can be repaired.
- **Tax classes** — Ohio grocery-exempt vs taxable merchandise (`lib/tax/sales-tax.ts`).
- **Partial refunds** — shortfall math capped at remaining refundable balance (`lib/orders/partial-refund.ts`).

Diagrams and module boundaries: [`docs/architecture/`](docs/architecture/).

---

## Documentation

| Doc | Purpose |
|-----|---------|
| [System overview](docs/architecture/SYSTEM_OVERVIEW.md) | Topology and trust boundaries |
| [Web architecture](docs/architecture/WEB_ARCHITECTURE.md) | App Router, APIs, checkout sequence |
| [iOS architecture](docs/architecture/IOS_ARCHITECTURE.md) | SwiftUI apps and API contracts |
| [Data flow](docs/architecture/DATA_FLOW.md) | Pricing → pay → order → inventory |
| [AI engineering judgment](docs/engineering/AI_ENGINEERING_JUDGMENT.md) | Verified AI-assisted decisions |
| [Technical debt](docs/engineering/TECHNICAL_DEBT.md) | Prioritized risks |
| [Testing strategy](docs/engineering/TESTING_STRATEGY.md) | What tests prove (and what they do not) |
| [Repository audit](docs/engineering/REPOSITORY_AUDIT.md) | Evidence-based inventory of the codebase |
| [Staff guide](docs/ADMIN.md) | Operating the dashboard |

---

## Testing

Playwright inventory: **68 tests / 14 files** (`npx playwright test --list`). That is a discovery count—not a claim that every browser test ran against production.

High-signal logic suite (no web server required):

```bash
PLAYWRIGHT_SKIP_WEBSERVER=1 npx playwright test \
  tests/order-logic.spec.ts \
  tests/partial-refund.spec.ts \
  tests/sales-tax.spec.ts \
  tests/receipt-pdf.spec.ts \
  tests/pickup-ticket-pdf.spec.ts \
  tests/fulfillment-idempotency.spec.ts \
  --workers=1
```

Native regression:

```bash
bash apple/Tests/run.sh
```

CI mirrors these gates in `.github/workflows/ci.yml` and `npm run ci`.

---

## Local development

**Requirements:** Node.js 22 LTS, npm, a dedicated development Supabase project, Stripe **test** keys. Never point local tooling at live customer data.

```bash
npm ci
cp .env.example .env.local   # fill values; do not commit secrets
npm run dev
```

```bash
npm run typecheck
npm run lint
npm run build
```

Swift apps: see [`apple/README.md`](apple/README.md).

---

## Repository layout

```text
app/           Storefront, admin UI, Route Handlers
components/    Shared React UI
lib/           Checkout, tax, orders, auth, shipping, email
supabase/      SQL scripts + versioned migrations/
apple/         SwiftUI customer + manager apps
tests/         Playwright suite
docs/          Architecture and engineering notes
scripts/       CI mirror, ops, catalog tools
```

---

## Deployment

Designed for **Vercel** (`main`) with Supabase (Auth + Postgres), Stripe (payments + webhooks), and Postmark/SMTP (transactional email). Confirm the live revision in the hosting dashboard; do not assume every `main` commit is production until deployed.

---

## License & data

Application source only. Product, customer, order, and payment data remain in configured services and environment variables—never in this repository.

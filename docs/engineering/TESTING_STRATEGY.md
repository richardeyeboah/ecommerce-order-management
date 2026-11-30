# Testing strategy

## Current inventory (verified)

```bash
npx playwright test --list
# → 68 tests in 14 files (as of this audit)
```

| Tier | Location | What it actually proves |
|------|----------|-------------------------|
| Pure business logic | `tests/order-logic.spec.ts`, `partial-refund.spec.ts`, `sales-tax.spec.ts`, `fulfillment-idempotency.spec.ts` | Pricing/shipping boundaries, shortfall refund math, Ohio tax classes, webhook short-circuit vs empty-order repair |
| Artifact correctness | `tests/receipt-pdf.spec.ts`, `pickup-ticket-pdf.spec.ts` | PDF structure, overflow, escaping |
| Light unit | `tests/whatsapp-order.spec.ts`, parts of address helpers | Deterministic string/URL builders |
| Browser E2E | `checkout`, `cart`, `homepage`, `navbar`, `mobile-nav`, `admin-api`, `address-verify` | UI/API behavior when env + webServer available |
| Swift regression | `apple/Tests/MobileRegression.swift` | Cart caps, status decoding, mock HTTP auth/refresh |
| Static gates | `npm run lint`, `typecheck`, `verify:migrations`, `build` | Compile/schema/hygiene |

CI (`.github/workflows/ci.yml`) runs logic Playwright without webServer first, then build, then full Playwright with placeholder env, plus macOS native job.

## Gaps (honest)

| Gap | Risk | Feasible improvement |
|-----|------|----------------------|
| No automated Stripe test-mode purchase in CI | Regressions in webhook/fulfill only caught manually | Optional job with Stripe test keys + dedicated Supabase |
| Fulfillment/RPC not unit-tested in isolation | Relies on SQL + staging | Contract test against local Postgres or documented manual webhook replay checklist |
| Admin authz matrix incomplete as pure tests | `admin-api.spec.ts` needs server | Expand fixtures; keep `requireAdminApi` behavior reviewed in code |
| iOS UI journeys | No XCUITest suite | Add one smoke UI test later; keep MobileRegression for logic |
| Load / chaos | Absent | Out of scope unless the business asks |

## What we will not do

- Add fake coverage for Rails/GraphQL/Go modules that do not exist  
- Point CI at production Supabase or live Stripe keys  
- Claim “66/66 E2E green in production” without evidence  

## Local commands

```bash
# High-signal logic (no browser server)
PLAYWRIGHT_SKIP_WEBSERVER=1 npx playwright test \
  tests/order-logic.spec.ts \
  tests/partial-refund.spec.ts \
  tests/sales-tax.spec.ts \
  tests/receipt-pdf.spec.ts \
  tests/pickup-ticket-pdf.spec.ts \
  --workers=1

# Mirror CI checks
npm run ci

# Native
bash apple/Tests/run.sh
```

## Manual production-safe checks

Use Stripe **test mode** and a non-production Supabase project:

1. Guest checkout → webhook creates order → inventory decrements when `stock_quantity` set  
2. Replay same `payment_intent.succeeded` → no duplicate order  
3. Partial refund shortfall → amount capped  
4. iOS PaymentSheet against staging `/api/mobile/checkout/*`  
5. Manager app status transition emails customer  

Record results in interview notes; do not invent pass/fail history here.

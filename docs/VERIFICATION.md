# Verification record

Updated during the staff engineering audit (2026-11-30) against local `main` (`f087d2d`) plus fulfillment short-circuit repair.

## Results

- Playwright discovery: **68 tests across 14 files** (`npx playwright test --list`).
- Isolated business-logic/PDF subset (CI default): `order-logic`, `partial-refund`, `sales-tax`, `receipt-pdf`, `pickup-ticket-pdf`, `fulfillment-idempotency`.
- Web TypeScript check / ESLint / migration verify / production build with placeholders: expected via `npm run ci` / `.github/workflows/ci.yml`.
- Swift regression: `bash apple/Tests/run.sh` (CI `native` job).

## Corrections in this cycle

- Documented architecture and debt under `docs/architecture/` and `docs/engineering/`.
- Fulfillment early-return now repairs empty order shells (item-count gate) in:
  - `lib/orders/fulfill-payment-intent.ts`
  - `lib/orders/fulfill-stripe-checkout.ts`

## Limits

Browser E2E and Stripe webhook paths are **not** claimed green against production. CI uses placeholder Supabase/Stripe values for compile and many tests; that verifies packaging, not live card charges, email delivery, RLS in production, or tax authority compliance.

Do not attribute unverified staging purchase matrices as passed.

## Reproduce

```bash
npm ci
npx playwright test --list
PLAYWRIGHT_SKIP_WEBSERVER=1 npx playwright test tests/order-logic.spec.ts tests/partial-refund.spec.ts tests/sales-tax.spec.ts tests/receipt-pdf.spec.ts tests/pickup-ticket-pdf.spec.ts --workers=1
npm run typecheck
npm run lint
bash apple/Tests/run.sh
```

See `docs/engineering/TESTING_STRATEGY.md` for tier definitions and gaps.

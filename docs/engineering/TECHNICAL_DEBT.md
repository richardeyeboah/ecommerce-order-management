# Technical debt register

Prioritized for a real retail system: correctness and customer/money impact first.  
Severities: **Critical** / **High** / **Medium** / **Low**.

| ID | Severity | Area | Problem | Evidence | Practical improvement |
|----|----------|------|---------|----------|----------------------|
| TD-01 | High | Fulfillment idempotency | Early return on any existing order skipped empty-row repair that SQL RPC supports | `fulfill-payment-intent.ts` vs `create_paid_order_atomic` | **Addressed in this audit:** only short-circuit when `order_items` count > 0 |
| TD-02 | Medium | Inventory | Stripe path uses transactional SQL decrement; phone orders use separate optimistic updates | `create_paid_order_atomic`, `decrement-stock.ts`, `create-phone-order.ts` | Route phone orders through a shared RPC or the same transactional helper |
| TD-03 | High | Inventory concurrency | No stock reservation between PI create and pay; RPC uses `greatest(0, stock − qty)` so concurrent buyers can oversell silently to zero | `payment-intent` stock checks; `create_paid_order_atomic` stock update | Fail or soft-allocate at PI create when `stock_quantity` insufficient; optionally reject fulfill when stock would go negative |
| TD-04 | Medium | Schema sprawl | Many historical `supabase/*.sql` scripts coexist with two formal migrations | `supabase/` directory listing | Freeze new changes to `supabase/migrations/` only; mark legacy scripts read-only in README |
| TD-05 | Medium | Test confidence | CI uses placeholder secrets; full browser E2E against Stripe/Supabase test projects is not proven in Actions | `.github/workflows/ci.yml`, `docs/VERIFICATION.md` | Add optional `workflow_dispatch` job with secrets for Stripe test + dedicated Supabase; keep logic tests default |
| TD-06 | Medium | CI account | GitHub Actions may fail for org/billing reasons independent of code | Prior ops notes / Actions UI | Fix Actions billing or run `node scripts/ci.mjs` as release gate |
| TD-07 | Medium | Observability | Failures rely on `console.error` and Vercel Analytics; no structured error tracking dependency | `package.json` | Add Sentry (or equivalent) for webhook/fulfill/admin errors with PII scrubbing |
| TD-08 | Low–Med | Auth model complexity | Owner password session + staff profiles + optional Supabase admin bypass | `require-admin-api.ts`, `admin-access-mode.ts` | Document production matrix; ensure bypass cannot enable in prod (verify env flags) |
| TD-09 | Low | Dual mobile strategies | First-class Swift apps + Capacitor `mobile/` Android shell | `apple/`, `mobile/`, VERIFICATION exclude | Declare Swift as supported mobile; archive or isolate Capacitor |
| TD-10 | Low | Docs drift | `VERIFICATION.md` previously cited 61 tests; inventory now 68 | `npx playwright test --list` | Keep verification doc updated on test changes (done this cycle) |
| TD-11 | Low | Native release | App Store team, icons, live keys, Apple Pay merchant incomplete | `apple/README.md` | Track as product ops checklist, not “missing architecture” |
| TD-12 | Low | Scope creep | Adding Rails/GraphQL/Go with no product need | Absent from repo | **Rejected** — see `AI_ENGINEERING_JUDGMENT.md` |
| TD-13 | Medium | Webhook dedup | No persisted Stripe `event.id` table; relies on PI uniqueness + RPC | `app/api/stripe/webhook/route.ts` | Insert processed event ids (unique) before fulfill; ignore duplicates |
| TD-14 | Medium | Abuse / cost | Checkout `payment-intent` and public search lack rate limits (login/feedback limited) | `lib/security/login-rate-limit.ts` vs checkout routes | Upstash limit on PI create and search by IP/user |
| TD-15 | Low | iOS dead surface | `APIClient.searchProducts` unused; shop search is local catalog only | `APIClient.swift` vs `CatalogStore` | Wire to `/api/search` or delete unused client method |
| TD-16 | Low | iOS push stub | `PushRegistration.swift` compiled but not used from views; entitlements empty | `apple/KintampoMarket/Services/PushRegistration.swift` | Remove until APNs is real, or finish registration + privacy labels |
| TD-17 | Low | Native test shape | Regression is custom `swiftc`/`check()` (~90 asserts), not XCTest; `testTargets: []` | `apple/Tests/MobileRegression.swift`, `apple/project.yml` | Keep harness; add XCTest target when UI smoke is needed |
| TD-18 | Low | Capacitor | Android WebView shell loads remote site; no `mobile/ios/`; App Store 4.2 risk documented | `mobile/capacitor.config.ts`, `mobile/README.md` | Prefer Swift apps for portfolio/App Store; keep Capacitor as optional Android experiment |

## Dependency / debt hygiene

- Keep Stripe and Supabase SDKs current; `npm audit` is already in CI (high threshold).
- Prefer extending `lib/` modules over new frameworks.
- Do not introduce a second source of truth for order totals on the client.

## Suggested sequencing

1. Confirm TD-01 fix on staging with webhook replay of a repaired PI (manual).  
2. Inventory reservation / oversell policy (TD-03), then unify phone-order decrement (TD-02).  
3. Stripe event-id dedup (TD-13) and checkout rate limits (TD-14).  
4. Optional Stripe-test E2E job (TD-05) once Actions billing is healthy (TD-06).  
5. Error tracking (TD-07).

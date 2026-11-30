# Web architecture

## Stack

- **Next.js 16** App Router (`app/`)
- **React 19** client components where interactivity is required
- **TypeScript** throughout
- **Tailwind CSS 4** + shared UI primitives (`components/ui`)
- Server-side integrations: Supabase, Stripe, email, optional Upstash

## Application surfaces

| Surface | Routes | Notes |
|---------|--------|-------|
| Storefront | `/`, shop/product/cart/checkout/account/track | Utility-first UI per `AGENTS.md` |
| Staff dashboard | `/admin/*` | Products, orders, customers, shipping, staff, reviews |
| Auth | `/auth/*`, `app/api/auth/*` | Supabase-backed |
| HTTP API | `app/api/**` | JSON handlers; admin under `/api/admin` |

## Layering

```mermaid
flowchart TB
  Pages[Server and Client Components]
  Ctx[React Context: cart / toasts / recently viewed]
  API[Route Handlers]
  Lib[lib domain modules]
  DB[(Supabase)]
  Stripe[Stripe SDK]

  Pages --> Ctx
  Pages --> API
  Pages --> Lib
  API --> Lib
  Lib --> DB
  Lib --> Stripe
```

**Separation of concerns (as implemented):**

- **HTTP adapters** in `app/api/*/route.ts` validate request shape, auth, and map errors to status codes.
- **Domain logic** in `lib/` (pricing, tax, fulfillment, refunds, shipping).
- **Persistence** via Supabase JS client / admin client; transactional commerce writes prefer SQL RPCs.

## State management

- Cart is **client-local** (`context/CartContext.tsx`), not a server cart service.
- Checkout authority is **server-side**: PaymentIntent creation freezes a `checkout_snapshots` payload and recomputes totals from catalog rows.
- Admin session is a **signed cookie**, not only Supabase JWT (`lib/auth/admin-session.ts`).

## Checkout (web)

```mermaid
sequenceDiagram
  participant U as Browser
  participant API as /api/checkout/payment-intent
  participant DB as Supabase
  participant S as Stripe
  participant WH as /api/stripe/webhook
  participant F as fulfillOrderFromPaymentIntent

  U->>API: cart + address + shipping method
  API->>DB: load products (price, tax_class, stock)
  API->>API: computeCheckoutTotals
  API->>DB: insert checkout_snapshots
  API->>S: create PaymentIntent
  API-->>U: client_secret
  U->>S: Payment Element confirm
  S->>WH: payment_intent.succeeded
  WH->>F: fulfill
  F->>DB: create_paid_order_atomic
  F-->>WH: order id
```

Key files:

- `app/api/checkout/payment-intent/route.ts`
- `lib/checkout-totals.ts`
- `lib/tax/sales-tax.ts`
- `lib/orders/fulfill-payment-intent.ts`
- `supabase/migrations/20261122220000_commerce_reliability.sql`

## Admin architecture

- Page guard: `lib/auth/require-admin-page.ts`
- API guard: `lib/auth/require-admin-api.ts` (re-validates staff subjects against `profiles.role`)
- Mutations should enforce same-origin checks via `lib/security/same-origin.ts` where applied
- Login rate limiting when Upstash is configured: `lib/security/login-rate-limit.ts`

## Error handling patterns

- Stripe webhook invalid signature → `400`; missing secret → `503`
- Fulfillment failures → `500` so Stripe retries
- Domain errors generally surface as JSON `{ error: string }` with appropriate HTTP codes
- Post-order email/SMS failures are logged and do not roll back a paid order (`fulfill-payment-intent.ts`)

## Performance notes (observed design)

- Server Components for catalog where possible; client islands for cart/checkout
- Image pipeline uses `sharp`
- No GraphQL batching; REST-ish route handlers and Supabase queries
- Design rules explicitly forbid heavy decorative animation (`AGENTS.md`)

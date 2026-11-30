# System overview

Evidence-based architecture of the Kintampo commerce platform as implemented in `ecommerce-order-management`.

## Context

A single Git repository delivers:

1. A **Next.js** web storefront and staff dashboard  
2. **SwiftUI** customer and staff apps  
3. Shared **Postgres** (Supabase) and **Stripe** payment rails  

There is no microservice mesh and no GraphQL layer.

## Runtime topology

```mermaid
flowchart TB
  subgraph clients [Clients]
    Browser[Browser Next.js UI]
    Market[KintampoMarket iOS]
    Manager[KintampoManager iOS]
  end

  subgraph vercel [Vercel - Next.js]
    Pages[App Router pages]
    API[Route Handlers /api]
    Proxy[proxy.ts + security headers]
  end

  subgraph data [Data and providers]
    SB[(Supabase Postgres + Auth)]
    Stripe[Stripe]
    Mail[Postmark / SMTP]
    Redis[(Upstash Redis optional)]
    Addr[Address providers]
  end

  Browser --> Pages
  Browser --> API
  Market --> API
  Market --> SB
  Manager --> API
  Pages --> Proxy
  API --> SB
  API --> Stripe
  API --> Mail
  API --> Redis
  API --> Addr
  Stripe -->|webhooks| API
```

## Trust boundaries

| Boundary | Rule in code |
|----------|----------------|
| Price / tax / shipping | Server recomputes from DB (`lib/checkout-totals.ts`, `lib/order-pricing.ts`) |
| Payment confirmation | Stripe webhook signature (`app/api/stripe/webhook/route.ts`) |
| Order writes | Service role + RPC; inserts revoked from anon/authenticated on order tables (commerce migration) |
| Staff actions | `requireAdminApi` / admin session (`lib/auth/require-admin-api.ts`) |
| Customer PII | RLS on profiles/orders; staff via admin APIs |

## Primary modules

```mermaid
flowchart LR
  subgraph web [Web]
    UI[app/ + components/]
    CTX[context/ Cart]
  end
  subgraph server [Server lib]
    Pricing[order-pricing / checkout-totals]
    Tax[tax/sales-tax]
    Fulfill[orders/fulfill-*]
    Refund[orders/partial-refund]
    AuthZ[auth/require-admin-*]
  end
  subgraph native [Apple]
    SV[Services CartStore APIClient]
    Mgr[KintampoManager Views]
  end
  UI --> CTX
  UI --> server
  SV --> server
  Mgr --> AuthZ
  Fulfill --> RPC[(create_paid_order_atomic)]
```

## Environments

| Environment | Purpose |
|-------------|---------|
| Local `.env.local` | Dev Supabase + Stripe test |
| Vercel production | Live storefront |
| Playwright CI | Placeholder env for compile + logic tests; browser tests against local server when configured |

Production domain documented in `README.md`: `https://kintampoafricanmarket.com`.

## What this system deliberately is not

- Not a Rails monolith or Rails sidecar  
- Not event-sourced  
- Not multi-region active-active  
- Not a GraphQL BFF  

Those absences are architectural choices for a small retail operation, not incomplete “checklist” items.

# Data flow

Flows below match the current TypeScript, SQL, and Swift call sites. Amounts and statuses are illustrative, not production metrics.

## 1. Authoritative checkout pricing

```mermaid
flowchart LR
  Cart[Client cart lines productId + qty]
  Sanitize[sanitizeCartItems]
  Products[(products price tax_class stock)]
  Totals[computeCheckoutTotals]
  Snap[(checkout_snapshots)]
  PI[Stripe PaymentIntent amount]

  Cart --> Sanitize
  Sanitize --> Products
  Products --> Totals
  Totals --> Snap
  Totals --> PI
```

**Invariant:** PaymentIntent amount comes from server totals, not client-supplied prices (`lib/order-pricing.ts`, `lib/checkout-totals.ts`).

## 2. Tax classification

```mermaid
flowchart TD
  Line[Order line category + optional tax_class]
  Class{tax_class explicit?}
  Exempt[grocery_exempt → no OH tax]
  Taxable[taxable_general / alcohol → taxable]
  Fallback[Category sets FOOD_EXEMPT vs TAXABLE]
  Geo{OH destination or store pickup?}
  Apply[Apply store rate to taxable subtotal]
  Skip[No sales tax]

  Line --> Class
  Class -->|yes| Exempt
  Class -->|yes| Taxable
  Class -->|no| Fallback
  Exempt --> Geo
  Taxable --> Geo
  Fallback --> Geo
  Geo -->|yes| Apply
  Geo -->|no| Skip
```

Implementation: `lib/tax/sales-tax.ts`. Tests: `tests/sales-tax.spec.ts`.

## 3. Payment success → durable order

```mermaid
sequenceDiagram
  participant Stripe
  participant WH as webhook route
  participant F as fulfillOrderFromPaymentIntent
  participant Snap as checkout_snapshots
  participant RPC as create_paid_order_atomic
  participant Ord as orders + order_items + stock

  Stripe->>WH: payment_intent.succeeded + signature
  WH->>F: paymentIntentId
  alt order already has line items
    F-->>WH: created=false
  else needs create or repair
    F->>Stripe: retrieve PI
    F->>Snap: load payload by metadata id
    F->>F: recompute or frozen quote + tax
    F->>RPC: p_order + p_items
    RPC->>Ord: insert/repair + decrement stock_quantity
    F->>Snap: delete snapshot
  end
```

**Idempotency:**

- Unique index on `orders.stripe_payment_intent_id` (where not null)
- RPC returns existing order when items already present
- Webhook returns 500 on fulfill failure to allow Stripe retry

**Repair path:** If an order row exists for the PI but has **zero** `order_items`, fulfillment continues into the RPC instead of returning early (`lib/orders/fulfill-payment-intent.ts`).

## 4. Inventory

| Path | Mechanism |
|------|-----------|
| Stripe PI / Session atomic fulfill | SQL `update products set stock_quantity = greatest(0, …)` inside `create_paid_order_atomic` |
| Phone / staff-created orders | `decrementStockForOrder` optimistic concurrency (read → conditional update → retry) |
| Refund restock | `restock_order_inventory` gated by `inventory_restocked_at` |

Null `stock_quantity` means boolean `in_stock` only (no numeric decrement).

## 5. Partial refund / shortfall

```mermaid
flowchart LR
  Adj[Staff shortage adjustment]
  Calc[partial-refund calculate]
  Cap[Cap at remaining refundable]
  StripeR[Stripe refund API]
  DB[(orders / items updated)]

  Adj --> Calc --> Cap --> StripeR --> DB
```

Logic under test in `tests/partial-refund.spec.ts`; HTTP entry via `app/api/admin/orders/[id]/refund`.

## 6. iOS status polling after PaymentSheet

```mermaid
stateDiagram-v2
  [*] --> Unpaid
  Unpaid --> Processing: payment in flight
  Processing --> Complete: orderId present
  Unpaid --> Retryable: requires_payment_method
  Complete --> [*]: show confirmation / clear cart
  Retryable --> Unpaid: customer retries
```

Decoding rules enforced in `apple/Tests/MobileRegression.swift` (`CheckoutStatusResult`).

## 7. Deployment data path

```mermaid
flowchart LR
  Dev[Developer laptop]
  GH[GitHub ecommerce-order-management]
  Vercel[Vercel production]
  Supa[(Supabase project)]
  StripeL[Stripe live/test]

  Dev -->|git push| GH
  GH -->|deploy| Vercel
  Vercel --> Supa
  Vercel --> StripeL
  StripeL -->|webhooks| Vercel
```

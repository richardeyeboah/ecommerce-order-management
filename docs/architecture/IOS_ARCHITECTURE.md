# iOS architecture

## Delivery model

Native Apple clients live under `apple/` beside the Next.js app. They do **not** replace the website; they call the same deployed backend.

| Target | Bundle purpose | Source root |
|--------|----------------|-------------|
| KintampoMarket | Customer shopping | `apple/KintampoMarket/` |
| KintampoManager | Staff operations | `apple/KintampoManager/` |
| KintampoMarketWatch | Watch companion | `apple/KintampoMarketWatch/` |

Project generation/sync: `apple/project.yml`, `apple/sync_xcode_project.py`, `apple/KintampoMarket.xcodeproj`.

Config: `Config.xcconfig` (from `Config.example.xcconfig`) — Supabase URL/anon key, site URL, Stripe publishable key.

## Layering (customer app)

```mermaid
flowchart TB
  Views[SwiftUI Views]
  Stores[Observable stores: CartStore CatalogStore AccountStores]
  Services[Services: APIClient SupabaseService SessionVault AppRouter]
  Remote[HTTPS: SITE_URL /api and Supabase]

  Views --> Stores
  Stores --> Services
  Services --> Remote
```

**Notable services** (`apple/KintampoMarket/Services/`):

- `APIClient.swift` — typed calls to Next.js routes (checkout status, tracking, admin proxies for manager)
- `SupabaseService.swift` — auth/catalog against Supabase
- `CartStore.swift` — local cart with stock caps (covered in regression tests)
- `SessionVault.swift` — session persistence
- `CatalogStore.swift` / `StorefrontCatalog.swift` — browsing
- `ImageCache.swift` — image performance
- `AppRouter.swift` — navigation coordination

**Models:** `apple/KintampoMarket/Models/` (`Product.swift`, `MoreModels.swift`, …).

## Staff app boundary

`KintampoManager` is a **separate target**. Customer app does not compile staff screens. Staff authenticate with the same admin/staff mechanisms as the web dashboard and call `/api/admin/orders*`. Documented in `apple/README.md`.

## Checkout (iOS)

```mermaid
sequenceDiagram
  participant App as KintampoMarket
  participant API as /api/mobile/checkout/*
  participant S as Stripe PaymentSheet
  participant WH as Stripe webhook / fulfill

  App->>API: POST payment-intent
  API-->>App: client_secret + ids
  App->>S: present PaymentSheet
  S-->>App: result
  App->>API: GET status poll
  Note over WH: webhook creates order server-side
  API-->>App: complete + orderId
```

Rules from `apple/README.md`:

- Do not open Safari hosted checkout for payment.
- Clear cart only after status confirms an order.
- Unresolved payment must not start a second charge (`CheckoutStatusResult` checks in `MobileRegression.swift`).

## Error handling and resilience

- Mockable `URLProtocol` (`MockHTTP`) in tests for network decoding
- Checkout status decoding distinguishes confirmed vs retryable vs non-retryable unpaid states
- Explicit messaging when a store-manager endpoint is not deployed (historical commit / README)

## Testing

| Suite | How | Coverage |
|-------|-----|----------|
| `MobileRegression` | `bash apple/Tests/run.sh` | Cart stock limits, tracking decode, checkout status flags, auth refresh paths |
| Xcode build | CI `xcodebuild` Debug simulator | Compile verification |
| Fixture server | `apple/Tests/fixture-server.cjs` | Local simulator against canned routes |

There is no full XCUITest checkout journey in-repo as of this audit.

## Parity notes (honest)

| Capability | Web | iOS |
|------------|-----|-----|
| Browse / search / cart | Yes | Yes (search is local cached catalog; `/api/search` client method unused) |
| Stripe checkout | Payment Element | PaymentSheet via mobile API (macOS uses WKWebView embed) |
| Staff tools | `/admin` | Manager app (bulk export, product create, announcements stay on web) |
| Push notifications | N/A / email | `PushRegistration` stub unused |
| Capacitor Android | N/A | Remote WebView shell only (`mobile/`); not a second native codebase |
| Bulk admin / CSV / heavy merchandising | Stronger on web | Focused order queue |
| App Store production packaging | N/A | Incomplete per README |

## Follow-up from native audit

Additional evidence from a dedicated native pass: Keychain `SessionVault`, actor-isolated `SupabaseService` refresh coalescing, and Manager `admin_session` cookie + `Origin` header on mutations (`AdminAPI.swift`) are real strengths. Dead `searchProducts` wiring and unused push registration are tracked as TD-15/TD-16.

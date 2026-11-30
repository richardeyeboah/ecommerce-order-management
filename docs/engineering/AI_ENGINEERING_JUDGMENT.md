# AI engineering judgment

This document records **verifiable** AI-assisted engineering practice around this repository. It does not invent chat transcripts, fake benchmarks, or backdated decisions.

## 1. Verifiable evidence of prior AI-assisted development

| Evidence type | What exists | What does **not** exist |
|---------------|-------------|-------------------------|
| Git authorship | Commits and PR merges from human authors (`Richard Effah Yeboah`, others) plus tooling-assisted commits historically associated with Cursor/agent workflows in this project’s development | A checked-in archive of raw AI prompts |
| Commit messages | Commerce reliability series on `reliability/commerce-overhaul` / PR #9: e.g. “Restore fulfillment replay idempotency”, “Preserve legacy checkout fulfillment”, “Preserve tax classifications and legacy refunds”, “Make restock recovery retryable” | Claims that every line was human-typed |
| Review loop pattern | Follow-up commits that correct fulfillment/tax/refund edge cases after an initial overhaul | Fabricated “Codex said X” quotes |
| Product reality | Live storefront and staff tools used by a business | AI usage as a substitute for production verification |

**Interpretation:** AI tools accelerated exploration on a real commerce codebase; follow-up commits show human review of failure modes (idempotency, legacy paths, tax classes).

## 2. Decision record — this audit cycle

### Problem

During repository discovery for portfolio documentation, two conflicting instincts appeared:

1. Expand the stack (Rails, GraphQL, Go, etc.) so a résumé keyword list looks broader.  
2. Investigate whether PaymentIntent fulfillment’s TypeScript early-return correctly cooperates with `create_paid_order_atomic`’s empty-order repair path.

### Requirements and constraints

- Do not fabricate qualifications or add unused frameworks.  
- Prefer correctness for paid orders (money + inventory).  
- Keep a single backend (Next.js + Postgres).  
- Changes must be explainable from source evidence.

### Alternatives considered

| Option | Summary | Trade-offs |
|--------|---------|------------|
| A. Add a Rails or Go service “for portfolio” | New language surface | Duplicates checkout authority; increases ops load; misrepresents architecture; **rejected** |
| B. Document only; leave fulfillment early-return unchanged | Zero code risk | Leaves High severity gap between SQL repair semantics and TS short-circuit; **rejected as sole action** |
| C. Always call RPC even when an order row exists | Maximizes repair | After success, checkout snapshot is deleted — reload would fail on healthy retries; wasteful Stripe/DB work |
| D. Short-circuit only when the existing order already has line items; otherwise fall through to snapshot + RPC repair | Matches SQL intent | Extra `order_items` count query on every webhook; still depends on snapshot for repair payload; **accepted** |

### Independent inspection

Source inspection showed:

```text
fulfill-payment-intent.ts
  if (existingOrder?.id) return early   // previously: any row

create_paid_order_atomic (SQL)
  if order exists AND item_count > 0 → return (idempotent)
  if order exists AND item_count = 0 → insert items + decrement stock
```

The TypeScript path previously prevented the SQL repair branch from ever running on webhook retries.

### Verification

- Logic/regression suite still the authority for pricing/tax/refunds:  
  `PLAYWRIGHT_SKIP_WEBSERVER=1 npx playwright test tests/order-logic.spec.ts tests/partial-refund.spec.ts tests/sales-tax.spec.ts …`
- Fulfillment change is intentionally small and commented in `lib/orders/fulfill-payment-intent.ts`.
- Full Stripe webhook replay against staging remains a **manual** verification item (see TECHNICAL_DEBT TD-01).

### Final decision

1. **Reject** portfolio-driven Rails/GraphQL/Go additions.  
2. **Accept** option D for fulfillment short-circuit.  
3. **Document** the system honestly (TypeScript/React + Swift strengths; no fake stacks).

### Implementation evidence

- Code: `lib/orders/fulfill-payment-intent.ts` (item-count gate before early return)  
- Debt register: `docs/engineering/TECHNICAL_DEBT.md` (TD-01, TD-12)  
- Architecture: `docs/architecture/DATA_FLOW.md` §3  

## 3. How AI was used in this cycle (process)

AI assistance was used to:

- Enumerate routes, migrations, and test inventory quickly  
- Draft Mermaid diagrams that were then checked against real file paths  
- Propose alternative approaches for the fulfillment gap  

Human/engineering judgment retained:

- Refusal to add unrelated languages  
- Cross-checking AI-suggested architecture against `package.json` and migrations  
- Preferring a minimal correctness fix over a rewrite  
- Marking unverified production behaviors as unverified  

## 4. Limitations of AI-assisted development

1. **Hallucinated completeness** — models may describe GraphQL/Rails layers that are not in the tree. Mitigation: inventory from disk (`package.json`, `find`, `rg`).  
2. **Optimistic idempotency** — an AI may assume “unique PaymentIntent ⇒ safe” without reading the empty-order repair path. Mitigation: read SQL and TypeScript together.  
3. **Test theater** — generating many shallow tests that assert mocks, not business rules. Mitigation: keep tax/refund/PDF pure tests as the high-signal suite.  
4. **Secret leakage** — assistants may ask to paste `.env` contents. Mitigation: never commit secrets; rotate if exposed.  
5. **Business context** — AI does not know Ohio tax policy or shop operations unless encoded; category tax sets must stay owner-reviewed (`lib/tax/sales-tax.ts`).

**Human review remains essential** because payment webhooks, inventory, and tax are irreversible customer events. AI can draft; engineers own the merge decision and the production outcome.

## 5. Review loop that shows up in git history

1. Ship a reliability overhaul (atomic fulfill, tax classes).  
2. Find edge cases (legacy sessions, ZIP+4, restock retry, replay).  
3. Fix with small commits that cite the failure mode.  
4. Keep Playwright logic tests green as a gate.

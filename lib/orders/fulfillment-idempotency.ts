/**
 * Webhook retries should avoid reloading deleted checkout snapshots when the
 * order is already complete. Empty shells (0 line items) must not short-circuit
 * so create_paid_order_atomic can repair them.
 */
export function shouldShortCircuitPaidOrderFulfillment(existingItemCount: number | null | undefined): boolean {
  return (existingItemCount ?? 0) > 0
}

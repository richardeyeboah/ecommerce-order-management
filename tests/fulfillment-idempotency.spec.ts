import { test, expect } from '@playwright/test'
import { shouldShortCircuitPaidOrderFulfillment } from '../lib/orders/fulfillment-idempotency'

test.describe('paid order fulfillment short-circuit', () => {
  test('complete orders skip reload', () => {
    expect(shouldShortCircuitPaidOrderFulfillment(1)).toBe(true)
    expect(shouldShortCircuitPaidOrderFulfillment(12)).toBe(true)
  })

  test('empty shells must fall through for repair', () => {
    expect(shouldShortCircuitPaidOrderFulfillment(0)).toBe(false)
    expect(shouldShortCircuitPaidOrderFulfillment(null)).toBe(false)
    expect(shouldShortCircuitPaidOrderFulfillment(undefined)).toBe(false)
  })
})

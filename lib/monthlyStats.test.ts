import { test } from "node:test"
import assert from "node:assert/strict"
import { getRecentMonthKeys } from "./monthlyStats.ts"

test("last 6 months across a year boundary", () => {
  assert.deepEqual(getRecentMonthKeys(new Date(2026, 1, 15), 6), [
    "2025-09", "2025-10", "2025-11", "2025-12", "2026-01", "2026-02",
  ])
})

test("36 months end at the current month", () => {
  const keys = getRecentMonthKeys(new Date(2026, 11, 31), 36)
  assert.equal(keys.length, 36)
  assert.equal(keys[0], "2024-01")
  assert.equal(keys[35], "2026-12")
})

import { test } from "node:test"
import assert from "node:assert/strict"
import { getPresentCategories, sumByPeriodAndCategory } from "./categoryTotals.ts"

const records = [
  { date: "2025-12-31", category: "fuel", amount: 1000 },
  { date: "2026-01-01", category: "fuel", amount: 2000 },
  { date: "2026-01-20", category: "fuel", amount: 3000 },
  { date: "2026-02-10", category: "tax", amount: 4000 },
]

test("sums by month and ignores records outside the range", () => {
  const totals = sumByPeriodAndCategory(records, ["2026-01", "2026-02"])
  assert.deepEqual(totals.map(d => [d.period, d.fuel, d.tax]), [["2026-01", 5000, 0], ["2026-02", 0, 4000]])
})

test("sums by year and keeps years without records as 0", () => {
  const totals = sumByPeriodAndCategory(records, ["2024", "2025", "2026"])
  assert.deepEqual(totals.map(d => [d.period, d.fuel, d.tax]), [["2024", 0, 0], ["2025", 1000, 0], ["2026", 5000, 4000]])
})

test("counts unknown categories as other", () => {
  const [total] = sumByPeriodAndCategory([{ date: "2026-01-01", category: "unknown", amount: 500 }], ["2026"])
  assert.equal(total.other, 500)
})

test("returns only categories with an amount, in defined order", () => {
  const totals = sumByPeriodAndCategory([...records].reverse(), ["2026"])
  assert.deepEqual(getPresentCategories(totals), ["fuel", "tax"])
  assert.deepEqual(getPresentCategories([]), [])
})

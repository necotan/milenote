import { test } from "node:test"
import assert from "node:assert/strict"
import { getYearlyRange } from "./yearlyStats.ts"

const limits = { min: 3, max: 10 }

test("unknown ownership start falls back to the minimum", () => {
  assert.deepEqual(getYearlyRange(2026, null, limits), [2024, 2025, 2026])
})

test("first year of ownership still shows the minimum", () => {
  assert.deepEqual(getYearlyRange(2026, 2026, limits), [2024, 2025, 2026])
})

test("from ownership start to the current year", () => {
  assert.deepEqual(getYearlyRange(2026, 2021, limits), [2021, 2022, 2023, 2024, 2025, 2026])
})

test("drops the oldest years beyond the maximum", () => {
  const years = getYearlyRange(2026, 2010, limits)
  assert.equal(years.length, 10)
  assert.equal(years[0], 2017)
  assert.equal(years[9], 2026)
})

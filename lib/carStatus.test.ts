import { test } from "node:test"
import assert from "node:assert/strict"
import { filterByStatsCars, filterInputCars, filterStatsCars } from "./carStatus.ts"

const cars = [
  { id: "p", status: "pending" as const },
  { id: "a", status: "active" as const },
  { id: "r", status: "archived" as const },
  { id: "x", status: "archived_excluded" as const },
]

test("stats include active and archived cars only", () => {
  assert.deepEqual(filterStatsCars(cars).map(c => c.id), ["a", "r"])
})

test("input allows active cars only", () => {
  assert.deepEqual(filterInputCars(cars).map(c => c.id), ["a"])
})

test("rows of hidden or unknown cars are dropped and order is kept", () => {
  const rows = ["x", "r", "unknown", "a", "p", "r"].map((car_id, n) => ({ car_id, n }))
  assert.deepEqual(filterByStatsCars(rows, cars).map(r => r.n), [1, 3, 5])
  assert.deepEqual(filterByStatsCars(rows, []), [])
})

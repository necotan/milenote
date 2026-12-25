import { test } from "node:test"
import assert from "node:assert/strict"
import { summarizeFuelRecords } from "./fuelStats.ts"

const carFuelTypes = new Map([
  ["gas", "regular"],
  ["diesel", "diesel"],
  ["ev", "ev"],
  ["fcv", "hydrogen"],
])

const fuel = (car_id: string, amount: number, fuel_amount: number | null) =>
  ({ category: "fuel" as const, car_id, amount, fuel_amount })

const empty = { count: 0, amount: 0, cost: 0, avgUnitPrice: 0 }

test("no records gives zeros instead of NaN", () => {
  const { byUnit, co2Emission } = summarizeFuelRecords([], carFuelTypes)
  assert.deepEqual(byUnit, { l: empty, kwh: empty, kg: empty })
  assert.equal(co2Emission, 0)
})

test("splits records by the unit of each car's fuel type", () => {
  const { byUnit } = summarizeFuelRecords(
    [fuel("gas", 5000, 30), fuel("diesel", 1000, 10), fuel("ev", 600, 20), fuel("fcv", 5500, 5)],
    carFuelTypes,
  )
  assert.deepEqual(byUnit.l, { count: 2, amount: 40, cost: 6000, avgUnitPrice: 150 })
  assert.deepEqual(byUnit.kwh, { count: 1, amount: 20, cost: 600, avgUnitPrice: 30 })
  assert.deepEqual(byUnit.kg, { count: 1, amount: 5, cost: 5500, avgUnitPrice: 1100 })
})

test("ignores categories other than fuel", () => {
  const { byUnit } = summarizeFuelRecords(
    [{ category: "highway", car_id: "gas", amount: 2000, fuel_amount: null }],
    carFuelTypes,
  )
  assert.deepEqual(byUnit.l, empty)
})

test("a record without an amount still counts toward count and cost", () => {
  const { byUnit, co2Emission } = summarizeFuelRecords([fuel("gas", 3000, null)], carFuelTypes)
  assert.deepEqual(byUnit.l, { count: 1, amount: 0, cost: 3000, avgUnitPrice: 0 })
  assert.equal(co2Emission, 0)
})

test("CO2 uses the coefficient of each fuel type and is zero for EV and hydrogen", () => {
  const co2 = (car_id: string) => summarizeFuelRecords([fuel(car_id, 1000, 100)], carFuelTypes).co2Emission
  assert.ok(Math.abs(co2("gas") - 232) < 1e-9)
  assert.ok(Math.abs(co2("diesel") - 262) < 1e-9)
  assert.equal(co2("ev"), 0)
  assert.equal(co2("fcv"), 0)
})

test("a car with no fuel type is treated as gasoline", () => {
  const { byUnit, co2Emission } = summarizeFuelRecords([fuel("unset", 1500, 10)], carFuelTypes)
  assert.equal(byUnit.l.count, 1)
  assert.ok(Math.abs(co2Emission - 23.2) < 1e-9)
})

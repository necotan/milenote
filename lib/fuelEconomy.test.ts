import { test } from "node:test"
import assert from "node:assert/strict"
import { averageFuelEconomy, calcFuelEconomySegments, catalogToEconomy } from "./fuelEconomy.ts"

type Input = Parameters<typeof calcFuelEconomySegments>[0]
type RecordInput = Input["records"][number]

const car = { id: "c", purchase_date: null, purchase_odo: 0 }

function fill(date: string, odo: number, amount: number | string | null, fill_type: RecordInput["fill_type"] = "full"): RecordInput {
  return { car_id: "c", category: "fuel", date, created_at: `${date}T00:00:00Z`, odo_at_record: odo, fuel_amount: amount, fill_type }
}

function calc(records: RecordInput[], options: Partial<Input> = {}) {
  return calcFuelEconomySegments({ car, records, odoLogs: [], catalogEconomy: null, ...options })
}

/** 1区間 300km で、指定した燃費になる満タン給油を並べる */
function fillsWithEconomies(economies: number[]): RecordInput[] {
  const day = (i: number) => new Date(Date.UTC(2026, 0, 1 + i * 7)).toISOString().slice(0, 10)
  return [fill(day(0), 10000, 30), ...economies.map((e, i) => fill(day(i + 1), 10000 + (i + 1) * 300, 300 / e))]
}

const economies = (records: RecordInput[], options?: Partial<Input>) => calc(records, options).map(s => s.economy)
const outliers = (values: number[], catalogEconomy: number | null = null) =>
  calc(fillsWithEconomies(values), { catalogEconomy }).flatMap((s, i) => s.isOutlier ? [i] : [])

test("partial fills are added up to the next full fill", () => {
  const segments = calc([fill("2026-01-01", 10000, 30), fill("2026-01-10", 10300, "20", "fixed_volume"), fill("2026-01-20", 10675, 25)])
  assert.deepEqual(segments, [
    { startDate: "2026-01-01", endDate: "2026-01-20", distance: 675, fuel: 45, economy: 15, isOutlier: false },
  ])
})

test("fewer than two full fills gives no segment", () => {
  assert.deepEqual(calc([]), [])
  assert.deepEqual(calc([fill("2026-01-01", 10000, 30), fill("2026-01-10", 10300, 20, "fixed_amount")]), [])
})

test("input order and other cars do not affect the result", () => {
  const other = { ...fill("2026-01-05", 10100, 10), car_id: "other" }
  assert.deepEqual(economies([fill("2026-01-10", 10300, 20), other, fill("2026-01-01", 10000, 30)]), [15])
})

test("a segment with an unknown amount is dropped and the next one is kept", () => {
  assert.deepEqual(economies([
    fill("2026-01-01", 10000, 30), fill("2026-01-05", 10100, null, null),
    fill("2026-01-10", 10300, 20), fill("2026-01-20", 10600, 30),
  ]), [10])
})

test("an estimated odometer is not used as a boundary", () => {
  const highway = { ...fill("2026-01-05", 10200, null, null), category: "highway" }
  const records = [fill("2026-01-01", 10000, 30), highway, fill("2026-01-10", 10200, 20), fill("2026-01-20", 10600, 20)]
  assert.deepEqual(economies(records), [15])

  const withoutHighway = records.filter(r => r !== highway)
  assert.deepEqual(economies(withoutHighway, { odoLogs: [{ car_id: "c", date: "2026-01-05", odo: 10200 }] }), [15])
})

test("the same odometer recorded later on the same day does not make a fill estimated", () => {
  const parking = { ...fill("2026-01-10", 10300, null, null), category: "parking" }
  const laterParking = { ...parking, date: "2026-01-11" }
  assert.deepEqual(economies([fill("2026-01-01", 10000, 30), fill("2026-01-10", 10300, 20), parking, laterParking]), [15])
})

test("an inflated odometer on an old date does not make a later fill estimated", () => {
  const inflated = { ...fill("2025-12-01", 10300, null, null), category: "parking" }
  assert.deepEqual(economies([inflated, fill("2026-01-01", 10000, 30), fill("2026-01-10", 10300, 20)]), [15])
})

test("a second fill at the same odometer is merged into the next segment", () => {
  assert.deepEqual(economies([
    fill("2026-01-01", 10000, 30), fill("2026-01-01", 10000, 10), fill("2026-01-20", 10600, 30),
  ]), [15])
})

test("a decreasing odometer restarts from the lower value", () => {
  assert.deepEqual(economies([
    fill("2026-01-01", 10000, 30), fill("2026-01-10", 9000, 20), fill("2026-01-20", 9300, 20),
  ]), [15])
})

test("catalog value finds outliers even with few segments", () => {
  assert.deepEqual(outliers([15, 30]), [])
  assert.deepEqual(outliers([15, 32, 5], 20), [1, 2])
})

test("a highway trip above the catalog value is kept", () => {
  assert.deepEqual(outliers([11.7, 11.2, 16.6, 12.4, 8.5], 12.4), [])
})

test("usual economy finds a missed fill that the catalog value cannot", () => {
  assert.deepEqual(outliers([10, 11, 20, 10], 20), [])
  assert.deepEqual(outliers([10, 11, 20, 10, 9], 20), [2])
})

test("catalog value still applies when missed fills distort the usual economy", () => {
  assert.deepEqual(outliers([32, 32, 17, 32, 32], 20), [0, 1, 3, 4])
})

test("a lasting change in economy is not treated as outliers", () => {
  assert.deepEqual(outliers([...Array(12).fill(10), ...Array(12).fill(18)]), [])
})

test("average is total distance over total fuel without outliers", () => {
  const segment = { startDate: "2026-01-01", endDate: "2026-01-10", isOutlier: false }
  assert.equal(averageFuelEconomy([
    { ...segment, distance: 100, fuel: 10, economy: 10 },
    { ...segment, distance: 600, fuel: 30, economy: 20 },
    { ...segment, distance: 900, fuel: 10, economy: 90, isOutlier: true },
  ]), 17.5)
  assert.equal(averageFuelEconomy([]), null)
})

test("EV catalog value is converted from Wh/km", () => {
  assert.equal(catalogToEconomy(125, "kwh"), 8)
  assert.equal(catalogToEconomy(20, "l"), 20)
  assert.equal(catalogToEconomy(null, "l"), null)
  assert.equal(catalogToEconomy(0, "kwh"), null)
})

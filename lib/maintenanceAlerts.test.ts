import { test } from "node:test"
import assert from "node:assert/strict"
import { DEFAULT_MAINT_SETTINGS, generateMaintAlerts } from "./maintenanceAlerts.ts"
import { MAINT_CATEGORIES, MAINT_TYPE_CATEGORY, SUB_CATEGORIES } from "./subcategories.ts"

const settings = { vehicle_inspection: DEFAULT_MAINT_SETTINGS.vehicle_inspection }

function inspectionAlert(carExpiry: string | null, records: { date: string; expiry: string | null }[], now: Date) {
  const car = { id: "c", name: "car", current_odo: 1000, inspection_expiry_date: carExpiry }
  const rows = records.map(r => ({
    car_id: "c", sub_category: "vehicle_inspection", date: r.date, odo_at_record: 0, inspection_expiry_date: r.expiry,
  }))
  return generateMaintAlerts([car], rows, settings, { now })[0]
}

test("inspection without any expiry date is unrecorded", () => {
  const now = new Date(2026, 0, 10)
  assert.equal(inspectionAlert(null, [], now).hasRecord, false)
  assert.equal(inspectionAlert(null, [{ date: "2025-01-10", expiry: null }], now).hasRecord, false)
})

test("car expiry date alone produces an alert", () => {
  const alert = inspectionAlert("2026-07-10", [], new Date(2026, 0, 10))
  assert.ok(alert.hasRecord)
  assert.equal(alert.expiryDate, "2026-07-10")
  assert.equal(alert.monthsPassed, null)
  assert.deepEqual([alert.unit, alert.value, alert.isOver], ["months", 6, false])
})

test("the later of car and record expiry dates is used", () => {
  const now = new Date(2026, 0, 10)
  const records = [{ date: "2025-07-10", expiry: "2027-07-10" }]
  const byRecord = inspectionAlert("2025-07-20", records, now)
  assert.ok(byRecord.hasRecord)
  assert.equal(byRecord.expiryDate, "2027-07-10")
  assert.equal(byRecord.monthsPassed, 6)

  const byCar = inspectionAlert("2028-01-10", records, now)
  assert.ok(byCar.hasRecord)
  assert.equal(byCar.expiryDate, "2028-01-10")
  assert.equal(byCar.monthsPassed, null)
})

test("inspection becomes urgent two months before expiry", () => {
  const before = inspectionAlert("2026-07-10", [], new Date(2026, 4, 9))
  const from = inspectionAlert("2026-07-10", [], new Date(2026, 4, 10))
  assert.ok(before.hasRecord && from.hasRecord)
  assert.equal(before.isUrgent, false)
  assert.equal(from.isUrgent, true)
})

test("inspection is overdue from the day after expiry", () => {
  const onDay = inspectionAlert("2026-07-10", [], new Date(2026, 6, 10))
  const after = inspectionAlert("2026-07-10", [], new Date(2026, 6, 11))
  assert.ok(onDay.hasRecord && after.hasRecord)
  assert.equal(onDay.isOver, false)
  assert.equal(after.isOver, true)
})

test("alert items, default settings and record categories cover the same slugs", () => {
  const items = MAINT_CATEGORIES.flatMap(c => c.items).sort()
  assert.deepEqual(items, Object.keys(DEFAULT_MAINT_SETTINGS).sort())
  assert.deepEqual(items, Object.keys(MAINT_TYPE_CATEGORY).sort())
  for (const item of items) {
    assert.ok((SUB_CATEGORIES[MAINT_TYPE_CATEGORY[item]] as string[]).includes(item), item)
  }
})

function oilAlert(currentOdo: number, now: Date) {
  const car = { id: "c", name: "car", current_odo: currentOdo, inspection_expiry_date: null }
  const record = { car_id: "c", sub_category: "oil_change", date: "2026-01-10", odo_at_record: 10000 }
  const alert = generateMaintAlerts([car], [record], { oil_change: { km: 5000, months: 6 } }, { now })[0]
  assert.ok(alert.hasRecord)
  return [alert.unit, alert.value, alert.isOver, alert.isUrgent]
}

test("distance is shown while the period has not passed", () => {
  assert.deepEqual(oilAlert(12000, new Date(2026, 6, 9)), ["km", 3000, false, false])
  assert.deepEqual(oilAlert(15500, new Date(2026, 6, 9)), ["km", 500, true, true])
})

test("period is shown once it has passed even if distance remains", () => {
  assert.deepEqual(oilAlert(12000, new Date(2026, 6, 10)), ["days", 0, false, true])
  assert.deepEqual(oilAlert(12000, new Date(2026, 6, 11)), ["days", 1, true, true])
  assert.deepEqual(oilAlert(12000, new Date(2026, 9, 10)), ["months", 3, true, true])
})

test("the more exceeded of distance and period is shown when both have passed", () => {
  assert.deepEqual(oilAlert(20000, new Date(2026, 6, 20)), ["km", 5000, true, true])
  assert.deepEqual(oilAlert(15100, new Date(2027, 0, 10)), ["months", 6, true, true])
})

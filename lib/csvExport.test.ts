import { test } from "node:test"
import assert from "node:assert/strict"
import { recordsToCsv, type ExportRecord } from "./csvExport.ts"

const base: ExportRecord = {
  date: "2026-01-10", category: "maintenance", sub_category: null, amount: 1000, odo_at_record: null,
  fuel_amount: null, fuel_unit_price: null, fill_type: null,
  entry_ic: null, exit_ic: null, interval_months: null, inspection_expiry_date: null, includes_compulsory_insurance: false,
  shop_name: null, memo: null, cars: { name: "car", fuel_type: null },
}

// 見出しは翻訳キーのまま出力されるので、列をキーで引ける
function exportRow(record: Partial<ExportRecord>): Record<string, string> {
  const [header, row] = recordsToCsv([{ ...base, ...record }], key => key).split("\r\n").map(line => line.split(","))
  assert.equal(row.length, header.length)
  return Object.fromEntries(header.map((key, i) => [key.replace("mypage.export_col_", ""), row[i]]))
}

test("highway interchanges are exported", () => {
  const row = exportRow({ category: "highway", entry_ic: "A", exit_ic: "=B" })
  assert.equal(row.entry_ic, "A")
  assert.equal(row.exit_ic, "'=B")
})

test("inspection expiry and compulsory insurance are exported", () => {
  const inspection = { sub_category: "vehicle_inspection", inspection_expiry_date: "2028-01-10" }
  const included = exportRow({ ...inspection, includes_compulsory_insurance: true })
  assert.equal(included.inspection_expiry_date, "2028/01/10")
  assert.equal(included.includes_compulsory_insurance, "mypage.export_yes")
  assert.equal(exportRow(inspection).includes_compulsory_insurance, "mypage.export_no")
})

test("periodic inspection interval is exported", () => {
  assert.equal(exportRow({ sub_category: "periodic_inspection", interval_months: 3 }).interval_months, "3")
  assert.equal(exportRow({ sub_category: "periodic_inspection" }).interval_months, "")
})

test("inspection columns are empty for other records", () => {
  const row = exportRow({ sub_category: "oil_change" })
  assert.equal(row.inspection_expiry_date, "")
  assert.equal(row.includes_compulsory_insurance, "")
})

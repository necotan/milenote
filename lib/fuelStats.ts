import type { FuelTypeSlug, FuelUnit } from "@/lib/fuelTypes"
import type { CarRecord } from "@/lib/types"
import { getFuelUnit } from "./fuelTypes.ts"

export type FuelSummary = {
  count: number
  amount: number
  cost: number
  avgUnitPrice: number
}

// 燃料種別ごとのCO₂排出係数 (kg-CO₂/L)
// EV・FCV(水素)は走行時排出ゼロ、その他/未設定はガソリン相当として扱う
const CO2_COEFFICIENT: Record<string, number> = {
  regular: 2.32,
  premium: 2.32,
  diesel: 2.62,
  ev: 0,
  hydrogen: 0,
  other: 2.32,
} satisfies Record<FuelTypeSlug, number>
const CO2_COEFFICIENT_DEFAULT = 2.32

/**
 * 給油カテゴリの記録を、車の燃料種別から決まる単位(L / kWh / kg)ごとに集計する
 * 車のステータスでは絞り込まないため、集計対象の車の記録だけを渡すこと
 */
export function summarizeFuelRecords(
  records: Pick<CarRecord, "category" | "car_id" | "amount" | "fuel_amount">[],
  carFuelTypes: ReadonlyMap<string, string>,
): { byUnit: Record<FuelUnit, FuelSummary>; co2Emission: number } {
  const byUnit: Record<FuelUnit, FuelSummary> = {
    l: { count: 0, amount: 0, cost: 0, avgUnitPrice: 0 },
    kwh: { count: 0, amount: 0, cost: 0, avgUnitPrice: 0 },
    kg: { count: 0, amount: 0, cost: 0, avgUnitPrice: 0 },
  }
  let co2Emission = 0

  for (const r of records) {
    if (r.category !== "fuel") continue
    const fuelType = carFuelTypes.get(r.car_id)
    const amount = parseFloat(String(r.fuel_amount)) || 0
    const summary = byUnit[getFuelUnit(fuelType)]
    summary.count += 1
    summary.amount += amount
    summary.cost += r.amount
    co2Emission += amount * (CO2_COEFFICIENT[fuelType ?? ""] ?? CO2_COEFFICIENT_DEFAULT)
  }

  for (const summary of Object.values(byUnit)) {
    if (summary.amount > 0) summary.avgUnitPrice = summary.cost / summary.amount
  }
  return { byUnit, co2Emission }
}

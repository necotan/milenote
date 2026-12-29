import type { FuelUnit } from "@/lib/fuelTypes"
import type { Car, CarRecord, OdoLog } from "@/lib/types"
import { getFuelUnit } from "./fuelTypes.ts"

type EconomyCar = Pick<Car, "id" | "purchase_date" | "purchase_odo">
type EconomyRecord = Pick<CarRecord, "car_id" | "category" | "date" | "created_at" | "odo_at_record" | "fuel_amount" | "fill_type">
type EconomyOdoLog = Pick<OdoLog, "car_id" | "date" | "odo">

/** 満タンから次の満タンまでの1区間。燃費は km/L、km/kWh、km/kg のいずれか（車の燃料種別で決まる） */
export type FuelEconomySegment = {
  startDate: string
  endDate: string
  distance: number
  fuel: number
  economy: number
  /** 給油の記録漏れなどが疑われる値。平均やグラフには含めない */
  isOutlier: boolean
}

// 給油を1回記録し忘れると燃費は約2倍に見える。倍率は、季節などによる変動を残しつつそれを除ける値にしている
// 高速中心の区間はカタログ値の1.3倍を超えることがある
const CATALOG_RATIO = { min: 0.3, max: 1.5 }
const USUAL_RATIO = { min: 0.5, max: 1.6 }

// 区間が少ないと、中央値そのものが外れ値になりやすい
const USUAL_MIN_SEGMENTS = 5
// 使い方が変わって燃費が変化した後の値を除外し続けないよう、時期の近い区間だけと比べる
const USUAL_WINDOW = 9

/** カタログ値を燃費（km/L、km/kWh、km/kg）に揃える。EVのカタログ値は Wh/km で渡すこと。未登録なら null */
export function catalogToEconomy(catalogValue: number | null, unit: FuelUnit): number | null {
  if (!catalogValue || catalogValue <= 0) return null
  return unit === "kwh" ? 1000 / catalogValue : catalogValue
}

function median(values: number[]): number {
  const sorted = [...values].sort((a, b) => a - b)
  const mid = Math.floor(sorted.length / 2)
  return sorted.length % 2 === 1 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2
}

function isOutOfRange(value: number, base: number, ratio: { min: number; max: number }): boolean {
  return value > base * ratio.max || value < base * ratio.min
}

/**
 * 走行距離を空欄で保存した記録には、直前に分かっている距離がそのまま入る（lib/odoEstimate.ts）
 * 給油までに車は動いているはずなので、前日以前の距離と同じ値なら推定値とみなす
 */
function findEstimatedOdoRecords(car: EconomyCar, carRecords: EconomyRecord[], odoLogs: EconomyOdoLog[]): Set<EconomyRecord> {
  const anchors: { date: string; odo: number; record?: EconomyRecord }[] = [
    ...carRecords.map(r => ({ date: r.date, odo: r.odo_at_record, record: r })),
    ...odoLogs.filter(l => l.car_id === car.id).map(l => ({ date: l.date, odo: l.odo })),
  ]
  if (car.purchase_date && car.purchase_odo > 0) anchors.push({ date: car.purchase_date, odo: car.purchase_odo })

  const byDate = new Map<string, typeof anchors>()
  for (const anchor of anchors) {
    const bucket = byDate.get(anchor.date)
    if (bucket) bucket.push(anchor)
    else byDate.set(anchor.date, [anchor])
  }
  const days = [...byDate.keys()].sort().map(date => byDate.get(date)!)

  // 過去の不具合で古い日付に後の距離が入っていることがあるため、推定と同じく、後の日付にもっと小さい距離があるものは比較に使わない
  const minOdoAfter = new Array<number>(days.length).fill(Infinity)
  for (let i = days.length - 2; i >= 0; i--) {
    minOdoAfter[i] = Math.min(minOdoAfter[i + 1], ...days[i + 1].map(a => a.odo))
  }

  const estimated = new Set<EconomyRecord>()
  const earlierOdos = new Set<number>()
  days.forEach((day, i) => {
    for (const { odo, record } of day) {
      if (record && earlierOdos.has(odo)) estimated.add(record)
    }
    for (const { odo } of day) {
      if (odo <= minOdoAfter[i]) earlierOdos.add(odo)
    }
  })
  return estimated
}

function markOutliers(segments: Omit<FuelEconomySegment, "isOutlier">[], catalogEconomy: number | null): FuelEconomySegment[] {
  return segments.map((segment, i) => {
    const offCatalog = catalogEconomy !== null && isOutOfRange(segment.economy, catalogEconomy, CATALOG_RATIO)

    let offUsual = false
    if (segments.length >= USUAL_MIN_SEGMENTS) {
      const lastStart = Math.max(0, segments.length - USUAL_WINDOW)
      const start = Math.min(Math.max(0, i - Math.floor(USUAL_WINDOW / 2)), lastStart)
      const nearby = segments.slice(start, start + USUAL_WINDOW).map(s => s.economy)
      offUsual = isOutOfRange(segment.economy, median(nearby), USUAL_RATIO)
    }
    return { ...segment, isOutlier: offCatalog || offUsual }
  })
}

/**
 * 1台分の燃費を満タン法で区間ごとに計算し、古い順に返す
 * 期間で絞るときは、全期間の記録を渡した結果を endDate で絞ること（先に記録を絞ると境目の区間が欠ける）
 * @param records 給油以外も含めた記録。走行距離が推定値かどうかの判定に使う
 * @param catalogEconomy catalogToEconomy で揃えた値
 */
export function calcFuelEconomySegments({ car, records, odoLogs, catalogEconomy }: {
  car: EconomyCar
  records: EconomyRecord[]
  odoLogs: EconomyOdoLog[]
  catalogEconomy: number | null
}): FuelEconomySegment[] {
  const carRecords = records.filter(r => r.car_id === car.id)
  const estimatedOdoRecords = findEstimatedOdoRecords(car, carRecords, odoLogs)
  const fills = carRecords
    .filter(r => r.category === "fuel")
    .sort((a, b) =>
      a.date.localeCompare(b.date) || a.odo_at_record - b.odo_at_record || a.created_at.localeCompare(b.created_at))

  const segments: Omit<FuelEconomySegment, "isOutlier">[] = []
  let start: EconomyRecord | null = null
  let fuel = 0
  let hasUnknownFuel = false

  for (const fill of fills) {
    const amount = Number(fill.fuel_amount)
    if (amount > 0) fuel += amount
    else hasUnknownFuel = true

    // 区切りにできない給油は、量だけを足して次の満タンまでまとめる
    if (fill.fill_type !== "full" || estimatedOdoRecords.has(fill)) continue
    if (start && fill.odo_at_record === start.odo_at_record) continue

    if (start && !hasUnknownFuel && fill.odo_at_record > start.odo_at_record) {
      const distance = fill.odo_at_record - start.odo_at_record
      segments.push({ startDate: start.date, endDate: fill.date, distance, fuel, economy: distance / fuel })
    }
    start = fill
    fuel = 0
    hasUnknownFuel = false
  }

  return markOutliers(segments, catalogEconomy)
}

/** 外れ値を除いた平均燃費（合計距離 / 合計給油量）。有効な区間がなければ null */
export function averageFuelEconomy(segments: FuelEconomySegment[]): number | null {
  let distance = 0
  let fuel = 0
  for (const segment of segments) {
    if (segment.isOutlier) continue
    distance += segment.distance
    fuel += segment.fuel
  }
  return fuel > 0 ? distance / fuel : null
}

/** 給油の記録がある車を、最後に給油した日が新しい順に返す */
export function getFueledCars<T extends Pick<Car, "id">>(cars: T[], records: Pick<CarRecord, "car_id" | "category" | "date">[]): T[] {
  const lastFillDates = new Map<string, string>()
  for (const r of records) {
    if (r.category !== "fuel") continue
    const last = lastFillDates.get(r.car_id)
    if (!last || r.date > last) lastFillDates.set(r.car_id, r.date)
  }
  return cars
    .filter(c => lastFillDates.has(c.id))
    .sort((a, b) => lastFillDates.get(b.id)!.localeCompare(lastFillDates.get(a.id)!))
}

/** 1台分の燃費を、車に登録されたカタログ燃費も使ってまとめて計算する。全期間・全カテゴリの記録を渡すこと */
export function getCarFuelEconomy(
  car: EconomyCar & Pick<Car, "fuel_type" | "catalog_fuel_economy">,
  records: EconomyRecord[],
  odoLogs: EconomyOdoLog[],
) {
  const catalogEconomy = catalogToEconomy(car.catalog_fuel_economy, getFuelUnit(car.fuel_type))
  const segments = calcFuelEconomySegments({ car, records, odoLogs, catalogEconomy })
  return { segments, average: averageFuelEconomy(segments) }
}

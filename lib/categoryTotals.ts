import type { CarRecord } from "@/lib/types"

/** 積み上げ棒グラフの下から順、凡例の左からの順 */
export const CATEGORY_KEYS = ["fuel", "maintenance", "inspection", "repair", "custom", "carwash", "highway", "tax", "insurance", "other"] as const
export type CategoryKey = typeof CATEGORY_KEYS[number]

export type CategoryTotals = { period: string } & Record<CategoryKey, number>

const normalizeCategoryKey = (cat: string): CategoryKey =>
  (CATEGORY_KEYS as readonly string[]).includes(cat) ? (cat as CategoryKey) : "other"

/**
 * 期間ごとに、カテゴリ別の合計金額を periods の順で返す。
 * periods は記録の日付(YYYY-MM-DD)の先頭と比べるため、すべて同じ形式(YYYY または YYYY-MM)で渡す。含まれない期間の記録は無視する。
 */
export function sumByPeriodAndCategory(
  records: Pick<CarRecord, "date" | "category" | "amount">[],
  periods: string[],
): CategoryTotals[] {
  const totals = periods.map((period): CategoryTotals => ({
    period,
    fuel: 0, maintenance: 0, inspection: 0, repair: 0, custom: 0, carwash: 0, highway: 0, tax: 0, insurance: 0, other: 0,
  }))
  const byPeriod = new Map(totals.map(d => [d.period, d]))
  const periodLength = periods[0]?.length ?? 0
  records.forEach(r => {
    const found = byPeriod.get(r.date.substring(0, periodLength))
    if (found) found[normalizeCategoryKey(r.category)] += r.amount
  })
  return totals
}

export function getPresentCategories(totals: CategoryTotals[]): CategoryKey[] {
  return CATEGORY_KEYS.filter(cat => totals.some(d => d[cat] > 0))
}

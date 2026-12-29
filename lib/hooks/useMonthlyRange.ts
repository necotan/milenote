import { useCallback, useEffect, useState } from "react"

export type MonthlyRange = "6m" | "1y" | "2y" | "3y"
export const MONTHLY_RANGE_MONTHS: Record<MonthlyRange, number> = { "6m": 6, "1y": 12, "2y": 24, "3y": 36 }

const isMonthlyRange = (v: string | null): v is MonthlyRange => v !== null && v in MONTHLY_RANGE_MONTHS

/** タブを切り替えるとカードは破棄されるため、カードの中ではなくページで呼ぶ。中で呼ぶと、戻るたびに初期値のグラフが一瞬出る */
export function useMonthlyRange(storageKey: string, defaultRange: MonthlyRange) {
  const [range, setRange] = useState<MonthlyRange>(defaultRange)

  // SSR の初期HTMLと一致させるため、保存済みの値はマウント後に反映する
  useEffect(() => {
    const saved = localStorage.getItem(storageKey)
    // eslint-disable-next-line react-hooks/set-state-in-effect
    if (isMonthlyRange(saved)) setRange(saved)
  }, [storageKey])

  const selectRange = useCallback((next: MonthlyRange) => {
    setRange(next)
    localStorage.setItem(storageKey, next)
  }, [storageKey])

  return { range, selectRange }
}

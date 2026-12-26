import { useCallback, useMemo, useState } from "react"
import { toISODate } from "@/lib/date/calendar"

export type PeriodPreset = "3m" | "1y" | "year" | "all" | "custom"

export type PeriodFilterState<T> = {
  preset: PeriodPreset
  /** 画面に表示する開始日。preset が "all" のときは最も古い記録の日付 */
  start: string
  end: string
  filteredRecords: T[]
  /** 絞り込み範囲が変わったときだけ変わる値。グラフの再マウントに使う */
  rangeKey: string
  selectPreset: (p: PeriodPreset) => void
  changeStart: (v: string) => void
  changeEnd: (v: string) => void
}

/** 戻り値は内容が変わらない限り同じ参照なので、memo 化したグラフにそのまま渡せる */
export function usePeriodFilter<T extends { date: string }>(records: T[]): PeriodFilterState<T> {
  const [preset, setPreset] = useState<PeriodPreset>("all")
  const [customStart, setCustomStart] = useState("")
  const [customEnd, setCustomEnd] = useState("")

  const todayStr = toISODate(new Date())
  const threeMonthsAgoStr = (() => {
    const now = new Date()
    return toISODate(new Date(now.getFullYear(), now.getMonth() - 3, now.getDate()))
  })()
  const oneYearAgoStr = (() => {
    const now = new Date()
    return toISODate(new Date(now.getFullYear() - 1, now.getMonth(), now.getDate()))
  })()
  const yearStartStr = `${new Date().getFullYear()}-01-01`
  const minRecordDate = useMemo(
    () => records.reduce((min, r) => (!min || r.date < min ? r.date : min), "") || todayStr,
    [records, todayStr],
  )

  const start = preset === "3m" ? threeMonthsAgoStr
    : preset === "1y" ? oneYearAgoStr
    : preset === "year" ? yearStartStr
    : preset === "all" ? minRecordDate
    : customStart
  const end = preset === "custom" ? customEnd : todayStr

  const filterStart = preset === "all" ? "" : start
  const filterEnd = preset === "all" ? "" : end

  const selectPreset = useCallback((p: PeriodPreset) => {
    if (p === "custom" && preset !== "custom") {
      setCustomStart(start)
      setCustomEnd(end)
    }
    setPreset(p)
  }, [preset, start, end])

  const changeStart = useCallback((v: string) => {
    if (preset !== "custom") {
      setCustomEnd(end)
      setPreset("custom")
    }
    setCustomStart(v)
  }, [preset, end])
  const changeEnd = useCallback((v: string) => {
    if (preset !== "custom") {
      setCustomStart(start)
      setPreset("custom")
    }
    setCustomEnd(v)
  }, [preset, start])

  // 月別/年別のグラフ種別トグルなど無関係な再レンダーで参照が変わらないよう useMemo で固定する
  const filteredRecords = useMemo(() => records.filter(r => {
    if (filterStart && r.date < filterStart) return false
    if (filterEnd && r.date > filterEnd) return false
    return true
  }), [records, filterStart, filterEnd])

  const rangeKey = `${filterStart}|${filterEnd}`

  return useMemo(
    () => ({ preset, start, end, filteredRecords, rangeKey, selectPreset, changeStart, changeEnd }),
    [preset, start, end, filteredRecords, rangeKey, selectPreset, changeStart, changeEnd],
  )
}

import { memo, useCallback, useMemo } from "react"
import { CalendarDays } from "lucide-react"
import { CategoryBarChart } from "@/components/CategoryBarChart"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { getPresentCategories, sumByPeriodAndCategory } from "@/lib/categoryTotals"
import { useTranslation } from "@/lib/i18n"
import type { Car, CarRecord } from "@/lib/types"
import { getOwnershipStartYear, getYearlyRange, getYearRowState } from "@/lib/yearlyStats"

// スマホ幅でも年ラベルが重ならない上限
const YEARLY_RANGE_LIMITS = { min: 3, max: 10 }

const formatTick = (year: string) => year

type YearlyTrendCardProps = {
  /** 統計の対象にする車だけを渡す */
  cars: Car[]
  /** cars の記録だけを渡す */
  records: CarRecord[]
  colors: Record<string, { color: string }>
}

export const YearlyTrendCard = memo(function YearlyTrendCard({ cars, records, colors }: YearlyTrendCardProps) {
  const { t } = useTranslation()
  const currentYear = new Date().getFullYear()

  const ownershipStartYear = useMemo(() => getOwnershipStartYear(cars, records), [cars, records])
  const years = useMemo(
    () => getYearlyRange(currentYear, ownershipStartYear, YEARLY_RANGE_LIMITS),
    [currentYear, ownershipStartYear],
  )
  const data = useMemo(() => sumByPeriodAndCategory(records, years.map(String)), [records, years])
  const categories = useMemo(() => getPresentCategories(data), [data])

  // 表示中の最も古い年の前年比も出せるよう、表示範囲に限らず全記録から年合計を作る
  const yearlyTotals = useMemo(() => {
    const totals = new Map<number, number>()
    records.forEach(r => {
      const year = parseInt(r.date.substring(0, 4), 10)
      totals.set(year, (totals.get(year) ?? 0) + r.amount)
    })
    return totals
  }, [records])

  // 新しい年が上
  const tableRows = useMemo(
    () => years
      .map(year => ({ year, ...getYearRowState(year, ownershipStartYear, yearlyTotals) }))
      .reverse(),
    [years, ownershipStartYear, yearlyTotals],
  )

  const formatTooltipLabel = useCallback((year: string) => t("common.year_suffix", { year }), [t])

  return (
    <Card className="border-none bg-white dark:bg-card">
      <CardHeader className="p-4 pb-3">
        <CardTitle className="text-sm font-bold pl-4 text-slate-600 dark:text-muted-foreground">
          {t("stats.yearly_trend")}
        </CardTitle>
      </CardHeader>
      <CardContent className="px-2 pb-4 pt-0">
        {records.length === 0 ? (
          <div className="h-64 w-full flex flex-col items-center justify-center text-slate-300 dark:text-muted-foreground gap-2">
            <CalendarDays size={40} strokeWidth={1.5} />
            <p className="text-sm font-medium">{t("stats.no_data")}</p>
          </div>
        ) : (
        <>
        <div className="h-64 w-full">
          <CategoryBarChart
            key={`${categories.length}|${data.length}`}
            data={data}
            categories={categories}
            colors={colors}
            formatTick={formatTick}
            formatTooltipLabel={formatTooltipLabel}
          />
        </div>
        <div className="mt-4 px-2">
          <table className="w-full">
            <thead>
              <tr className="border-b border-slate-100 dark:border-border/50 text-[11px] font-bold text-slate-500 dark:text-muted-foreground">
                <th className="pb-2.5 pr-3 text-left font-bold">{t("stats.col_year")}</th>
                <th className="pb-2.5 px-3 text-right font-bold">{t("stats.total")}</th>
                <th className="pb-2.5 pl-3 text-right font-bold">{t("stats.col_yoy")}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-border/50">
              {tableRows.map(row => (
                <tr key={row.year}>
                  <td className="py-2.5 pr-3 text-xs font-medium text-slate-700 dark:text-foreground tabular-nums">
                    {t("common.year_suffix", { year: row.year })}
                  </td>
                  <td className={`py-2.5 px-3 text-right text-sm font-medium tabular-nums ${row.amountMuted ? "text-muted-foreground" : "text-slate-800 dark:text-foreground"}`}>
                    ¥{row.amount.toLocaleString()}
                  </td>
                  <td className={`py-2.5 pl-3 text-right text-xs tabular-nums ${
                    row.diffMuted ? "text-muted-foreground"
                    : row.diff === 0 ? "text-slate-500 dark:text-muted-foreground"
                    : row.diff > 0 ? "font-medium text-rose-500"
                    : "font-medium text-emerald-500"
                  }`}>
                    {row.diff > 0 ? "+" : row.diff < 0 ? "-" : "±"}¥{Math.abs(row.diff).toLocaleString()}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        </>
        )}
      </CardContent>
    </Card>
  )
})

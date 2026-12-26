import { memo, useCallback, useMemo } from "react"
import { BarChart3 } from "lucide-react"
import { CategoryBarChart } from "@/components/CategoryBarChart"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { SegmentedToggle } from "@/components/ui/SegmentedToggle"
import { getPresentCategories, sumByPeriodAndCategory } from "@/lib/categoryTotals"
import { MONTHLY_RANGE_MONTHS } from "@/lib/hooks/useMonthlyRange"
import type { MonthlyRange } from "@/lib/hooks/useMonthlyRange"
import { useTranslation } from "@/lib/i18n"
import { getRecentMonthKeys } from "@/lib/monthlyStats"
import type { CarRecord } from "@/lib/types"

// 1年を超えると全月の目盛りは重なるため、1月と7月だけに絞り、1月は年を表示して年の区切りを示す
const DENSE_MONTHLY_THRESHOLD = 12
const DENSE_BAR_GAP_PERCENT = 15

const MONTH_NAMES_EN = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"]

type MonthlyTrendCardProps = {
  /** 統計の対象にする車の記録だけを渡す */
  records: CarRecord[]
  colors: Record<string, { color: string }>
  range: MonthlyRange
  onRangeChange: (range: MonthlyRange) => void
}

export const MonthlyTrendCard = memo(function MonthlyTrendCard({ records, colors, range, onRangeChange }: MonthlyTrendCardProps) {
  const { t, locale } = useTranslation()

  const data = useMemo(
    () => sumByPeriodAndCategory(records, getRecentMonthKeys(new Date(), MONTHLY_RANGE_MONTHS[range])),
    [records, range],
  )
  const categories = useMemo(() => getPresentCategories(data), [data])
  const isDense = data.length > DENSE_MONTHLY_THRESHOLD
  const ticks = useMemo(
    () => isDense
      ? data.map(d => d.period).filter(m => m.endsWith("-01") || m.endsWith("-07"))
      : undefined,
    [isDense, data],
  )

  const formatTick = useCallback((period: string) => {
    const [year, month] = period.split("-")
    const monthNum = parseInt(month, 10)
    if (isDense && monthNum === 1) return t("common.year_suffix", { year })
    if (locale === "en") return MONTH_NAMES_EN[monthNum - 1]
    return t("common.month_suffix", { month: monthNum })
  }, [locale, t, isDense])
  const formatTooltipLabel = useCallback((period: string) => {
    const [year, month] = period.split("-")
    const monthNum = parseInt(month, 10)
    if (locale === "en") return `${MONTH_NAMES_EN[monthNum - 1]} ${year}`
    return t("common.year_month", { year, month: monthNum })
  }, [locale, t])

  return (
    <Card className="border-none bg-white dark:bg-card lg:order-first lg:col-span-2">
      <CardHeader className="p-4 pb-2">
        <CardTitle className="text-sm font-bold pl-4 text-slate-600 dark:text-muted-foreground">
          {t("stats.monthly_trend")}
        </CardTitle>
      </CardHeader>
      <div className="flex px-4 pb-2">
        <SegmentedToggle
          value={range}
          onChange={onRangeChange}
          options={[
            { value: "6m", label: t("stats.monthly_range_6m") },
            { value: "1y", label: t("stats.monthly_range_1y") },
            { value: "2y", label: t("stats.monthly_range_2y") },
            { value: "3y", label: t("stats.monthly_range_3y") },
          ]}
        />
      </div>
      <CardContent className="h-[21rem] p-4 pt-0">
        {records.length === 0 ? (
          <div className="h-full flex flex-col items-center justify-center text-slate-300 dark:text-muted-foreground gap-2">
            <BarChart3 size={40} strokeWidth={1.5} />
            <p className="text-sm font-medium">{t("stats.no_data")}</p>
          </div>
        ) : (
          <CategoryBarChart
            key={data.length}
            data={data}
            categories={categories}
            colors={colors}
            formatTick={formatTick}
            formatTooltipLabel={formatTooltipLabel}
            barGapPercent={isDense ? DENSE_BAR_GAP_PERCENT : undefined}
            ticks={ticks}
            interval={isDense ? 0 : "preserveStartEnd"}
          />
        )}
      </CardContent>
    </Card>
  )
})

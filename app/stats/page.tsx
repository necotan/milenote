"use client"

import { useCallback, useEffect, useMemo, useState } from "react"
import type { ReactNode } from "react"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { SegmentedToggle } from "@/components/ui/SegmentedToggle"
import { CategoryBreakdownCard } from "@/components/CategoryBreakdownCard"
import { renderGridLegend } from "@/components/chartLegend"
import { FuelSummaryCard } from "@/components/FuelSummaryCard"
import { MAX_BAR_SIZE, RoundedBarStack } from "@/components/RoundedBarStack"
import { Skeleton, SkeletonTabs, SkeletonText } from "@/components/ui/skeleton"
import { ResponsiveContainer, Legend, XAxis, YAxis, CartesianGrid, Tooltip, BarChart, Bar } from "recharts"
import type { TooltipContentProps } from "recharts"
import { Globe, Moon, BarChart3, CalendarDays } from "lucide-react"
import { useTranslation } from "@/lib/i18n"
import { usePageLoadingGate } from "@/lib/loadingGate"
import { useSupabaseUser } from "@/lib/hooks/useSupabaseUser"
import { useCars } from "@/lib/hooks/useCars"
import { useRecords } from "@/lib/hooks/useRecords"
import { useChartChrome } from "@/lib/hooks/useChartChrome"
import { usePeriodFilter } from "@/lib/hooks/usePeriodFilter"
import { getOwnershipStartYear, getYearlyRange, getYearRowState } from "@/lib/yearlyStats"
import { getRecentMonthKeys } from "@/lib/monthlyStats"
import { summarizeFuelRecords } from "@/lib/fuelStats"

const CATEGORY_MAP_COLORFUL: Record<string, { color: string }> = {
  fuel: { color: "#3b82f6" },
  maintenance: { color: "#f97316" },
  inspection: { color: "#14b8a6" },
  repair: { color: "#f43f5e" },
  custom: { color: "#a855f7" },
  carwash: { color: "#06b6d4" },
  highway: { color: "#6366f1" },
  tax: { color: "#ef4444" },
  insurance: { color: "#22c55e" },
  other: { color: "#64748b" },
}

const CATEGORY_MAP_BLUE: Record<string, { color: string }> = {
  fuel: { color: "#0ea5e9" },
  maintenance: { color: "#2563eb" },
  inspection: { color: "#0f766e" },
  repair: { color: "#0d9488" },
  custom: { color: "#6366f1" },
  carwash: { color: "#0891b2" },
  highway: { color: "#38bdf8" },
  tax: { color: "#1e3a8a" },
  insurance: { color: "#818cf8" },
  other: { color: "#64748b" },
}

const CATEGORY_KEYS = ["fuel", "maintenance", "inspection", "repair", "custom", "carwash", "highway", "tax", "insurance", "other"] as const
type CategoryKey = typeof CATEGORY_KEYS[number]

const normalizeCategoryKey = (cat: string): CategoryKey =>
  (CATEGORY_KEYS as readonly string[]).includes(cat) ? (cat as CategoryKey) : "other"

const buildEmptyCategoryBuckets = (): Record<CategoryKey, number> => ({
  fuel: 0, maintenance: 0, inspection: 0, repair: 0, custom: 0, carwash: 0, highway: 0, tax: 0, insurance: 0, other: 0,
})

// CSS の transform アニメーションは SVG 上で描画残骸を生むため、Recharts 本体の矩形ジオメトリを補間するアニメーションを使用する
const BAR_ANIM_DURATION_MS = 600
const BAR_ANIM_STAGGER_MS = 90
const BAR_ANIM_EASING = "cubic-bezier(0.33, 1, 0.68, 1)"

type MonthlyRange = "6m" | "1y" | "2y" | "3y"
const MONTHLY_RANGE_MONTHS: Record<MonthlyRange, number> = { "6m": 6, "1y": 12, "2y": 24, "3y": 36 }
const isMonthlyRange = (v: string | null): v is MonthlyRange => v !== null && v in MONTHLY_RANGE_MONTHS

// 1年を超えると全月の目盛りは重なるため、1月と7月だけに絞り、1月は年を表示して年の区切りを示す
const DENSE_MONTHLY_THRESHOLD = 12

const BAR_GAP_PERCENT = 30
const DENSE_BAR_GAP_PERCENT = 15

// スマホ幅でも年ラベルが重ならない上限
const YEARLY_RANGE_LIMITS = { min: 3, max: 10 }

export default function StatsPage() {
  const { user, isLoading: userLoading } = useSupabaseUser()
  const userId = user?.id ?? null
  const { cars: allCars, isLoading: carsLoading } = useCars(userId)
  const { records: allRecords, isLoading: recordsLoading } = useRecords(userId)

  const loading = userLoading || (!!userId && (carsLoading || recordsLoading))

  const statsCars = useMemo(
    () => allCars.filter(c => c.status === "active" || c.status === "archived"),
    [allCars]
  )
  const statsCarIds = useMemo(() => new Set(statsCars.map(c => c.id)), [statsCars])
  const records = useMemo(
    () => allRecords.filter(r => statsCarIds.has(r.car_id)),
    [allRecords, statsCarIds]
  )
  const totalOdo = useMemo(
    () => Math.max(...statsCars.map(c => c.current_odo), 0),
    [statsCars]
  )
  const carFuelTypes = useMemo(() => {
    const fuelTypeMap = new Map<string, string>()
    statsCars.forEach(c => { if (c.fuel_type) fuelTypeMap.set(c.id, c.fuel_type) })
    return fuelTypeMap
  }, [statsCars])

  const [monthlyRange, setMonthlyRange] = useState<MonthlyRange>("6m")
  const [isColorful, setIsColorful] = useState(false)

  const currentYear = new Date().getFullYear()

  const { t, locale } = useTranslation()

  usePageLoadingGate(!loading)

  const chartChrome = useChartChrome()

  // SSR の初期HTMLと一致させるため、保存済みのグラフ表示設定はマウント後に反映する
  useEffect(() => {
    const savedMonthlyRange = localStorage.getItem("milenote_monthly_range")
    // eslint-disable-next-line react-hooks/set-state-in-effect
    if (isMonthlyRange(savedMonthlyRange)) setMonthlyRange(savedMonthlyRange)

    const savedColorful = localStorage.getItem("milenote_colorful_pie") === "true"
    setIsColorful(savedColorful)
  }, [])

  const categoryPeriod = usePeriodFilter(records)

  const selectMonthlyRange = (range: MonthlyRange) => {
    setMonthlyRange(range)
    localStorage.setItem("milenote_monthly_range", range)
  }

  const activeCategoryMap = isColorful ? CATEGORY_MAP_COLORFUL : CATEGORY_MAP_BLUE

  type MonthlyBucket = { month: string } & Record<CategoryKey, number>
  const monthlyData = useMemo<MonthlyBucket[]>(() => {
    const months: MonthlyBucket[] = getRecentMonthKeys(new Date(), MONTHLY_RANGE_MONTHS[monthlyRange])
      .map(month => ({ month, ...buildEmptyCategoryBuckets() }))
    const byMonth = new Map(months.map(m => [m.month, m]))
    records.forEach(r => {
      const found = byMonth.get(r.date.substring(0, 7))
      if (!found) return
      const cat = normalizeCategoryKey(r.category)
      found[cat] += r.amount
    })
    return months
  }, [records, monthlyRange])
  const isMonthlyDense = monthlyData.length > DENSE_MONTHLY_THRESHOLD
  const monthlyBarGapPercent = isMonthlyDense ? DENSE_BAR_GAP_PERCENT : BAR_GAP_PERCENT
  const monthlyTicks = useMemo(
    () => isMonthlyDense
      ? monthlyData.map(d => d.month).filter(m => m.endsWith("-01") || m.endsWith("-07"))
      : undefined,
    [isMonthlyDense, monthlyData],
  )

  const monthlyCategoriesPresent = useMemo<CategoryKey[]>(
    () => CATEGORY_KEYS.filter(cat => monthlyData.some(d => d[cat] > 0)),
    [monthlyData],
  )

  const ownershipStartYear = useMemo(
    () => getOwnershipStartYear(statsCars, records),
    [statsCars, records],
  )

  type YearlyBucket = { year: number } & Record<CategoryKey, number>
  const yearlyData = useMemo<YearlyBucket[]>(() => {
    const years: YearlyBucket[] = getYearlyRange(currentYear, ownershipStartYear, YEARLY_RANGE_LIMITS)
      .map(year => ({ year, ...buildEmptyCategoryBuckets() }))
    const byYear = new Map(years.map(y => [y.year, y]))
    records.forEach(r => {
      const found = byYear.get(parseInt(r.date.substring(0, 4), 10))
      if (!found) return
      const cat = normalizeCategoryKey(r.category)
      found[cat] += r.amount
    })
    return years
  }, [records, currentYear, ownershipStartYear])

  const yearlyCategoriesPresent = useMemo<CategoryKey[]>(
    () => CATEGORY_KEYS.filter(cat => yearlyData.some(d => d[cat] > 0)),
    [yearlyData],
  )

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
  const yearlyTableRows = useMemo(
    () => yearlyData
      .map(d => ({ year: d.year, ...getYearRowState(d.year, ownershipStartYear, yearlyTotals) }))
      .reverse(),
    [yearlyData, ownershipStartYear, yearlyTotals],
  )

  // データ量が変わるたびに再マウントしてCSSアニメを発火させる
  const monthlyAnimKey = `${monthlyData.length}`
  const yearlyAnimKey = `${yearlyCategoriesPresent.length}|${yearlyData.length}`

  const earthCircumference = 40075
  const distanceToMoon = 384400
  const earthRounds = (totalOdo / earthCircumference).toFixed(2)
  const moonPercent = Math.min(((totalOdo / distanceToMoon) * 100), 100).toFixed(1)
  const remainingMoonDist = Math.max(distanceToMoon - totalOdo, 0)

  const { byUnit: fuelByUnit, co2Emission } = useMemo(
    () => summarizeFuelRecords(records, carFuelTypes),
    [records, carFuelTypes]
  )

  // ロケール対応の月フォーマッター（tickFormatter の参照を useCallback で固定し、line アニメの再生を防ぐ）
  const monthFormatter = useCallback((v: string) => {
    const [year, month] = v.split('-')
    const monthNum = parseInt(month, 10)
    if (isMonthlyDense && monthNum === 1) return t("common.year_suffix", { year })
    if (locale === "en") {
      const names = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"]
      return names[monthNum - 1]
    }
    return t("common.month_suffix", { month: monthNum })
  }, [locale, t, isMonthlyDense])

  // 年別推移の年フォーマッター（軸は数値のみ、Tooltipはロケールに応じて年表記）
  const yearFormatter = useCallback((y: number) => String(y), [])

  const numberTickFormatter = useCallback((v: number | string) => Number(v).toLocaleString(), [])
  const yearTooltipLabelFormatter = useCallback(
    (label: ReactNode) => t("common.year_suffix", { year: String(label) }),
    [t],
  )
  const monthlyTooltipLabelFormatter = useCallback((label: ReactNode) => {
    const [year, month] = String(label).split("-")
    const monthNum = parseInt(month, 10)
    if (locale === "en") {
      const names = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"]
      return `${names[monthNum - 1]} ${year}`
    }
    return t("common.year_month", { year, month: monthNum })
  }, [locale, t])
  const renderCategoryLegendLabel = useCallback((value: string) => (
    <span className="text-xs font-medium text-slate-600 dark:text-muted-foreground">{t(`categories.${value}`)}</span>
  ), [t])
  // 0円の項目を除外して高さを抑える
  const renderStackedBarTooltip = useCallback(
    (labelFormatter: (label: string) => string) => {
      const StackedBarTooltip = ({ active, payload, label }: TooltipContentProps) => {
        if (!active || !payload) return null
        const items = payload.filter((entry) => Number(entry.value) > 0)
        const total = items.reduce((sum, entry) => sum + Number(entry.value), 0)
        return (
          <div
            style={{
              background: chartChrome.tooltipBg,
              borderRadius: 8,
              border: `1px solid ${chartChrome.tooltipBorder}`,
              padding: '10px 14px',
            }}
          >
            <p className="mb-1.5 text-xs font-medium text-slate-600 dark:text-muted-foreground">{labelFormatter(String(label))}</p>
            {items.length === 0 ? (
              <p className="text-xs text-slate-500 dark:text-muted-foreground">{t("stats.no_data")}</p>
            ) : (
              <>
                <ul className="flex flex-col gap-1">
                  {items.map((entry, index) => (
                    <li key={`tooltip-item-${index}`} className="flex items-center gap-1.5 text-xs">
                      <span
                        className="inline-block shrink-0 rounded-full"
                        style={{ width: 6, height: 6, backgroundColor: entry.color }}
                      />
                      <span className="text-slate-600 dark:text-muted-foreground">{t(`categories.${String(entry.dataKey)}`)}</span>
                      <span className="ml-auto font-bold text-slate-700 dark:text-foreground">¥{Number(entry.value).toLocaleString()}</span>
                    </li>
                  ))}
                </ul>
                <div
                  className="mt-1.5 pt-1.5 flex items-center gap-1.5 text-xs"
                  style={{ borderTop: `1px solid ${chartChrome.tooltipBorder}` }}
                >
                  <span className="text-slate-600 dark:text-muted-foreground">{t("stats.total")}</span>
                  <span className="ml-auto font-bold text-slate-700 dark:text-foreground">¥{total.toLocaleString()}</span>
                </div>
              </>
            )}
          </div>
        )
      }
      return StackedBarTooltip
    },
    [t, chartChrome.tooltipBg, chartChrome.tooltipBorder],
  )
  // ローディング状態の表示（タイトルは即時表示し、コンテンツのみスケルトン）
  if (loading) return (
    <main className="p-4 space-y-6">
      <header className="pt-4 pb-2">
        <h1 className="text-3xl font-bold tracking-tight text-slate-900 dark:text-foreground">{t("stats.title")}</h1>
        <p className="text-sm text-slate-500 dark:text-muted-foreground mt-1">{t("stats.subtitle")}</p>
      </header>
      <SkeletonTabs className="mb-4" />
      <div className="grid grid-cols-1 lg:grid-cols-2 lg:items-start gap-6">
        <div className="bg-white dark:bg-card rounded-xl py-4">
          {/* CardTitle が leading-snug を内包しているため行間を明示する */}
          <div className="p-4 pb-0 pl-8">
            <SkeletonText size="sm" leading="snug" className="w-28" />
          </div>
          <div className="px-4 pb-3 pt-2 space-y-2.5">
            <div className="flex">
              <Skeleton className="h-8 w-64 rounded-full" />
            </div>
            <Skeleton className="h-[42px] w-full rounded-lg" />
          </div>
          <div className="px-4 pb-2">
            <Skeleton className="h-56 w-full rounded-lg" />
          </div>
        </div>
        <div className="bg-white dark:bg-card rounded-xl py-4 lg:order-first lg:col-span-2">
          <div className="p-4 pb-2 pl-8">
            <SkeletonText size="sm" leading="snug" className="w-28" />
          </div>
          <div className="flex px-4 pb-2">
            <Skeleton className="h-8 w-44 rounded-full" />
          </div>
          <div className="px-4 pb-2">
            <Skeleton className="h-72 w-full rounded-lg" />
          </div>
        </div>
        <div className="bg-white dark:bg-card rounded-xl py-4">
          <div className="p-4 pb-2 pl-8">
            <SkeletonText size="sm" leading="snug" className="w-28" />
          </div>
          <div className="px-4 pb-2">
            <Skeleton className="h-56 w-full rounded-lg" />
          </div>
        </div>
      </div>
    </main>
  )

  return (
    <main className="p-4 space-y-6">
      <header className="pt-4 pb-2">
        <h1 className="text-3xl font-bold tracking-tight text-slate-900 dark:text-foreground">{t("stats.title")}</h1>
        <p className="text-sm text-slate-500 dark:text-muted-foreground mt-1">{t("stats.subtitle")}</p>
      </header>

      <Tabs defaultValue="cost" className="w-full">
        <TabsList className="grid w-full grid-cols-2 mb-4">
          <TabsTrigger value="cost" className="font-bold">
            <BarChart3 size={14} className="mr-1.5" />
            {t("stats.tab_cost")}
          </TabsTrigger>
          <TabsTrigger value="distance" className="font-bold">
            <Globe size={14} className="mr-1.5" />
            {t("stats.tab_distance")}
          </TabsTrigger>
        </TabsList>

        <TabsContent value="distance" className="space-y-6 outline-none">

          <Card className="border-none overflow-hidden bg-white dark:bg-card">
            <CardContent className="p-6">
              <div className="grid grid-cols-1 md:grid-cols-2 gap-11 md:gap-8">
                <div className="flex items-center gap-4">
                  <div className="shrink-0">
                    <Globe className="text-blue-500 w-10 h-10" />
                  </div>
                  <div className="min-w-0">
                    <h3 className="text-2xl font-bold text-slate-800 dark:text-foreground tabular-nums tracking-tight">
                      {t("stats.earth_rounds", { rounds: earthRounds })}
                    </h3>
                    <p className="text-[11px] text-slate-600 dark:text-muted-foreground mt-1 font-medium">
                      {t("stats.total_odo")}: <span className="font-bold text-slate-700 dark:text-foreground tabular-nums">{totalOdo.toLocaleString()}</span> {t("stats.unit_km")}
                    </p>
                  </div>
                </div>

                <div className="space-y-3 md:border-l md:border-slate-200 dark:border-border md:pl-8">
                  <svg width="0" height="0" className="absolute">
                    <defs>
                      <linearGradient id="moonProgressGradient" x1="0%" y1="0%" x2="100%" y2="0%">
                        <stop offset="0%" stopColor="#3b82f6" />
                        <stop offset="100%" stopColor="#a855f7" />
                      </linearGradient>
                    </defs>
                  </svg>
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-2">
                      <Moon className="w-5 h-5" style={{ stroke: "url(#moonProgressGradient)" }} />
                      <span className="font-bold text-slate-700 dark:text-foreground text-sm">{t("stats.moon_progress")}</span>
                    </div>
                    <span className="text-sm font-bold text-slate-800 dark:text-foreground tabular-nums">{moonPercent}%</span>
                  </div>
                  <div className="w-full bg-slate-100 dark:bg-surface-3 h-2.5 rounded-full overflow-hidden">
                    <div
                      className="bg-gradient-to-r from-blue-500 to-purple-500 h-full rounded-full transition-all duration-1000 ease-out shadow-[0_0_10px_rgba(59,130,246,0.5)]"
                      style={{ width: `${moonPercent}%` }}
                    ></div>
                  </div>
                  <p className="text-[11px] text-center text-slate-600 dark:text-muted-foreground font-medium">
                    {t("stats.moon_remaining", { distance: remainingMoonDist.toLocaleString() })}
                  </p>
                </div>
              </div>
            </CardContent>
          </Card>

          <FuelSummaryCard unit="l" summary={fuelByUnit.l} co2Emission={co2Emission} />
          {fuelByUnit.kwh.count > 0 && <FuelSummaryCard unit="kwh" summary={fuelByUnit.kwh} />}
          {fuelByUnit.kg.count > 0 && <FuelSummaryCard unit="kg" summary={fuelByUnit.kg} />}
        </TabsContent>

        <TabsContent value="cost" className="space-y-6 outline-none">
          <style>{`
            .bar-anim .recharts-legend-wrapper {
              animation: chartFadeIn 0.5s ease-out 0.4s backwards;
            }
            @keyframes chartFadeIn {
              from { opacity: 0; transform: translateY(4px); }
              to { opacity: 1; transform: translateY(0); }
            }
          `}</style>

          <div className="grid grid-cols-1 lg:grid-cols-2 lg:items-start gap-6">

            <CategoryBreakdownCard period={categoryPeriod} colors={activeCategoryMap} />

            <Card className="border-none bg-white dark:bg-card lg:order-first lg:col-span-2">
              <CardHeader className="p-4 pb-2">
                <CardTitle className="text-sm font-bold pl-4 text-slate-600 dark:text-muted-foreground">
                  {t("stats.monthly_trend")}
                </CardTitle>
              </CardHeader>
              <div className="flex px-4 pb-2">
                <SegmentedToggle
                  value={monthlyRange}
                  onChange={selectMonthlyRange}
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
                <div
                  key={monthlyAnimKey}
                  className="bar-anim"
                  style={{ width: "100%", height: "100%" }}
                >
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={monthlyData} margin={{ top: 20, right: 30, left: 10, bottom: 4 }} barCategoryGap={`${monthlyBarGapPercent}%`} maxBarSize={MAX_BAR_SIZE}>
                      <CartesianGrid strokeDasharray="3 3" vertical={false} stroke={chartChrome.gridStroke} />
                      <XAxis dataKey="month" fontSize={10} axisLine={false} tickLine={false} dy={10} tick={{ fill: chartChrome.axisTick }} tickFormatter={monthFormatter} ticks={monthlyTicks} interval={isMonthlyDense ? 0 : "preserveStartEnd"} />
                      <YAxis fontSize={10} axisLine={false} tickLine={false} tick={{ fill: chartChrome.axisTick }} width={65} tickFormatter={numberTickFormatter} />
                      <Tooltip wrapperStyle={{ zIndex: 10 }} cursor={{ fill: chartChrome.cursorFill }} content={renderStackedBarTooltip(monthlyTooltipLabelFormatter)} />
                      <Legend verticalAlign="bottom" content={renderGridLegend(renderCategoryLegendLabel)} />
                      <RoundedBarStack barCount={monthlyData.length} categoryGapPercent={monthlyBarGapPercent}>
                        {monthlyCategoriesPresent.map((cat, index) => (
                          <Bar
                            key={cat}
                            dataKey={cat}
                            fill={activeCategoryMap[cat].color}
                            isAnimationActive
                            animationBegin={index * BAR_ANIM_STAGGER_MS}
                            animationDuration={BAR_ANIM_DURATION_MS}
                            animationEasing={BAR_ANIM_EASING}
                          />
                        ))}
                      </RoundedBarStack>
                    </BarChart>
                  </ResponsiveContainer>
                </div>
                )}
              </CardContent>
            </Card>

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
                <div
                  key={yearlyAnimKey}
                  className="h-64 w-full bar-anim"
                >
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={yearlyData} margin={{ top: 20, right: 30, left: 10, bottom: 4 }} barCategoryGap={`${BAR_GAP_PERCENT}%`} maxBarSize={MAX_BAR_SIZE}>
                      <CartesianGrid strokeDasharray="3 3" vertical={false} stroke={chartChrome.gridStroke} />
                      <XAxis dataKey="year" fontSize={10} axisLine={false} tickLine={false} dy={10} tick={{ fill: chartChrome.axisTick }} tickFormatter={yearFormatter} />
                      <YAxis fontSize={10} axisLine={false} tickLine={false} tick={{ fill: chartChrome.axisTick }} width={65} tickFormatter={numberTickFormatter} />
                      <Tooltip wrapperStyle={{ zIndex: 10 }} cursor={{ fill: chartChrome.cursorFill }} content={renderStackedBarTooltip(yearTooltipLabelFormatter)} />
                      <Legend verticalAlign="bottom" content={renderGridLegend(renderCategoryLegendLabel)} />
                      <RoundedBarStack barCount={yearlyData.length} categoryGapPercent={BAR_GAP_PERCENT}>
                        {yearlyCategoriesPresent.map((cat, index) => (
                          <Bar
                            key={cat}
                            dataKey={cat}
                            fill={activeCategoryMap[cat].color}
                            isAnimationActive
                            animationBegin={index * BAR_ANIM_STAGGER_MS}
                            animationDuration={BAR_ANIM_DURATION_MS}
                            animationEasing={BAR_ANIM_EASING}
                          />
                        ))}
                      </RoundedBarStack>
                    </BarChart>
                  </ResponsiveContainer>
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
                      {yearlyTableRows.map(row => (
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
          </div>

        </TabsContent>
      </Tabs>

    </main>
  )
}

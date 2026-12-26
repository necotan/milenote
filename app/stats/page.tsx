"use client"

import { useEffect, useMemo, useState } from "react"
import { Card, CardContent } from "@/components/ui/card"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { CategoryBreakdownCard } from "@/components/CategoryBreakdownCard"
import { FuelSummaryCard } from "@/components/FuelSummaryCard"
import { MonthlyTrendCard } from "@/components/MonthlyTrendCard"
import { YearlyTrendCard } from "@/components/YearlyTrendCard"
import { Skeleton, SkeletonTabs, SkeletonText } from "@/components/ui/skeleton"
import { Globe, Moon, BarChart3 } from "lucide-react"
import { useTranslation } from "@/lib/i18n"
import { usePageLoadingGate } from "@/lib/loadingGate"
import { useSupabaseUser } from "@/lib/hooks/useSupabaseUser"
import { useCars } from "@/lib/hooks/useCars"
import { useRecords } from "@/lib/hooks/useRecords"
import { useMonthlyRange } from "@/lib/hooks/useMonthlyRange"
import { usePeriodFilter } from "@/lib/hooks/usePeriodFilter"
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

  const [isColorful, setIsColorful] = useState(false)

  const { t } = useTranslation()

  usePageLoadingGate(!loading)

  // SSR の初期HTMLと一致させるため、保存済みの配色はマウント後に反映する
  useEffect(() => {
    const savedColorful = localStorage.getItem("milenote_colorful_pie") === "true"
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setIsColorful(savedColorful)
  }, [])

  const categoryPeriod = usePeriodFilter(records)
  const { range: monthlyRange, selectRange: selectMonthlyRange } = useMonthlyRange()

  const activeCategoryMap = isColorful ? CATEGORY_MAP_COLORFUL : CATEGORY_MAP_BLUE

  const earthCircumference = 40075
  const distanceToMoon = 384400
  const earthRounds = (totalOdo / earthCircumference).toFixed(2)
  const moonPercent = Math.min(((totalOdo / distanceToMoon) * 100), 100).toFixed(1)
  const remainingMoonDist = Math.max(distanceToMoon - totalOdo, 0)

  const { byUnit: fuelByUnit, co2Emission } = useMemo(
    () => summarizeFuelRecords(records, carFuelTypes),
    [records, carFuelTypes]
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
          <div className="grid grid-cols-1 lg:grid-cols-2 lg:items-start gap-6">

            <CategoryBreakdownCard period={categoryPeriod} colors={activeCategoryMap} />

            <MonthlyTrendCard
              records={records}
              colors={activeCategoryMap}
              range={monthlyRange}
              onRangeChange={selectMonthlyRange}
            />

            <YearlyTrendCard cars={statsCars} records={records} colors={activeCategoryMap} />
          </div>

        </TabsContent>
      </Tabs>

    </main>
  )
}

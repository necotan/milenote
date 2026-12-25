"use client"

import { useEffect, useState, useMemo } from "react"
import { mutate as globalMutate } from "swr"
import { Card, CardContent } from "@/components/ui/card"
import { CarFront, TrendingUp, TrendingDown, Minus, List, ChevronLeft, ChevronRight, Fuel, Gauge } from "lucide-react"
import Link from "next/link"
import { Button } from "@/components/ui/button"
import { NumberInput } from "@/components/ui/NumberInput"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Skeleton, SkeletonText } from "@/components/ui/skeleton"
import { Dialog, DialogContent, DialogTitle, DialogDescription, DialogFooter, DialogActionButton } from "@/components/ui/dialog"
import { toast } from "sonner"
import { useTranslation } from "@/lib/i18n"
import { usePageLoadingGate } from "@/lib/loadingGate"
import { generateMaintAlerts, DEFAULT_MAINT_SETTINGS, type MaintSettings } from "@/lib/maintenanceAlerts"
import { sumRecordAmountByCar, getCarTotalCost } from "@/lib/carTotals"
import { CarCard, CarCardSkeleton } from "@/components/CarCard"
import { MaintAlertCard } from "@/components/MaintenanceAlertViews"
import { getFuelUnit } from "@/lib/fuelTypes"
import { useSupabaseUser } from "@/lib/hooks/useSupabaseUser"
import { useUserProfile } from "@/lib/hooks/useUserProfile"
import { useCars } from "@/lib/hooks/useCars"
import { useRecords } from "@/lib/hooks/useRecords"
import { saveOdoUpdate } from "@/lib/carOdo"
import { toISODate } from "@/lib/date/calendar"

const getGreeting = (t: (key: string) => string) => {
  const hour = new Date().getHours()
  if (hour >= 5 && hour < 12) return t("home.greeting_morning")
  if (hour >= 12 && hour < 18) return t("home.greeting_afternoon")
  return t("home.greeting_evening")
}

export default function Home() {
  const [homeOrder, setHomeOrder] = useState<string[]>(["cars", "summary", "alerts"])
  const [carIndex, setCarIndex] = useState(0)
  const [odoModalOpen, setOdoModalOpen] = useState(false)
  const [odoCarId, setOdoCarId] = useState("")
  const [odoValue, setOdoValue] = useState("")
  const [odoSaving, setOdoSaving] = useState(false)
  const { t } = useTranslation()

  const { user, isLoading: userLoading } = useSupabaseUser()
  const userId = user?.id ?? null
  const { profile, isLoading: profileLoading } = useUserProfile(userId)
  const { cars: allCars, isLoading: carsLoading, mutate: mutateCars } = useCars(userId)
  const { records: allRecords, isLoading: recordsLoading } = useRecords(userId)

  const loading = userLoading || (!!userId && (profileLoading || carsLoading || recordsLoading))

  usePageLoadingGate(!loading)

  const displayName = profile?.display_name ?? ""

  // 保存済み設定に無い項目も既定値で補って表示
  const maintSettings: MaintSettings = useMemo(
    () => ({ ...DEFAULT_MAINT_SETTINGS, ...(profile?.maint_settings || {}) }),
    [profile]
  )

  const carsById = useMemo(() => new Map(allCars.map(c => [c.id, c])), [allCars])

  const cars = useMemo(
    () => allCars.filter(c => c.status === "active" && c.is_display_home),
    [allCars]
  )

  const records = useMemo(
    () => allRecords.filter(r => {
      const car = carsById.get(r.car_id)
      return car && (car.status === "active" || car.status === "archived")
    }),
    [allRecords, carsById]
  )

  const alerts = useMemo(() => generateMaintAlerts(cars, records, maintSettings), [cars, records, maintSettings])

  const recordTotalByCar = useMemo(() => sumRecordAmountByCar(records), [records])

  const recentRecords = useMemo(
    () => [...records]
      .sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime() || new Date(b.created_at).getTime() - new Date(a.created_at).getTime())
      .slice(0, 3),
    [records]
  )

  useEffect(() => {
    const savedOrder = localStorage.getItem("home_layout")
    if (savedOrder) {
      try {
        // SSR の初期HTMLと一致させるため、保存済みの並び順はマウント後に反映する
        // eslint-disable-next-line react-hooks/set-state-in-effect
        setHomeOrder(JSON.parse(savedOrder))
      } catch {}
    }
  }, [])

  const openOdoModal = () => {
    const first = cars[0]
    if (!first) return
    setOdoCarId(first.id)
    setOdoValue(first.current_odo != null ? String(first.current_odo) : "")
    setOdoModalOpen(true)
  }

  const handleOdoCarChange = (id: string) => {
    setOdoCarId(id)
    const c = cars.find(car => car.id === id)
    setOdoValue(c && c.current_odo != null ? String(c.current_odo) : "")
  }

  const odoCar = cars.find(car => car.id === odoCarId)

  const handleSaveOdo = async () => {
    if (!odoCar || !userId) return
    const newOdo = parseInt(odoValue)
    if (isNaN(newOdo) || newOdo < 0) {
      toast.error(t("home.update_odo_invalid"))
      return
    }
    setOdoSaving(true)
    const result = await saveOdoUpdate({ userId, car: odoCar, odo: newOdo, date: toISODate(new Date()) })
    if (result.ok) {
      toast.success(t("home.update_odo_saved"))
      setOdoModalOpen(false)
      await Promise.all([mutateCars(), globalMutate(["odo_logs", userId])])
    } else if (result.reason === "lower_than_existing") {
      toast.error(t("common.odo_lower_than_existing", { odo: result.maxOdo.toLocaleString() }))
    } else {
      toast.error(t("common.error_occurred") + ": " + result.message)
    }
    setOdoSaving(false)
  }

  const today = new Date()
  const lastMonth = new Date(today.getFullYear(), today.getMonth() - 1, 1)

  // new Date("YYYY-MM-DD") は UTC 0時として解釈され、UTC より西では1日の記録が前月に入るため文字列で比較する
  const thisYearMonth = toISODate(today).slice(0, 7)
  const lastYearMonth = toISODate(lastMonth).slice(0, 7)
  const thisMonthRecords = records.filter(r => r.date.startsWith(thisYearMonth))
  const thisMonthCost = thisMonthRecords.reduce((sum, r) => sum + r.amount, 0)
  const lastMonthRecords = records.filter(r => r.date.startsWith(lastYearMonth))
  const lastMonthCost = lastMonthRecords.reduce((sum, r) => sum + r.amount, 0)

  const diffCost = thisMonthCost - lastMonthCost

  if (loading) return (
    <main className="p-4 space-y-6">
      <header className="pt-4 pb-2">
        <h1 className="text-3xl font-bold tracking-tight text-slate-900 dark:text-foreground">{t("home.title")}</h1>
        <p className="text-sm text-slate-500 dark:text-muted-foreground mt-1">{getGreeting(t)}</p>
      </header>
      <div className="flex flex-col lg:flex-row lg:items-stretch gap-6 lg:gap-8">
        <div className="lg:w-[380px] lg:shrink-0" style={{ order: homeOrder.indexOf("cars") }}>
          <CarCardSkeleton
            footer={
              <div className="flex items-center justify-center mx-4 py-4 border-t border-slate-200 dark:border-border">
                <Skeleton className="h-[30px] w-[140px] rounded-lg" />
              </div>
            }
          />
        </div>

        <div
          className="contents lg:flex lg:flex-1 lg:min-w-0 lg:flex-col lg:gap-4 lg:justify-between"
          style={{ order: Math.min(homeOrder.indexOf("summary"), homeOrder.indexOf("alerts")) }}
        >
          <div className="space-y-6" style={{ order: homeOrder.indexOf("summary") }}>
            <div className="relative bg-white dark:bg-card rounded-xl overflow-hidden py-4">
              <div className="absolute top-4 right-4 z-10 flex flex-col gap-1.5">
                <Skeleton className="h-8 w-24 rounded-full" />
                <Skeleton className="h-8 w-24 rounded-full" />
              </div>
              <div className="px-5 pt-1 pb-4 pr-36">
                <SkeletonText size="sm" className="w-20" />
                <SkeletonText size="2xl" className="mt-1 w-36 rounded-lg" />
                <div className="flex items-center gap-2 mt-2">
                  <SkeletonText size="xs" className="w-12" />
                  <Skeleton className="h-5 w-20 rounded-full" />
                </div>
              </div>
              <div className="mx-5 border-t border-slate-200 dark:border-border" />
              <div className="px-5 pt-4 pb-1">
                <SkeletonText size="xs" className="w-20 mb-3" />
                <div className="space-y-3">
                  {[...Array(3)].map((_, i) => (
                    <div key={i} className="flex items-center justify-between">
                      <SkeletonText size="sm" className="w-32" />
                      <SkeletonText size="sm" className="w-16" />
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </div>
          <div className="space-y-6" style={{ order: homeOrder.indexOf("alerts") }}>
            <div className="grid grid-cols-1 gap-3 lg:grid-cols-2 lg:gap-4">
              {/* 1件目は常に表示、2〜4件目はPC初期表示用（lg以上のみ表示）に合わせる */}
              {[...Array(4)].map((_, i) => (
                <div key={i} className={`rounded-xl bg-white dark:bg-card overflow-hidden py-4 ${i > 0 ? "hidden lg:block" : ""}`}>
                  <div className="p-3.5 flex items-start gap-3">
                    <Skeleton className="w-11 h-11 rounded-2xl shrink-0" />
                    <div className="min-w-0 flex-1">
                      <SkeletonText size="11px" className="w-16" />
                      {/* 実カードはこのブロックが leading-tight のため行間を明示する */}
                      <div className="mt-0.5">
                        <SkeletonText size="11px" leading="tight" className="w-32" />
                        <SkeletonText size="lg" leading="tight" className="mt-0.5 w-24" />
                      </div>
                      <div className="flex flex-col gap-1.5 mt-1">
                        <SkeletonText size="11px" className="w-24" />
                        <Skeleton className="h-1.5 w-[80%] rounded-full" />
                      </div>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
    </main>
  )

  return (
    <main className="p-4 space-y-6">
      <header className="pt-4 pb-2">
        <h1 className="text-3xl font-bold tracking-tight text-slate-900 dark:text-foreground">{t("home.title")}</h1>
        <p className="text-sm text-slate-500 dark:text-muted-foreground mt-1">{getGreeting(t)}{displayName ? t("home.greeting_suffix", { name: displayName }) : ""}</p>
      </header>

      <div className="flex flex-col lg:flex-row lg:items-stretch gap-6 lg:gap-8">

        <div
          className="contents lg:flex lg:flex-1 lg:min-w-0 lg:flex-col lg:gap-4 lg:justify-between"
          style={{ order: Math.min(homeOrder.indexOf("summary"), homeOrder.indexOf("alerts")) }}
        >
        <section style={{ order: homeOrder.indexOf("summary") }}>
          <Card className="relative border-none bg-white dark:bg-card">
              <CardContent className="p-0">

                {cars.length > 0 && (
                  <div className="absolute top-4 right-4 z-10 flex flex-col gap-1.5">
                    <Link href="/records?action=add&category=fuel">
                      <button className="w-full h-8 flex items-center justify-center gap-1.5 px-3 rounded-full bg-slate-100 dark:bg-surface-2 hover:bg-slate-200 dark:hover:bg-surface-3 text-slate-700 dark:text-foreground transition-all active:scale-95">
                        <Fuel size={13} className="text-slate-600 dark:text-muted-foreground" />
                        <span className="text-[11px] font-semibold">{t("home.record_fuel")}</span>
                      </button>
                    </Link>
                    <button onClick={openOdoModal} className="w-full h-8 flex items-center justify-center gap-1.5 px-3 rounded-full bg-slate-100 dark:bg-surface-2 hover:bg-slate-200 dark:hover:bg-surface-3 text-slate-700 dark:text-foreground transition-all active:scale-95">
                      <Gauge size={13} className="text-slate-600 dark:text-muted-foreground" />
                      <span className="text-[11px] font-semibold">{t("home.update_odo")}</span>
                    </button>
                  </div>
                )}

                <div className={`px-5 pt-1 pb-4 ${cars.length > 0 ? "pr-36" : ""}`}>
                  <p className="text-sm font-medium text-slate-500 dark:text-muted-foreground">
                    {t("home.this_month_cost")}
                  </p>
                  <p className="mt-1 text-2xl font-bold text-slate-900 dark:text-foreground tracking-tight tabular-nums">¥{thisMonthCost.toLocaleString()}</p>
                  <div className="flex items-center gap-2 mt-2">
                    <p className="text-xs text-slate-500 dark:text-muted-foreground">{t("home.vs_last_month")}</p>
                    {diffCost > 0 ? (
                      <span className="inline-flex items-center gap-0.5 rounded-full bg-red-50 dark:bg-red-950/40 px-2 py-0.5 text-xs font-semibold text-red-600 dark:text-red-400 tabular-nums">
                        <TrendingUp size={12} /> +¥{diffCost.toLocaleString()}
                      </span>
                    ) : diffCost < 0 ? (
                      <span className="inline-flex items-center gap-0.5 rounded-full bg-blue-50 dark:bg-blue-950/40 px-2 py-0.5 text-xs font-semibold text-blue-600 dark:text-blue-400 tabular-nums">
                        <TrendingDown size={12} /> -¥{Math.abs(diffCost).toLocaleString()}
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-0.5 rounded-full bg-slate-100 dark:bg-surface-2 px-2 py-0.5 text-xs font-medium text-slate-500 dark:text-muted-foreground tabular-nums">
                        <Minus size={12} /> ±¥0
                      </span>
                    )}
                  </div>
                </div>

                <div className="mx-5 border-t border-slate-200 dark:border-border" />

                <div className="px-5 pt-4 pb-1">
                  <p className="text-xs font-semibold text-slate-500 dark:text-muted-foreground mb-3">{t("home.recent_records")}</p>
                  {records.length === 0 ? (
                    <p className="text-sm text-slate-500 dark:text-muted-foreground">{t("home.no_records")}</p>
                  ) : (
                    <div className="space-y-3">
                      {recentRecords.map((r) => {
                        const fuelUnit = getFuelUnit(carsById.get(r.car_id)?.fuel_type)
                        const categoryLabel = r.category === "fuel" && fuelUnit !== "l"
                          ? t(fuelUnit === "kwh" ? "home.record_charge_label" : "home.record_hydrogen_label")
                          : t(`categories.${r.category}`)
                        return (
                          <div key={r.id} className="flex items-baseline justify-between gap-3">
                            <div className="flex items-baseline gap-2 min-w-0">
                              <span className="shrink-0 text-xs text-slate-500 dark:text-muted-foreground tabular-nums">{r.date.replace(/-/g, '/')}</span>
                              <span className="text-sm font-medium text-slate-700 dark:text-foreground truncate">{categoryLabel}</span>
                            </div>
                            <span className="text-sm font-semibold text-slate-800 dark:text-foreground tabular-nums">¥{r.amount.toLocaleString()}</span>
                          </div>
                        )
                      })}
                    </div>
                  )}

                </div>

              </CardContent>
            </Card>
        </section>

        <section style={{ order: homeOrder.indexOf("alerts") }}>
          {alerts.length > 0 ? (
            <div className="grid grid-cols-1 gap-3 lg:grid-cols-2 lg:gap-4 items-stretch">
                <div className="relative h-full">
                  <MaintAlertCard alert={alerts[0]} reserveButtonSpace={alerts.length > 1} className="h-full" />
                  {alerts.length > 1 && (
                    <Link
                      href="/maintenance"
                      className={`absolute top-3 right-3 z-10 flex items-center justify-center gap-1.5 h-8 px-3 rounded-full bg-slate-100 dark:bg-surface-2 hover:bg-slate-200 dark:hover:bg-surface-3 text-slate-700 dark:text-foreground text-[11px] font-semibold transition-all active:scale-95 ${alerts.length <= 4 ? 'lg:hidden' : ''}`}
                    >
                      <List size={13} className="text-slate-600 dark:text-muted-foreground" />
                      {t("home.see_all")}
                    </Link>
                  )}
                </div>

                {alerts.slice(1, 4).map((alert) => (
                  <MaintAlertCard key={alert.id} alert={alert} className="hidden lg:block h-full" />
                ))}
              </div>
            ) : (
              <Card className="border-none bg-white dark:bg-card p-6 text-center">
                <p className="text-xs font-medium text-slate-500 dark:text-muted-foreground">{t("home.no_alerts")}</p>
              </Card>
            )}
        </section>
        </div>

        <section className="lg:w-[380px] lg:shrink-0" style={{ order: homeOrder.indexOf("cars") }}>
          {cars.length === 0 ? (
            <Card className="border-none bg-white dark:bg-card p-10 text-center">
              <CarFront className="mx-auto h-12 w-12 text-slate-200 dark:text-muted-foreground mb-3" />
              <p className="text-xs font-medium text-slate-500 dark:text-muted-foreground mb-4 tracking-tighter">{t("home.no_cars_registered")}</p>
              <Link href="/garage"><Button className="font-bold text-xs px-6">{t("home.register")}</Button></Link>
            </Card>
          ) : (
            <div>
              {(() => {
                const safeIndex = Math.min(carIndex, cars.length - 1)
                const car = cars[safeIndex]
                return (
                  <CarCard
                    key={car.id}
                    car={car}
                    totalCost={getCarTotalCost(car, recordTotalByCar)}
                    footer={
                      <div className="flex items-center justify-center gap-4 mx-4 py-4 border-t border-slate-200 dark:border-border">
                        <button
                          onClick={() => setCarIndex(v => (v - 1 + cars.length) % cars.length)}
                          disabled={cars.length <= 1}
                          aria-label={t("common.previous")}
                          className="p-1.5 rounded-full hover:bg-slate-100 dark:hover:bg-muted transition-colors disabled:opacity-30 disabled:pointer-events-none"
                        >
                          <ChevronLeft size={18} className="text-slate-600 dark:text-muted-foreground" />
                        </button>
                        <span className={`text-xs font-bold min-w-[48px] text-center tabular-nums ${cars.length <= 1 ? 'text-slate-700/30 dark:text-foreground/30' : 'text-slate-700 dark:text-foreground'}`}>
                          {safeIndex + 1} / {cars.length}
                        </span>
                        <button
                          onClick={() => setCarIndex(v => (v + 1) % cars.length)}
                          disabled={cars.length <= 1}
                          aria-label={t("common.next")}
                          className="p-1.5 rounded-full hover:bg-slate-100 dark:hover:bg-muted transition-colors disabled:opacity-30 disabled:pointer-events-none"
                        >
                          <ChevronRight size={18} className="text-slate-600 dark:text-muted-foreground" />
                        </button>
                      </div>
                    }
                  />
                )
              })()}
            </div>
          )}
        </section>
      </div>

      <Dialog open={odoModalOpen} onOpenChange={(open) => { if (!odoSaving) setOdoModalOpen(open) }}>
        <DialogContent showCloseButton={false} onOpenAutoFocus={(e) => e.preventDefault()}>
          <DialogTitle className="pr-0">{t("home.update_odo_title")}</DialogTitle>
          <DialogDescription className="mt-2 text-xs text-slate-600 dark:text-muted-foreground leading-relaxed">{t("home.update_odo_desc")}</DialogDescription>

          <div className="mt-4 space-y-2">
            <label className="block text-[11px] font-medium leading-none text-slate-600 dark:text-muted-foreground">{t("home.target_car")}</label>
            <Select value={odoCarId} onValueChange={handleOdoCarChange}>
              <SelectTrigger className="w-full bg-white dark:bg-card border-slate-200 dark:border-border">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {cars.map((car) => (
                  <SelectItem key={car.id} value={car.id}>{car.name}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          <div className="mt-4 space-y-2">
            <label className="block text-[11px] font-medium leading-none text-slate-600 dark:text-muted-foreground">{t("common.odometer_km")}</label>
            <NumberInput
              value={odoValue}
              onValueChange={setOdoValue}
              className="max-w-40 bg-white dark:bg-card border-slate-200 dark:border-border"
            />
            <Link
              href={`/odo-history?car=${odoCarId}`}
              scroll={false}
              onClick={() => setOdoModalOpen(false)}
              className="inline-block text-xs font-medium text-slate-600 dark:text-muted-foreground underline underline-offset-2 hover:text-slate-800 dark:hover:text-foreground"
            >
              {t("home.odo_history_link")}
            </Link>
          </div>

          <DialogFooter>
            <DialogActionButton variant="secondary" disabled={odoSaving} onClick={() => setOdoModalOpen(false)}>
              {t("common.cancel")}
            </DialogActionButton>
            <DialogActionButton disabled={odoSaving} onClick={handleSaveOdo}>
              {odoSaving ? t("common.saving") : t("common.save")}
            </DialogActionButton>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </main>
  )
}
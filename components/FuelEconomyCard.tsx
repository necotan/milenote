import { useMemo, useState } from "react"
import { Fuel } from "lucide-react"
import { CartesianGrid, Line, LineChart, LineDrawShape, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts"
import type { LineDrawShapeProps, TooltipContentProps } from "recharts"
import { MonthlyRangeToggle } from "@/components/MonthlyRangeToggle"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { parseISODate } from "@/lib/date/calendar"
import { getCarFuelEconomy, getFueledCars } from "@/lib/fuelEconomy"
import type { FuelEconomySegment } from "@/lib/fuelEconomy"
import { getFuelUnit } from "@/lib/fuelTypes"
import type { FuelUnit } from "@/lib/fuelTypes"
import { useChartChrome } from "@/lib/hooks/useChartChrome"
import { MONTHLY_RANGE_MONTHS } from "@/lib/hooks/useMonthlyRange"
import type { MonthlyRange } from "@/lib/hooks/useMonthlyRange"
import { formatDateLocale, useTranslation } from "@/lib/i18n"
import { getRecentMonthKeys } from "@/lib/monthlyStats"
import type { Car, CarRecord, OdoLog } from "@/lib/types"

const LINE_COLOR = "#3b82f6"
const DAY_MS = 86400000
// スマホ幅でも日付の目盛りが重ならない数
const TICK_COUNT = 4
// これより点が多いと丸が重なって線が読めなくなる
const MAX_DOTS = 30
const DOT_PROPS = { r: 3, fill: LINE_COLOR, strokeWidth: 0 }

const LABEL_KEYS = {
  l: {
    title: "stats.fuel_economy",
    average: "stats.avg_fuel_economy",
    unit: "stats.unit_km_per_liter",
    fuelUnit: "stats.unit_liter",
    empty: "stats.fuel_economy_empty",
  },
  kwh: {
    title: "stats.energy_economy",
    average: "stats.avg_energy_economy",
    unit: "stats.unit_km_per_kwh",
    fuelUnit: "stats.unit_kwh",
    empty: "stats.energy_economy_empty",
  },
  kg: {
    title: "stats.fuel_economy",
    average: "stats.avg_fuel_economy",
    unit: "stats.unit_km_per_kg",
    fuelUnit: "stats.unit_kg",
    empty: "stats.fuel_economy_empty",
  },
} satisfies Record<FuelUnit, Record<string, string>>

type ChartPoint = FuelEconomySegment & { time: number }

function FuelEconomyTooltip({ active, payload, unit }: Pick<TooltipContentProps, "active" | "payload"> & { unit: FuelUnit }) {
  const { t, locale } = useTranslation()
  const chartChrome = useChartChrome()
  const point = payload?.[0]?.payload as ChartPoint | undefined
  if (!active || !point) return null
  const keys = LABEL_KEYS[unit]
  return (
    <div
      style={{
        background: chartChrome.tooltipBg,
        borderRadius: 8,
        border: `1px solid ${chartChrome.tooltipBorder}`,
        padding: "10px 14px",
      }}
    >
      <p className="text-xs font-medium text-slate-600 dark:text-muted-foreground">{formatDateLocale(point.endDate, locale)}</p>
      <p className="mt-1 text-sm font-bold text-slate-700 dark:text-foreground tabular-nums">{point.economy.toFixed(1)} {t(keys.unit)}</p>
      <p className="mt-0.5 text-[11px] text-slate-500 dark:text-muted-foreground tabular-nums">
        {point.distance.toLocaleString()} {t("stats.unit_km")} / {point.fuel.toFixed(1)} {t(keys.fuelUnit)}
      </p>
    </div>
  )
}

// Line の dot は線が伸びる前にすべて描かれるため、線の先端が届いた点から順に描く
function LineWithDots(props: LineDrawShapeProps) {
  const { points = [], visibleLength } = props
  const reachedPoints: typeof points[number][] = []
  let length = 0
  for (const [i, point] of points.entries()) {
    const prev = points[i - 1]
    if (prev) length += Math.hypot((point.x ?? 0) - (prev.x ?? 0), (point.y ?? 0) - (prev.y ?? 0))
    // 描画アニメーション中でなければ visibleLength は null になる
    if (visibleLength != null && length > visibleLength) break
    reachedPoints.push(point)
  }
  return (
    <>
      <LineDrawShape {...props} />
      {reachedPoints.map((point, i) => (
        <circle key={i} cx={point.x ?? undefined} cy={point.y ?? undefined} {...DOT_PROPS} />
      ))}
    </>
  )
}

function FuelEconomyChart({ segments, unit }: {
  segments: FuelEconomySegment[]
  unit: FuelUnit
}) {
  const chartChrome = useChartChrome()

  const data: ChartPoint[] = segments.map(s => ({ ...s, time: parseISODate(s.endDate)?.getTime() ?? 0 }))
  const first = data[0].time
  const last = data[data.length - 1].time
  const isSingleDay = first === last
  const ticks = isSingleDay
    ? [first]
    : Array.from({ length: TICK_COUNT }, (_, i) => first + ((last - first) * i) / (TICK_COUNT - 1))
  const showsYear = last - first > 365 * DAY_MS

  const formatTick = (time: number) => {
    const date = new Date(time)
    const month = date.getMonth() + 1
    return showsYear ? `${date.getFullYear()}/${month}` : `${month}/${date.getDate()}`
  }

  return (
    <ResponsiveContainer width="100%" height="100%">
      <LineChart data={data} margin={{ top: 12, right: 24, left: 0, bottom: 8 }}>
        <CartesianGrid strokeDasharray="3 3" vertical={false} stroke={chartChrome.gridStroke} />
        <XAxis
          dataKey="time"
          type="number"
          scale="time"
          domain={isSingleDay ? [first - DAY_MS, last + DAY_MS] : [first, last]}
          ticks={ticks}
          interval={0}
          tickFormatter={formatTick}
          fontSize={10}
          axisLine={false}
          tickLine={false}
          dy={10}
          tick={{ fill: chartChrome.axisTick }}
        />
        <YAxis domain={["auto", "auto"]} width={40} fontSize={10} axisLine={false} tickLine={false} tick={{ fill: chartChrome.axisTick }} />
        <Tooltip
          wrapperStyle={{ zIndex: 10 }}
          cursor={{ stroke: chartChrome.gridStroke }}
          content={(props: TooltipContentProps) => <FuelEconomyTooltip active={props.active} payload={props.payload} unit={unit} />}
        />
        <Line
          dataKey="economy"
          type="linear"
          stroke={LINE_COLOR}
          strokeWidth={2}
          shape={data.length <= MAX_DOTS ? LineWithDots : LineDrawShape}
          // 点が1つだけだと線がなく、shape は呼ばれない
          dot={data.length === 1 ? DOT_PROPS : false}
          activeDot={{ r: 5, strokeWidth: 0 }}
          animationDuration={600}
        />
      </LineChart>
    </ResponsiveContainer>
  )
}

export function FuelEconomyCard({ cars, records, odoLogs, showAverage, range, onRangeChange }: {
  /** 統計の対象にする車だけを渡す */
  cars: Car[]
  /** cars の全期間・全カテゴリの記録を渡す */
  records: CarRecord[]
  odoLogs: OdoLog[]
  /** 平均燃費を給油サマリーに出しているときは false にする */
  showAverage: boolean
  /** グラフに出す期間。平均燃費は常に全期間で計算する */
  range: MonthlyRange
  onRangeChange: (range: MonthlyRange) => void
}) {
  const { t } = useTranslation()
  const [selectedCarId, setSelectedCarId] = useState<string | null>(null)

  const fueledCars = useMemo(() => getFueledCars(cars, records), [cars, records])
  const car = fueledCars.find(c => c.id === selectedCarId) ?? fueledCars[0]
  const unit = getFuelUnit(car?.fuel_type)
  const keys = LABEL_KEYS[unit]
  const { segments, average } = useMemo(
    () => car
      ? getCarFuelEconomy(car, records, odoLogs)
      : { segments: [], average: null },
    [car, records, odoLogs],
  )
  const [firstMonth] = getRecentMonthKeys(new Date(), MONTHLY_RANGE_MONTHS[range])
  const visibleSegments = segments.filter(s => !s.isOutlier && s.endDate >= firstMonth)

  return (
    <Card className="border-none bg-white dark:bg-card">
      <CardHeader className="p-4 pb-2">
        <CardTitle className="text-sm font-bold pl-4 text-slate-600 dark:text-muted-foreground">
          {t(keys.title)}
        </CardTitle>
      </CardHeader>
      <CardContent className="px-4 pb-4 pt-0 space-y-3">
        {(fueledCars.length > 1 || (showAverage && average !== null)) && (
          <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
            {fueledCars.length > 1 && (
              <Select value={car.id} onValueChange={setSelectedCarId}>
                <SelectTrigger aria-label={t("common.select_car")} className="w-full sm:w-64 bg-white dark:bg-card border-slate-200 dark:border-border focus:border-slate-400">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {fueledCars.map(c => <SelectItem key={c.id} value={c.id}>{c.name}</SelectItem>)}
                </SelectContent>
              </Select>
            )}
            {showAverage && average !== null && (
              <p className="flex items-baseline gap-1 px-4 text-xs font-medium text-slate-600 dark:text-muted-foreground">
                {t(keys.average)}
                <span className="ml-1 text-xl font-bold tabular-nums tracking-tight text-slate-800 dark:text-foreground">{average.toFixed(1)}</span>
                {t(keys.unit)}
              </p>
            )}
          </div>
        )}
        {average === null ? (
          <div className="h-40 flex flex-col items-center justify-center text-slate-300 dark:text-muted-foreground gap-2">
            <Fuel size={40} strokeWidth={1.5} />
            <p className="px-4 text-center text-balance text-sm font-medium text-slate-500 dark:text-muted-foreground">{t(keys.empty)}</p>
          </div>
        ) : (
          <>
            <div className="flex">
              <MonthlyRangeToggle value={range} onChange={onRangeChange} />
            </div>
            <div className="h-56 w-full">
              {visibleSegments.length === 0 ? (
                <div className="h-full flex flex-col items-center justify-center text-slate-300 dark:text-muted-foreground gap-2">
                  <Fuel size={40} strokeWidth={1.5} />
                  <p className="text-sm font-medium">{t("stats.no_data")}</p>
                </div>
              ) : (
                <FuelEconomyChart key={`${car.id}|${range}`} segments={visibleSegments} unit={unit} />
              )}
            </div>
          </>
        )}
      </CardContent>
    </Card>
  )
}

import type { ReactNode } from "react"
import { Image as ImageIcon } from "lucide-react"
import { Card, CardContent } from "@/components/ui/card"
import { Skeleton, SkeletonText } from "@/components/ui/skeleton"
import { formatDateLocale, formatMonthsPassedLocale, useTranslation } from "@/lib/i18n"
import type { Car } from "@/lib/types"
import { cn } from "@/lib/utils"
import { getCarImageStyle } from "@/utils/carImage"

const STAT_GRID_CLASS = "grid grid-cols-2 mx-4 [&>*:first-child]:pl-0 [&>*:last-child]:pr-0 divide-x [&>*:nth-child(even)]:border-e-0 divide-slate-200 dark:divide-border border-b border-slate-200 dark:border-border"

function Stat({ label, value, valueClassName }: { label: string; value: string; valueClassName?: string }) {
  return (
    <div className="p-4">
      <p className="text-[11px] font-medium text-slate-500 dark:text-muted-foreground mb-1">{label}</p>
      <p className={cn("text-lg font-bold text-slate-800 dark:text-foreground", valueClassName)}>{value}</p>
    </div>
  )
}

/** ラベルと値を1行で出す。`align="start"` は値をラベルのすぐ右に置く */
export function CarDetail({ label, value, align = "between" }: { label: string; value: string; align?: "between" | "start" }) {
  return (
    <div className={cn("flex items-center", align === "between" ? "justify-between" : "gap-4")}>
      <span className="text-slate-500 dark:text-muted-foreground font-medium text-[11px]">{label}</span>
      <span className="font-bold text-slate-700 dark:text-foreground text-[11px]">{value}</span>
    </div>
  )
}

export function CarCard({
  car,
  totalCost,
  gradeAlign,
  imageActions,
  extraDetail,
  footer,
}: {
  car: Car
  totalCost: number
  gradeAlign?: "between" | "start"
  /** 画像の右上に重ねるボタン */
  imageActions?: ReactNode
  /** グレードの下に足す行 */
  extraDetail?: ReactNode
  footer?: ReactNode
}) {
  const { t, locale } = useTranslation()
  const numericClass = "tracking-tight tabular-nums"

  return (
    <Card className="relative border-none overflow-hidden bg-white dark:bg-card p-0">
      {imageActions && <div className="absolute top-3 right-3 flex items-center gap-2 z-20">{imageActions}</div>}
      <div className="relative aspect-[11/6] bg-neutral-300 dark:bg-neutral-800 w-full m-0 border-b border-slate-200 dark:border-border overflow-hidden">
        {car.image_url ? (
          // Storage の公開URLを直接表示し、getCarImageStyle の位置・ズームを img に当てるため next/image は使わない
          // eslint-disable-next-line @next/next/no-img-element
          <img src={car.image_url} alt={car.name} className="absolute inset-0 w-full h-full object-cover" style={getCarImageStyle(car)} />
        ) : (
          <div className="absolute inset-0 flex items-center justify-center">
            <ImageIcon className="h-16 w-16 text-neutral-500 dark:text-neutral-600" strokeWidth={1.5} />
          </div>
        )}
      </div>
      <CardContent className="p-0 m-0">
        <div className="px-4 pb-4 bg-white dark:bg-card relative z-20">
          <h3 className="text-2xl font-bold text-slate-800 dark:text-foreground mt-1">{car.name}</h3>
          <p className="text-[11px] font-medium text-slate-500 dark:text-muted-foreground">{car.maker} {car.model_code} {car.year ? `/ ${t("common.year_format", { year: car.year })}` : ""}</p>
        </div>
        <div className={cn(STAT_GRID_CLASS, "border-t")}>
          <Stat label={t("common.odometer")} value={`${car.current_odo.toLocaleString()} ${t("common.km_unit")}`} valueClassName={numericClass} />
          <Stat label={t("common.total_cost")} value={`¥${totalCost.toLocaleString()}`} valueClassName={numericClass} />
        </div>
        <div className={STAT_GRID_CLASS}>
          <Stat
            label={t("common.distance_since_delivery")}
            value={`${Math.max(0, car.current_odo - (car.purchase_odo || 0)).toLocaleString()} ${t("common.km_unit")}`}
            valueClassName={numericClass}
          />
          <Stat label={t("common.ownership_period")} value={formatMonthsPassedLocale(car.purchase_date, locale)} />
        </div>
        <div className="p-4 flex flex-col gap-2.5 text-xs">
          <CarDetail label={t("common.delivery_date")} value={formatDateLocale(car.purchase_date, locale)} />
          <CarDetail label={t("common.car_age")} value={formatMonthsPassedLocale(car.first_registration_date, locale)} />
          <CarDetail label={t("common.grade")} value={car.grade || "-"} align={gradeAlign} />
          {extraDetail}
        </div>
        {footer}
      </CardContent>
    </Card>
  )
}

/** `extraDetail` と `footer` には、`CarCard` に渡すものと同じ高さのプレースホルダを渡す */
export function CarCardSkeleton({ extraDetail, footer }: { extraDetail?: ReactNode; footer?: ReactNode }) {
  const stats = [...Array(2)].map((_, i) => (
    <div key={i} className="p-4 space-y-2">
      <SkeletonText size="11px" className="w-16" />
      <SkeletonText size="lg" className="w-20" />
    </div>
  ))

  return (
    <div className="bg-white dark:bg-card rounded-xl overflow-hidden">
      <Skeleton className="aspect-[11/6] rounded-none" />
      {/* 画像とテキストの間の余白（実要素は mt-1 だが、隣接する要素同士が接すると余白が無く見えるため広めにとる） */}
      <div className="px-4 pt-3 pb-4 space-y-2">
        <SkeletonText size="2xl" className="w-36 rounded-lg" />
        <SkeletonText size="11px" className="w-48" />
      </div>
      <div className={cn(STAT_GRID_CLASS, "border-t")}>{stats}</div>
      <div className={STAT_GRID_CLASS}>{stats}</div>
      {/* 実カードと同じ text-xs を付け、内側の 9px/10px が継承する行間まで一致させる */}
      <div className="p-4 flex flex-col gap-2.5 text-xs">
        {[...Array(3)].map((_, i) => (
          <div key={i} className="flex justify-between items-center">
            <SkeletonText size="11px" className="w-16" />
            <SkeletonText size="11px" className="w-20" />
          </div>
        ))}
        {extraDetail}
      </div>
      {footer}
    </div>
  )
}

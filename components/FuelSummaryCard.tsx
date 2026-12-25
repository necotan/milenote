import type { ReactElement } from "react"
import { Info } from "lucide-react"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import type { FuelSummary } from "@/lib/fuelStats"
import type { FuelUnit } from "@/lib/fuelTypes"
import { useTranslation } from "@/lib/i18n"

const LABEL_KEYS = {
  l: {
    title: "stats.fuel_summary",
    amount: "stats.total_fuel",
    amountUnit: "stats.unit_liter",
    count: "stats.fuel_count",
    cost: "stats.total_fuel_cost",
    avgUnitPrice: "stats.avg_unit_price",
    priceUnit: "stats.unit_yen_per_liter",
  },
  kwh: {
    title: "stats.charge_summary",
    amount: "stats.total_charge",
    amountUnit: "stats.unit_kwh",
    count: "stats.charge_count",
    cost: "stats.total_charge_cost",
    avgUnitPrice: "stats.avg_charge_unit_price",
    priceUnit: "stats.unit_yen_per_kwh",
  },
  kg: {
    title: "stats.hydrogen_summary",
    amount: "stats.total_hydrogen",
    amountUnit: "stats.unit_kg",
    count: "stats.hydrogen_count",
    cost: "stats.total_hydrogen_cost",
    avgUnitPrice: "stats.avg_hydrogen_unit_price",
    priceUnit: "stats.unit_yen_per_kg",
  },
} satisfies Record<FuelUnit, Record<string, string>>

function BentoTile({
  label, value, unit, note, className = "",
}: {
  label: string
  value: string
  unit: string
  note?: ReactElement
  className?: string
}) {
  return (
    <div className={`rounded-xl p-4 bg-slate-50 dark:bg-surface-2 ${className}`}>
      <p className="text-xs font-medium text-slate-600 dark:text-muted-foreground">{label}</p>
      <div className="flex items-baseline gap-1 mt-1.5">
        <span className="text-xl font-bold tabular-nums text-slate-800 dark:text-foreground tracking-tight">
          {value}
        </span>
        {unit && (
          <span className="text-xs font-medium text-slate-500 dark:text-muted-foreground">
            {unit}
          </span>
        )}
      </div>
      {note && <div className="mt-1.5">{note}</div>}
    </div>
  )
}

export function FuelSummaryCard({ unit, summary, co2Emission }: {
  unit: FuelUnit
  summary: FuelSummary
  /** 渡したときだけCO₂排出量(kg)のタイルを表示する */
  co2Emission?: number
}) {
  const { t } = useTranslation()
  const keys = LABEL_KEYS[unit]

  return (
    <Card className="border-none bg-white dark:bg-card">
      <CardHeader className="p-4 pb-2">
        <CardTitle className="text-sm font-bold pl-4 text-slate-600 dark:text-muted-foreground">
          {t(keys.title)}
        </CardTitle>
      </CardHeader>
      <CardContent className="px-4 pb-4 pt-0">
        <div className="grid grid-cols-2 gap-3">
          <BentoTile label={t(keys.amount)} value={summary.amount.toFixed(1)} unit={t(keys.amountUnit)} />
          <BentoTile label={t(keys.count)} value={summary.count.toLocaleString()} unit={t("stats.unit_count_times")} />
          <BentoTile label={t(keys.cost)} value={`¥${summary.cost.toLocaleString()}`} unit="" />
          <BentoTile
            label={t(keys.avgUnitPrice)}
            value={Math.round(summary.avgUnitPrice).toLocaleString()}
            unit={t(keys.priceUnit)}
          />
          {/* 1枠だけ余るため2列分を使って1行にまとめる */}
          {co2Emission !== undefined && (
            <BentoTile
              label={t("stats.co2_emission")}
              value={Math.round(co2Emission).toLocaleString()}
              unit={t("stats.unit_kg")}
              className="col-span-2"
              note={
                <p className="text-[11px] text-slate-500 dark:text-muted-foreground flex items-center gap-1">
                  <span title={t("stats.co2_note_tooltip")}>
                    <Info size={11} className="text-slate-500 dark:text-muted-foreground cursor-help shrink-0" />
                  </span>
                  {t("stats.co2_note")}
                </p>
              }
            />
          )}
        </div>
      </CardContent>
    </Card>
  )
}

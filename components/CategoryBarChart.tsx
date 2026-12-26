import type { ReactNode } from "react"
import { ResponsiveContainer, Legend, XAxis, YAxis, CartesianGrid, Tooltip, BarChart, Bar } from "recharts"
import type { TooltipContentProps, XAxisProps } from "recharts"
import { MAX_BAR_SIZE, RoundedBarStack } from "@/components/RoundedBarStack"
import { renderGridLegend } from "@/components/chartLegend"
import type { CategoryKey, CategoryTotals } from "@/lib/categoryTotals"
import { useChartChrome } from "@/lib/hooks/useChartChrome"
import { useTranslation } from "@/lib/i18n"

// CSS の transform アニメーションは SVG 上で描画残骸を生むため、Recharts 本体の矩形ジオメトリを補間するアニメーションを使用する
const BAR_ANIM_DURATION_MS = 600
const BAR_ANIM_STAGGER_MS = 90
const BAR_ANIM_EASING = "cubic-bezier(0.33, 1, 0.68, 1)"

const formatAmountTick = (v: number | string) => Number(v).toLocaleString()

type CategoryBarTooltipProps = Pick<TooltipContentProps, "active" | "payload" | "label"> & {
  formatLabel: (period: string) => string
}

function CategoryBarTooltip({ active, payload, label, formatLabel }: CategoryBarTooltipProps) {
  const { t } = useTranslation()
  const chartChrome = useChartChrome()
  if (!active || !payload) return null
  // 0円の項目を除外して高さを抑える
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
      <p className="mb-1.5 text-xs font-medium text-slate-600 dark:text-muted-foreground">{formatLabel(String(label))}</p>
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

type CategoryBarChartProps = {
  data: CategoryTotals[]
  categories: CategoryKey[]
  colors: Record<string, { color: string }>
  formatTick: (period: string) => string
  formatTooltipLabel: (period: string) => string
  barGapPercent?: number
  ticks?: string[]
  interval?: XAxisProps["interval"]
}

/**
 * 期間ごとの費用をカテゴリ別に積み上げる棒グラフ。親要素の高さいっぱいに広がる。
 * 棒が伸びるアニメーションを最初から再生するには、key を変えて再マウントする。
 */
export function CategoryBarChart({
  data, categories, colors, formatTick, formatTooltipLabel, barGapPercent = 30, ticks, interval = "preserveEnd",
}: CategoryBarChartProps) {
  const { t } = useTranslation()
  const chartChrome = useChartChrome()

  const renderLegendLabel = (value: string) => (
    <span className="text-xs font-medium text-slate-600 dark:text-muted-foreground">{t(`categories.${value}`)}</span>
  )
  const renderTooltip = (props: TooltipContentProps): ReactNode => (
    <CategoryBarTooltip active={props.active} payload={props.payload} label={props.label} formatLabel={formatTooltipLabel} />
  )

  return (
    <div className="bar-anim h-full w-full">
      <style>{`
        .bar-anim .recharts-legend-wrapper {
          animation: chartFadeIn 0.5s ease-out 0.4s backwards;
        }
        @keyframes chartFadeIn {
          from { opacity: 0; transform: translateY(4px); }
          to { opacity: 1; transform: translateY(0); }
        }
      `}</style>
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={data} margin={{ top: 20, right: 30, left: 10, bottom: 4 }} barCategoryGap={`${barGapPercent}%`} maxBarSize={MAX_BAR_SIZE}>
          <CartesianGrid strokeDasharray="3 3" vertical={false} stroke={chartChrome.gridStroke} />
          <XAxis dataKey="period" fontSize={10} axisLine={false} tickLine={false} dy={10} tick={{ fill: chartChrome.axisTick }} tickFormatter={formatTick} ticks={ticks} interval={interval} />
          <YAxis fontSize={10} axisLine={false} tickLine={false} tick={{ fill: chartChrome.axisTick }} width={65} tickFormatter={formatAmountTick} />
          <Tooltip wrapperStyle={{ zIndex: 10 }} cursor={{ fill: chartChrome.cursorFill }} content={renderTooltip} />
          <Legend verticalAlign="bottom" content={renderGridLegend(renderLegendLabel)} />
          <RoundedBarStack barCount={data.length} categoryGapPercent={barGapPercent}>
            {categories.map((cat, index) => (
              <Bar
                key={cat}
                dataKey={cat}
                fill={colors[cat].color}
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
  )
}

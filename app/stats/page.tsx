"use client"

import { memo, useCallback, useEffect, useMemo, useRef, useState } from "react"
import type { CSSProperties, ReactElement, ReactNode } from "react"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { SegmentedToggle } from "@/components/ui/SegmentedToggle"
import { Skeleton, SkeletonTabs, SkeletonText } from "@/components/ui/skeleton"
import {
  PieChart, Pie, Cell, ResponsiveContainer, Label, Legend,
  ComposedChart, Line, Area, XAxis, YAxis, CartesianGrid, Tooltip,
  BarChart, Bar, BarStack
} from "recharts"
import type { Coordinate, DotItemDotProps, PieLabelRenderProps, TooltipContentProps, TooltipValueType } from "recharts"
import { Globe, Moon, PieChart as PieIcon, BarChart3, CalendarDays, ChevronDown, Info, LineChart as LineChartIcon } from "lucide-react"
import { useTheme } from "next-themes"
import { DatePicker } from "@/components/ui/DatePicker"
import { useTranslation } from "@/lib/i18n"
import { usePageLoadingGate } from "@/lib/loadingGate"
import { useSupabaseUser } from "@/lib/hooks/useSupabaseUser"
import { useCars } from "@/lib/hooks/useCars"
import { useRecords } from "@/lib/hooks/useRecords"
import { getOwnershipStartYear, getYearlyRange, getYearRowState } from "@/lib/yearlyStats"
import { getRecentMonthKeys } from "@/lib/monthlyStats"
import { toISODate } from "@/lib/date/calendar"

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

// 区切り線（strokeWidth 2）はパスの内側にも1pxずつ食い込むため、これより細いスライスは、塗りが完全に覆われて色が見えなくなる
// ラベルのパーセントは値と合計から算出するため、最小角度を設けても表示される数値は正確なまま
// ただしスライスの面積は本来より大きくなるため、見た目の面積に対してパーセント表示が小さく見える
const PIE_MIN_ANGLE_DEG = 3

// 円グラフの外径（ラベル位置の事前計算にも使うため定数化）
const PIE_OUTER_RADIUS = 80

// CSS の transform アニメーションは SVG 上で描画残骸を生むため、Recharts 本体の矩形ジオメトリを補間するアニメーションを使用する
const BAR_ANIM_DURATION_MS = 600
const BAR_ANIM_STAGGER_MS = 90
const BAR_ANIM_EASING = "cubic-bezier(0.33, 1, 0.68, 1)"

type MonthlyRange = "6m" | "1y" | "2y" | "3y"
const MONTHLY_RANGE_MONTHS: Record<MonthlyRange, number> = { "6m": 6, "1y": 12, "2y": 24, "3y": 36 }
const isMonthlyRange = (v: string | null): v is MonthlyRange => v !== null && v in MONTHLY_RANGE_MONTHS

// 1年を超えると全月の目盛りは重なるため、1月と7月だけに絞り、1月は年を表示して年の区切りを示す
const DENSE_MONTHLY_THRESHOLD = 12

// スマホ幅でも年ラベルが重ならない上限
const YEARLY_RANGE_LIMITS = { min: 3, max: 10 }

type Record_ = {
  category: string
  amount: number
  date: string
  fuel_amount: string | number | null
  car_id: string | null
}

// 燃料種別ごとのCO₂排出係数 (kg-CO₂/L)
// EV・FCV(水素)は走行時排出ゼロ、その他/未設定はガソリン相当として扱う
const CO2_COEFFICIENT: Record<string, number> = {
  "regular": 2.32,
  "premium": 2.32,
  "diesel": 2.62,
  "ev": 0,
  "hydrogen": 0,
  "other": 2.32,
}
const CO2_COEFFICIENT_DEFAULT = 2.32

const estimateLabelWidth = (text: string): number => {
  let width = 0
  for (const ch of text) width += ch.charCodeAt(0) > 0xff ? 10 : 5.8
  return width
}

// ラベルは金額・パーセントの2行表示（fontSize 10、tspan dy -0.55em/1.1em）で実際の描画高さが約32pxあるため、それより余裕を持った値にする
const PIE_LABEL_MIN_GAP = 34

// ラベル引き出し線の長さ（Recharts の label.offsetRadius デフォルト値と同じ）
const PIE_LABEL_OFFSET_RADIUS = 20

type PieLabelSide = "start" | "end" | "middle"

// Recharts が内部で使う角度計算（Pie.js の computePieSectors と同じ式）を再現してラベルの本来のY位置を先に求める
// 近い位置にあるものを「クラスタ」としてまとめ、そのクラスタの元のY位置の平均を軸に均等な間隔へ配置し直す
// cx/cy はコンテナサイズ次第で変わるが、ラベル同士のY差分は半径と角度だけで決まるため、実際のコンテナサイズを知らなくても差分（delta）だけ事前計算できる
// labelとlabelLineは同じ index の delta を共有することで線のズレを防ぐ
const computePieLabelYDeltas = (
  categoryData: { value: number }[],
  minAngleDeg: number,
  outerRadius: number
): Map<number, number> => {
  const deltas = new Map<number, number>()
  const sum = categoryData.reduce((s, d) => s + d.value, 0)
  const notZeroCount = categoryData.filter(d => d.value !== 0).length
  if (sum <= 0 || notZeroCount === 0) return deltas

  const realTotalAngle = 360 - notZeroCount * minAngleDeg
  const radius = outerRadius + PIE_LABEL_OFFSET_RADIUS

  type Entry = { index: number; side: PieLabelSide; y: number }
  const entries: Entry[] = []
  let cursor = 0
  categoryData.forEach((d, index) => {
    const percent = d.value / sum
    const startAngle = cursor
    const sweep = d.value !== 0 ? minAngleDeg + percent * realTotalAngle : 0
    const endAngle = startAngle + sweep
    cursor = endAngle
    if (d.value === 0) return

    const midAngle = (startAngle + endAngle) / 2
    const rad = (midAngle * Math.PI) / 180
    const x = radius * Math.cos(rad)
    const y = -radius * Math.sin(rad)
    const side: PieLabelSide = x > 0.5 ? "start" : x < -0.5 ? "end" : "middle"
    entries.push({ index, side, y })
  })

  const sides: PieLabelSide[] = ["start", "end", "middle"]
  for (const side of sides) {
    const group = entries.filter(e => e.side === side).sort((a, b) => a.y - b.y)
    type Cluster = { members: Entry[]; center: number }
    const clusters: Cluster[] = group.map(e => ({ members: [e], center: e.y }))
    const halfSpan = (c: Cluster) => ((c.members.length - 1) / 2) * PIE_LABEL_MIN_GAP

    // 広げたクラスタが隣のクラスタに食い込むことがあるため、重なりがなくなるまでマージと中心の再計算を繰り返す
    let merged = true
    while (merged) {
      merged = false
      for (let i = 0; i < clusters.length - 1; i++) {
        const upper = clusters[i]
        const lower = clusters[i + 1]
        if ((lower.center - halfSpan(lower)) - (upper.center + halfSpan(upper)) >= PIE_LABEL_MIN_GAP) continue
        const members = [...upper.members, ...lower.members]
        clusters.splice(i, 2, { members, center: members.reduce((s, e) => s + e.y, 0) / members.length })
        merged = true
        break
      }
    }

    clusters.forEach(c => {
      if (c.members.length < 2) return
      const top = c.center - halfSpan(c)
      c.members.forEach((e, k) => {
        deltas.set(e.index, top + k * PIE_LABEL_MIN_GAP - e.y)
      })
    })
  }

  return deltas
}

const createCustomizedLabel = (t: (key: string, params?: Record<string, string | number>) => string, locale: string, fillColor: string, pieLabelDeltas: Map<number, number>) => {
  const PieCustomLabel = (props: PieLabelRenderProps) => {
    const { x, y, cx, percent, value, textAnchor, index } = props;

    const formatValue = (val: number) => {
      const truncateToOneDecimal = (num: number, divisor: number) => {
        return (Math.floor(num / (divisor / 10)) / 10).toString();
      };

      if (locale === "en") {
        if (val >= 1000) {
          return `¥${truncateToOneDecimal(val, 1000)}${t("stats.unit_k")}`;
        }
        return `¥${val.toLocaleString()}`;
      }
      if (val >= 10000) {
        return `¥${truncateToOneDecimal(val, 10000)}${t("stats.unit_ten_thousand")}`;
      }
      return `¥${val.toLocaleString()}`;
    };

    const amountText = formatValue(value);
    const percentText = `(${((percent ?? 0) * 100).toFixed(1)}%)`;

    // ラベルがカード（SVG）の端に張り付かないよう、テキスト幅を概算して左右に最低限の余白を確保する
    const EDGE_PAD = 8;
    const svgWidth = Number(cx) * 2;
    const textWidth = Math.max(estimateLabelWidth(amountText), estimateLabelWidth(percentText));
    let clampedX = Number(x);
    if (textAnchor === "end") {
      clampedX = Math.max(clampedX, EDGE_PAD + textWidth);
    } else if (textAnchor === "start") {
      clampedX = Math.min(clampedX, svgWidth - EDGE_PAD - textWidth);
    } else {
      clampedX = Math.min(Math.max(clampedX, EDGE_PAD + textWidth / 2), svgWidth - EDGE_PAD - textWidth / 2);
    }

    const clampedY = Number(y) + (pieLabelDeltas.get(index) ?? 0);

    return (
      <text
        x={clampedX}
        y={clampedY}
        fill={fillColor}
        textAnchor={textAnchor as "start" | "middle" | "end"}
        dominantBaseline="central"
        fontSize={10}
        fontWeight="500"
        style={{ animation: "pieLabelFadeIn 0.75s ease-out forwards" }}
      >
        <tspan x={clampedX} dy="-0.55em">{amountText}</tspan>
        <tspan x={clampedX} dy="1.1em">{percentText}</tspan>
      </text>
    );
  };
  PieCustomLabel.displayName = "PieCustomLabel";
  return PieCustomLabel;
};

// 引き出し線はラベル文字と必ず同じ条件で描画する（どちらか一方だけが描かれると、どのラベルにも繋がらない線が残る）
// 終点のY座標はラベル側と同じ delta を適用し、重なり回避で動いたラベルに追従させる
// Recharts は labelLine に渡す props の型を公開していないため、使う項目だけを定義する
type PieLabelLineProps = {
  points?: readonly Coordinate[]
  index: number
}

const createCustomizedLabelLine = (strokeColor: string, pieLabelDeltas: Map<number, number>) => {
  const PieCustomLabelLine = (props: PieLabelLineProps) => {
    const { points, index } = props;
    if (!points || points.length < 2) {
      return <path d="" stroke="none" fill="none" />;
    }

    const endPoint = points[1];
    const endY = Number(endPoint.y) + (pieLabelDeltas.get(index) ?? 0);

    return (
      <path
        className="recharts-pie-label-line"
        d={`M${points[0].x},${points[0].y}L${endPoint.x},${endY}`}
        stroke={strokeColor}
        strokeWidth={1}
        fill="none"
      />
    );
  };
  PieCustomLabelLine.displayName = "PieCustomLabelLine";
  return PieCustomLabelLine;
};

type PeriodPreset = "3m" | "1y" | "year" | "all" | "custom"

function PeriodDateRow({
  label, value, display, onChange,
}: {
  label: string
  value: string
  display: string
  onChange: (v: string) => void
}) {
  return (
    <div className="flex items-center justify-between py-2.5">
      <span className="text-xs font-medium text-slate-600 dark:text-muted-foreground">{label}</span>
      <DatePicker
        variant="inline"
        value={value}
        onChange={onChange}
        formatLabel={() => display}
        aria-label={label}
        className="text-sm font-bold text-slate-800 dark:text-foreground tabular-nums"
      />
    </div>
  )
}

function PeriodFilter({
  preset, onPresetChange,
  start, end, onStartChange, onEndChange,
}: {
  preset: PeriodPreset
  onPresetChange: (p: PeriodPreset) => void
  start: string; end: string
  onStartChange: (v: string) => void
  onEndChange: (v: string) => void
}) {
  const { t, locale } = useTranslation()
  const [expanded, setExpanded] = useState(false)

  const formatDisplayDate = (iso: string) => {
    if (!iso) return "—"
    const [y, m, d] = iso.split("-").map(Number)
    if (locale === "en") {
      const names = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"]
      return `${names[m - 1]} ${d}, ${y}`
    }
    return t("common.date_full", { y, m, d })
  }

  const formatSummaryDate = (iso: string) => {
    if (!iso) return "—"
    const [y, m, d] = iso.split("-").map(Number)
    return locale === "en" ? `${m}/${d}/${y}` : `${y}/${m}/${d}`
  }

  const presets: { value: PeriodPreset; label: string }[] = [
    { value: "year", label: t("stats.period_this_year") },
    { value: "3m", label: t("stats.period_3m") },
    { value: "1y", label: t("stats.period_1y") },
    { value: "all", label: t("stats.period_all") },
  ]

  const EASE_APPLE = "cubic-bezier(0.32, 0.72, 0, 1)"
  // translate3d と will-change を併用することで、Safari で transform のみのアニメーションがカクつく問題を回避
  const fadeItemStyle = (index: number): CSSProperties => ({
    opacity: expanded ? 1 : 0,
    transform: expanded ? "translate3d(0, 0, 0)" : "translate3d(0, -8px, 0)",
    willChange: "opacity, transform",
    transitionProperty: "opacity, transform",
    transitionDuration: expanded ? "320ms" : "200ms",
    transitionTimingFunction: EASE_APPLE,
    transitionDelay: expanded ? `${60 + index * 45}ms` : `${(2 - index) * 30}ms`,
  })

  return (
    <div className="px-4 pb-3 pt-2">
      <div className="mb-2.5 flex justify-end">
        <SegmentedToggle value={preset} onChange={onPresetChange} options={presets} />
      </div>

      <button
        type="button"
        onClick={() => setExpanded(v => !v)}
        aria-expanded={expanded}
        className="flex w-full items-center gap-2 rounded-lg bg-slate-100 dark:bg-muted px-3 py-2.5 text-left transition-colors hover:bg-slate-200/70 dark:hover:bg-muted/70"
      >
        <CalendarDays size={14} className="shrink-0 text-slate-600 dark:text-muted-foreground" />
        <span className="text-sm font-bold text-slate-800 dark:text-foreground tabular-nums">
          {formatSummaryDate(start)} {locale === "en" ? "–" : "〜"} {formatSummaryDate(end)}
        </span>
        <ChevronDown
          size={16}
          className="ml-auto shrink-0 text-slate-500 dark:text-muted-foreground"
          style={{
            transform: expanded ? "rotate(180deg)" : "rotate(0deg)",
            transition: `transform 380ms ${EASE_APPLE}`,
          }}
        />
      </button>

      <div
        aria-hidden={!expanded}
        className="grid"
        style={{
          gridTemplateRows: expanded ? "1fr" : "0fr",
          transition: `grid-template-rows 380ms ${EASE_APPLE} ${expanded ? "0ms" : "140ms"}`,
        }}
      >
        <div className="min-h-0 overflow-hidden">
          <div className={`mt-2.5 ${expanded ? "" : "pointer-events-none"}`}>
            <div className="rounded-lg bg-slate-100 dark:bg-muted px-3 divide-y divide-slate-300 dark:divide-border">
              <div style={fadeItemStyle(0)}>
                <PeriodDateRow
                  label={t("stats.start_date")}
                  value={start}
                  display={formatDisplayDate(start)}
                  onChange={onStartChange}
                />
              </div>
              <div style={fadeItemStyle(1)}>
                <PeriodDateRow
                  label={t("stats.end_date")}
                  value={end}
                  display={formatDisplayDate(end)}
                  onChange={onEndChange}
                />
              </div>
            </div>
            <p
              className="mt-2.5 flex items-center justify-end gap-1 px-1 text-[11px] text-slate-500 dark:text-muted-foreground"
              style={fadeItemStyle(2)}
            >
              <Info size={12} className="shrink-0" />
              {t("stats.period_edit_hint")}
            </p>
          </div>
        </div>
      </div>
    </div>
  )
}

type ChartChrome = {
  gridStroke: string
  axisTick: string
  sliceStroke: string
  dotStroke: string
  tooltipBg: string
  tooltipBorder: string
  tooltipText: string
  tooltipLabel: string
  labelLineStroke: string
  pieLabelFill: string
  cursorFill: string
}

type CategoryDatum = { name: string; value: number; fill: string }

// Recharts の Pie は再レンダーのたびに内部レイヤーを作り直し pieRotateIn が再生されるため、無関係な state 更新の影響を受けないよう memo 化する
const CategoryBreakdownCard = memo(function CategoryBreakdownCard({
  categoryData, pieLabelDeltas, totalAmount, pieAnimKey, chartChrome,
  catPreset, catDisplayStart, catDisplayEnd, onPresetChange, onStartChange, onEndChange,
  renderGridLegend, renderRawLegendLabel,
}: {
  categoryData: CategoryDatum[]
  pieLabelDeltas: Map<number, number>
  totalAmount: number
  pieAnimKey: number
  chartChrome: ChartChrome
  catPreset: PeriodPreset
  catDisplayStart: string
  catDisplayEnd: string
  onPresetChange: (p: PeriodPreset) => void
  onStartChange: (v: string) => void
  onEndChange: (v: string) => void
  renderGridLegend: (formatLabel: (value: string) => ReactElement) => (props: { payload?: readonly { value?: string | number; color?: string }[] }) => ReactElement
  renderRawLegendLabel: (value: string) => ReactElement
}) {
  const { t, locale } = useTranslation()

  return (
    <Card className="border-none bg-white dark:bg-card">
      <CardHeader className="p-4 pb-0">
        <CardTitle className="text-sm font-bold pl-4 text-slate-600 dark:text-muted-foreground">
          {t("stats.category_breakdown")}
        </CardTitle>
      </CardHeader>
      <PeriodFilter
        preset={catPreset}
        onPresetChange={onPresetChange}
        start={catDisplayStart} end={catDisplayEnd}
        onStartChange={onStartChange} onEndChange={onEndChange}
      />
      <CardContent className="h-[21rem] p-0">
        {categoryData.length === 0 ? (
          <div className="h-full flex flex-col items-center justify-center text-slate-300 dark:text-muted-foreground gap-2">
            <PieIcon size={40} strokeWidth={1.5} />
            <p className="text-sm font-medium">{t("stats.no_data")}</p>
          </div>
        ) : (
          <>
            <style>{`
              @keyframes pieRotateIn {
                from { transform: rotate(-180deg); opacity: 0; }
                to { transform: rotate(0deg); opacity: 1; }
              }
              @keyframes pieLabelFadeIn {
                0%, 40% { opacity: 0; }
                100% { opacity: 1; }
              }
              .pie-anim .recharts-pie > .recharts-layer:not(.recharts-pie-labels) {
                transform-box: fill-box;
                transform-origin: center;
                animation: pieRotateIn 0.75s cubic-bezier(0.33, 1, 0.68, 1) forwards;
              }
              .pie-anim .recharts-label-list text,
              .pie-anim .recharts-layer.recharts-label text,
              .pie-anim .recharts-label-list line,
              .pie-anim .recharts-pie-label-line,
              .pie-anim .recharts-pie-label-line path {
                animation: pieLabelFadeIn 0.75s ease-out forwards;
              }
            `}</style>
            <div key={pieAnimKey} className="pie-anim" style={{ width: "100%", height: "100%" }}>
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie data={categoryData} cx="50%" cy="50%" innerRadius={60} outerRadius={PIE_OUTER_RADIUS} minAngle={PIE_MIN_ANGLE_DEG} dataKey="value" stroke={chartChrome.sliceStroke} strokeWidth={2} strokeLinejoin="round" isAnimationActive={false} label={createCustomizedLabel(t, locale, chartChrome.pieLabelFill, pieLabelDeltas)} labelLine={createCustomizedLabelLine(chartChrome.labelLineStroke, pieLabelDeltas)}>
                    {categoryData.map((entry, index) => <Cell key={`cell-${index}`} fill={entry.fill} />)}
                    {/* fill を省略すると Recharts 3.11 以降は既定色 #808080 をインライン style に入れ、fill-* クラスが効かなくなるため currentColor を渡して text-* で色を指定する */}
                    <Label value={`¥${totalAmount.toLocaleString()}`} position="center" dy={-8} fill="currentColor" className="text-base font-bold text-slate-800 dark:text-foreground" />
                    <Label value={t("stats.total")} position="center" dy={8} fill="currentColor" className="text-[11px] font-bold text-slate-500 dark:text-muted-foreground" />
                  </Pie>
                  <Tooltip wrapperStyle={{ zIndex: 10 }} contentStyle={{ borderRadius: '8px', border: `1px solid ${chartChrome.tooltipBorder}`, boxShadow: 'none', backgroundColor: chartChrome.tooltipBg }} itemStyle={{ color: chartChrome.tooltipText }} formatter={(value, name) => [`¥${Number(value).toLocaleString()}`, String(name)]} />
                  <Legend verticalAlign="bottom" content={renderGridLegend(renderRawLegendLabel)} />
                </PieChart>
              </ResponsiveContainer>
            </div>
          </>
        )}
      </CardContent>
    </Card>
  )
})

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

const LINE_ANIM_DURATION_MS = 900

// 関数コンポーネントへの displayName の代入は描画中の値の書き換えとみなされるため、コンポーネントの外で作る
function createLineDot(lastIndex: number, stroke: string) {
  const LineDot = ({ cx, cy, index, value }: DotItemDotProps) => {
    if (cx == null || cy == null || value == null) {
      return <g key={`line-dot-${index}`} />
    }
    const denom = Math.max(lastIndex, 1)
    const delay = (Math.min(index, lastIndex) / denom) * LINE_ANIM_DURATION_MS
    return (
      <circle
        key={`line-dot-${index}`}
        cx={cx}
        cy={cy}
        r={4}
        fill="#3b82f6"
        stroke={stroke}
        strokeWidth={2}
        className="line-dot-anim"
        style={{ animationDelay: `${delay}ms` }}
      />
    )
  }
  LineDot.displayName = "LineDot"
  return LineDot
}

// 折れ線グラフの実パス長を測定して CSS 変数に反映し、線と点のアニメーションを同期させる
// 初期マウント時に該当タブが非アクティブで DOM が無いケースに対応するため、container を state で受けてアタッチされたタイミングで測定する
function useLineReady(container: HTMLDivElement | null): boolean {
  const [ready, setReady] = useState(false)
  useEffect(() => {
    if (!container) return
    let raf = 0
    let attempts = 0
    const measure = () => {
      const path = container.querySelector(".recharts-line-curve") as SVGPathElement | null
      if (path) {
        const len = path.getTotalLength()
        if (len > 0) {
          container.style.setProperty("--line-length", `${len}`)
          setReady(true)
          return
        }
      }
      if (attempts++ < 30) raf = requestAnimationFrame(measure)
    }
    raf = requestAnimationFrame(measure)
    return () => {
      if (raf) cancelAnimationFrame(raf)
      setReady(false)
    }
  }, [container])
  return ready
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

  const [catPreset, setCatPreset] = useState<PeriodPreset>("all")
  const [catStart, setCatStart] = useState("")
  const [catEnd, setCatEnd] = useState("")

  const [monthlyChartType, setMonthlyChartType] = useState<"line" | "bar">("line")
  const [monthlyRange, setMonthlyRange] = useState<MonthlyRange>("6m")
  const [yearlyChartType, setYearlyChartType] = useState<"line" | "bar">("bar")
  const [isColorful, setIsColorful] = useState(false)

  const [pieAnimKey, setPieAnimKey] = useState(0)
  const hasAnimatedPie = useRef(false)
  const isFirstCatFilter = useRef(true)

  const currentYear = new Date().getFullYear()

  // 折れ線グラフの線の描画と点の出現を同期
  // タブ切替時に DOM がマウントされたタイミングで測定を発火させるため、callback ref として state を使用する
  const [monthlyLineContainer, setMonthlyLineContainer] = useState<HTMLDivElement | null>(null)
  const [yearlyLineContainer, setYearlyLineContainer] = useState<HTMLDivElement | null>(null)
  const monthlyLineReady = useLineReady(monthlyLineContainer)
  const yearlyLineReady = useLineReady(yearlyLineContainer)

  const { t, locale } = useTranslation()

  usePageLoadingGate(!loading)

  // グリッド線、軸目盛り、円グラフの区切り線、ツールチップ背景などの構造部分だけをテーマに応じて出し分ける
  const { resolvedTheme } = useTheme()
  const isDark = resolvedTheme === "dark"
  const chartChrome = useMemo(() => ({
    gridStroke: isDark ? "#404040" : "#f5f5f5",
    axisTick: "#737373",
    sliceStroke: isDark ? "#18181b" : "#ffffff",
    dotStroke: isDark ? "#18181b" : "#ffffff",
    tooltipBg: isDark ? "#404040" : "#f5f5f5",
    tooltipBorder: isDark ? "#525252" : "#d4d4d4",
    tooltipText: isDark ? "#f5f5f5" : "#404040",
    tooltipLabel: isDark ? "#a3a3a3" : "#525252",
    labelLineStroke: isDark ? "#525252" : "#d4d4d4",
    pieLabelFill: isDark ? "#a3a3a3" : "#525252",
    cursorFill: isDark ? "rgba(255,255,255,0.06)" : "rgba(0,0,0,0.04)",
    areaFrom: isDark ? "rgba(96,165,250,0.5)" : "rgba(59,130,246,0.35)",
    areaTo: isDark ? "rgba(96,165,250,0.12)" : "rgba(59,130,246,0.06)",
  }), [isDark])

  // SSR の初期HTMLと一致させるため、保存済みのグラフ表示設定はマウント後に反映する
  useEffect(() => {
    const savedMonthly = localStorage.getItem("milenote_monthly_chart") as "line" | "bar"
    // eslint-disable-next-line react-hooks/set-state-in-effect
    if (savedMonthly) setMonthlyChartType(savedMonthly)

    const savedMonthlyRange = localStorage.getItem("milenote_monthly_range")
    if (isMonthlyRange(savedMonthlyRange)) setMonthlyRange(savedMonthlyRange)

    const savedYearly = localStorage.getItem("milenote_yearly_chart") as "line" | "bar"
    if (savedYearly) setYearlyChartType(savedYearly)

    const savedColorful = localStorage.getItem("milenote_colorful_pie") === "true"
    setIsColorful(savedColorful)
  }, [])

  const todayStr = toISODate(new Date())
  const threeMonthsAgoStr = (() => {
    const now = new Date()
    return toISODate(new Date(now.getFullYear(), now.getMonth() - 3, now.getDate()))
  })()
  const oneYearAgoStr = (() => {
    const now = new Date()
    return toISODate(new Date(now.getFullYear() - 1, now.getMonth(), now.getDate()))
  })()
  const yearStartStr = `${currentYear}-01-01`
  const minRecordDate = useMemo(
    () => records.reduce((min, r) => (!min || r.date < min ? r.date : min), "") || todayStr,
    [records, todayStr],
  )

  const catDisplayStart = catPreset === "3m" ? threeMonthsAgoStr
    : catPreset === "1y" ? oneYearAgoStr
    : catPreset === "year" ? yearStartStr
    : catPreset === "all" ? minRecordDate
    : catStart
  const catDisplayEnd = catPreset === "custom" ? catEnd : todayStr

  const catFilterStart = catPreset === "all" ? "" : catDisplayStart
  const catFilterEnd = catPreset === "all" ? "" : catDisplayEnd

  // カテゴリ別内訳カードの props を安定させるため useCallback で参照を固定する
  const selectCatPreset = useCallback((p: PeriodPreset) => {
    if (p === "custom" && catPreset !== "custom") {
      setCatStart(catDisplayStart)
      setCatEnd(catDisplayEnd)
    }
    setCatPreset(p)
  }, [catPreset, catDisplayStart, catDisplayEnd])

  const changeCatStart = useCallback((v: string) => {
    if (catPreset !== "custom") {
      setCatEnd(catDisplayEnd)
      setCatPreset("custom")
    }
    setCatStart(v)
  }, [catPreset, catDisplayEnd])
  const changeCatEnd = useCallback((v: string) => {
    if (catPreset !== "custom") {
      setCatStart(catDisplayStart)
      setCatPreset("custom")
    }
    setCatEnd(v)
  }, [catPreset, catDisplayStart])

  // 月別/年別のグラフ種別トグルなど無関係な再レンダーで参照が変わらないよう useMemo で固定する
  const catFilteredRecords = useMemo(() => records.filter(r => {
    if (catFilterStart && r.date < catFilterStart) return false
    if (catFilterEnd && r.date > catFilterEnd) return false
    return true
  }), [records, catFilterStart, catFilterEnd])

  const selectMonthlyChart = (type: "line" | "bar") => {
    setMonthlyChartType(type)
    localStorage.setItem("milenote_monthly_chart", type)
  }

  const selectMonthlyRange = (range: MonthlyRange) => {
    setMonthlyRange(range)
    localStorage.setItem("milenote_monthly_range", range)
  }

  const selectYearlyChart = (type: "line" | "bar") => {
    setYearlyChartType(type)
    localStorage.setItem("milenote_yearly_chart", type)
  }

  const activeCategoryMap = isColorful ? CATEGORY_MAP_COLORFUL : CATEGORY_MAP_BLUE
  const categoryData = useMemo(() => catFilteredRecords.reduce((acc: CategoryDatum[], curr) => {
    const config = activeCategoryMap[curr.category] || activeCategoryMap.other
    const label = t(`categories.${curr.category}`)
    const found = acc.find(a => a.name === label)
    if (found) found.value += curr.amount
    else acc.push({ name: label, value: curr.amount, fill: config.color })
    return acc
  }, []), [catFilteredRecords, activeCategoryMap, t])

  // labelとlabelLineで共有するため categoryData 変化時のみ再生成する
  const pieLabelDeltas = useMemo(
    () => computePieLabelYDeltas(categoryData, PIE_MIN_ANGLE_DEG, PIE_OUTER_RADIUS),
    [categoryData],
  )

  const totalAmount = useMemo(
    () => catFilteredRecords.reduce((sum, r) => sum + r.amount, 0),
    [catFilteredRecords],
  )

  useEffect(() => {
    if (categoryData.length > 0 && !hasAnimatedPie.current) {
      hasAnimatedPie.current = true
      setPieAnimKey(k => k + 1)
    }
  }, [categoryData.length])

  useEffect(() => {
    if (isFirstCatFilter.current) { isFirstCatFilter.current = false; return }
    setPieAnimKey(k => k + 1)
  }, [catFilterStart, catFilterEnd])


  type MonthlyBucket = { month: string; amount: number } & Record<CategoryKey, number>
  const monthlyData = useMemo<MonthlyBucket[]>(() => {
    const months: MonthlyBucket[] = getRecentMonthKeys(new Date(), MONTHLY_RANGE_MONTHS[monthlyRange])
      .map(month => ({ month, amount: 0, ...buildEmptyCategoryBuckets() }))
    const byMonth = new Map(months.map(m => [m.month, m]))
    records.forEach(r => {
      const found = byMonth.get(r.date.substring(0, 7))
      if (!found) return
      const cat = normalizeCategoryKey(r.category)
      found[cat] += r.amount
      found.amount += r.amount
    })
    return months
  }, [records, monthlyRange])
  const isMonthlyDense = monthlyData.length > DENSE_MONTHLY_THRESHOLD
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

  type YearlyBucket = { year: number; amount: number } & Record<CategoryKey, number>
  const yearlyData = useMemo<YearlyBucket[]>(() => {
    const years: YearlyBucket[] = getYearlyRange(currentYear, ownershipStartYear, YEARLY_RANGE_LIMITS)
      .map(year => ({ year, amount: 0, ...buildEmptyCategoryBuckets() }))
    const byYear = new Map(years.map(y => [y.year, y]))
    records.forEach(r => {
      const found = byYear.get(parseInt(r.date.substring(0, 4), 10))
      if (!found) return
      const cat = normalizeCategoryKey(r.category)
      found[cat] += r.amount
      found.amount += r.amount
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

  // グラフ再アニメーション用のキー（グラフ種別、データ量が変わるたびに再マウントしてCSSアニメを発火させる）
  const monthlyAnimKey = `${monthlyChartType}|${monthlyData.length}`
  const yearlyAnimKey = `${yearlyChartType}|${yearlyCategoriesPresent.length}|${yearlyData.length}`

  const earthCircumference = 40075
  const distanceToMoon = 384400
  const earthRounds = (totalOdo / earthCircumference).toFixed(2)
  const moonPercent = Math.min(((totalOdo / distanceToMoon) * 100), 100).toFixed(1)
  const remainingMoonDist = Math.max(distanceToMoon - totalOdo, 0)

  // 給油系統計（EV車の充電記録・FCV車の充填記録は別集計するためここでは除外）
  const isEvRecord = (r: Record_) => (r.car_id ? carFuelTypes.get(r.car_id) : null) === "ev"
  const isHydrogenRecord = (r: Record_) => (r.car_id ? carFuelTypes.get(r.car_id) : null) === "hydrogen"
  const fuelRecords = records.filter(r => r.category === "fuel" && !isEvRecord(r) && !isHydrogenRecord(r))
  const totalFuelAmount = fuelRecords.reduce((sum, r) => {
    const liters = r.fuel_amount ? parseFloat(String(r.fuel_amount)) : 0
    return sum + (isNaN(liters) ? 0 : liters)
  }, 0)
  const fuelCount = fuelRecords.length
  const totalFuelCost = fuelRecords.reduce((sum, r) => sum + r.amount, 0)
  const avgUnitPrice = totalFuelAmount > 0 ? totalFuelCost / totalFuelAmount : 0
  const co2Emission = fuelRecords.reduce((sum, r) => {
    const liters = r.fuel_amount ? parseFloat(String(r.fuel_amount)) : 0
    if (isNaN(liters)) return sum
    const fuelType = r.car_id ? carFuelTypes.get(r.car_id) : null
    const coefficient = fuelType && fuelType in CO2_COEFFICIENT
      ? CO2_COEFFICIENT[fuelType]
      : CO2_COEFFICIENT_DEFAULT
    return sum + liters * coefficient
  }, 0)

  // EV充電系統計（EV車の給油カテゴリ記録を kWh 建てで集計）
  const chargeRecords = records.filter(r => r.category === "fuel" && isEvRecord(r))
  const totalChargeAmount = chargeRecords.reduce((sum, r) => {
    const kwh = r.fuel_amount ? parseFloat(String(r.fuel_amount)) : 0
    return sum + (isNaN(kwh) ? 0 : kwh)
  }, 0)
  const chargeCount = chargeRecords.length
  const totalChargeCost = chargeRecords.reduce((sum, r) => sum + r.amount, 0)
  const avgChargeUnitPrice = totalChargeAmount > 0 ? totalChargeCost / totalChargeAmount : 0

  // FCV充填系統計（FCV車の給油カテゴリ記録を kg 建てで集計）
  const hydrogenRecords = records.filter(r => r.category === "fuel" && isHydrogenRecord(r))
  const totalHydrogenAmount = hydrogenRecords.reduce((sum, r) => {
    const kg = r.fuel_amount ? parseFloat(String(r.fuel_amount)) : 0
    return sum + (isNaN(kg) ? 0 : kg)
  }, 0)
  const hydrogenCount = hydrogenRecords.length
  const totalHydrogenCost = hydrogenRecords.reduce((sum, r) => sum + r.amount, 0)
  const avgHydrogenUnitPrice = totalHydrogenAmount > 0 ? totalHydrogenCost / totalHydrogenAmount : 0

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
  const expenditureTooltipFormatter = useCallback((value: TooltipValueType | undefined): [string, string] => [
    `¥${Number(value).toLocaleString()}`,
    t("stats.expenditure"),
  ], [t])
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
  const renderRawLegendLabel = useCallback((value: string) => (
    <span className="text-xs font-medium text-slate-600 dark:text-muted-foreground">{value}</span>
  ), [])
  const renderGridLegend = useCallback(
    (formatLabel: (value: string) => ReactElement) => {
      const GridLegend = ({ payload }: { payload?: readonly { value?: string | number; color?: string }[] }) => (
        <ul
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fit, minmax(70px, max-content))',
            justifyContent: 'center',
            gap: '8px 20px',
            listStyle: 'none',
            margin: 0,
            padding: '20px 16px 12px',
          }}
        >
          {payload?.map((entry, index) => (
            <li key={`legend-${index}`} className="flex items-center gap-1.5">
              <span
                className="inline-block shrink-0 rounded-full"
                style={{ width: 8, height: 8, backgroundColor: entry.color }}
              />
              {formatLabel(String(entry.value))}
            </li>
          ))}
        </ul>
      )
      return GridLegend
    },
    [],
  )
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
  // 折れ線グラフのドット描画（線の進行に合わせて各点をフェードイン）
  // dot prop の参照が毎レンダーで変わると Recharts が内部で要素を作り直しアニメーションが再生されるため、useMemo で安定化する
  const yearlyLastValidIndex = useMemo(
    () => yearlyData.reduce((acc, d, i) => (d.amount != null ? i : acc), -1),
    [yearlyData],
  )
  // 点が密集すると線が見えなくなるため、本数が多いときは点を出さずホバー時の activeDot だけにする
  const monthlyLineDot = useMemo(
    () => isMonthlyDense ? false : createLineDot(monthlyData.length - 1, chartChrome.dotStroke),
    [isMonthlyDense, monthlyData.length, chartChrome.dotStroke],
  )
  const yearlyLineDot = useMemo(
    () => createLineDot(yearlyLastValidIndex, chartChrome.dotStroke),
    [yearlyLastValidIndex, chartChrome.dotStroke],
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
            <div className="flex justify-end">
              <Skeleton className="h-8 w-64 rounded-full" />
            </div>
            <Skeleton className="h-[42px] w-full rounded-lg" />
          </div>
          <div className="px-4 pb-2">
            <Skeleton className="h-56 w-full rounded-lg" />
          </div>
        </div>
        <div className="bg-white dark:bg-card rounded-xl py-4 lg:order-first lg:col-span-2">
          <div className="p-4 pb-2 pl-8 flex items-center justify-between">
            <SkeletonText size="sm" leading="snug" className="w-28" />
            <Skeleton className="h-8 w-24 rounded-full" />
          </div>
          <div className="flex justify-end px-4 pb-2">
            <Skeleton className="h-8 w-44 rounded-full" />
          </div>
          <div className="px-4 pb-2">
            <Skeleton className="h-72 w-full rounded-lg" />
          </div>
        </div>
        <div className="bg-white dark:bg-card rounded-xl py-4">
          <div className="p-4 pb-2 pl-8 flex items-center justify-between">
            <SkeletonText size="sm" leading="snug" className="w-28" />
            <Skeleton className="h-8 w-24 rounded-full" />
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

          <Card className="border-none bg-white dark:bg-card">
            <CardHeader className="p-4 pb-2">
              <CardTitle className="text-sm font-bold pl-4 text-slate-600 dark:text-muted-foreground">
                {t("stats.fuel_summary")}
              </CardTitle>
            </CardHeader>
            <CardContent className="px-4 pb-4 pt-0">
              <div className="grid grid-cols-2 gap-3">
                <BentoTile
                  label={t("stats.total_fuel")}
                  value={totalFuelAmount.toFixed(1)}
                  unit={t("stats.unit_liter")}
                />
                <BentoTile
                  label={t("stats.fuel_count")}
                  value={fuelCount.toLocaleString()}
                  unit={t("stats.unit_count_times")}
                />
                <BentoTile
                  label={t("stats.total_fuel_cost")}
                  value={`¥${totalFuelCost.toLocaleString()}`}
                  unit=""
                />
                <BentoTile
                  label={t("stats.avg_unit_price")}
                  value={Math.round(avgUnitPrice).toLocaleString()}
                  unit={t("stats.unit_yen_per_liter")}
                />
                {/* CO₂タイル(1枠だけ余るため2列分を使って1行にまとめる) */}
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
              </div>
            </CardContent>
          </Card>

          {chargeCount > 0 && (
            <Card className="border-none bg-white dark:bg-card">
              <CardHeader className="p-4 pb-2">
                <CardTitle className="text-sm font-bold pl-4 text-slate-600 dark:text-muted-foreground">
                  {t("stats.charge_summary")}
                </CardTitle>
              </CardHeader>
              <CardContent className="px-4 pb-4 pt-0">
                <div className="grid grid-cols-2 gap-3">
                  <BentoTile
                    label={t("stats.total_charge")}
                    value={totalChargeAmount.toFixed(1)}
                    unit={t("stats.unit_kwh")}
                  />
                  <BentoTile
                    label={t("stats.charge_count")}
                    value={chargeCount.toLocaleString()}
                    unit={t("stats.unit_count_times")}
                  />
                  <BentoTile
                    label={t("stats.total_charge_cost")}
                    value={`¥${totalChargeCost.toLocaleString()}`}
                    unit=""
                  />
                  <BentoTile
                    label={t("stats.avg_charge_unit_price")}
                    value={Math.round(avgChargeUnitPrice).toLocaleString()}
                    unit={t("stats.unit_yen_per_kwh")}
                  />
                </div>
              </CardContent>
            </Card>
          )}

          {hydrogenCount > 0 && (
            <Card className="border-none bg-white dark:bg-card">
              <CardHeader className="p-4 pb-2">
                <CardTitle className="text-sm font-bold pl-4 text-slate-600 dark:text-muted-foreground">
                  {t("stats.hydrogen_summary")}
                </CardTitle>
              </CardHeader>
              <CardContent className="px-4 pb-4 pt-0">
                <div className="grid grid-cols-2 gap-3">
                  <BentoTile
                    label={t("stats.total_hydrogen")}
                    value={totalHydrogenAmount.toFixed(1)}
                    unit={t("stats.unit_kg")}
                  />
                  <BentoTile
                    label={t("stats.hydrogen_count")}
                    value={hydrogenCount.toLocaleString()}
                    unit={t("stats.unit_count_times")}
                  />
                  <BentoTile
                    label={t("stats.total_hydrogen_cost")}
                    value={`¥${totalHydrogenCost.toLocaleString()}`}
                    unit=""
                  />
                  <BentoTile
                    label={t("stats.avg_hydrogen_unit_price")}
                    value={Math.round(avgHydrogenUnitPrice).toLocaleString()}
                    unit={t("stats.unit_yen_per_kg")}
                  />
                </div>
              </CardContent>
            </Card>
          )}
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
            @keyframes lineDraw {
              to { stroke-dashoffset: 0; }
            }
            @keyframes dotFadeIn {
              from { opacity: 0; }
              to { opacity: 1; }
            }
            @keyframes areaFadeIn {
              from { opacity: 0; }
              to { opacity: 1; }
            }
            .line-anim .recharts-line-curve {
              stroke-dasharray: var(--line-length, 9999);
              stroke-dashoffset: var(--line-length, 9999);
            }
            .line-anim.line-ready .recharts-line-curve {
              animation: lineDraw 0.9s linear forwards;
            }
            .line-anim .line-dot-anim {
              opacity: 0;
            }
            .line-anim.line-ready .line-dot-anim {
              animation: dotFadeIn 0.2s ease-out forwards;
            }
            .line-anim .recharts-area-area {
              opacity: 0;
            }
            .line-anim.line-ready .recharts-area-area {
              animation: areaFadeIn 0.6s ease-out 0.4s forwards;
            }
          `}</style>

          <div className="grid grid-cols-1 lg:grid-cols-2 lg:items-start gap-6">

            <CategoryBreakdownCard
              categoryData={categoryData}
              pieLabelDeltas={pieLabelDeltas}
              totalAmount={totalAmount}
              pieAnimKey={pieAnimKey}
              chartChrome={chartChrome}
              catPreset={catPreset}
              catDisplayStart={catDisplayStart}
              catDisplayEnd={catDisplayEnd}
              onPresetChange={selectCatPreset}
              onStartChange={changeCatStart}
              onEndChange={changeCatEnd}
              renderGridLegend={renderGridLegend}
              renderRawLegendLabel={renderRawLegendLabel}
            />

            <Card className="border-none bg-white dark:bg-card lg:order-first lg:col-span-2">
              <CardHeader className="p-4 pb-2 flex flex-row items-center justify-between space-y-0">
                <CardTitle className="text-sm font-bold pl-4 text-slate-600 dark:text-muted-foreground">
                  {t("stats.monthly_trend")}
                </CardTitle>
                <SegmentedToggle
                  value={monthlyChartType}
                  onChange={selectMonthlyChart}
                  options={[
                    { value: "line", label: t("stats.chart_line"), icon: <LineChartIcon size={14} /> },
                    { value: "bar", label: t("stats.chart_bar"), icon: <BarChart3 size={14} /> },
                  ]}
                />
              </CardHeader>
              <div className="flex justify-end px-4 pb-2">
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
                  ref={monthlyChartType === "line" ? setMonthlyLineContainer : null}
                  className={`${monthlyChartType === "bar" ? "bar-anim" : "line-anim"}${monthlyChartType === "line" && monthlyLineReady ? " line-ready" : ""}`}
                  style={{ width: "100%", height: "100%" }}
                >
                  <ResponsiveContainer width="100%" height="100%">
                    {monthlyChartType === "line" ? (
                      <ComposedChart data={monthlyData} margin={{ top: 40, right: 30, left: 10, bottom: 20 }}>
                        <defs>
                          <linearGradient id="monthlyAmountGradient" x1="0" y1="0" x2="0" y2="1">
                            <stop offset="0%" stopColor={chartChrome.areaFrom} />
                            <stop offset="100%" stopColor={chartChrome.areaTo} />
                          </linearGradient>
                        </defs>
                        <CartesianGrid strokeDasharray="3 3" vertical={false} stroke={chartChrome.gridStroke} />
                        <XAxis dataKey="month" fontSize={10} axisLine={false} tickLine={false} dy={10} tick={{ fill: chartChrome.axisTick }} tickFormatter={monthFormatter} ticks={monthlyTicks} interval={isMonthlyDense ? 0 : "preserveStartEnd"} padding={isMonthlyDense ? { left: 10, right: 10 } : { left: 30, right: 30 }} />
                        <YAxis fontSize={10} axisLine={false} tickLine={false} tick={{ fill: chartChrome.axisTick }} width={65} domain={[0, 'auto']} tickFormatter={numberTickFormatter} />
                        <Tooltip cursor={{ stroke: chartChrome.gridStroke }} contentStyle={{ borderRadius: '8px', border: `1px solid ${chartChrome.tooltipBorder}`, boxShadow: 'none', backgroundColor: chartChrome.tooltipBg }} itemStyle={{ color: chartChrome.tooltipText }} labelStyle={{ color: chartChrome.tooltipLabel }} formatter={expenditureTooltipFormatter} labelFormatter={monthlyTooltipLabelFormatter} />
                        <Area type="linear" dataKey="amount" stroke="none" fill="url(#monthlyAmountGradient)" isAnimationActive={false} activeDot={false} />
                        <Line type="linear" dataKey="amount" stroke="#3b82f6" strokeWidth={2} dot={monthlyLineDot} isAnimationActive={false} />
                      </ComposedChart>
                    ) : (
                      <BarChart data={monthlyData} margin={{ top: 20, right: 30, left: 10, bottom: 4 }} barCategoryGap={isMonthlyDense ? "15%" : "30%"} maxBarSize={56}>
                        <CartesianGrid strokeDasharray="3 3" vertical={false} stroke={chartChrome.gridStroke} />
                        <XAxis dataKey="month" fontSize={10} axisLine={false} tickLine={false} dy={10} tick={{ fill: chartChrome.axisTick }} tickFormatter={monthFormatter} ticks={monthlyTicks} interval={isMonthlyDense ? 0 : "preserveStartEnd"} />
                        <YAxis fontSize={10} axisLine={false} tickLine={false} tick={{ fill: chartChrome.axisTick }} width={65} tickFormatter={numberTickFormatter} />
                        <Tooltip wrapperStyle={{ zIndex: 10 }} cursor={{ fill: chartChrome.cursorFill }} content={renderStackedBarTooltip(monthlyTooltipLabelFormatter)} />
                        <Legend verticalAlign="bottom" content={renderGridLegend(renderCategoryLegendLabel)} />
                        <BarStack radius={isMonthlyDense ? [2, 2, 0, 0] : [4, 4, 0, 0]}>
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
                        </BarStack>
                      </BarChart>
                    )}
                  </ResponsiveContainer>
                </div>
                )}
              </CardContent>
            </Card>

            <Card className="border-none bg-white dark:bg-card">
              <CardHeader className="p-4 pb-3">
                <div className="flex items-center justify-between">
                  <CardTitle className="text-sm font-bold pl-4 text-slate-600 dark:text-muted-foreground">
                    {t("stats.yearly_trend")}
                  </CardTitle>
                  <SegmentedToggle
                    value={yearlyChartType}
                    onChange={selectYearlyChart}
                    options={[
                      { value: "line", label: t("stats.chart_line"), icon: <LineChartIcon size={14} /> },
                      { value: "bar", label: t("stats.chart_bar"), icon: <BarChart3 size={14} /> },
                    ]}
                  />
                </div>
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
                  ref={yearlyChartType === "line" ? setYearlyLineContainer : null}
                  className={`h-64 w-full ${yearlyChartType === "bar" ? "bar-anim" : "line-anim"}${yearlyChartType === "line" && yearlyLineReady ? " line-ready" : ""}`}
                >
                  <ResponsiveContainer width="100%" height="100%">
                    {yearlyChartType === "line" ? (
                      <ComposedChart data={yearlyData} margin={{ top: 40, right: 30, left: 10, bottom: 20 }}>
                        <defs>
                          <linearGradient id="yearlyAmountGradient" x1="0" y1="0" x2="0" y2="1">
                            <stop offset="0%" stopColor={chartChrome.areaFrom} />
                            <stop offset="100%" stopColor={chartChrome.areaTo} />
                          </linearGradient>
                        </defs>
                        <CartesianGrid strokeDasharray="3 3" vertical={false} stroke={chartChrome.gridStroke} />
                        <XAxis dataKey="year" fontSize={10} axisLine={false} tickLine={false} dy={10} tick={{ fill: chartChrome.axisTick }} tickFormatter={yearFormatter} padding={{ left: 30, right: 30 }} />
                        <YAxis fontSize={10} axisLine={false} tickLine={false} tick={{ fill: chartChrome.axisTick }} width={65} domain={[0, 'auto']} tickFormatter={numberTickFormatter} />
                        <Tooltip cursor={{ stroke: chartChrome.gridStroke }} contentStyle={{ borderRadius: '8px', border: `1px solid ${chartChrome.tooltipBorder}`, boxShadow: 'none', backgroundColor: chartChrome.tooltipBg }} itemStyle={{ color: chartChrome.tooltipText }} labelStyle={{ color: chartChrome.tooltipLabel }} formatter={expenditureTooltipFormatter} labelFormatter={yearTooltipLabelFormatter} />
                        <Area type="linear" dataKey="amount" stroke="none" fill="url(#yearlyAmountGradient)" isAnimationActive={false} activeDot={false} />
                        <Line type="linear" dataKey="amount" stroke="#3b82f6" strokeWidth={2} dot={yearlyLineDot} isAnimationActive={false} />
                      </ComposedChart>
                    ) : (
                      <BarChart data={yearlyData} margin={{ top: 20, right: 30, left: 10, bottom: 4 }} barCategoryGap="30%" maxBarSize={56}>
                        <CartesianGrid strokeDasharray="3 3" vertical={false} stroke={chartChrome.gridStroke} />
                        <XAxis dataKey="year" fontSize={10} axisLine={false} tickLine={false} dy={10} tick={{ fill: chartChrome.axisTick }} tickFormatter={yearFormatter} />
                        <YAxis fontSize={10} axisLine={false} tickLine={false} tick={{ fill: chartChrome.axisTick }} width={65} tickFormatter={numberTickFormatter} />
                        <Tooltip wrapperStyle={{ zIndex: 10 }} cursor={{ fill: chartChrome.cursorFill }} content={renderStackedBarTooltip(yearTooltipLabelFormatter)} />
                        <Legend verticalAlign="bottom" content={renderGridLegend(renderCategoryLegendLabel)} />
                        <BarStack radius={[4, 4, 0, 0]}>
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
                        </BarStack>
                      </BarChart>
                    )}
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

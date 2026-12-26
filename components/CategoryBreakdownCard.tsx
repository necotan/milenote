import { memo, useMemo } from "react"
import { PieChart, Pie, Cell, ResponsiveContainer, Label, Legend, Tooltip } from "recharts"
import type { Coordinate, PieLabelRenderProps } from "recharts"
import { PieChart as PieIcon } from "lucide-react"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { PeriodFilter } from "@/components/PeriodFilter"
import { renderGridLegend } from "@/components/chartLegend"
import { useChartChrome } from "@/lib/hooks/useChartChrome"
import type { PeriodFilterState } from "@/lib/hooks/usePeriodFilter"
import { useTranslation } from "@/lib/i18n"
import type { CarRecord } from "@/lib/types"

// 区切り線（strokeWidth 2）はパスの内側にも1pxずつ食い込むため、これより細いスライスは、塗りが完全に覆われて色が見えなくなる
// ラベルのパーセントは値と合計から算出するため、最小角度を設けても表示される数値は正確なまま
// ただしスライスの面積は本来より大きくなるため、見た目の面積に対してパーセント表示が小さく見える
const PIE_MIN_ANGLE_DEG = 3

// 円グラフの外径（ラベル位置の事前計算にも使うため定数化）
const PIE_OUTER_RADIUS = 80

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

type CategoryDatum = { name: string; value: number; fill: string }

const renderLegendLabel = (value: string) => (
  <span className="text-xs font-medium text-slate-600 dark:text-muted-foreground">{value}</span>
)

// Recharts の Pie は再レンダーのたびに内部レイヤーを作り直し pieRotateIn が再生されるため、無関係な state 更新の影響を受けないよう memo 化する
export const CategoryBreakdownCard = memo(function CategoryBreakdownCard({
  period, colors,
}: {
  period: PeriodFilterState<Pick<CarRecord, "date" | "category" | "amount">>
  colors: Record<string, { color: string }>
}) {
  const { t, locale } = useTranslation()
  const chartChrome = useChartChrome()
  const { filteredRecords } = period

  const categoryData = useMemo(() => filteredRecords.reduce((acc: CategoryDatum[], curr) => {
    const config = colors[curr.category] || colors.other
    const label = t(`categories.${curr.category}`)
    const found = acc.find(a => a.name === label)
    if (found) found.value += curr.amount
    else acc.push({ name: label, value: curr.amount, fill: config.color })
    return acc
  }, []), [filteredRecords, colors, t])

  // labelとlabelLineで共有するため categoryData 変化時のみ再生成する
  const pieLabelDeltas = useMemo(
    () => computePieLabelYDeltas(categoryData, PIE_MIN_ANGLE_DEG, PIE_OUTER_RADIUS),
    [categoryData],
  )

  const totalAmount = useMemo(
    () => filteredRecords.reduce((sum, r) => sum + r.amount, 0),
    [filteredRecords],
  )

  return (
    <Card className="border-none bg-white dark:bg-card">
      <CardHeader className="p-4 pb-0">
        <CardTitle className="text-sm font-bold pl-4 text-slate-600 dark:text-muted-foreground">
          {t("stats.category_breakdown")}
        </CardTitle>
      </CardHeader>
      <PeriodFilter
        preset={period.preset}
        onPresetChange={period.selectPreset}
        start={period.start} end={period.end}
        onStartChange={period.changeStart} onEndChange={period.changeEnd}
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
            {/* 期間を変えるたびに再マウントし、回転アニメーションを再生する */}
            <div key={period.rangeKey} className="pie-anim" style={{ width: "100%", height: "100%" }}>
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie data={categoryData} cx="50%" cy="50%" innerRadius={60} outerRadius={PIE_OUTER_RADIUS} minAngle={PIE_MIN_ANGLE_DEG} dataKey="value" stroke={chartChrome.sliceStroke} strokeWidth={2} strokeLinejoin="round" isAnimationActive={false} label={createCustomizedLabel(t, locale, chartChrome.pieLabelFill, pieLabelDeltas)} labelLine={createCustomizedLabelLine(chartChrome.labelLineStroke, pieLabelDeltas)}>
                    {categoryData.map((entry, index) => <Cell key={`cell-${index}`} fill={entry.fill} />)}
                    {/* fill を省略すると Recharts 3.11 以降は既定色 #808080 をインライン style に入れ、fill-* クラスが効かなくなるため currentColor を渡して text-* で色を指定する */}
                    <Label value={`¥${totalAmount.toLocaleString()}`} position="center" dy={-8} fill="currentColor" className="text-base font-bold text-slate-800 dark:text-foreground" />
                    <Label value={t("stats.total")} position="center" dy={8} fill="currentColor" className="text-[11px] font-bold text-slate-500 dark:text-muted-foreground" />
                  </Pie>
                  <Tooltip wrapperStyle={{ zIndex: 10 }} contentStyle={{ borderRadius: '8px', border: `1px solid ${chartChrome.tooltipBorder}`, boxShadow: 'none', backgroundColor: chartChrome.tooltipBg }} itemStyle={{ color: chartChrome.tooltipText }} formatter={(value, name) => [`¥${Number(value).toLocaleString()}`, String(name)]} />
                  <Legend verticalAlign="bottom" content={renderGridLegend(renderLegendLabel)} />
                </PieChart>
              </ResponsiveContainer>
            </div>
          </>
        )}
      </CardContent>
    </Card>
  )
})

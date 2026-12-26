import { useState } from "react"
import type { CSSProperties } from "react"
import { CalendarDays, ChevronDown, Info } from "lucide-react"
import { DatePicker } from "@/components/ui/DatePicker"
import { SegmentedToggle } from "@/components/ui/SegmentedToggle"
import type { PeriodPreset } from "@/lib/hooks/usePeriodFilter"
import { useTranslation } from "@/lib/i18n"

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

export function PeriodFilter({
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
      <div className="mb-2.5 flex">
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

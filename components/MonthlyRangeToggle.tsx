import { SegmentedToggle } from "@/components/ui/SegmentedToggle"
import type { MonthlyRange } from "@/lib/hooks/useMonthlyRange"
import { useTranslation } from "@/lib/i18n"

export function MonthlyRangeToggle({ value, onChange }: { value: MonthlyRange; onChange: (range: MonthlyRange) => void }) {
  const { t } = useTranslation()
  return (
    <SegmentedToggle
      value={value}
      onChange={onChange}
      options={[
        { value: "6m", label: t("stats.monthly_range_6m") },
        { value: "1y", label: t("stats.monthly_range_1y") },
        { value: "2y", label: t("stats.monthly_range_2y") },
        { value: "3y", label: t("stats.monthly_range_3y") },
      ]}
    />
  )
}

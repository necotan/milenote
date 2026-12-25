"use client"

import { useState, useEffect, useMemo, Suspense } from "react"
import { useSearchParams } from "next/navigation"
import { createClient } from "@/utils/supabase"
import { useSupabaseUser } from "@/lib/hooks/useSupabaseUser"
import { useCars } from "@/lib/hooks/useCars"
import { useRecords } from "@/lib/hooks/useRecords"
import { useOdoLogs } from "@/lib/hooks/useOdoLogs"
import { useChipTapHandlers } from "@/lib/hooks/useChipTapHandlers"
import { scrollToPageTop } from "@/utils/pageScroll"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { DatePicker } from "@/components/ui/DatePicker"
import { NumberInput } from "@/components/ui/NumberInput"
import { Label } from "@/components/ui/label"
import { Card, CardContent } from "@/components/ui/card"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Textarea } from "@/components/ui/textarea"
import { FormSection } from "@/components/ui/FormSection"
import { SwitchRow } from "@/components/ui/ListGroup"
import { X, Fuel, Wrench, Settings, Receipt, Shield, FileText, CarFront, Pencil, Trash2, Ticket, ChevronLeft, ChevronRight, Hammer, ClipboardList, Droplets, SlidersHorizontal, BatteryCharging, Atom } from "lucide-react"
import Link from "next/link"
import { toast } from "sonner"
import { useTranslation } from "@/lib/i18n"
import { usePageLoadingGate } from "@/lib/loadingGate"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { SegmentedToggle } from "@/components/ui/SegmentedToggle"
import { Skeleton, SkeletonTabs, SkeletonText } from "@/components/ui/skeleton"
import { ConfirmDialog } from "@/components/ui/ConfirmDialog"
import { IconButton } from "@/components/ui/IconButton"
import { ModalCard } from "@/components/ui/ModalCard"
import { ExpandableNote } from "@/components/ui/ExpandableNote"
import RecurringTab from "@/components/RecurringTab"
import { ReceiptScanButton } from "@/components/ReceiptScanButton"
import type { ParsedFuelReceipt } from "@/lib/receipt/parseFuelReceipt"
import { SUB_CATEGORIES, type SubCategorySlug } from "@/lib/subcategories"
import { FILL_TYPES, getFillTypeLabelKey, getFuelUnit, type FillType } from "@/lib/fuelTypes"
import { deriveFuelUnitPrice } from "@/lib/fuelUnitPrice"
import { toISODate } from "@/lib/date/calendar"
import { estimateOdoAtDate } from "@/lib/odoEstimate"
import { recalcCarOdo } from "@/lib/carOdo"
import type { LucideIcon } from "lucide-react"
import type { Car, CarRecord } from "@/lib/types"

// キーは DB の CHECK 制約（records / recurring_costs の category_check）と一致させており、増やすときは migration も追加する
export const CATEGORIES: Record<string, { icon: LucideIcon; color: string; bg: string }> = {
  fuel: { icon: Fuel, color: "text-blue-500", bg: "bg-blue-50 dark:bg-surface-2" },
  maintenance: { icon: Wrench, color: "text-orange-500", bg: "bg-orange-50 dark:bg-surface-2" },
  inspection: { icon: ClipboardList, color: "text-teal-500", bg: "bg-teal-50 dark:bg-surface-2" },
  repair: { icon: Hammer, color: "text-rose-500", bg: "bg-rose-50 dark:bg-surface-2" },
  custom: { icon: Settings, color: "text-purple-500", bg: "bg-purple-50 dark:bg-surface-2" },
  carwash: { icon: Droplets, color: "text-cyan-500", bg: "bg-cyan-50 dark:bg-surface-2" },
  highway: { icon: Ticket, color: "text-indigo-500", bg: "bg-indigo-50 dark:bg-surface-2" },
  tax: { icon: Receipt, color: "text-red-500", bg: "bg-red-50 dark:bg-surface-2" },
  insurance: { icon: Shield, color: "text-green-500", bg: "bg-green-50 dark:bg-surface-2" },
  other: { icon: FileText, color: "text-slate-600 dark:text-muted-foreground", bg: "bg-slate-50 dark:bg-surface-2" },
}

// 給油フォームの相互自動計算で、入力元になったフィールド
type FuelCalcField = "amount" | "fuelUnitPrice" | "fuelAmount"

const parseOptionalNumber = (value: string): number | null => {
  const n = parseFloat(value)
  return isNaN(n) ? null : n
}

const RecordSkeleton = () => (
  <div className="space-y-4">
    <SkeletonTabs className="mb-4" />
    <div className="space-y-3">
      <div className="flex items-center justify-between">
        <Skeleton className="h-[30px] w-32 rounded-full" />
        <div className="flex items-center gap-4">
          <Skeleton className="size-8 rounded-full" />
          <Skeleton className="h-7 w-24 rounded-full" />
        </div>
      </div>
      <div className="flex items-center justify-center">
        <Skeleton className="h-[30px] w-[212px] rounded-lg" />
      </div>
    </div>
    {[...Array(5)].map((_, i) => (
      <div key={i} className="bg-white dark:bg-card rounded-xl overflow-hidden py-4">
        <div className="p-4 flex gap-4 items-start">
          <Skeleton className="w-12 h-12 rounded-full shrink-0 mt-1" />
          <div className="flex-1 min-w-0 pr-20 space-y-2">
            <SkeletonText size="lg" className="w-28 rounded-lg" />
            <div className="flex gap-2">
              <Skeleton className="h-5 w-16 rounded-full" />
              <Skeleton className="h-5 w-20 rounded-full" />
            </div>
            <SkeletonText size="11px" className="w-36" />
            <SkeletonText size="11px" className="w-24" />
            <SkeletonText size="xs" className="w-40" />
          </div>
        </div>
      </div>
    ))}
  </div>
)

type RecordFormProps = {
  onSubmit: (e: React.FormEvent) => void
  submitLabel: string
  isSubmitting: boolean
  resetForm: () => void
  editRecordId: string | null
  carId: string
  setCarId: (value: string) => void
  cars: Car[]
  category: string
  setCategory: (value: string) => void
  subCategory: string
  setSubCategory: (value: string) => void
  amount: string
  setAmount: (value: string) => void
  date: string
  setDate: (value: string) => void
  odoAtRecord: string
  setOdoAtRecord: (value: string) => void
  odoPlaceholder: string
  fuelAmount: string
  fuelUnitPrice: string
  fillType: FillType
  setFillType: (value: FillType) => void
  memo: string
  setMemo: (value: string) => void
  onFuelFieldChange: (field: FuelCalcField, value: string) => void
  onReceiptScanned: (result: ParsedFuelReceipt) => void
  entryIc: string
  setEntryIc: (value: string) => void
  exitIc: string
  setExitIc: (value: string) => void
  intervalMonths: string
  setIntervalMonths: (value: string) => void
  includesCompulsoryInsurance: boolean
  setIncludesCompulsoryInsurance: (checked: boolean) => void
  inspectionExpiryDate: string
  setInspectionExpiryDate: (value: string) => void
}

const RecordForm = ({
  onSubmit,
  submitLabel,
  isSubmitting,
  resetForm,
  editRecordId,
  carId, setCarId,
  cars,
  category, setCategory,
  subCategory, setSubCategory,
  amount, setAmount,
  date, setDate,
  odoAtRecord, setOdoAtRecord,
  odoPlaceholder,
  fuelAmount,
  fuelUnitPrice,
  fillType, setFillType,
  memo, setMemo,
  onFuelFieldChange,
  onReceiptScanned,
  entryIc, setEntryIc,
  exitIc, setExitIc,
  intervalMonths, setIntervalMonths,
  includesCompulsoryInsurance, setIncludesCompulsoryInsurance,
  inspectionExpiryDate, setInspectionExpiryDate,
}: RecordFormProps) => {
  const { t } = useTranslation()
  const selectedCar = cars.find((c) => c.id === carId)
  const fuelUnit = getFuelUnit(selectedCar?.fuel_type)
  const fuelFieldText = {
    l: { info: t("records.fuel_info"), fillTypeLabel: t("records.fill_type"), priceLabel: t("records.unit_price"), pricePh: "170", priceUnit: t("records.unit_yen_per_l"), amountLabel: t("records.fuel_amount"), amountPh: "40.0", amountUnit: t("records.unit_l") },
    kwh: { info: t("records.charge_info"), fillTypeLabel: t("records.charge_type"), priceLabel: t("records.unit_price_kwh"), pricePh: "30", priceUnit: t("records.unit_yen_per_kwh"), amountLabel: t("records.charge_amount"), amountPh: "30.0", amountUnit: t("records.unit_kwh") },
    kg: { info: t("records.hydrogen_info"), fillTypeLabel: t("records.hydrogen_fill_type"), priceLabel: t("records.unit_price_kg"), pricePh: "1100", priceUnit: t("records.unit_yen_per_kg"), amountLabel: t("records.hydrogen_amount"), amountPh: "4.5", amountUnit: t("records.unit_kg") },
  }[fuelUnit]

  // 対象車・カテゴリ（fuelは2列レイアウトの左側、それ以外は単独で使い、サブカテゴリは直下に差し込む）
  const carCategoryFields = (
    <>
      <div className="space-y-2">
        <Label>{t("common.target_car")} <span className="text-red-500">{t("common.required")}</span></Label>
        <Select value={carId} onValueChange={setCarId} required>
          <SelectTrigger className="w-full bg-white dark:bg-card border-slate-200 dark:border-border focus:border-slate-400"><SelectValue placeholder={t("common.select_car")} /></SelectTrigger>
          <SelectContent>
            {cars.map((car) => <SelectItem key={car.id} value={car.id}>{car.name}</SelectItem>)}
          </SelectContent>
        </Select>
      </div>
      <div className="space-y-2">
        <Label>{t("records.category")} <span className="text-red-500">{t("common.required")}</span></Label>
        <Select value={category} onValueChange={setCategory}>
          <SelectTrigger className="w-full bg-white dark:bg-card border-slate-200 dark:border-border focus:border-slate-400"><SelectValue placeholder={t("records.category")} /></SelectTrigger>
          <SelectContent>
            {Object.keys(CATEGORIES).map(key => (
              <SelectItem key={key} value={key}>{t(`categories.${key}`)}</SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>
    </>
  )

  const dateField = (
    <div className="space-y-2">
      <Label>{t("records.date")} <span className="text-red-500">{t("common.required")}</span></Label>
      <DatePicker value={date} onChange={setDate} className="bg-white dark:bg-card border-slate-200 dark:border-border focus:border-slate-400 h-9 min-h-0" />
    </div>
  )

  const odoField = (
    <div className="space-y-2">
      <Label>{t("common.odometer_km")}</Label>
      <NumberInput value={odoAtRecord} onValueChange={setOdoAtRecord} placeholder={odoPlaceholder} className="bg-white dark:bg-card border-slate-200 dark:border-border focus:border-slate-400" />
    </div>
  )

  return (
  <Card className="border-none bg-white dark:bg-card">
    <CardContent className="p-6 relative">
      <Button variant="ghost" size="icon" className="absolute top-2 right-2 text-slate-500 dark:text-muted-foreground" onClick={resetForm}>
        <X className="h-4 w-4" />
      </Button>
      <h2 className="text-xl font-bold text-slate-800 dark:text-foreground mb-6">
        {editRecordId ? t("records.edit_record") : t("records.new_record")}
      </h2>
      
      <form onSubmit={onSubmit} className="space-y-6">
        {category === "fuel" ? (
          <div className="sm:grid sm:grid-cols-2 sm:gap-x-8">
            <FormSection icon={CarFront} title={t("records.basic_info")}>
              {carCategoryFields}
              {dateField}
              {odoField}
            </FormSection>

            <FormSection icon={Fuel} title={fuelFieldText.info} divided="mobile">
              {/* 読み取りロジックはガソリン・軽油の L 単位のレシートが前提 */}
              {fuelUnit === "l" && <ReceiptScanButton onScanned={onReceiptScanned} carFuelType={selectedCar?.fuel_type} />}

              <div className="space-y-2">
                <Label>{fuelFieldText.fillTypeLabel}</Label>
                <SegmentedToggle
                  value={fillType}
                  onChange={setFillType}
                  options={FILL_TYPES.map(type => ({ value: type, label: t(getFillTypeLabelKey(type, fuelUnit)) }))}
                />
              </div>

              <div className="space-y-2">
                <Label>{fuelFieldText.priceLabel}</Label>
                <NumberInput
                  decimal
                  value={fuelUnitPrice}
                  onValueChange={value => onFuelFieldChange("fuelUnitPrice", value)}
                  placeholder={fuelFieldText.pricePh}
                  className="bg-white dark:bg-card border-slate-200 dark:border-border focus:border-slate-400 placeholder:text-slate-300 dark:placeholder:text-muted-foreground"
                />
              </div>

              <div className="space-y-2">
                <Label>{fuelFieldText.amountLabel}</Label>
                <NumberInput
                  decimal
                  value={fuelAmount}
                  onValueChange={value => onFuelFieldChange("fuelAmount", value)}
                  placeholder={fuelFieldText.amountPh}
                  className="bg-white dark:bg-card border-slate-200 dark:border-border focus:border-slate-400 placeholder:text-slate-300 dark:placeholder:text-muted-foreground"
                />
              </div>

              <div className="space-y-2">
                <Label>{t("records.total_amount")} <span className="text-red-500">{t("common.required")}</span></Label>
                <NumberInput
                  value={amount}
                  onValueChange={value => onFuelFieldChange("amount", value)}
                  required
                  placeholder="6,800"
                  className="bg-white dark:bg-card border-slate-200 dark:border-border focus:border-slate-400 text-slate-800 dark:text-foreground placeholder:text-slate-300 dark:placeholder:text-muted-foreground"
                />
              </div>
            </FormSection>
          </div>
        ) : (
          <>
            <div className="sm:grid sm:grid-cols-2 sm:gap-x-8">
              <FormSection icon={CarFront} title={t("records.basic_info")}>
                {carCategoryFields}

                {category === "highway" && dateField}
                {category === "highway" && odoField}

                {SUB_CATEGORIES[category] && (
                  <div className="space-y-2">
                    <Label>{t("records.subcategory")}</Label>
                    <Select value={subCategory} onValueChange={setSubCategory}>
                      <SelectTrigger className="w-full bg-white dark:bg-card border-slate-200 dark:border-border focus:border-slate-400">
                        <SelectValue placeholder={t("common.please_select")} />
                      </SelectTrigger>
                      <SelectContent>
                        {SUB_CATEGORIES[category].map(sub => (
                          <SelectItem key={sub} value={sub}>{t(`subcategories.${sub}`)}</SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                )}
              </FormSection>

              {category === "highway" ? (
                <FormSection icon={Ticket} title={t("records.highway_details")} divided="mobile">
                  <div className="space-y-2">
                    <Label>{t("records.entry_ic")}</Label>
                    <Input type="text" value={entryIc} onChange={e => setEntryIc(e.target.value)} placeholder={t("records.entry_ic_placeholder")} className="bg-white dark:bg-card border-slate-200 dark:border-border focus:border-slate-400 placeholder:text-slate-300 dark:placeholder:text-muted-foreground" />
                  </div>
                  <div className="space-y-2">
                    <Label>{t("records.exit_ic")}</Label>
                    <Input type="text" value={exitIc} onChange={e => setExitIc(e.target.value)} placeholder={t("records.exit_ic_placeholder")} className="bg-white dark:bg-card border-slate-200 dark:border-border focus:border-slate-400 placeholder:text-slate-300 dark:placeholder:text-muted-foreground" />
                  </div>
                  <div className="space-y-2">
                    <Label>{t("records.amount_yen")} <span className="text-red-500">{t("common.required")}</span></Label>
                    <NumberInput value={amount} onValueChange={setAmount} required placeholder="1,320" className="bg-white dark:bg-card border-slate-200 dark:border-border focus:border-slate-400 placeholder:text-slate-300 dark:placeholder:text-muted-foreground" />
                  </div>
                </FormSection>
              ) : (
                <FormSection icon={Receipt} title={t("records.record_details")} divided="mobile">
                  {dateField}
                  {odoField}

                  <div className="space-y-2">
                    <Label>{t("records.amount_yen")} <span className="text-red-500">{t("common.required")}</span></Label>
                    <NumberInput value={amount} onValueChange={setAmount} required placeholder="5,000" className="bg-white dark:bg-card border-slate-200 dark:border-border focus:border-slate-400" />
                  </div>
                </FormSection>
              )}
            </div>

            {category === "inspection" && subCategory === "periodic_inspection" && (
              <div className="space-y-2">
                <div className="space-y-2 w-1/2 pr-1.5 sm:pr-0 sm:max-w-sm">
                  <Label>{t("records.periodic_inspection_interval")}</Label>
                  <NumberInput
                    value={intervalMonths}
                    onValueChange={setIntervalMonths}
                    placeholder="6"
                    className="max-w-40 bg-white dark:bg-card border-slate-200 dark:border-border focus:border-slate-400"
                  />
                </div>
                <p className="text-[11px] text-slate-500 dark:text-muted-foreground whitespace-nowrap">{t("records.periodic_inspection_interval_hint")}</p>
              </div>
            )}

            {category === "inspection" && subCategory === "vehicle_inspection" && (
              <FormSection icon={ClipboardList} title={t("records.vehicle_inspection_details")} divided>
                <div className="space-y-2 sm:max-w-sm">
                  <Label>{t("records.inspection_expiry_date")}</Label>
                  <DatePicker value={inspectionExpiryDate} onChange={setInspectionExpiryDate} className="bg-white dark:bg-card border-slate-200 dark:border-border focus:border-slate-400 h-9 min-h-0" />
                  <p className="text-[11px] text-slate-500 dark:text-muted-foreground">{t("records.inspection_expiry_date_hint")}</p>
                </div>

                <SwitchRow
                  id="includes-compulsory-insurance"
                  title={t("records.includes_compulsory_insurance")}
                  description={t("records.includes_compulsory_insurance_hint")}
                  checked={includesCompulsoryInsurance}
                  onCheckedChange={setIncludesCompulsoryInsurance}
                  className="sm:max-w-sm"
                />
              </FormSection>
            )}
          </>
        )}

        <FormSection divided>
          <div className="space-y-2">
            <Label>{t("common.memo")}</Label>
            <Textarea value={memo} onChange={e => setMemo(e.target.value)} placeholder={t("records.memo_placeholder")} className="resize-none bg-white dark:bg-card border-slate-200 dark:border-border focus:border-slate-400" />
          </div>
        </FormSection>

        <div className="pt-2 flex justify-center">
          <Button type="submit" className="px-12 font-bold" disabled={isSubmitting}>
            {isSubmitting ? t("common.saving") : submitLabel}
          </Button>
        </div>
      </form>
    </CardContent>
  </Card>
)}

function RecordsPageInner() {
  const [isAdding, setIsAdding] = useState(false)
  const [editRecordId, setEditRecordId] = useState<string | null>(null)
  const supabase = createClient()
  const { t, locale } = useTranslation()

  const { user, isLoading: userLoading } = useSupabaseUser()
  const userId = user?.id ?? null
  const { cars: allCars, isLoading: carsLoading, mutate: mutateCars } = useCars(userId)
  const { records: allRecords, isLoading: recordsLoading, mutate: mutateRecords } = useRecords(userId)
  const { odoLogs, isLoading: odoLogsLoading } = useOdoLogs(userId)

  const loading = userLoading || (!!userId && (carsLoading || recordsLoading || odoLogsLoading))

  usePageLoadingGate(!loading)

  const carsById = useMemo(() => new Map(allCars.map(c => [c.id, c])), [allCars])

  const cars = useMemo(() => allCars.filter(c => c.status === "active"), [allCars])

  const records = useMemo(() => {
    return allRecords
      .filter(r => {
        const car = carsById.get(r.car_id)
        return car && (car.status === "active" || car.status === "archived")
      })
      .sort((a, b) =>
        b.date.localeCompare(a.date) || b.created_at.localeCompare(a.created_at)
      )
  }, [allRecords, carsById])

  const [isSubmitting, setIsSubmitting] = useState(false)
  const [deleteRecordId, setDeleteRecordId] = useState<string | null>(null)
  const [isDeleting, setIsDeleting] = useState(false)
  const [selectedCarId, setCarId] = useState("")
  const carId = selectedCarId || (cars.length === 1 ? cars[0].id : "")
  const [category, setCategory] = useState("fuel")
  const [subCategory, setSubCategory] = useState("")
  const [amount, setAmount] = useState("")
  const [odoAtRecord, setOdoAtRecord] = useState("")
  const [fuelAmount, setFuelAmount] = useState("")
  const [fuelUnitPrice, setFuelUnitPrice] = useState("")
  const [fillType, setFillType] = useState<FillType>("full")
  const [date, setDate] = useState(() => toISODate(new Date()))
  const [memo, setMemo] = useState("")

  const [entryIc, setEntryIc] = useState("")
  const [exitIc, setExitIc] = useState("")

  const [intervalMonths, setIntervalMonths] = useState("")

  const [includesCompulsoryInsurance, setIncludesCompulsoryInsurance] = useState(false)
  const [inspectionExpiryDate, setInspectionExpiryDate] = useState("")

  const currentYM = (() => {
    const now = new Date()
    return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`
  })()
  // 保存済みの表示モードは初期値として読み込む
  const [viewMode, setViewMode] = useState<"month" | "all">(() => {
    if (typeof window === "undefined") return "month"
    const saved = localStorage.getItem("records_view_mode")
    return saved === "all" || saved === "month" ? saved : "month"
  })
  const [selectedYearMonth, setSelectedYearMonth] = useState(currentYM)

  useEffect(() => {
    localStorage.setItem("records_view_mode", viewMode)
  }, [viewMode])

  const goToPrevMonth = () => {
    const [y, m] = selectedYearMonth.split('-').map(Number)
    const d = new Date(y, m - 2)
    setSelectedYearMonth(`${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`)
  }
  const goToNextMonth = () => {
    const [y, m] = selectedYearMonth.split('-').map(Number)
    const d = new Date(y, m)
    const next = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`
    if (next <= currentYM) setSelectedYearMonth(next)
  }
  const [displayYear, displayMonth] = selectedYearMonth.split('-').map(Number)
  const monthLabel = locale === "en"
    ? new Date(displayYear, displayMonth - 1).toLocaleDateString("en-US", { year: "numeric", month: "long" })
    : t("common.year_month", { year: displayYear, month: displayMonth })
  const displayedRecords = viewMode === "month"
    ? records.filter(r => r.date.startsWith(selectedYearMonth))
    : records

  const [categoryFilters, setCategoryFilters] = useState<string[]>([])
  const [carFilters, setCarFilters] = useState<string[]>([])
  const [isFilterOpen, setIsFilterOpen] = useState(false)
  // SSR の初期HTMLと一致させるため、保存済みの絞り込みはマウント後に反映する
  useEffect(() => {
    try {
      const savedCategory = localStorage.getItem("records_category_filters")
      // eslint-disable-next-line react-hooks/set-state-in-effect
      if (savedCategory) setCategoryFilters(JSON.parse(savedCategory))
      const savedCar = localStorage.getItem("records_car_filters")
      if (savedCar) setCarFilters(JSON.parse(savedCar))
    } catch {}
  }, [])

  useEffect(() => {
    localStorage.setItem("records_category_filters", JSON.stringify(categoryFilters))
  }, [categoryFilters])

  useEffect(() => {
    localStorage.setItem("records_car_filters", JSON.stringify(carFilters))
  }, [carFilters])

  const toggleCategoryFilter = (key: string) => {
    setCategoryFilters((prev) => prev.includes(key) ? prev.filter((k) => k !== key) : [...prev, key])
  }

  const toggleCarFilter = (key: string) => {
    setCarFilters((prev) => prev.includes(key) ? prev.filter((k) => k !== key) : [...prev, key])
  }

  const chipTapHandlers = useChipTapHandlers()

  // 絞り込みチップに出す車の一覧（元愛車の記録も含めるため cars ではなく records から導出する）
  const filterCars: { id: string; name: string }[] = []
  records.forEach((r) => {
    if (!filterCars.some((c) => c.id === r.car_id)) filterCars.push({ id: r.car_id, name: carsById.get(r.car_id)?.name ?? "" })
  })

  // カテゴリ、車の絞り込みを適用した記録（月別/全期間の表示範囲が母数）
  const filteredRecords = displayedRecords.filter((r) =>
    (categoryFilters.length === 0 || categoryFilters.includes(r.category)) &&
    (carFilters.length === 0 || carFilters.includes(r.car_id))
  )

  const activeFilterCount = categoryFilters.length + carFilters.length

  // カテゴリをユーザーが手動で切り替えたときだけサブカテゴリをデフォルト値にリセットする
  // （編集開始時の setCategory にも反応してしまうと、保存済みのサブカテゴリが上書きされてしまうため）
  const handleCategoryChange = (newCategory: string) => {
    setCategory(newCategory)
    setSubCategory(SUB_CATEGORIES[newCategory] ? SUB_CATEGORIES[newCategory][0] : "")
  }

  // URLパラメータで給油フォームを自動展開
  // URL という外部の値にフォームを同期させるため、effect 内で state を更新する
  const searchParams = useSearchParams()
  useEffect(() => {
    if (!loading && searchParams.get("action") === "add") {
      const cat = searchParams.get("category") || "fuel"
      // eslint-disable-next-line react-hooks/set-state-in-effect
      handleCategoryChange(cat)
      const sub = searchParams.get("sub_category")
      if (sub && SUB_CATEGORIES[cat]?.includes(sub as SubCategorySlug)) {
        setSubCategory(sub)
      }
      setIsAdding(true)
      scrollToPageTop()
    }
  }, [loading, searchParams])

  const handleFuelFieldChange = (field: FuelCalcField, value: string) => {
    const toNum = (v: string) => parseFloat(v)
    if (field === "fuelUnitPrice") {
      setFuelUnitPrice(value)
      const price = toNum(value)
      const liters = toNum(fuelAmount)
      const total = toNum(amount)
      if (!isNaN(price) && !isNaN(liters)) {
        setAmount(Math.round(price * liters).toString())
      } else if (!isNaN(price) && !isNaN(total)) {
        setFuelAmount((total / price).toFixed(2))
      }
    } else if (field === "fuelAmount") {
      setFuelAmount(value)
      const liters = toNum(value)
      const price = toNum(fuelUnitPrice)
      const total = toNum(amount)
      if (!isNaN(liters) && !isNaN(price)) {
        setAmount(Math.round(liters * price).toString())
      } else if (!isNaN(liters) && !isNaN(total)) {
        setFuelUnitPrice(deriveFuelUnitPrice(total, liters))
      }
    } else if (field === "amount") {
      setAmount(value)
      const total = toNum(value)
      const price = toNum(fuelUnitPrice)
      const liters = toNum(fuelAmount)
      if (!isNaN(total) && !isNaN(price)) {
        setFuelAmount((total / price).toFixed(2))
      } else if (!isNaN(total) && !isNaN(liters)) {
        setFuelUnitPrice(deriveFuelUnitPrice(total, liters))
      }
    }
  }

  // 3項目とも埋まるので handleFuelFieldChange の相互計算は通さず、レシートの値をそのまま入れる
  const handleReceiptScanned = (result: ParsedFuelReceipt) => {
    setFuelAmount(String(result.liters))
    setFuelUnitPrice(String(result.unitPrice))
    setAmount(String(result.amount))
  }

  const resetForm = () => {
    setIsAdding(false)
    setEditRecordId(null)
    scrollToPageTop()
    setAmount(""); setOdoAtRecord(""); setFuelAmount(""); setFuelUnitPrice(""); setFillType("full"); setMemo("")
    setEntryIc(""); setExitIc("")
    setIntervalMonths("")
    setIncludesCompulsoryInsurance(false)
    setInspectionExpiryDate("")
    setCategory("fuel")
    setSubCategory("")
    const firstCarId = cars.length === 1 ? cars[0].id : ""
    setCarId(firstCarId)
  }

  const syncCarOdo = async (...targetCarIds: string[]) => {
    await Promise.all([...new Set(targetCarIds)].map(async (id) => {
      const targetCar = carsById.get(id)
      if (targetCar) await recalcCarOdo(targetCar)
    }))
    await mutateCars()
  }

  // ODO未入力で保存するときの値
  const estimatedOdo = useMemo(() => {
    const targetCar = carsById.get(carId)
    if (!targetCar) return null
    return estimateOdoAtDate({ car: targetCar, records: allRecords, odoLogs, date, today: toISODate(new Date()), excludeRecordId: editRecordId })
  }, [carsById, carId, allRecords, odoLogs, date, editRecordId])

  const handleAddRecord = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!carId) return alert(t("records.select_car_alert"))

    setIsSubmitting(true)
    try {
      const { data: { user } } = await supabase.auth.getUser()
      if (!user) return

      const fallbackOdo = estimatedOdo ?? 0
      const isVehicleInspection = category === "inspection" && subCategory === "vehicle_inspection"

      const { error: recordError } = await supabase.from("records").insert({
        user_id: user.id,
        car_id: carId,
        category,
        sub_category: subCategory || null,
        amount: parseInt(amount),
        odo_at_record: odoAtRecord ? parseInt(odoAtRecord) : fallbackOdo,
        fuel_amount: category === "fuel" ? parseFloat(fuelAmount) : null,
        fuel_unit_price: category === "fuel" ? parseOptionalNumber(fuelUnitPrice) : null,
        fill_type: category === "fuel" ? fillType : null,
        date,
        memo: memo || null,
        entry_ic: category === "highway" ? (entryIc || null) : null,
        exit_ic: category === "highway" ? (exitIc || null) : null,
        interval_months: (category === "inspection" && subCategory === "periodic_inspection" && intervalMonths) ? parseInt(intervalMonths) : null,
        includes_compulsory_insurance: isVehicleInspection && includesCompulsoryInsurance,
        inspection_expiry_date: (isVehicleInspection && inspectionExpiryDate) ? inspectionExpiryDate : null,
      })

      if (recordError) return toast.error(t("common.error_occurred") + ": " + recordError.message)

      await syncCarOdo(carId)
      await mutateRecords()

      toast.success(t("records.saved"))
      resetForm()
    } finally {
      setIsSubmitting(false)
    }
  }

  const handleStartEdit = (record: CarRecord) => {
    setEditRecordId(record.id)
    setIsAdding(false)
    scrollToPageTop()
    setCarId(record.car_id)
    setCategory(record.category)
    setSubCategory(record.sub_category || "")
    setAmount(String(record.amount))
    setOdoAtRecord(record.odo_at_record ? String(record.odo_at_record) : "")
    const liters = record.fuel_amount ? parseFloat(String(record.fuel_amount)) : null
    const total = record.amount ? record.amount : null
    setFuelAmount(liters ? String(liters) : "")
    if (record.fuel_unit_price != null) {
      setFuelUnitPrice(String(Number(record.fuel_unit_price)))
    } else {
      setFuelUnitPrice(liters && total ? deriveFuelUnitPrice(total, liters) : "")
    }
    setFillType(record.fill_type ?? "full")
    setDate(record.date)
    
    if (record.category === "highway") {
      setEntryIc(record.entry_ic || "")
      setExitIc(record.exit_ic || "")
    } else {
      setEntryIc("")
      setExitIc("")
    }
    setIntervalMonths(record.interval_months ? String(record.interval_months) : "")
    setIncludesCompulsoryInsurance(!!record.includes_compulsory_insurance)
    setInspectionExpiryDate(record.inspection_expiry_date || "")
    setMemo(record.memo || "")
  }

  const handleUpdateRecord = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!editRecordId) return

    const prevCarId = records.find(r => r.id === editRecordId)?.car_id ?? carId

    setIsSubmitting(true)
    try {
      const fallbackOdo = estimatedOdo ?? 0
      const isVehicleInspection = category === "inspection" && subCategory === "vehicle_inspection"

      const { error } = await supabase.from("records").update({
        car_id: carId,
        category,
        sub_category: subCategory || null,
        amount: parseInt(amount),
        odo_at_record: odoAtRecord ? parseInt(odoAtRecord) : fallbackOdo,
        fuel_amount: category === "fuel" ? parseFloat(fuelAmount) : null,
        fuel_unit_price: category === "fuel" ? parseOptionalNumber(fuelUnitPrice) : null,
        fill_type: category === "fuel" ? fillType : null,
        date,
        memo: memo || null,
        entry_ic: category === "highway" ? (entryIc || null) : null,
        exit_ic: category === "highway" ? (exitIc || null) : null,
        interval_months: (category === "inspection" && subCategory === "periodic_inspection" && intervalMonths) ? parseInt(intervalMonths) : null,
        includes_compulsory_insurance: isVehicleInspection && includesCompulsoryInsurance,
        inspection_expiry_date: (isVehicleInspection && inspectionExpiryDate) ? inspectionExpiryDate : null,
      }).eq("id", editRecordId)

      if (error) {
        toast.error(t("common.error_occurred") + ": " + error.message)
      } else {
        // 車を変更した場合、移した記録のODOが元の車の current_odo に残らないよう両方を再計算する
        await syncCarOdo(prevCarId, carId)
        await mutateRecords()
        toast.success(t("records.updated"))
        resetForm()
      }
    } finally {
      setIsSubmitting(false)
    }
  }

  const handleDeleteRecord = async () => {
    if (!deleteRecordId) return
    setIsDeleting(true)
    const targetRecord = records.find(r => r.id === deleteRecordId)
    const { error } = await supabase.from("records").delete().eq("id", deleteRecordId)
    if (error) {
      toast.error(t("common.delete_failed") + ": " + error.message)
    } else {
      // 一覧からは即時に取り除き、ODO再計算後の車データはキャッシュ再検証で同期
      await mutateRecords((prev) => prev?.filter(r => r.id !== deleteRecordId), { revalidate: false })
      if (targetRecord) await syncCarOdo(targetRecord.car_id)
      toast.success(t("records.deleted"))
    }
    setIsDeleting(false)
    setDeleteRecordId(null)
  }


  return (
    <main className="p-4 space-y-6">
      <header className="pt-4 pb-2">
        <h1 className="text-3xl font-bold tracking-tight text-slate-900 dark:text-foreground">{t("records.title")}</h1>
        <p className="text-sm text-slate-500 dark:text-muted-foreground mt-1">{t("records.subtitle")}</p>
      </header>

      {loading && <RecordSkeleton />}

      {!loading && cars.length === 0 && (
        <div className="text-center py-20">
          <CarFront className="mx-auto h-12 w-12 text-slate-300 dark:text-muted-foreground mb-3" />
          <p className="text-slate-600 dark:text-muted-foreground font-medium mb-4">{t("records.register_car_first_line1")}<br/>{t("records.register_car_first_line2")}</p>
          <Link href="/garage"><Button className="font-bold">{t("records.go_to_garage")}</Button></Link>
        </div>
      )}

      {!loading && cars.length > 0 && (
        <Tabs defaultValue="manual" className="w-full">
          <TabsList className="grid w-full grid-cols-2 mb-4">
            <TabsTrigger value="manual" className="font-bold">{t("records.tab_manual")}</TabsTrigger>
            <TabsTrigger value="recurring" className="font-bold">{t("records.tab_recurring")}</TabsTrigger>
          </TabsList>
          
          <TabsContent value="manual" className="space-y-6 outline-none">
            {!isAdding && !editRecordId && (
              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <SegmentedToggle
                    value={viewMode}
                    onChange={setViewMode}
                    options={[
                      { value: "month", label: t("records.view_by_month") },
                      { value: "all", label: t("records.view_all") },
                    ]}
                  />
                  <div className="flex items-center gap-4">
                    {records.length > 0 && (
                      <button
                        type="button"
                        onClick={() => setIsFilterOpen(true)}
                        title={t("records.filter_title")}
                        className="relative size-8 flex items-center justify-center rounded-full bg-white text-slate-600 hover:text-slate-800 dark:bg-card dark:text-muted-foreground dark:hover:text-foreground transition-all active:scale-90"
                      >
                        <SlidersHorizontal size={15} />
                        {activeFilterCount > 0 && (
                          <span className="absolute -top-1.5 -right-1.5 flex items-center justify-center min-w-4 h-4 px-1 rounded-full bg-primary text-primary-foreground text-[9px] font-bold tabular-nums">
                            {activeFilterCount}
                          </span>
                        )}
                      </button>
                    )}
                    <Button onClick={() => setIsAdding(true)} size="sm" className="px-6 font-bold">
                      {t("records.add_record")}
                    </Button>
                  </div>
                </div>
                {viewMode === "month" && (
                  <div className="flex items-center justify-center gap-4">
                    <button onClick={goToPrevMonth} className="p-1.5 rounded-full hover:bg-slate-100 dark:hover:bg-muted transition-colors">
                      <ChevronLeft size={18} className="text-slate-600 dark:text-muted-foreground" />
                    </button>
                    <span className="font-bold text-slate-700 dark:text-foreground min-w-[120px] text-center">
                      {monthLabel}
                    </span>
                    <button
                      onClick={goToNextMonth}
                      disabled={selectedYearMonth >= currentYM}
                      className="p-1.5 rounded-full hover:bg-slate-100 dark:hover:bg-muted transition-colors disabled:opacity-30"
                    >
                      <ChevronRight size={18} className="text-slate-600 dark:text-muted-foreground" />
                    </button>
                  </div>
                )}
              </div>
            )}

            <ModalCard
              open={isFilterOpen}
              onClose={() => setIsFilterOpen(false)}
              title={t("records.filter_title")}
            >
              <div className="space-y-2">
                <p className="text-xs font-medium text-slate-600 dark:text-muted-foreground">{t("records.category")}</p>
                <div className="flex flex-wrap gap-2.5">
                  <button
                    type="button"
                    {...chipTapHandlers(() => setCategoryFilters([]))}
                    aria-pressed={categoryFilters.length === 0}
                    className={`text-xs font-bold px-3.5 py-2 rounded-full border transition-colors touch-manipulation ${
                      categoryFilters.length === 0
                        ? "bg-primary text-primary-foreground border-primary"
                        : "bg-white text-slate-600 border-slate-200 hover:text-slate-700 hover:border-slate-300 dark:bg-card dark:text-muted-foreground dark:border-border dark:hover:text-foreground"
                    }`}
                  >
                    {t("records.filter_all")}
                    <span className="ml-1.5 tabular-nums opacity-60">{displayedRecords.length}</span>
                  </button>
                  {Object.keys(CATEGORIES).map((key) => {
                    const active = categoryFilters.includes(key)
                    const count = displayedRecords.filter((r) => r.category === key).length
                    return (
                      <button
                        key={key}
                        type="button"
                        {...chipTapHandlers(() => toggleCategoryFilter(key))}
                        aria-pressed={active}
                        className={`text-xs font-bold px-3.5 py-2 rounded-full border transition-colors touch-manipulation ${
                          active
                            ? "bg-primary text-primary-foreground border-primary"
                            : "bg-white text-slate-600 border-slate-200 hover:text-slate-700 hover:border-slate-300 dark:bg-card dark:text-muted-foreground dark:border-border dark:hover:text-foreground"
                        }`}
                      >
                        {t(`categories.${key}`)}
                        <span className="ml-1.5 tabular-nums opacity-60">{count}</span>
                      </button>
                    )
                  })}
                </div>
              </div>

              <div className="space-y-2">
                <p className="text-xs font-medium text-slate-600 dark:text-muted-foreground">{t("records.filter_car")}</p>
                <div className="flex flex-wrap gap-2.5">
                  <button
                    type="button"
                    {...chipTapHandlers(() => setCarFilters([]))}
                    aria-pressed={carFilters.length === 0}
                    className={`text-xs font-bold px-3.5 py-2 rounded-full border transition-colors touch-manipulation ${
                      carFilters.length === 0
                        ? "bg-primary text-primary-foreground border-primary"
                        : "bg-white text-slate-600 border-slate-200 hover:text-slate-700 hover:border-slate-300 dark:bg-card dark:text-muted-foreground dark:border-border dark:hover:text-foreground"
                    }`}
                  >
                    {t("records.filter_all")}
                    <span className="ml-1.5 tabular-nums opacity-60">{displayedRecords.length}</span>
                  </button>
                  {filterCars.map((car) => {
                    const active = carFilters.includes(car.id)
                    const count = displayedRecords.filter((r) => r.car_id === car.id).length
                    return (
                      <button
                        key={car.id}
                        type="button"
                        {...chipTapHandlers(() => toggleCarFilter(car.id))}
                        aria-pressed={active}
                        className={`text-xs font-bold px-3.5 py-2 rounded-full border transition-colors touch-manipulation ${
                          active
                            ? "bg-primary text-primary-foreground border-primary"
                            : "bg-white text-slate-600 border-slate-200 hover:text-slate-700 hover:border-slate-300 dark:bg-card dark:text-muted-foreground dark:border-border dark:hover:text-foreground"
                        }`}
                      >
                        {car.name}
                        <span className="ml-1.5 tabular-nums opacity-60">{count}</span>
                      </button>
                    )
                  })}
                </div>
              </div>
            </ModalCard>

      {isAdding && <RecordForm
          onSubmit={handleAddRecord} 
          submitLabel={t("records.save_record")}
          isSubmitting={isSubmitting}
          includesCompulsoryInsurance={includesCompulsoryInsurance} setIncludesCompulsoryInsurance={setIncludesCompulsoryInsurance}
          inspectionExpiryDate={inspectionExpiryDate} setInspectionExpiryDate={setInspectionExpiryDate}
          resetForm={resetForm}
          editRecordId={editRecordId}
          carId={carId} setCarId={setCarId}
          cars={cars}
          category={category} setCategory={handleCategoryChange}
          subCategory={subCategory} setSubCategory={setSubCategory}
          amount={amount} setAmount={setAmount}
          date={date} setDate={setDate}
          odoAtRecord={odoAtRecord} setOdoAtRecord={setOdoAtRecord}
          odoPlaceholder={estimatedOdo != null ? estimatedOdo.toLocaleString() : "52,500"}
          fuelAmount={fuelAmount}
          fuelUnitPrice={fuelUnitPrice}
          fillType={fillType} setFillType={setFillType}
          memo={memo} setMemo={setMemo}
          onFuelFieldChange={handleFuelFieldChange}
          onReceiptScanned={handleReceiptScanned}
          entryIc={entryIc} setEntryIc={setEntryIc}
          exitIc={exitIc} setExitIc={setExitIc}
          intervalMonths={intervalMonths} setIntervalMonths={setIntervalMonths}
      />}
      {editRecordId && <RecordForm 
          onSubmit={handleUpdateRecord} 
          submitLabel={t("common.update")}
          isSubmitting={isSubmitting}
          includesCompulsoryInsurance={includesCompulsoryInsurance} setIncludesCompulsoryInsurance={setIncludesCompulsoryInsurance}
          inspectionExpiryDate={inspectionExpiryDate} setInspectionExpiryDate={setInspectionExpiryDate}
          resetForm={resetForm}
          editRecordId={editRecordId}
          carId={carId} setCarId={setCarId}
          cars={cars}
          category={category} setCategory={handleCategoryChange}
          subCategory={subCategory} setSubCategory={setSubCategory}
          amount={amount} setAmount={setAmount}
          date={date} setDate={setDate}
          odoAtRecord={odoAtRecord} setOdoAtRecord={setOdoAtRecord}
          odoPlaceholder={estimatedOdo != null ? estimatedOdo.toLocaleString() : "52,500"}
          fuelAmount={fuelAmount}
          fuelUnitPrice={fuelUnitPrice}
          fillType={fillType} setFillType={setFillType}
          memo={memo} setMemo={setMemo}
          onFuelFieldChange={handleFuelFieldChange}
          onReceiptScanned={handleReceiptScanned}
          entryIc={entryIc} setEntryIc={setEntryIc}
          exitIc={exitIc} setExitIc={setExitIc}
          intervalMonths={intervalMonths} setIntervalMonths={setIntervalMonths}
      />}

      {!loading && !isAdding && !editRecordId && records.length === 0 && cars.length > 0 && (
        <p className="text-center text-slate-600 dark:text-muted-foreground py-20">{t("records.no_records_line1")}<br/>{t("records.no_records_line2")}</p>
      )}

      {!loading && !isAdding && !editRecordId && records.length > 0 && displayedRecords.length === 0 && (
        <p className="text-center text-slate-500 dark:text-muted-foreground py-20 font-medium">
          {t("records.no_records_in_month", { label: monthLabel })}
        </p>
      )}

      {!loading && !isAdding && !editRecordId && displayedRecords.length > 0 && filteredRecords.length === 0 && (
        <p className="text-center text-slate-500 dark:text-muted-foreground py-20 font-medium">
          {t("records.no_filtered_records")}
        </p>
      )}

      {!loading && !isAdding && !editRecordId && filteredRecords.length > 0 && (
        <div className="space-y-4">
          {filteredRecords.map((record) => {
            const cat = CATEGORIES[record.category] || CATEGORIES.other
            const recordFuelUnit = record.category === "fuel" ? getFuelUnit(carsById.get(record.car_id)?.fuel_type) : "l"
            const Icon = recordFuelUnit === "kwh" ? BatteryCharging : recordFuelUnit === "kg" ? Atom : cat.icon
            const categoryLabel = recordFuelUnit !== "l"
              ? t(recordFuelUnit === "kwh" ? "home.record_charge_label" : "home.record_hydrogen_label")
              : t(`categories.${record.category}`)

            return (
              <Card key={record.id} className="border-none bg-white dark:bg-card overflow-hidden relative">
                <CardContent className="p-0">
                  <div className="absolute top-3 right-3 flex items-center gap-2">
                    <IconButton
                      onClick={() => handleStartEdit(record)}
                      title={t("common.edit")}
                    >
                      <Pencil size={15} />
                    </IconButton>
                    <IconButton
                      onClick={() => setDeleteRecordId(record.id)}
                      tone="destructive"
                      title={t("common.delete")}
                    >
                      <Trash2 size={15} />
                    </IconButton>
                  </div>

                  <div className="p-4 flex gap-4 items-start">
                    <div className={`p-3 rounded-full shrink-0 mt-1 ${cat.bg} ${cat.color}`}>
                      <Icon size={24} />
                    </div>
                    <div className="flex-1 min-w-0 pr-20">
                      <h3 className="font-bold text-slate-800 dark:text-foreground text-lg mb-1 tracking-tight tabular-nums">¥{record.amount.toLocaleString()}</h3>
                      
                      <div className="flex items-center gap-2 text-[11px] font-medium text-slate-600 dark:text-muted-foreground mb-2 flex-wrap">
                        <span className="bg-slate-100 dark:bg-surface-2 px-2.5 py-1 rounded-full">{categoryLabel}</span>
                        {record.sub_category && (
                          <span className="bg-slate-100 dark:bg-surface-2 text-slate-600 dark:text-muted-foreground px-2.5 py-1 rounded-full">
                            {t(`subcategories.${record.sub_category}`)}
                          </span>
                        )}
                        {record.category === "fuel" && record.fill_type && (
                          <span className="bg-slate-100 dark:bg-surface-2 px-2.5 py-1 rounded-full">{t(getFillTypeLabelKey(record.fill_type, recordFuelUnit))}</span>
                        )}
                      </div>

                      <div className="flex items-center gap-3 text-[11px] text-slate-600 dark:text-muted-foreground mb-1">
                        <span className="font-bold">{carsById.get(record.car_id)?.name}</span>
                        {record.odo_at_record != null && (
                          <span>{record.odo_at_record.toLocaleString()} {t("common.km_unit")}</span>
                        )}
                      </div>

                      <p className="text-[11px] font-medium text-slate-500 dark:text-muted-foreground mb-2">{record.date.replace(/-/g, '/')}</p>

                      {record.category === "fuel" && (record.fuel_amount || record.fuel_unit_price != null) && (() => {
                        const amountLabel = { l: t("records.fuel_amount_label"), kwh: t("records.charge_amount_label"), kg: t("records.hydrogen_amount_label") }[recordFuelUnit]
                        const amountUnit = { l: t("records.unit_l"), kwh: t("records.unit_kwh"), kg: t("records.unit_kg") }[recordFuelUnit]
                        const priceKey = { l: "records.unit_price_value_l", kwh: "records.unit_price_value_kwh", kg: "records.unit_price_value_kg" }[recordFuelUnit]
                        return (
                          <p className="flex flex-wrap gap-x-3 text-xs text-slate-600 dark:text-muted-foreground mb-2">
                            {record.fuel_amount && (
                              <span>{amountLabel} <span className="font-bold text-slate-700 dark:text-foreground">{record.fuel_amount} {amountUnit}</span></span>
                            )}
                            {record.fuel_unit_price != null && (
                              <span>{t("records.unit_price_label")} <span className="font-bold text-slate-700 dark:text-foreground">{t(priceKey, { price: Number(record.fuel_unit_price).toLocaleString() })}</span></span>
                            )}
                          </p>
                        )
                      })()}
                      {record.category === "highway" && (record.entry_ic || record.exit_ic) && (
                        <div className="flex items-center gap-1 text-xs text-slate-600 dark:text-muted-foreground mb-2">
                          <span>{t("records.route_display_label")}</span>
                          <span className="inline-flex items-center gap-1 font-bold text-slate-700 dark:text-foreground">
                            {record.entry_ic || t("records.not_entered")}
                            <ChevronRight size={12} className="shrink-0" />
                            {record.exit_ic || t("records.not_entered")}
                          </span>
                        </div>
                      )}
                      {record.sub_category === "vehicle_inspection" && record.inspection_expiry_date && (
                        <p className="text-xs text-slate-600 dark:text-muted-foreground mb-2">
                          {t("records.inspection_expiry_display_label")} <span className="font-bold text-slate-700 dark:text-foreground">{record.inspection_expiry_date.replace(/-/g, '/')}</span>
                        </p>
                      )}
                      {record.memo && (
                        <div className="-mr-3">
                          <ExpandableNote note={record.memo} />
                        </div>
                      )}
                    </div>
                  </div>
                </CardContent>
              </Card>
            )
          })}
        </div>
      )}
          </TabsContent>

          <TabsContent value="recurring" className="outline-none">
            <RecurringTab userId={userId} cars={cars} carsById={carsById} onRecordsChanged={mutateRecords} />
          </TabsContent>
        </Tabs>
      )}

      <ConfirmDialog
        open={deleteRecordId !== null}
        onOpenChange={(open) => { if (!open) setDeleteRecordId(null) }}
        title={t("common.confirm_delete_title")}
        message={t("records.confirm_delete")}
        loading={isDeleting}
        onConfirm={handleDeleteRecord}
      />
    </main>
  )
}

export default function RecordsPage() {
  return (
    <Suspense>
      <RecordsPageInner />
    </Suspense>
  )
}
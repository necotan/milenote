import { Wrench, Droplet, Filter, Cog, Snowflake, RefreshCw, BatteryFull, Disc, ClipboardCheck, CarFront, Droplets, AirVent, Wind, Zap, type LucideIcon } from "lucide-react"

export type MaintSetting = { km: number; months: number; months_only?: boolean; enabled?: boolean }
export type MaintSettings = Record<string, MaintSetting>

type MaintAlertCar = { id: string; name: string; current_odo: number; inspection_expiry_date: string | null }
type MaintAlertRecord = { car_id: string; sub_category: string | null; date: string; odo_at_record: number; interval_months?: number | null; inspection_expiry_date?: string | null }

type MaintAlertBase = {
  id: string
  carId: string
  carName: string
  maintName: string
  icon: LucideIcon
  color: string
  isDisabled: boolean
}
type RecordedMaintAlert = MaintAlertBase & {
  /** 期日を出せるか。車検は記録がなくても、車両に満了日があれば true */
  hasRecord: true
  isMonthsOnly: boolean
  /** 残り値の単位 */
  unit: "km" | "months" | "days"
  /** 残り値（超過時も正の数） */
  value: number
  isOver: boolean
  /** 前回の記録からの経過月数。車両に登録した車検満了日を期日にしたときは null */
  monthsPassed: number | null
  /** 車検のときだけ入る満了日 (YYYY-MM-DD) */
  expiryDate: string | null
  isUrgent: boolean
  /** 周期の消化率（単位の異なる項目同士を並べるために使用） */
  dueRatio: number
  progressPercent: number
}
type UnrecordedMaintAlert = MaintAlertBase & { hasRecord: false }
export type MaintAlertItem = RecordedMaintAlert | UnrecordedMaintAlert

const MAINT_STYLE_CONFIG: Record<string, { icon: LucideIcon; color: string }> = {
  "oil_change": { icon: Droplet, color: "text-orange-500" },
  "oil_filter_change": { icon: Filter, color: "text-blue-500" },
  "transmission_oil_change": { icon: Cog, color: "text-purple-500" },
  "coolant_change": { icon: Snowflake, color: "text-cyan-500" },
  "tire_rotation": { icon: RefreshCw, color: "text-green-500" },
  "battery_change": { icon: BatteryFull, color: "text-red-500" },
  "brake_pad_change": { icon: Disc, color: "text-rose-500" },
  "brake_fluid_change": { icon: Droplets, color: "text-yellow-500" },
  "air_filter_change": { icon: Wind, color: "text-sky-500" },
  "cabin_air_filter_change": { icon: AirVent, color: "text-emerald-500" },
  "spark_plug_change": { icon: Zap, color: "text-amber-500" },
  "inspection_12m": { icon: ClipboardCheck, color: "text-indigo-500" },
  "inspection_24m": { icon: ClipboardCheck, color: "text-teal-500" },
  "periodic_inspection": { icon: ClipboardCheck, color: "text-violet-500" },
  "vehicle_inspection": { icon: CarFront, color: "text-amber-500" },
}

export const DEFAULT_MAINT_SETTINGS: MaintSettings = {
  "oil_change": { km: 5000, months: 6 },
  "oil_filter_change": { km: 10000, months: 12 },
  "transmission_oil_change": { km: 40000, months: 24 },
  "tire_rotation": { km: 5000, months: 6 },
  "battery_change": { km: 30000, months: 24 },
  "brake_pad_change": { km: 50000, months: 48 },
  "coolant_change": { km: 40000, months: 24 },
  // ブレーキフルードは走行距離よりも吸湿による経年劣化で交換時期が決まる
  "brake_fluid_change": { km: 0, months: 24, months_only: true },
  "air_filter_change": { km: 40000, months: 36 },
  "cabin_air_filter_change": { km: 10000, months: 12 },
  // 近年の車に多い長寿命タイプを基準にする。通常のプラグの車はマイページで短くできる
  "spark_plug_change": { km: 100000, months: 120 },
  "inspection_12m": { km: 0, months: 12, months_only: true },
  "inspection_24m": { km: 0, months: 24, months_only: true },
  "periodic_inspection": { km: 0, months: 6, months_only: true },
  // 車検は周期ではなく記録に入力された満了日を基準に判定するため、km/monthsは使わない
  "vehicle_inspection": { km: 0, months: 0, months_only: true },
}

// 満了日の2ヶ月前から、残りの有効期間を失わずに車検を受けられるため、その時点で警告表示にする
const VEHICLE_INSPECTION_URGENT_MONTHS = 2

// 前回の車検日が分からないときに、進捗の起点を満了日から逆算するための有効期間
const VEHICLE_INSPECTION_TERM_MONTHS = 24

// 期日が近いほど細かく知りたいため、残りがこの月数を下回ったら日数で表示する
const MONTHS_DISPLAY_MIN = 2

const DAY_MS = 86400000

// 日付文字列(YYYY-MM-DD)を時差の影響を受けないローカル日付に変換する
function toLocalDate(dateStr: string): Date {
  const [y, m, d] = dateStr.split("-").map(Number)
  return new Date(y, m - 1, d)
}

function addMonths(date: Date, months: number): Date {
  const y = date.getFullYear()
  const m = date.getMonth() + months
  // 1/31 + 1ヶ月が 3/3 に繰り越さないよう、移動先の月末日で止める
  const lastDay = new Date(y, m + 1, 0).getDate()
  return new Date(y, m, Math.min(date.getDate(), lastDay))
}

function wholeMonthsBetween(from: Date, to: Date): number {
  if (to <= from) return 0
  const months = (to.getFullYear() - from.getFullYear()) * 12 + (to.getMonth() - from.getMonth())
  return addMonths(from, months) > to ? months - 1 : months
}

function daysBetween(from: Date, to: Date): number {
  return Math.round((to.getTime() - from.getTime()) / DAY_MS)
}

function formatTimeRemaining(today: Date, dueDate: Date): { unit: "months" | "days"; value: number } {
  const [from, to] = today <= dueDate ? [today, dueDate] : [dueDate, today]
  const months = wholeMonthsBetween(from, to)
  if (months >= MONTHS_DISPLAY_MIN) return { unit: "months", value: months }
  return { unit: "days", value: daysBetween(from, to) }
}

export function generateMaintAlerts(
  cars: MaintAlertCar[],
  records: MaintAlertRecord[],
  maintSettings: MaintSettings,
  options: { now?: Date; includeDisabled?: boolean } = {}
): MaintAlertItem[] {
  const { now = new Date(), includeDisabled = false } = options
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate())
  const generatedAlerts: MaintAlertItem[] = []

  // 車ごと・項目ごとの最新記録を効率よく探すために、Map にまとめる
  const recordsByCarAndItem = new Map<string, MaintAlertRecord[]>()
  records.forEach(r => {
    if (!r.sub_category) return
    const key = `${r.car_id}|${r.sub_category}`
    const bucket = recordsByCarAndItem.get(key)
    if (bucket) bucket.push(r)
    else recordsByCarAndItem.set(key, [r])
  })

  cars.forEach(car => {
    Object.keys(maintSettings).forEach(maintName => {
      const setting = maintSettings[maintName]
      // 通知オフの項目は既定では生成しない（enabled未設定は後方互換でオン扱い）
      const isDisabled = setting.enabled === false
      if (isDisabled && !includeDisabled) return
      const isVehicleInspection = maintName === "vehicle_inspection"
      const isMonthsOnly = !!setting.months_only
      const style = MAINT_STYLE_CONFIG[maintName] || { icon: Wrench, color: "text-slate-500 dark:text-muted-foreground" }
      // 必要なのは最新の1件だけなので、並べ替えずに1回の走査で選ぶ（date は YYYY-MM-DD なので文字列比較で日付順になる）
      // 同じ日付の記録は先に出てきたものを残し、記録の並び順で結果が決まるようにする
      let lastRecord: MaintAlertRecord | undefined
      for (const r of recordsByCarAndItem.get(`${car.id}|${maintName}`) ?? []) {
        // 車検は前回からの周期ではなく、記録に入力された車検満了日を期日とする
        // 満了日が未入力だと期日を出せないため、未記録として扱う
        if (isVehicleInspection && !r.inspection_expiry_date) continue
        if (!lastRecord || r.date > lastRecord.date) lastRecord = r
      }

      // 車検を受けるたびに満了日は先に延びるため、記録と車両の満了日は遅いほうが最新とみなす
      const recordExpiry = isVehicleInspection ? lastRecord?.inspection_expiry_date ?? null : null
      const carExpiry = isVehicleInspection ? car.inspection_expiry_date : null
      const carExpiryInUse = carExpiry && (!recordExpiry || carExpiry > recordExpiry) ? carExpiry : null
      const expiryDate = carExpiryInUse ?? recordExpiry

      // 起点は前回の記録日。車両の満了日を使うときは前回の車検日が分からないため逆算する
      const lastDate = carExpiryInUse
        ? addMonths(toLocalDate(carExpiryInUse), -VEHICLE_INSPECTION_TERM_MONTHS)
        : lastRecord && toLocalDate(lastRecord.date)

      if (!lastDate) {
        generatedAlerts.push({
          id: `${car.id}-${maintName}`,
          carId: car.id,
          carName: car.name,
          maintName,
          icon: style.icon,
          color: style.color,
          isDisabled,
          hasRecord: false,
        })
        return
      }

      // その記録自体に周期指定があれば、マイページの全車共通設定より優先
      const effectiveMonths = (lastRecord?.interval_months && lastRecord.interval_months > 0)
        ? lastRecord.interval_months
        : setting.months
      const dueDate = expiryDate ? toLocalDate(expiryDate) : addMonths(lastDate, effectiveMonths)
      const daysRemaining = daysBetween(today, dueDate)
      const monthsPassed = carExpiryInUse ? null : wholeMonthsBetween(lastDate, today)

      // 前回の日を0%、期日を100%とする
      const totalMs = dueDate.getTime() - lastDate.getTime()
      const timeRatio = totalMs > 0 ? Math.max(0, (today.getTime() - lastDate.getTime()) / totalMs) : Infinity

      let kmRemaining = Infinity
      let kmRatio = 0
      if (lastRecord && !isMonthsOnly && setting.km > 0) {
        kmRemaining = (lastRecord.odo_at_record + setting.km) - car.current_odo
        kmRatio = Math.max(0, (setting.km - kmRemaining) / setting.km)
      }
      const dueRatio = Math.max(kmRatio, timeRatio)
      const progressPercent = Math.min(100, dueRatio * 100)

      const isOver = kmRemaining <= 0 || daysRemaining < 0
      const urgentFrom = isVehicleInspection ? addMonths(dueDate, -VEHICLE_INSPECTION_URGENT_MONTHS) : dueDate
      const isUrgent = isOver || today >= urgentFrom
      // 距離が残っていても期日が来ていれば期間で表示する。両方とも過ぎているときは、周期に対する超過が大きいほうを出す
      const showsTime = isMonthsOnly || (daysRemaining <= 0 && timeRatio > kmRatio)
      const remaining = showsTime
        ? formatTimeRemaining(today, dueDate)
        : { unit: "km" as const, value: Math.abs(kmRemaining) }

      generatedAlerts.push({
        id: `${car.id}-${maintName}`,
        carId: car.id,
        carName: car.name,
        maintName,
        isDisabled,
        hasRecord: true,
        isMonthsOnly,
        ...remaining,
        isOver,
        monthsPassed,
        expiryDate,
        isUrgent,
        dueRatio,
        progressPercent,
        icon: style.icon,
        color: isUrgent ? "text-red-600" : style.color,
      })
    })
  })

  // 通知オフの項目は末尾に、それ以外は記録済みを優先し未記録は末尾にまとめる
  // 記録済み同士は警告中を先にし、その中で周期の消化率が高い順に並べる
  generatedAlerts.sort((a, b) => {
    if (a.isDisabled !== b.isDisabled) return a.isDisabled ? 1 : -1
    if (a.hasRecord && !b.hasRecord) return -1
    if (!a.hasRecord && b.hasRecord) return 1
    if (a.hasRecord && b.hasRecord) {
      if (a.isUrgent !== b.isUrgent) return a.isUrgent ? -1 : 1
      if (a.dueRatio !== b.dueRatio) return b.dueRatio - a.dueRatio
    }
    return 0
  })

  return generatedAlerts
}

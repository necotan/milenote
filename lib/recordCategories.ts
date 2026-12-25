import { Fuel, Wrench, Settings, Receipt, Shield, FileText, Ticket, Hammer, ClipboardList, Droplets } from "lucide-react"
import type { LucideIcon } from "lucide-react"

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

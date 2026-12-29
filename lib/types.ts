import type { MaintSettings } from "@/lib/maintenanceAlerts"
import type { FillType } from "@/lib/fuelTypes"

export type CarStatus = "pending" | "active" | "archived" | "archived_excluded"

export type Car = {
  id: string
  user_id: string | null
  name: string
  maker: string | null
  model_code: string | null
  year: number | null
  fuel_type: string | null
  /** 単位は fuel_type で決まり、EVだけ Wh/km。計算には catalogToEconomy（lib/fuelEconomy.ts）で揃えて使う */
  catalog_fuel_economy: number | null
  color: string | null
  grade: string | null
  current_odo: number
  status: CarStatus
  is_display_home: boolean
  image_url: string | null
  created_at: string
  purchase_date: string | null
  first_registration_date: string | null
  /** 車検の記録にも満了日があるため、期日には遅いほうを使う（lib/maintenanceAlerts.ts） */
  inspection_expiry_date: string | null
  purchase_odo: number
  image_position_x: number
  image_position_y: number
  image_scale: number
  purchase_price: number
  include_price_in_cost: boolean
}

export type CarRecord = {
  id: string
  car_id: string
  user_id: string
  category: string
  sub_category: string | null
  amount: number
  odo_at_record: number
  fuel_amount: number | string | null
  fuel_unit_price: number | string | null
  fill_type: FillType | null
  date: string
  memo: string | null
  created_at: string
  shop_name: string | null
  entry_ic: string | null
  exit_ic: string | null
  interval_months: number | null
  includes_compulsory_insurance: boolean
  inspection_expiry_date: string | null
}

export type OdoLog = {
  id: string
  user_id: string
  car_id: string
  date: string
  odo: number
  created_at: string
}

export type RecurringCost = {
  id: string
  user_id: string
  car_id: string
  category: string
  sub_category: string | null
  amount: number
  frequency: "weekly" | "monthly" | "bimonthly" | "quarterly" | "semiannually" | "yearly"
  next_billing_date: string
  memo: string | null
  is_active: boolean
  created_at: string
}

export type Wishlist = {
  id: string
  car_id: string
  item_name: string
  price_estimate: number | null
  url: string | null
  memo: string | null
  genre: string | null
  status: string
  created_at: string
}

export type UserProfile = {
  id: string
  username: string
  display_name: string | null
  created_at: string
  maint_settings: MaintSettings | null
}

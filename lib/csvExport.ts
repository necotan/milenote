import { getFillTypeLabelKey, getFuelUnit, type FillType } from "./fuelTypes.ts"

type TFunc = (key: string, params?: Record<string, string | number>) => string

export type ExportRecord = {
  date: string
  category: string
  sub_category: string | null
  amount: number
  odo_at_record: number | null
  fuel_amount: number | null
  fuel_unit_price: number | null
  fill_type: FillType | null
  entry_ic: string | null
  exit_ic: string | null
  interval_months: number | null
  inspection_expiry_date: string | null
  includes_compulsory_insurance: boolean
  shop_name: string | null
  memo: string | null
  cars: { name: string; fuel_type: string | null } | null
}

// 数式インジェクション対策
// Excel/Googleスプレッドシートはセル先頭が = + - @ タブ 改行 の場合に数式として解釈するため、先頭に ' を付けてテキストとして扱わせる
function neutralizeFormula(str: string): string {
  if (/^[=+\-@\t\r\n]/.test(str)) {
    return `'${str}`
  }
  return str
}

// 文字列セルは先に数式インジェクションを無害化する (数値セルは集計に使うため無害化しない)
// カンマ・ダブルクォート・改行を含む場合はダブルクォートで囲み、内部の " は "" にする
function escapeCell(value: string | number | null | undefined): string {
  if (value === null || value === undefined) return ""
  let str = String(value)
  if (typeof value !== "number") {
    str = neutralizeFormula(str)
  }
  if (/[",\r\n]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`
  }
  return str
}

/** 記録配列をCSV文字列へ変換する（先頭にUTF-8 BOMを付与しExcelの文字化けを防ぐ） */
export function recordsToCsv(records: ExportRecord[], t: TFunc): string {
  const header = [
    t("mypage.export_col_date"),
    t("mypage.export_col_car"),
    t("mypage.export_col_category"),
    t("mypage.export_col_subcategory"),
    t("mypage.export_col_amount"),
    t("mypage.export_col_odometer"),
    t("mypage.export_col_fill_type"),
    t("mypage.export_col_fuel"),
    t("mypage.export_col_unit_price"),
    t("mypage.export_col_entry_ic"),
    t("mypage.export_col_exit_ic"),
    t("mypage.export_col_interval_months"),
    t("mypage.export_col_inspection_expiry_date"),
    t("mypage.export_col_includes_compulsory_insurance"),
    t("mypage.export_col_shop_name"),
    t("mypage.export_col_memo"),
  ]

  const fuelUnitKey = { l: "records.unit_l", kwh: "records.unit_kwh", kg: "records.unit_kg" } as const

  const rows = records.map((r) => {
    const unit = getFuelUnit(r.cars?.fuel_type)
    const fuel = r.fuel_amount != null
      ? `${r.fuel_amount}${t(fuelUnitKey[unit])}`
      : ""
    return [
      r.date.replace(/-/g, "/"),
      r.cars?.name ?? "",
      t(`categories.${r.category}`),
      r.sub_category ? t(`subcategories.${r.sub_category}`) : "",
      r.amount,
      r.odo_at_record ?? "",
      r.fill_type ? t(getFillTypeLabelKey(r.fill_type, unit)) : "",
      fuel,
      r.fuel_unit_price ?? "",
      r.entry_ic ?? "",
      r.exit_ic ?? "",
      r.interval_months ?? "",
      r.inspection_expiry_date?.replace(/-/g, "/") ?? "",
      // 車検以外の記録は常に false で保存されるため、「いいえ」と出すと意味のある値に見えてしまう
      r.sub_category === "vehicle_inspection"
        ? t(r.includes_compulsory_insurance ? "mypage.export_yes" : "mypage.export_no")
        : "",
      r.shop_name ?? "",
      r.memo ?? "",
    ]
  })

  const lines = [header, ...rows].map((cols) => cols.map(escapeCell).join(","))
  const body = lines.join("\r\n")
  return "﻿" + body
}

export function downloadCsv(filename: string, csv: string): void {
  const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" })
  const url = URL.createObjectURL(blob)
  const link = document.createElement("a")
  link.href = url
  link.download = filename
  document.body.appendChild(link)
  link.click()
  document.body.removeChild(link)
  URL.revokeObjectURL(url)
}

export function buildExportFilename(): string {
  const now = new Date()
  const y = now.getFullYear()
  const m = String(now.getMonth() + 1).padStart(2, "0")
  const d = String(now.getDate()).padStart(2, "0")
  return `milenote_records_${y}${m}${d}.csv`
}
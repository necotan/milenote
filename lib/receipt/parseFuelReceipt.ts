import type { FuelTypeSlug } from "@/lib/fuelTypes"

export type ParsedFuelReceipt = {
  fuelType: Extract<FuelTypeSlug, "regular" | "premium" | "diesel"> | null
  liters: number
  unitPrice: number
  amount: number
  /** 単価か金額を読み取れず、もう一方と給油量から計算で補った。ユーザーにレシートとの照合を促す */
  needsReview: boolean
}

const LITERS = /(\d{1,3})[.,_](\d{2})[Lしℓl]/
// L が記号に化けた行(25.40.@168.0 など)も拾うための形。誤検出を防ぐため整合性が取れたときだけ採用する
const LITERS_WITHOUT_UNIT = /(\d{1,3})[.,_](\d{2})(?!\d)/
const YEN = /(\d{1,3}(?:[,. ]\d{3})+|\d{3,6})[円門丹月]/g
// 整合性チェックの許容誤差。総額は単価 x 給油量を円未満で丸めた値なので数円ずれる
const AMOUNT_TOLERANCE = 5
// 範囲外の単価は誤読とみなし、誤った値をフォームに入れない
const MIN_UNIT_PRICE = 50
const MAX_UNIT_PRICE = 500

// OCR は文字の間に空白を挟むが、隣り合う数値(単価 168.0 と金額 4267)の区切りとしての空白は残す
const compact = (line: string): string =>
  line.normalize("NFKC").replace(/\s+/g, (space, index: number, str: string) =>
    /\d/.test(str[index - 1] ?? "") && /\d/.test(str[index + space.length] ?? "") ? " " : "",
  )

const yenAmounts = (line: string): number[] =>
  [...line.matchAll(YEN)].map((m) => Number(m[1].replace(/[,. ]/g, "")))

const isPlausibleUnitPrice = (price: number): boolean => price >= MIN_UNIT_PRICE && price <= MAX_UNIT_PRICE

// レシートの「ハイ才ク」「八 才夕」のような誤読も受け付ける
const detectFuelType = (text: string): ParsedFuelReceipt["fuelType"] => {
  if (/ハイオク|[ハ八].{0,2}[オ才][クタ夕]|プレミアム/.test(text)) return "premium"
  if (/レギュラー|レ[ギキ][ュユ]ラ/.test(text)) return "regular"
  if (/軽油|経油/.test(text)) return "diesel"
  return null
}

type ParseAttempt = { result: ParsedFuelReceipt; consistent: boolean }

// lines[index] を給油行とみなして読み取る。単価も金額も見つからなければ null
function parseAt(lines: string[], index: number, pattern: RegExp): ParseAttempt | null {
  const litersMatch = lines[index].match(pattern)!
  const liters = Number(`${litersMatch[1]}.${litersMatch[2]}`)
  const rest = lines[index].slice(litersMatch.index! + litersMatch[0].length)

  // @ は 0, g, 9, e などに化けるため記号は問わない。小数付きを優先する(0168.0 の先頭の 0 は @ の誤読)
  const unitCandidates = [
    ...[...rest.matchAll(/(\d{2,3})[.\-,_](\d)(?!\d)/g)].map((m) => Number(`${m[1]}.${m[2]}`)),
    ...[...rest.matchAll(/(?<![\d.])(\d{2,3})(?![\d.])/g)].map((m) => Number(m[1])),
  ].filter(isPlausibleUnitPrice)
  // 行の検出がずれると金額が前後の行に分かれるため、前後1行も見る
  const nearAmounts = [rest, lines[index + 1] ?? "", lines[index - 1] ?? ""].flatMap(yenAmounts)
  // 円が付いていない整数や合計欄の金額は、整合性チェックを通ったときだけ採用する
  const bareAmounts = [...rest.matchAll(/(?<![\d.])(\d{3,6})(?![\d.])/g)].map((m) => Number(m[1]))
  const allAmounts = lines.flatMap(yenAmounts)

  let best: { unitPrice: number; amount: number; diff: number } | null = null
  for (const unitPrice of unitCandidates) {
    for (const amount of [...nearAmounts, ...bareAmounts, ...allAmounts]) {
      const diff = Math.abs(liters * unitPrice - amount)
      if (diff <= AMOUNT_TOLERANCE && (!best || diff < best.diff)) best = { unitPrice, amount, diff }
    }
  }

  let unitPrice: number
  let amount: number
  if (best) {
    ({ unitPrice, amount } = best)
  } else if (nearAmounts.length > 0) {
    amount = nearAmounts[0]
    unitPrice = Math.round((amount / liters) * 10) / 10
  } else if (unitCandidates.length > 0) {
    unitPrice = unitCandidates[0]
    amount = Math.round(liters * unitPrice)
  } else {
    return null
  }
  if (!isPlausibleUnitPrice(unitPrice)) return null

  // 油種名は給油行の直前に印字されることが多いので、近い行を先に見る
  const fuelType = detectFuelType(lines.slice(Math.max(0, index - 2), index + 1).join("")) ?? detectFuelType(lines.join(""))

  return { result: { fuelType, liters, unitPrice, amount, needsReview: !best }, consistent: !!best }
}

/**
 * 給油レシートの OCR テキストから給油量・単価・金額・油種を取り出す
 * 給油行(給油量・単価・金額が並ぶ行)が見つからなければ null を返す
 * 単価と金額は L x 単価 ~ 金額 になる組み合わせを優先して選ぶ
 */
export function parseFuelReceipt(raw: string): ParsedFuelReceipt | null {
  const lines = raw.split("\n").map(compact).filter(Boolean)

  // 給油量の直後に L が続く行を優先する。複数あれば整合性が取れる行を選ぶ
  let fallback: ParsedFuelReceipt | null = null
  for (let i = 0; i < lines.length; i++) {
    if (!LITERS.test(lines[i])) continue
    const attempt = parseAt(lines, i, LITERS)
    if (attempt?.consistent) return attempt.result
    fallback ??= attempt?.result ?? null
  }
  if (fallback) return fallback

  // 写真の圧縮具合で L が「.」などに化けることがあるため、L の無い行は整合性が取れた場合に限って使う
  for (let i = 0; i < lines.length; i++) {
    if (!LITERS_WITHOUT_UNIT.test(lines[i])) continue
    const attempt = parseAt(lines, i, LITERS_WITHOUT_UNIT)
    if (attempt?.consistent) return attempt.result
  }
  return null
}

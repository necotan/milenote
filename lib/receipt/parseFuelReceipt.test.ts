import { test } from "node:test"
import assert from "node:assert/strict"
import { parseFuelReceipt } from "./parseFuelReceipt.ts"

// 値は架空(25.40L @168.0 4267円、ハイオク)。各テストは実際の OCR 結果で見られた崩れ方を再現したもの
const expected = { fuelType: "premium", liters: 25.4, unitPrice: 168, amount: 4267 }

const pick = (r: ReturnType<typeof parseFuelReceipt>) =>
  r && { fuelType: r.fuelType, liters: r.liters, unitPrice: r.unitPrice, amount: r.amount }

test("Tesseract 前処理なし: 丸数字、し、崩れた単価", () => {
  const r = parseFuelReceipt("ハイオク P-05(内)\n②⑤.④0 し 。 @⑧.0 。 ④②⑥⑦ 円\n02020. 00")
  assert.deepEqual(pick(r), expected)
  assert.equal(r?.needsReview, true)
})

test("Tesseract 前処理あり: 小数点が - になった単価", () => {
  const r = parseFuelReceipt("ハイオク P-05(内)\n②⑤.④0 し L 。 @①⑥⑧-0 ④②⑥⑦ 円\n02020. 00")
  assert.deepEqual(pick(r), expected)
  assert.equal(r?.needsReview, false)
})

test("@ が g に化け、単価と金額が空白だけで区切られている", () => {
  const r = parseFuelReceipt("ハイオク                 P-05(内)\n25.40L       g168.0         4267円\n02020. 00")
  assert.deepEqual(pick(r), expected)
  assert.equal(r?.needsReview, false)
})

test("金額が次の行に分かれ、油種が誤読されている", () => {
  const r = parseFuelReceipt("ハイ才ク\nP-05(内)\n25.40L 0168.0\n4267円\n02020. 00")
  assert.deepEqual(pick(r), expected)
  assert.equal(r?.needsReview, false)
})

test("L が . に化けても、整合性が取れれば給油行とみなす", () => {
  const r = parseFuelReceipt("ハイオク P-05(内)\n25.40.  @168.0     4267円\n02020. 00\n合計 4,267円")
  assert.deepEqual(pick(r), expected)
  assert.equal(r?.needsReview, false)
})

test("L 付きの行が複数あるときは整合性が取れる行を選ぶ", () => {
  const r = parseFuelReceipt("取引 12.34l 5678\nハイオク\n25.40L @168.0 4267円")
  assert.deepEqual(pick(r), expected)
  assert.equal(r?.needsReview, false)
})

test("単価が崩れているときは金額 / 給油量で補い、要確認にする", () => {
  const r = parseFuelReceipt("ハイオク\n25.40L @7和8.0 4267円")
  assert.deepEqual(pick(r), expected)
  assert.equal(r?.needsReview, true)
})

test("金額の区切りが . になっている", () => {
  const r = parseFuelReceipt("ハイオク\n25.40L @168.0 4.267円")
  assert.deepEqual(pick(r), expected)
  assert.equal(r?.needsReview, false)
})

test("金額が読めないときは単価 x 給油量で補い、要確認にする", () => {
  const r = parseFuelReceipt("ハイオク\n25.40L g168.0\n02020. 00")
  assert.deepEqual(pick(r), expected)
  assert.equal(r?.needsReview, true)
})

test("レギュラー、軽油を判定し、油種が無ければ null", () => {
  assert.equal(parseFuelReceipt("レギュラー\n30.00L @165.0 4,950円")?.fuelType, "regular")
  assert.equal(parseFuelReceipt("軽油\n40.12L @150.0 6,018円")?.fuelType, "diesel")
  assert.equal(parseFuelReceipt("30.00L @165.0 4,950円")?.fuelType, null)
})

test("給油行が無ければ null", () => {
  assert.equal(parseFuelReceipt("お客様控え\n合計 4,267円\n(内、消費税等(10.00%) 388円)"), null)
  assert.equal(parseFuelReceipt(""), null)
})

test("単価として不自然な値しか得られなければ null", () => {
  assert.equal(parseFuelReceipt("ハイオク\n25.40L 39円"), null)
})

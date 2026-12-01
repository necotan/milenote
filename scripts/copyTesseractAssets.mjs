// レシート OCR の Worker、WASM 本体、言語データを node_modules から public/tesseract/ にコピーする
// 外部 CDN から実行コードを読み込まないためにセルフホストしている(docs/security-design.md)
// npm の predev / prebuild で毎回実行し、tesseract.js の更新にファイルを追従させる。出力先は git 管理外
import { copyFileSync, mkdirSync, rmSync } from "node:fs"
import { dirname, join } from "node:path"
import { fileURLToPath } from "node:url"

const root = join(dirname(fileURLToPath(import.meta.url)), "..")
const modules = join(root, "node_modules")
const out = join(root, "public", "tesseract")

// recognizeReceiptText は LSTM のみで動かすため、ブラウザが SIMD の対応状況に応じて選ぶ lstm 版の3種類だけ置く
const files = [
  ["tesseract.js/dist/worker.min.js", "worker.min.js"],
  ...["lstm", "simd-lstm", "relaxedsimd-lstm"].map((variant) => [
    `tesseract.js-core/tesseract-core-${variant}.wasm.js`,
    `core/tesseract-core-${variant}.wasm.js`,
  ]),
  // tesseract.js の既定(CDN)と同じ best_int の言語データ
  ...["jpn", "eng"].map((lang) => [
    `@tesseract.js-data/${lang}/4.0.0_best_int/${lang}.traineddata.gz`,
    `lang/${lang}.traineddata.gz`,
  ]),
]

// 更新で不要になった古いファイルを残さない
rmSync(out, { recursive: true, force: true })
for (const [from, to] of files) {
  const dest = join(out, to)
  mkdirSync(dirname(dest), { recursive: true })
  copyFileSync(join(modules, from), dest)
}
console.log(`copied ${files.length} tesseract assets to public/tesseract`)

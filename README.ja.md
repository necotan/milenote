<h1 align="center">Milenote</h1>

<p align="center">
  <a href="README.md">English</a> | 日本語
</p>

<p align="center">
  <img src="public/icon-512x512.png" width="120" alt="Milenote">
</p>

<p align="center">
  自分の車の維持費や出費を管理するために、主に個人利用を目的として作った出費管理アプリです。
</p>

<p align="center">
  <img src="https://img.shields.io/badge/Next.js-App%20Router-000000?logo=nextdotjs&logoColor=white">
  <img src="https://img.shields.io/badge/TypeScript-5-3178C6?logo=typescript&logoColor=white">
  <img src="https://img.shields.io/badge/Supabase-Auth%20%26%20DB-3FCF8E?logo=supabase&logoColor=white">
  <img src="https://img.shields.io/badge/Tailwind%20CSS-v4-06B6D4?logo=tailwindcss&logoColor=white">
  <br>
  <a href="LICENSE"><img src="https://img.shields.io/badge/License-MIT-green"></a>
  <a href="https://milenote.vercel.app"><img src="https://img.shields.io/badge/Demo-Vercel-000000?logo=vercel&logoColor=white"></a>
</p>

## 機能
- **車両維持費の管理**: ガソリン代、保険料、車検、メンテナンス費用などを一元管理
- **定期出費の管理**: サブスクリプションやローンなどの定期的な支払いを記録・管理
- **レシート読み取り**: 給油レシートの写真から給油量・単価・総額を読み取ってフォームに入力。写真は端末内で処理し、送信しない
- **メンテナンス時期のお知らせ**: オイル交換や車検などの時期を、走行距離と期間をもとにアプリ内に表示
- **燃費**: 満タン給油の記録から燃費を計算し、平均と推移を表示
- **統計・グラフ**: 月間・年間の出費額をグラフで可視化
- **レスポンシブ**: スマートフォンからでもPCからでも使いやすいUI/UX設計

## クイックスタート
セットアップ不要で、ブラウザからすぐに試せます。

**[milenote.vercel.app](https://milenote.vercel.app/)**

### ホーム画面に追加（推奨）
スマートフォンではホーム画面に追加すると、アドレスバーなどのブラウザUIが表示されず、ネイティブアプリのような使い心地で利用できます。

- **iOS（Safari）**: 共有ボタン から「ホーム画面に追加」
- **Android（Chrome）**: メニュー（⋮）から「ホーム画面に追加」

自分の環境で動かしたい場合は、下記のローカル起動方法を参照してください。

## ローカル起動方法
本アプリケーションはローカル環境（Next.js + Supabase）で動作します。以下の手順でセットアップしてください。

### 前提条件
- Node.js 24.22.3 以上（24.x）
- [Supabase](https://supabase.com/) アカウント
- [Docker Desktop](https://docs.docker.com/desktop)（Supabase CLI でDB初期化に必要）

### 手順

1. リポジトリのクローン
   ```bash
   git clone https://github.com/NECOTAN/milenote.git
   cd milenote
   ```
2. 依存関係のインストール
   ```bash
   npm install
   ```
3. Supabaseプロジェクトの作成
   [Supabase Dashboard](https://supabase.com/dashboard) で新規プロジェクトを作成し、以下を控えておきます。
   - **Project URL**（Settings -> API -> Project URL）
   - **anon public key**（Settings -> API -> Project API keys -> anon）
   - **Project ID**（Settings -> General -> Reference ID）
   - **Database password**（プロジェクト作成時に設定したもの）

4. 環境変数の設定
   プロジェクトのルートに `.env.local` を作成し、3.で控えた値を設定します。
   ```env
   NEXT_PUBLIC_SUPABASE_URL=your_supabase_url
   NEXT_PUBLIC_SUPABASE_ANON_KEY=your_supabase_anon_key
   ```

5. データベーススキーマの初期化
   Supabase CLIでマイグレーションを適用します。
   ```bash
   # Docker Desktop を起動しておく
   npx supabase login
   npx supabase link --project-ref <your_project_id>
   npx supabase db push --remote
   ```
   これで `supabase/migrations/` 以下のSQLが順番に適用され、テーブル・関数・トリガー・RLSポリシー・Storageバケット・ポリシーが全て作成されます。

6. 開発サーバーの起動
   ```bash
   npm run dev
   ```
7. ブラウザで `http://localhost:3000` にアクセスします。

### Gitフック（変更をコミットする場合）
コミットする場合は、クローンごとに一度だけ `.githooks/` のフックを有効にします。
```bash
git config core.hooksPath .githooks
```
`pre-commit` が `npm run lint` と `npm run typecheck` を実行し、`commit-msg` が1行目の書式を検査します。アプリを動かすだけなら不要です。

### データベース構成について
`supabase/migrations/` 配下のSQLファイルでスキーマを管理しています。スキーマを変更したい場合は新しいマイグレーションファイルを追加してください。

migrationの追加・適用・ドリフト対処などの詳しい運用手順は [manuals/supabase_migrations.ja.md](manuals/supabase_migrations.ja.md) を参照してください。

## 技術スタック・クレジット
このプロジェクトは以下の優れた技術およびオープンソースライブラリを使用して構築されています。

- **Framework**: [Next.js](https://nextjs.org/) (App Router) / [React](https://react.dev/) / [TypeScript](https://www.typescriptlang.org/)
- **Styling**: [Tailwind CSS](https://tailwindcss.com/) (v4)
- **Backend**: [Supabase](https://supabase.com/) (Auth, PostgreSQL, Storage)
- **Data Fetching**: [SWR](https://swr.vercel.app/)
- **UI Components**: [shadcn/ui](https://ui.shadcn.com/) / [Radix UI](https://www.radix-ui.com/)
- **Charts**: [Recharts](https://recharts.org/)
- **Icons**: [Lucide React](https://lucide.dev/) (Licensed under ISC)
- **OCR**: [Tesseract.js](https://github.com/naptha/tesseract.js) (Licensed under Apache-2.0)
- **Toasts**: [Sonner](https://sonner.emilkowal.ski/)
- **Theme**: [next-themes](https://github.com/pacocoursey/next-themes)
- **i18n**: 自前実装 (日本語 / 英語)
- **PWA**: Web App Manifest (ホーム画面に追加可能)
- **Hosting**: [Vercel](https://vercel.com/)

## プロジェクト構成

```text
/
├── app/                   # ルーティング(ホーム, records, stats, garage, mypage, maintenance, odo-history, login, login/signup, reset-password, terms, privacy)
│   ├── layout.tsx
│   ├── manifest.ts        # PWAマニフェスト
│   └── globals.css        # カラートークン・全体のスタイル
├── components/            # AppShell, RecurringTab, RecurringCostProcessor, MaintenanceAlertViews, ReceiptScanButton
│   └── ui/                # 共通UI(shadcn/uiのコンポーネント, AppSidebar, BottomNav, DatePicker, ModalCard など)
├── lib/                   # ビジネスロジック(types.ts, subcategories.ts, maintenanceAlerts.ts, yearlyStats.ts, csvExport.ts など)
│   ├── hooks/             # SWRのデータ取得フック(useCars, useRecords, useRecurringCosts, useWishlists など)
│   ├── receipt/           # レシートOCR(画像の縮小, Tesseract.js の呼び出し, 給油行の抽出とテスト)
│   └── i18n/              # 翻訳(index.tsx, locales/ja.json, locales/en.json)
├── utils/                 # 汎用ヘルパー(supabase.ts, carImage.ts, publicRoutes.ts, safeUrl.ts など)
├── supabase/
│   └── migrations/        # スキーマ変更(テーブル, 関数, RLS, Storage)
├── docs/                  # 設計ドキュメント(data-model, delete-design, stored-values, security-design, design, ios-pwa)
├── manuals/               # 運用手順(supabase_migrations.ja.md)
├── scripts/               # backup.cmd / backup.ps1(本番DBと車の写真をリポジトリ外に書き出す), copyTesseractAssets.mjs(dev / build の前に OCR エンジンと言語データを public/tesseract にコピー)
├── public/                # PWAアイコン
├── .githooks/             # pre-commit, commit-msg
├── proxy.ts               # 未ログインのリクエストを /login へリダイレクト
├── next.config.ts
├── components.json        # shadcn/uiの設定
└── package.json
```

## 免責事項

**1. データの取り扱いとプライバシー**
本アプリケーションは、入力された出費データや車両情報をデータベース（Supabase）に保存します。個人利用を想定して開発されているため、第三者へのデータの提供や外部サーバーへの意図しないデータ送信を行うことはありません。データの管理およびデータベースのセキュリティ設定（RLS等）は、ユーザーご自身の責任において適切に行ってください。

**2. データの損失について**
本ソフトウェアは個人開発による成果物です。予期せぬ不具合、データベースの障害、または誤操作等により、保存された出費データや記録が消失する可能性があります。重要なデータについては、ご自身で定期的にバックアップを取得することを強く推奨します。

**3. 動作の保証範囲**
本アプリケーションは、最新のモダンブラウザ（Chrome, Safari, Edge等）での動作を想定していますが、すべてのデバイスやOS環境での完全な動作を保証するものではありません。

**4. 免責と責任の制限**
本ソフトウェアは「現状有姿（As-Is）」で提供されます。本アプリケーションの導入、利用、またはデータの消失等により生じたいかなる損害（金銭的損失、精神的苦痛などを含む）についても、開発者は一切の責任を負いません。ご自身の責任においてご利用ください。

**5. 外部環境の変化**
使用している技術スタック（Next.js, Supabase, Vercel等）のアップデートや仕様変更により、予告なく一部機能が利用できなくなる、あるいは修正が必要になる可能性があります。開発者はこれらに対する恒久的なメンテナンスやアップデートの義務を負いません。

**6. ライセンス**
本プロジェクトのソースコードは [MIT License](LICENSE) の下で公開されています。商用・非商用を問わず、ライセンス条項の範囲内で自由にご利用いただけます。

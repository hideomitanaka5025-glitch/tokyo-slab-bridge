This is a [Next.js](https://nextjs.org) project bootstrapped with [`create-next-app`](https://nextjs.org/docs/app/api-reference/cli/create-next-app).

## Getting Started

First, run the development server:

```bash
npm run dev
# or
yarn dev
# or
pnpm dev
# or
bun dev
```

Open [http://localhost:3000](http://localhost:3000) with your browser to see the result.

You can start editing the page by modifying `app/page.tsx`. The page auto-updates as you edit the file.

This project uses [`next/font`](https://nextjs.org/docs/app/building-your-application/optimizing/fonts) to automatically optimize and load [Geist](https://vercel.com/font), a new font family for Vercel.

## 認証（Track B2）

`/dashboard` `/field-picker` `/approvals` `/shipments` は Supabase Auth のログインが必須（`app/(protected)/layout.tsx`）。未ログインなら `/login` に転送する。

セットアップ:
1. Supabase プロジェクトの Auth でユーザーを2人作成（admin用・buyer用）。
2. `profiles` テーブルに同じ `id` で行を追加し、`role` を `admin` / `buyer`、`is_demo` を `true` にする。
3. `.env.local` に `NEXT_PUBLIC_SUPABASE_URL` / `NEXT_PUBLIC_SUPABASE_ANON_KEY` と、上の2ユーザーのメール・パスワードを `NEXT_PUBLIC_DEMO_ADMIN_*` / `NEXT_PUBLIC_DEMO_BUYER_*` に設定する（`.env.example` 参照）。
4. `/login` の「Admin でデモ体験」「Buyer でデモ体験」ボタンでワンクリックログインできる。

## Supabase の自動停止を防ぐ定期実行

Vercel Cron が1日1回（日本時間の12時台）`/api/cron/keep-alive` を呼び、データベースを数回読む（書き込みはしない）。Vercel の環境変数 `CRON_SECRET`（Production）が必要で、入れたあとのデプロイから効く。未設定か値が違えば 401 を返す。

## Learn More

To learn more about Next.js, take a look at the following resources:

- [Next.js Documentation](https://nextjs.org/docs) - learn about Next.js features and API.
- [Learn Next.js](https://nextjs.org/learn) - an interactive Next.js tutorial.

You can check out [the Next.js GitHub repository](https://github.com/vercel/next.js) - your feedback and contributions are welcome!

## Deploy on Vercel

The easiest way to deploy your Next.js app is to use the [Vercel Platform](https://vercel.com/new?utm_medium=default-template&filter=next.js&utm_source=create-next-app&utm_campaign=create-next-app-readme) from the creators of Next.js.

Check out our [Next.js deployment documentation](https://nextjs.org/docs/app/building-your-application/deploying) for more details.

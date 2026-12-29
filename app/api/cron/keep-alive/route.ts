import type { NextRequest } from "next/server";
import { supabase } from "@/lib/supabase";

// Supabase（無料枠）の自動停止を防ぐため、Vercel Cron が1日1回呼ぶ（vercel.json の crons）。
// anon にはテーブルの権限が無い（0003_grants.sql）ので、読み取りだけの関数 is_admin() を使う。
// get: true だと PostgREST が読み取り専用のトランザクションで実行するので、書き込みは起きない。
const READS = 5;

export async function GET(request: NextRequest) {
  const secret = process.env.CRON_SECRET;
  // CRON_SECRET が未設定なら、誰が呼んでも断る
  if (!secret || request.headers.get("authorization") !== `Bearer ${secret}`) {
    return Response.json({ ok: false }, { status: 401 });
  }

  for (let i = 0; i < READS; i++) {
    const { error } = await supabase.rpc("is_admin", {}, { get: true });
    if (error) {
      console.error("keep-alive: Supabase の読み取りに失敗", error.code, error.message);
      return Response.json({ ok: false, reads: i }, { status: 502 });
    }
  }

  return Response.json({ ok: true, reads: READS });
}

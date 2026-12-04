"use client";

import { useEffect, useState } from "react";
import { supabase } from "@/lib/supabase";
import { getProfile } from "@/lib/auth";

type PendingListing = {
  id: string;
  psa_cert_number: string;
  photo_url: string;
  photo_back_url: string | null;
  price_jpy: number;
  want_list: {
    id: string;
    card_name: string;
    psa_grade: number;
    target_price_jpy: number;
    buyer_id: string;
    profiles: { display_name: string } | null;
  } | null;
};

export default function ApprovalsPage() {
  const [isAdmin, setIsAdmin] = useState(false);
  const [isDemo, setIsDemo] = useState(false);
  const [listings, setListings] = useState<PendingListing[]>([]);
  const [balances, setBalances] = useState<Record<string, number>>({});
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  async function loadPending() {
    const { data, error: loadError } = await supabase
      .from("listings")
      .select(
        "id, psa_cert_number, photo_url, photo_back_url, price_jpy, want_list(id, card_name, psa_grade, target_price_jpy, buyer_id, profiles(display_name))",
      )
      .eq("status", "pending")
      .order("created_at", { ascending: true });
    if (loadError) {
      setError(loadError.message);
      return;
    }
    const rows = (data ?? []) as unknown as PendingListing[];
    setListings(rows);

    const buyerIds = [...new Set(rows.map((r) => r.want_list?.buyer_id).filter((id): id is string => !!id))];
    if (buyerIds.length > 0) {
      const { data: deposits, error: depositsError } = await supabase
        .from("deposits")
        .select("buyer_id, amount_jpy")
        .in("buyer_id", buyerIds);
      if (depositsError) {
        setError(depositsError.message);
      } else {
        const totals: Record<string, number> = {};
        for (const d of deposits ?? []) {
          totals[d.buyer_id] = (totals[d.buyer_id] ?? 0) + d.amount_jpy;
        }
        setBalances(totals);
      }
    }
  }

  useEffect(() => {
    supabase.auth.getSession().then(async ({ data: { session } }) => {
      if (!session) return;
      const profile = await getProfile(session.user.id);
      const admin = profile?.role === "admin";
      setIsAdmin(admin);
      setIsDemo(profile?.is_demo ?? false);
      if (admin) await loadPending();
      setLoading(false);
    });
  }, []);

  async function decide(id: string, action: "approve_listing" | "reject_listing") {
    setBusyId(id);
    setError(null);
    setNotice(null);
    const { error: rpcError } = await supabase.rpc(action, { p_listing_id: id });
    setBusyId(null);
    if (rpcError) {
      setError(rpcError.message);
      return;
    }
    setNotice(action === "approve_listing" ? "承認しました" : "却下しました");
    await loadPending();
  }

  if (loading) {
    return <main className="p-10 text-zinc-500 dark:text-zinc-400">読み込み中…</main>;
  }

  if (!isAdmin) {
    return <main className="p-10 text-zinc-600 dark:text-zinc-400">Approval Feed は Admin 専用です。</main>;
  }

  return (
    <main className="flex flex-col gap-6 p-10">
      <h1 className="text-xl font-semibold">Approval Feed</h1>
      {isDemo && <p className="text-sm text-amber-600">Demo: view only / デモは閲覧のみです</p>}

      {error && <p className="text-sm text-red-600 dark:text-red-400">{error}</p>}
      {notice && <p className="text-sm text-green-700 dark:text-green-400">{notice}</p>}

      <div className="flex flex-col gap-4">
        {listings.map((listing) => {
          const want = listing.want_list;
          const balance = want ? balances[want.buyer_id] ?? 0 : 0;
          const overBalance = listing.price_jpy > balance;
          return (
            <div key={listing.id} className="flex flex-wrap items-start gap-4 rounded border border-zinc-200 p-4 dark:border-zinc-800">
              <div className="flex gap-2">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={listing.photo_url} alt="表" className="h-20 w-20 rounded object-cover" />
                {listing.photo_back_url && (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={listing.photo_back_url} alt="裏" className="h-20 w-20 rounded object-cover" />
                )}
              </div>
              <div className="min-w-[14rem] flex-1 text-sm">
                <p className="font-medium">{want?.card_name ?? "—"}</p>
                <p className="text-zinc-600 dark:text-zinc-400">
                  PSA {want?.psa_grade ?? "—"} · 証明書 {listing.psa_cert_number} · {want?.profiles?.display_name ?? "—"}
                </p>
                <p className="text-zinc-600 dark:text-zinc-400">
                  買付価格 ¥{listing.price_jpy.toLocaleString()} / 上限 ¥
                  {want?.target_price_jpy.toLocaleString() ?? "—"}
                </p>
                <p className={overBalance ? "text-red-600 dark:text-red-400" : "text-zinc-600 dark:text-zinc-400"}>
                  買い手の残高 ¥{balance.toLocaleString()}
                  {overBalance && "（不足）"}
                </p>
              </div>
              <div className="flex gap-2">
                <button
                  onClick={() => decide(listing.id, "approve_listing")}
                  disabled={isDemo || busyId === listing.id}
                  className="rounded bg-blue-600 px-3 py-2 text-white disabled:opacity-50"
                >
                  承認
                </button>
                <button
                  onClick={() => decide(listing.id, "reject_listing")}
                  disabled={isDemo || busyId === listing.id}
                  className="rounded border border-zinc-300 px-3 py-2 dark:border-zinc-700"
                >
                  却下
                </button>
              </div>
            </div>
          );
        })}
        {listings.length === 0 && (
          <p className="py-4 text-center text-zinc-500 dark:text-zinc-400">承認待ちはありません</p>
        )}
      </div>
    </main>
  );
}

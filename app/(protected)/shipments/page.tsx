"use client";

import { useEffect, useState } from "react";
import { supabase } from "@/lib/supabase";
import { getProfile } from "@/lib/auth";

type ShipmentStatus = "packed" | "shipped" | "delivered";

const SHIPMENT_LABEL: Record<ShipmentStatus, string> = {
  packed: "梱包済み",
  shipped: "発送済み",
  delivered: "到着済み",
};

type ApprovedListing = {
  id: string;
  psa_cert_number: string;
  price_jpy: number;
  want_list: { card_name: string; profiles: { display_name: string } | null } | null;
  shipments: { tracking_number: string | null; carrier: string | null; status: ShipmentStatus }[];
};

type Buyer = { id: string; display_name: string };

type Deposit = {
  id: string;
  buyer_id: string;
  amount_jpy: number;
  amount_eur: number | null;
  reason: "deposit" | "consume" | "refund";
  created_at: string;
  profiles: { display_name: string } | null;
};

const REASON_LABEL: Record<Deposit["reason"], string> = {
  deposit: "預り金",
  consume: "消化",
  refund: "返金",
};

export default function ShipmentsPage() {
  const [isAdmin, setIsAdmin] = useState(false);
  const [isDemo, setIsDemo] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  const [listings, setListings] = useState<ApprovedListing[]>([]);
  const [trackingDrafts, setTrackingDrafts] = useState<Record<string, { tracking_number: string; carrier: string; status: ShipmentStatus }>>({});

  const [buyers, setBuyers] = useState<Buyer[]>([]);
  const [deposits, setDeposits] = useState<Deposit[]>([]);
  const [depositBuyerId, setDepositBuyerId] = useState("");
  const [depositAmountJpy, setDepositAmountJpy] = useState("");
  const [depositAmountEur, setDepositAmountEur] = useState("");
  const [depositReason, setDepositReason] = useState<"deposit" | "refund">("deposit");
  const [depositSubmitting, setDepositSubmitting] = useState(false);

  async function loadShipments() {
    const { data, error: loadError } = await supabase
      .from("listings")
      .select(
        "id, psa_cert_number, price_jpy, want_list(card_name, profiles(display_name)), shipments(tracking_number, carrier, status)",
      )
      .eq("status", "approved")
      .order("decided_at", { ascending: false });
    if (loadError) {
      setError(loadError.message);
      return;
    }
    setListings((data ?? []) as unknown as ApprovedListing[]);
  }

  async function loadDeposits() {
    const [buyersResult, depositsResult] = await Promise.all([
      supabase.from("profiles").select("id, display_name").eq("role", "buyer").order("display_name"),
      supabase
        .from("deposits")
        .select("id, buyer_id, amount_jpy, amount_eur, reason, created_at, profiles(display_name)")
        .order("created_at", { ascending: false })
        .limit(50),
    ]);
    if (buyersResult.error) setError(buyersResult.error.message);
    else setBuyers(buyersResult.data ?? []);
    if (depositsResult.error) setError(depositsResult.error.message);
    else setDeposits(depositsResult.data as unknown as Deposit[]);
  }

  useEffect(() => {
    supabase.auth.getSession().then(async ({ data: { session } }) => {
      if (!session) return;
      const profile = await getProfile(session.user.id);
      const admin = profile?.role === "admin";
      setIsAdmin(admin);
      setIsDemo(profile?.is_demo ?? false);
      if (admin) await Promise.all([loadShipments(), loadDeposits()]);
      setLoading(false);
    });
  }, []);

  function draftFor(listing: ApprovedListing) {
    return (
      trackingDrafts[listing.id] ?? {
        tracking_number: listing.shipments[0]?.tracking_number ?? "",
        carrier: listing.shipments[0]?.carrier ?? "",
        status: listing.shipments[0]?.status ?? "packed",
      }
    );
  }

  async function saveShipment(listingId: string) {
    const draft = trackingDrafts[listingId] ?? draftFor(listings.find((l) => l.id === listingId)!);
    setBusyId(listingId);
    setError(null);
    setNotice(null);
    const { error: rpcError } = await supabase.rpc("record_shipment", {
      p_listing_id: listingId,
      p_status: draft.status,
      p_tracking_number: draft.tracking_number.trim() || null,
      p_carrier: draft.carrier.trim() || null,
    });
    setBusyId(null);
    if (rpcError) {
      setError(rpcError.message);
      return;
    }
    setNotice("発送状況を保存しました");
    await loadShipments();
  }

  async function handleDepositSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!depositBuyerId || !depositAmountJpy) return;
    setDepositSubmitting(true);
    setError(null);
    setNotice(null);
    const magnitude = Math.abs(Number(depositAmountJpy));
    const signedJpy = depositReason === "refund" ? -magnitude : magnitude;
    const { error: rpcError } = await supabase.rpc("record_deposit", {
      p_buyer_id: depositBuyerId,
      p_amount_jpy: signedJpy,
      p_amount_eur: depositAmountEur ? Number(depositAmountEur) : null,
      p_reason: depositReason,
    });
    setDepositSubmitting(false);
    if (rpcError) {
      setError(rpcError.message);
      return;
    }
    setNotice("預り金を記録しました");
    setDepositAmountJpy("");
    setDepositAmountEur("");
    await loadDeposits();
  }

  if (loading) {
    return <main className="p-10 text-zinc-500 dark:text-zinc-400">読み込み中…</main>;
  }

  if (!isAdmin) {
    return <main className="p-10 text-zinc-600 dark:text-zinc-400">Shipment & Deposit Log は Admin 専用です。</main>;
  }

  const inputClass = "rounded border border-zinc-300 px-3 py-2 dark:border-zinc-700 dark:bg-zinc-900";

  return (
    <main className="flex flex-col gap-10 p-10">
      <h1 className="text-xl font-semibold">Shipment & Deposit Log</h1>
      {isDemo && <p className="text-sm text-amber-600">Demo: view only / デモは閲覧のみです</p>}
      {error && <p className="text-sm text-red-600 dark:text-red-400">{error}</p>}
      {notice && <p className="text-sm text-green-700 dark:text-green-400">{notice}</p>}

      <section>
        <h2 className="mb-3 text-lg font-medium">Shipments</h2>
        <div className="flex flex-col gap-3">
          {listings.map((listing) => {
            const draft = draftFor(listing);
            return (
              <div key={listing.id} className="flex flex-wrap items-end gap-3 rounded border border-zinc-200 p-3 dark:border-zinc-800">
                <div className="min-w-[12rem] text-sm">
                  <p className="font-medium">{listing.want_list?.card_name ?? "—"}</p>
                  <p className="text-zinc-600 dark:text-zinc-400">
                    証明書 {listing.psa_cert_number} · {listing.want_list?.profiles?.display_name ?? "—"} · ¥
                    {listing.price_jpy.toLocaleString()}
                  </p>
                </div>
                <input
                  placeholder="追跡番号"
                  value={draft.tracking_number}
                  onChange={(e) =>
                    setTrackingDrafts((prev) => ({ ...prev, [listing.id]: { ...draft, tracking_number: e.target.value } }))
                  }
                  className={inputClass}
                />
                <input
                  placeholder="配送業者"
                  value={draft.carrier}
                  onChange={(e) => setTrackingDrafts((prev) => ({ ...prev, [listing.id]: { ...draft, carrier: e.target.value } }))}
                  className={inputClass}
                />
                <select
                  value={draft.status}
                  onChange={(e) =>
                    setTrackingDrafts((prev) => ({ ...prev, [listing.id]: { ...draft, status: e.target.value as ShipmentStatus } }))
                  }
                  className={inputClass}
                >
                  {Object.entries(SHIPMENT_LABEL).map(([value, label]) => (
                    <option key={value} value={value}>
                      {label}
                    </option>
                  ))}
                </select>
                <button
                  onClick={() => saveShipment(listing.id)}
                  disabled={isDemo || busyId === listing.id}
                  className="rounded bg-blue-600 px-3 py-2 text-white disabled:opacity-50"
                >
                  保存
                </button>
              </div>
            );
          })}
          {listings.length === 0 && (
            <p className="py-4 text-center text-zinc-500 dark:text-zinc-400">承認済みの指値はありません</p>
          )}
        </div>
      </section>

      <section>
        <h2 className="mb-3 text-lg font-medium">Deposits</h2>
        <form onSubmit={handleDepositSubmit} className="mb-4 flex flex-wrap items-end gap-3">
          <select value={depositBuyerId} onChange={(e) => setDepositBuyerId(e.target.value)} className={inputClass} required>
            <option value="">Buyer を選ぶ</option>
            {buyers.map((buyer) => (
              <option key={buyer.id} value={buyer.id}>
                {buyer.display_name}
              </option>
            ))}
          </select>
          <select
            value={depositReason}
            onChange={(e) => setDepositReason(e.target.value as "deposit" | "refund")}
            className={inputClass}
          >
            <option value="deposit">預り金</option>
            <option value="refund">返金</option>
          </select>
          <input
            type="number"
            min={1}
            placeholder="金額（円）"
            value={depositAmountJpy}
            onChange={(e) => setDepositAmountJpy(e.target.value)}
            className={`w-36 ${inputClass}`}
            required
          />
          <input
            type="number"
            step="0.01"
            placeholder="金額（€・任意）"
            value={depositAmountEur}
            onChange={(e) => setDepositAmountEur(e.target.value)}
            className={`w-36 ${inputClass}`}
          />
          <button type="submit" disabled={isDemo || depositSubmitting} className="rounded bg-blue-600 px-3 py-2 text-white disabled:opacity-50">
            記録
          </button>
        </form>

        <table className="w-full text-left text-sm">
          <thead>
            <tr className="border-b border-zinc-200 dark:border-zinc-800">
              <th className="py-2">日時</th>
              <th className="py-2">Buyer</th>
              <th className="py-2">種類</th>
              <th className="py-2">円</th>
              <th className="py-2">€</th>
            </tr>
          </thead>
          <tbody>
            {deposits.map((d) => (
              <tr key={d.id} className="border-b border-zinc-100 dark:border-zinc-900">
                <td className="py-2 pr-2">{new Date(d.created_at).toLocaleString("ja-JP")}</td>
                <td className="py-2 pr-2">{d.profiles?.display_name ?? "—"}</td>
                <td className="py-2 pr-2">{REASON_LABEL[d.reason]}</td>
                <td className="py-2 pr-2">¥{d.amount_jpy.toLocaleString()}</td>
                <td className="py-2">{d.amount_eur != null ? `€${d.amount_eur.toLocaleString()}` : "—"}</td>
              </tr>
            ))}
            {deposits.length === 0 && (
              <tr>
                <td colSpan={5} className="py-4 text-center text-zinc-500 dark:text-zinc-400">
                  記録はありません
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </section>
    </main>
  );
}

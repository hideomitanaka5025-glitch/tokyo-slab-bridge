"use client";

import { useEffect, useState } from "react";
import { supabase } from "@/lib/supabase";
import { getProfile } from "@/lib/auth";
import {
  ORDER_STATE_LABEL,
  SHIPMENT_LABEL,
  orderState,
  yen,
  type OrderProgress,
  type OrderState,
  type ShipmentStatus,
} from "@/lib/orders";

type CancelReason = "buyer_request" | "unpaid" | "sold_out" | "damaged" | "wrong_card";

const CANCEL_LABEL: Record<CancelReason, string> = {
  buyer_request: "店の希望",
  unpaid: "期限までに入金なし",
  sold_out: "売り切れなどで買えない",
  damaged: "ケースの破損",
  wrong_card: "型番違い",
};

type OrderListing = {
  id: string;
  psa_cert_number: string;
  want_list: { card_name: string; status: string; profiles: { display_name: string } | null } | null;
  orders: OrderProgress & {
    card_price_jpy: number;
    fee_jpy: number;
    total_jpy: number;
    received_jpy: number | null;
    payment_reference: string | null;
    cancel_reason: CancelReason | null;
    refunded_jpy: number | null;
  };
  shipments: { tracking_number: string | null; carrier: string | null; status: ShipmentStatus } | null;
};

// 手を動かすものを上に出す
const STATE_ORDER: OrderState[] = [
  "awaiting_payment",
  "awaiting_purchase",
  "awaiting_shipment",
  "packed",
  "shipped",
  "delivered",
  "cancelled",
];

const inputClass = "rounded border border-zinc-300 px-3 py-2 dark:border-zinc-700 dark:bg-zinc-900";
const primaryClass = "rounded bg-blue-600 px-3 py-2 text-white disabled:opacity-50";
const mutedClass = "text-zinc-600 dark:text-zinc-400";

type Run = (fn: string, args: Record<string, unknown>, done: string) => Promise<void>;

function PaymentForm({ listing, disabled, run }: { listing: OrderListing; disabled: boolean; run: Run }) {
  const [amount, setAmount] = useState(String(listing.orders.total_jpy));
  const [reference, setReference] = useState("");

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        run(
          "record_payment",
          { p_listing_id: listing.id, p_received_jpy: Number(amount), p_reference: reference.trim() || null },
          "入金を記録しました。買い付けできます",
        );
      }}
      className="flex flex-wrap items-center gap-3"
    >
      <input
        type="number"
        min={listing.orders.total_jpy}
        aria-label="受け取った金額（円）"
        value={amount}
        onChange={(e) => setAmount(e.target.value)}
        className={`w-36 ${inputClass}`}
        required
      />
      <input
        placeholder="PayPal の請求書番号（任意）"
        value={reference}
        onChange={(e) => setReference(e.target.value)}
        className={inputClass}
      />
      <label className="flex items-center gap-2 text-sm">
        <input type="checkbox" disabled={disabled} required />
        PayPal で「保留」になっていない
      </label>
      <button type="submit" disabled={disabled} className={primaryClass}>
        入金を記録
      </button>
    </form>
  );
}

function ShipmentForm({ listing, disabled, run }: { listing: OrderListing; disabled: boolean; run: Run }) {
  const [tracking, setTracking] = useState(listing.shipments?.tracking_number ?? "");
  const [carrier, setCarrier] = useState(listing.shipments?.carrier ?? "");
  const [status, setStatus] = useState<ShipmentStatus>(listing.shipments?.status ?? "packed");

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        run(
          "record_shipment",
          {
            p_listing_id: listing.id,
            p_status: status,
            p_tracking_number: tracking.trim() || null,
            p_carrier: carrier.trim() || null,
          },
          "発送状況を保存しました",
        );
      }}
      className="flex flex-wrap items-center gap-3"
    >
      <input
        placeholder="追跡番号"
        value={tracking}
        onChange={(e) => setTracking(e.target.value)}
        className={inputClass}
      />
      <input
        placeholder="配送業者"
        value={carrier}
        onChange={(e) => setCarrier(e.target.value)}
        className={inputClass}
      />
      <select
        aria-label="発送の状態"
        value={status}
        onChange={(e) => setStatus(e.target.value as ShipmentStatus)}
        className={inputClass}
      >
        {Object.entries(SHIPMENT_LABEL).map(([value, label]) => (
          <option key={value} value={value}>
            {label}
          </option>
        ))}
      </select>
      <button type="submit" disabled={disabled} className={primaryClass}>
        保存
      </button>
    </form>
  );
}

function CancelForm({ listing, disabled, run }: { listing: OrderListing; disabled: boolean; run: Run }) {
  const [reason, setReason] = useState("");
  const { paid_at, purchased_at, received_jpy } = listing.orders;
  const reasons = (Object.keys(CANCEL_LABEL) as CancelReason[]).filter((value) => {
    if (purchased_at) return value === "damaged" || value === "wrong_card";
    return !(paid_at && value === "unpaid");
  });

  return (
    <details className="text-sm">
      <summary className={`cursor-pointer ${mutedClass}`}>取り消す</summary>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          run(
            "cancel_order",
            { p_listing_id: listing.id, p_reason: reason },
            paid_at ? "取り消しと返金を記録しました" : "取り消しました",
          );
        }}
        className="mt-2 flex flex-wrap items-center gap-3"
      >
        <select
          aria-label="取り消しの理由"
          value={reason}
          onChange={(e) => setReason(e.target.value)}
          className={inputClass}
          required
        >
          <option value="">理由を選ぶ</option>
          {reasons.map((value) => (
            <option key={value} value={value}>
              {CANCEL_LABEL[value]}
            </option>
          ))}
        </select>
        <button
          type="submit"
          disabled={disabled}
          className="rounded border border-zinc-300 px-3 py-2 disabled:opacity-50 dark:border-zinc-700"
        >
          {paid_at ? "取り消しと返金を記録" : "取り消す"}
        </button>
        {received_jpy != null && (
          <span className={mutedClass}>先に PayPal で {yen(received_jpy)} を全額返してから押す</span>
        )}
      </form>
    </details>
  );
}

function OrderCard({ listing, disabled, run }: { listing: OrderListing; disabled: boolean; run: Run }) {
  const { orders: order, want_list: want } = listing;
  const state = orderState(listing);
  const withdrawn = want?.status === "cancelled" && !order.purchased_at && state !== "cancelled";

  return (
    <div className="flex flex-col gap-3 rounded border border-zinc-200 p-4 dark:border-zinc-800">
      <div className="flex flex-wrap items-start justify-between gap-3 text-sm">
        <div>
          <p className="font-medium">{want?.card_name ?? "—"}</p>
          <p className={mutedClass}>
            証明書 {listing.psa_cert_number} · {want?.profiles?.display_name ?? "—"}
          </p>
          <p className={mutedClass}>
            総額 {yen(order.total_jpy)}（カード {yen(order.card_price_jpy)} ＋ 手数料 {yen(order.fee_jpy)}）
          </p>
          {order.received_jpy != null && (
            <p className={mutedClass}>
              入金 {yen(order.received_jpy)}
              {order.payment_reference && ` · ${order.payment_reference}`}
            </p>
          )}
          {order.cancel_reason && (
            <p className={mutedClass}>
              理由: {CANCEL_LABEL[order.cancel_reason]}
              {order.refunded_jpy != null && ` · 返金 ${yen(order.refunded_jpy)}`}
            </p>
          )}
        </div>
        <span className="rounded border border-zinc-300 px-2 py-1 dark:border-zinc-700">{ORDER_STATE_LABEL[state]}</span>
      </div>

      {withdrawn && (
        <p className="text-sm text-red-600 dark:text-red-400">店が希望を取り消しています。買わずに取り消してください</p>
      )}

      {state === "awaiting_payment" && <PaymentForm listing={listing} disabled={disabled} run={run} />}
      {state === "awaiting_purchase" && (
        <button
          onClick={() => run("record_purchase", { p_listing_id: listing.id }, "買い付けを記録しました")}
          disabled={disabled || withdrawn}
          className={`self-start ${primaryClass}`}
        >
          買い付けを記録
        </button>
      )}
      {order.purchased_at && state !== "cancelled" && <ShipmentForm listing={listing} disabled={disabled} run={run} />}
      {state !== "cancelled" && <CancelForm listing={listing} disabled={disabled} run={run} />}
    </div>
  );
}

export default function ShipmentsPage() {
  const [isAdmin, setIsAdmin] = useState(false);
  const [isDemo, setIsDemo] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [listings, setListings] = useState<OrderListing[]>([]);

  async function loadOrders() {
    const { data, error: loadError } = await supabase
      .from("listings")
      .select(
        "id, psa_cert_number, want_list(card_name, status, profiles(display_name)), orders!inner(card_price_jpy, fee_jpy, total_jpy, received_jpy, payment_reference, paid_at, purchased_at, cancelled_at, cancel_reason, refunded_jpy), shipments(tracking_number, carrier, status)",
      )
      .order("decided_at", { ascending: false });
    if (loadError) {
      setError(loadError.message);
      return;
    }
    const rows = (data ?? []) as unknown as OrderListing[];
    const rank = (listing: OrderListing) => STATE_ORDER.indexOf(orderState(listing));
    setListings(rows.sort((a, b) => rank(a) - rank(b)));
  }

  useEffect(() => {
    supabase.auth.getSession().then(async ({ data: { session } }) => {
      if (!session) return;
      const profile = await getProfile(session.user.id);
      const admin = profile?.role === "admin";
      setIsAdmin(admin);
      setIsDemo(profile?.is_demo ?? false);
      if (admin) await loadOrders();
      setLoading(false);
    });
  }, []);

  const run: Run = async (fn, args, done) => {
    setBusy(true);
    setError(null);
    setNotice(null);
    const { error: rpcError } = await supabase.rpc(fn, args);
    if (rpcError) {
      setError(rpcError.message);
    } else {
      setNotice(done);
      await loadOrders();
    }
    setBusy(false);
  };

  if (loading) {
    return <main className="p-10 text-zinc-500 dark:text-zinc-400">読み込み中…</main>;
  }

  if (!isAdmin) {
    return <main className="p-10 text-zinc-600 dark:text-zinc-400">Orders & Shipments は Admin 専用です。</main>;
  }

  return (
    <main className="flex flex-col gap-6 p-10">
      <div>
        <h1 className="text-xl font-semibold">Orders & Shipments</h1>
        <p className={`mt-2 text-sm ${mutedClass}`}>承認 → 入金 → 買い付け → 発送。入金を記録するまで買い付けはできません。</p>
      </div>
      {isDemo && <p className="text-sm text-amber-600">Demo: view only / デモは閲覧のみです</p>}
      {error && <p className="text-sm text-red-600 dark:text-red-400">{error}</p>}
      {notice && <p className="text-sm text-green-700 dark:text-green-400">{notice}</p>}

      <div className="flex flex-col gap-3">
        {listings.map((listing) => (
          <OrderCard
            key={`${listing.id}:${orderState(listing)}`}
            listing={listing}
            disabled={isDemo || busy}
            run={run}
          />
        ))}
        {listings.length === 0 && (
          <p className="py-4 text-center text-zinc-500 dark:text-zinc-400">承認済みの注文はありません</p>
        )}
      </div>
    </main>
  );
}

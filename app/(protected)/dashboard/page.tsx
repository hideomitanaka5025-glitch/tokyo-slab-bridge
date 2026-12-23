"use client";

import { useEffect, useState } from "react";
import { supabase } from "@/lib/supabase";
import { getProfile } from "@/lib/auth";
import {
  ORDER_STATE_LABEL,
  orderState,
  yen,
  type OrderProgress,
  type OrderState,
  type ShipmentStatus,
} from "@/lib/orders";

type WantListStatus = "open" | "matched" | "cancelled";

type Match = {
  price_jpy: number;
  fee_jpy: number;
  created_at: string;
  orders: OrderProgress | null;
  shipments: { status: ShipmentStatus } | null;
};

type WantListRow = {
  id: string;
  card_name: string;
  psa_grade: number;
  target_price_jpy: number;
  status: WantListStatus;
  listings: Match[];
};

const STATUS_LABEL: Record<WantListStatus, string> = {
  open: "募集中",
  matched: "成約",
  cancelled: "取消",
};

// 1つの希望に何件か見つかることがある。進んでいる注文、承認待ち、到着済みの順で1件選ぶ
function currentMatch(row: WantListRow) {
  const matches = row.listings
    // 店が取り消した希望は、買い付けたあとのものだけ残す
    .filter((match) => row.status !== "cancelled" || match.orders?.purchased_at)
    .sort((a, b) => b.created_at.localeCompare(a.created_at));
  const find = (test: (state: OrderState) => boolean) => matches.find((match) => test(orderState(match)));
  return (
    find((state) => !["pending", "delivered", "cancelled"].includes(state)) ??
    find((state) => state === "pending") ??
    // 到着したあとに店が募集中へ戻したら、また探している希望として見せる
    (row.status === "open" ? undefined : find((state) => state === "delivered"))
  );
}

export default function DashboardPage() {
  const [userId, setUserId] = useState<string | null>(null);
  const [isDemo, setIsDemo] = useState(false);
  const [rows, setRows] = useState<WantListRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [cardName, setCardName] = useState("");
  const [psaGrade, setPsaGrade] = useState("10");
  const [targetPrice, setTargetPrice] = useState("");
  const [submitting, setSubmitting] = useState(false);

  const [editingId, setEditingId] = useState<string | null>(null);
  const [editCardName, setEditCardName] = useState("");
  const [editPsaGrade, setEditPsaGrade] = useState("10");
  const [editTargetPrice, setEditTargetPrice] = useState("");
  const [editStatus, setEditStatus] = useState<WantListStatus>("open");

  async function loadData(buyerId: string) {
    setError(null);
    const { data, error: loadError } = await supabase
      .from("want_list")
      .select(
        "id, card_name, psa_grade, target_price_jpy, status, listings(price_jpy, fee_jpy, created_at, orders(paid_at, purchased_at, cancelled_at), shipments(status))",
      )
      .eq("buyer_id", buyerId)
      .neq("listings.status", "rejected")
      .order("created_at", { ascending: false });
    if (loadError) setError(loadError.message);
    else setRows((data ?? []) as unknown as WantListRow[]);
  }

  useEffect(() => {
    supabase.auth.getSession().then(async ({ data: { session } }) => {
      if (!session) return;
      setUserId(session.user.id);
      setIsDemo((await getProfile(session.user.id))?.is_demo ?? false);
      await loadData(session.user.id);
      setLoading(false);
    });
  }, []);

  async function handleAdd(e: React.FormEvent) {
    e.preventDefault();
    if (!userId) return;
    setSubmitting(true);
    setError(null);
    const { error: insertError } = await supabase.from("want_list").insert({
      buyer_id: userId,
      card_name: cardName,
      psa_grade: Number(psaGrade),
      target_price_jpy: Number(targetPrice),
    });
    setSubmitting(false);
    if (insertError) {
      setError(insertError.message);
      return;
    }
    setCardName("");
    setPsaGrade("10");
    setTargetPrice("");
    await loadData(userId);
  }

  function startEdit(row: WantListRow) {
    setEditingId(row.id);
    setEditCardName(row.card_name);
    setEditPsaGrade(String(row.psa_grade));
    setEditTargetPrice(String(row.target_price_jpy));
    setEditStatus(row.status);
  }

  function cancelEdit() {
    setEditingId(null);
  }

  async function saveEdit() {
    if (!editingId || !userId) return;
    setError(null);
    const { error: updateError } = await supabase
      .from("want_list")
      .update({
        card_name: editCardName,
        psa_grade: Number(editPsaGrade),
        target_price_jpy: Number(editTargetPrice),
        status: editStatus,
        updated_at: new Date().toISOString(),
      })
      .eq("id", editingId);
    if (updateError) {
      setError(updateError.message);
      return;
    }
    setEditingId(null);
    await loadData(userId);
  }

  if (loading) {
    return <main className="p-10 text-zinc-500 dark:text-zinc-400">読み込み中…</main>;
  }

  return (
    <main className="flex flex-col gap-8 p-10">
      <section>
        <h1 className="text-xl font-semibold">Buyer Dashboard</h1>
        <p className="mt-2 text-sm text-zinc-600 dark:text-zinc-400">
          お支払いは1枚ごとの全額前払いです（承認 → 入金 → 買い付け → 発送）。
        </p>
      </section>

      {error && <p className="text-sm text-red-600 dark:text-red-400">{error}</p>}

      <section>
        <h2 className="mb-3 text-lg font-medium">新規指値登録</h2>
        {isDemo && <p className="mb-3 text-sm text-amber-600">Demo: view only / デモは閲覧のみです</p>}
        <form onSubmit={handleAdd} className="flex flex-wrap items-end gap-3">
          <input
            type="text"
            placeholder="カード名"
            value={cardName}
            onChange={(e) => setCardName(e.target.value)}
            className="rounded border border-zinc-300 px-3 py-2 dark:border-zinc-700 dark:bg-zinc-900"
            required
          />
          <input
            type="number"
            min={1}
            max={10}
            placeholder="PSAグレード"
            value={psaGrade}
            onChange={(e) => setPsaGrade(e.target.value)}
            className="w-28 rounded border border-zinc-300 px-3 py-2 dark:border-zinc-700 dark:bg-zinc-900"
            required
          />
          <input
            type="number"
            min={0}
            placeholder="上限（手数料込み・円）"
            value={targetPrice}
            onChange={(e) => setTargetPrice(e.target.value)}
            className="w-52 rounded border border-zinc-300 px-3 py-2 dark:border-zinc-700 dark:bg-zinc-900"
            required
          />
          <button
            type="submit"
            disabled={submitting || isDemo}
            className="rounded bg-blue-600 px-3 py-2 text-white disabled:opacity-50"
          >
            登録
          </button>
        </form>
      </section>

      <section>
        <h2 className="mb-3 text-lg font-medium">Want List</h2>
        <table className="w-full text-left text-sm">
          <thead>
            <tr className="border-b border-zinc-200 dark:border-zinc-800">
              <th className="py-2">カード名</th>
              <th className="py-2">PSA</th>
              <th className="py-2">上限（手数料込み）</th>
              <th className="py-2">総額（カード＋手数料）</th>
              <th className="py-2">状態</th>
              <th className="py-2"></th>
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => {
              const isEditing = editingId === row.id;
              const match = currentMatch(row);
              return (
                <tr key={row.id} className="border-b border-zinc-100 dark:border-zinc-900">
                  <td className="py-2 pr-2">
                    {isEditing ? (
                      <input
                        value={editCardName}
                        onChange={(e) => setEditCardName(e.target.value)}
                        className="w-full rounded border border-zinc-300 px-2 py-1 dark:border-zinc-700 dark:bg-zinc-900"
                      />
                    ) : (
                      row.card_name
                    )}
                  </td>
                  <td className="py-2 pr-2">
                    {isEditing ? (
                      <input
                        type="number"
                        min={1}
                        max={10}
                        value={editPsaGrade}
                        onChange={(e) => setEditPsaGrade(e.target.value)}
                        className="w-20 rounded border border-zinc-300 px-2 py-1 dark:border-zinc-700 dark:bg-zinc-900"
                      />
                    ) : (
                      row.psa_grade
                    )}
                  </td>
                  <td className="py-2 pr-2">
                    {isEditing ? (
                      <input
                        type="number"
                        min={0}
                        value={editTargetPrice}
                        onChange={(e) => setEditTargetPrice(e.target.value)}
                        className="w-32 rounded border border-zinc-300 px-2 py-1 dark:border-zinc-700 dark:bg-zinc-900"
                      />
                    ) : (
                      yen(row.target_price_jpy)
                    )}
                  </td>
                  <td className="py-2 pr-2">
                    {match ? (
                      <>
                        {yen(match.price_jpy + match.fee_jpy)}
                        <span className="block text-xs text-zinc-500 dark:text-zinc-400">
                          {yen(match.price_jpy)} ＋ {yen(match.fee_jpy)}
                        </span>
                      </>
                    ) : (
                      "—"
                    )}
                  </td>
                  <td className="py-2 pr-2">
                    {isEditing ? (
                      <select
                        value={editStatus}
                        onChange={(e) => setEditStatus(e.target.value as WantListStatus)}
                        className="rounded border border-zinc-300 px-2 py-1 dark:border-zinc-700 dark:bg-zinc-900"
                      >
                        {Object.entries(STATUS_LABEL).map(([value, label]) => (
                          <option key={value} value={value}>
                            {label}
                          </option>
                        ))}
                      </select>
                    ) : (
                      match ? ORDER_STATE_LABEL[orderState(match)] : STATUS_LABEL[row.status]
                    )}
                  </td>
                  <td className="py-2">
                    {isEditing ? (
                      <div className="flex gap-2">
                        <button onClick={saveEdit} className="text-blue-600 dark:text-blue-400">
                          保存
                        </button>
                        <button onClick={cancelEdit} className="text-zinc-500 dark:text-zinc-400">
                          キャンセル
                        </button>
                      </div>
                    ) : isDemo ? null : (
                      <button onClick={() => startEdit(row)} className="text-blue-600 dark:text-blue-400">
                        編集
                      </button>
                    )}
                  </td>
                </tr>
              );
            })}
            {rows.length === 0 && (
              <tr>
                <td colSpan={6} className="py-4 text-center text-zinc-500 dark:text-zinc-400">
                  登録された指値はありません
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </section>
    </main>
  );
}

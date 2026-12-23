"use client";

import { useEffect, useState } from "react";
import { supabase } from "@/lib/supabase";
import { getProfile } from "@/lib/auth";
import { totalWithFee, yen } from "@/lib/orders";

type OpenWant = {
  id: string;
  card_name: string;
  psa_grade: number;
  target_price_jpy: number;
  profiles: { display_name: string } | null;
};

async function uploadPhoto(wantId: string, side: "front" | "back", file: File) {
  const ext = file.name.split(".").pop() || "jpg";
  const path = `${wantId}/${crypto.randomUUID()}-${side}.${ext}`;
  const { error } = await supabase.storage.from("slabs").upload(path, file, { contentType: file.type });
  if (error) throw error;
  return supabase.storage.from("slabs").getPublicUrl(path).data.publicUrl;
}

export default function FieldPickerPage() {
  const [userId, setUserId] = useState<string | null>(null);
  const [isAdmin, setIsAdmin] = useState(false);
  const [isDemo, setIsDemo] = useState(false);
  const [wants, setWants] = useState<OpenWant[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const [selected, setSelected] = useState<OpenWant | null>(null);
  const [front, setFront] = useState<File | null>(null);
  const [back, setBack] = useState<File | null>(null);
  const [certNumber, setCertNumber] = useState("");
  const [price, setPrice] = useState("");
  const [submitting, setSubmitting] = useState(false);

  async function loadWants() {
    const { data, error: loadError } = await supabase
      .from("want_list")
      .select("id, card_name, psa_grade, target_price_jpy, profiles(display_name)")
      .eq("status", "open")
      .order("created_at", { ascending: true });
    if (loadError) setError(loadError.message);
    else setWants((data ?? []) as unknown as OpenWant[]);
  }

  useEffect(() => {
    supabase.auth.getSession().then(async ({ data: { session } }) => {
      if (!session) return;
      setUserId(session.user.id);
      const profile = await getProfile(session.user.id);
      const admin = profile?.role === "admin";
      setIsAdmin(admin);
      setIsDemo(profile?.is_demo ?? false);
      if (admin) await loadWants();
      setLoading(false);
    });
  }, []);

  function pick(want: OpenWant) {
    setSelected(want);
    setFront(null);
    setBack(null);
    setCertNumber("");
    setPrice("");
    setNotice(null);
    setError(null);
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!selected || !userId || !front) return;
    setSubmitting(true);
    setError(null);
    try {
      const [frontUrl, backUrl] = await Promise.all([
        uploadPhoto(selected.id, "front", front),
        back ? uploadPhoto(selected.id, "back", back) : Promise.resolve(null),
      ]);
      const { error: insertError } = await supabase.from("listings").insert({
        want_list_id: selected.id,
        submitted_by: userId,
        psa_cert_number: certNumber.trim(),
        photo_url: frontUrl,
        photo_back_url: backUrl,
        price_jpy: Number(price),
      });
      if (insertError) throw insertError;
      setNotice(`${selected.card_name} を送信しました（承認待ち）`);
      setSelected(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setSubmitting(false);
    }
  }

  if (loading) {
    return <main className="p-10 text-zinc-500 dark:text-zinc-400">読み込み中…</main>;
  }

  if (!isAdmin) {
    return <main className="p-10 text-zinc-600 dark:text-zinc-400">Field Picker は Admin 専用です。</main>;
  }

  const inputClass =
    "w-full rounded border border-zinc-300 px-3 py-3 text-base dark:border-zinc-700 dark:bg-zinc-900";
  const total = price === "" ? null : totalWithFee(Number(price));
  const overTarget = selected && total !== null && total > selected.target_price_jpy;

  return (
    <main className="mx-auto flex w-full max-w-lg flex-col gap-6 px-4 py-6">
      <h1 className="text-xl font-semibold">Field Picker</h1>
      {isDemo && <p className="text-sm text-amber-600">Demo: view only / デモは閲覧のみです</p>}

      {error && <p className="text-sm text-red-600 dark:text-red-400">{error}</p>}
      {notice && <p className="text-sm text-green-700 dark:text-green-400">{notice}</p>}

      {selected ? (
        <form onSubmit={handleSubmit} className="flex flex-col gap-4">
          <div className="rounded border border-zinc-200 p-3 dark:border-zinc-800">
            <p className="font-medium">{selected.card_name}</p>
            <p className="text-sm text-zinc-600 dark:text-zinc-400">
              PSA {selected.psa_grade} · 上限（手数料込み）{yen(selected.target_price_jpy)} ·{" "}
              {selected.profiles?.display_name ?? "—"}
            </p>
          </div>

          <label className="flex flex-col gap-1 text-sm">
            表の写真（必須）
            <input
              type="file"
              accept="image/*"
              capture="environment"
              onChange={(e) => setFront(e.target.files?.[0] ?? null)}
              required
            />
          </label>
          <label className="flex flex-col gap-1 text-sm">
            裏の写真
            <input
              type="file"
              accept="image/*"
              capture="environment"
              onChange={(e) => setBack(e.target.files?.[0] ?? null)}
            />
          </label>
          <label className="flex flex-col gap-1 text-sm">
            PSA 番号
            <input
              inputMode="numeric"
              value={certNumber}
              onChange={(e) => setCertNumber(e.target.value)}
              className={inputClass}
              required
            />
          </label>
          <label className="flex flex-col gap-1 text-sm">
            カード代（円）
            <input
              type="number"
              inputMode="numeric"
              min={0}
              value={price}
              onChange={(e) => setPrice(e.target.value)}
              className={inputClass}
              required
            />
          </label>
          {total !== null && (
            <p className={`text-sm ${overTarget ? "text-amber-600 dark:text-amber-400" : "text-zinc-600 dark:text-zinc-400"}`}>
              総額（手数料込み）{yen(total)}
              {overTarget && "。上限を超えています"}
            </p>
          )}

          <div className="flex gap-3">
            <button
              type="submit"
              disabled={submitting || isDemo}
              className="flex-1 rounded bg-blue-600 px-4 py-3 text-base text-white disabled:opacity-50"
            >
              {submitting ? "送信中…" : "送信"}
            </button>
            <button
              type="button"
              onClick={() => setSelected(null)}
              className="rounded border border-zinc-300 px-4 py-3 text-base dark:border-zinc-700"
            >
              戻る
            </button>
          </div>
        </form>
      ) : (
        <ul className="flex flex-col gap-2">
          {wants.map((want) => (
            <li key={want.id}>
              <button
                onClick={() => pick(want)}
                className="w-full rounded border border-zinc-200 p-3 text-left dark:border-zinc-800"
              >
                <span className="block font-medium">{want.card_name}</span>
                <span className="block text-sm text-zinc-600 dark:text-zinc-400">
                  PSA {want.psa_grade} · 上限（手数料込み）{yen(want.target_price_jpy)} ·{" "}
                  {want.profiles?.display_name ?? "—"}
                </span>
              </button>
            </li>
          ))}
          {wants.length === 0 && (
            <li className="py-4 text-center text-zinc-500 dark:text-zinc-400">未確保の Want List はありません</li>
          )}
        </ul>
      )}
    </main>
  );
}

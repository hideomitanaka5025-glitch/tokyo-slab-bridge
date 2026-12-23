"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { supabase } from "@/lib/supabase";
import { getProfile, type Profile } from "@/lib/auth";

const navItems = [
  { href: "/dashboard", label: "Dashboard" },
  { href: "/field-picker", label: "Field Picker" },
  { href: "/approvals", label: "Approvals" },
  { href: "/shipments", label: "Orders & Shipments" },
];

export default function ProtectedLayout({ children }: { children: React.ReactNode }) {
  const router = useRouter();
  const [profile, setProfile] = useState<Profile | null>(null);
  const [checking, setChecking] = useState(true);

  useEffect(() => {
    let active = true;

    supabase.auth.getSession().then(async ({ data: { session } }) => {
      if (!session) {
        router.replace("/login");
        return;
      }
      const loadedProfile = await getProfile(session.user.id);
      if (active) {
        setProfile(loadedProfile);
        setChecking(false);
      }
    });

    const { data: listener } = supabase.auth.onAuthStateChange((_event, session) => {
      if (!session) router.replace("/login");
    });

    return () => {
      active = false;
      listener.subscription.unsubscribe();
    };
  }, [router]);

  async function handleLogout() {
    await supabase.auth.signOut();
    router.replace("/login");
  }

  if (checking) {
    return <main className="p-10 text-zinc-500 dark:text-zinc-400">読み込み中…</main>;
  }

  return (
    <div className="min-h-screen flex flex-col">
      <header className="flex flex-wrap items-center justify-between gap-4 border-b border-zinc-200 px-6 py-4 dark:border-zinc-800">
        <nav className="flex gap-4 text-sm">
          {navItems.map((item) => (
            <a key={item.href} href={item.href} className="text-blue-600 underline dark:text-blue-400">
              {item.label}
            </a>
          ))}
        </nav>
        <div className="flex items-center gap-3 text-sm text-zinc-600 dark:text-zinc-400">
          <span>
            {profile?.display_name ?? "ゲスト"}（{profile?.role === "admin" ? "Admin" : "Buyer"}）
            {profile?.is_demo ? " · デモ" : ""}
          </span>
          <button
            onClick={handleLogout}
            className="rounded border border-zinc-300 px-3 py-1 dark:border-zinc-700"
          >
            ログアウト
          </button>
        </div>
      </header>
      {children}
    </div>
  );
}

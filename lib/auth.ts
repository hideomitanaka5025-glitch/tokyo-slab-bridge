import { supabase } from "./supabase";

export type Profile = {
  id: string;
  role: "admin" | "buyer";
  display_name: string;
  is_demo: boolean;
};

export async function getProfile(userId: string): Promise<Profile | null> {
  const { data, error } = await supabase
    .from("profiles")
    .select("id, role, display_name, is_demo")
    .eq("id", userId)
    .single();

  if (error || !data) return null;
  return data;
}

export const DEMO_ACCOUNTS = {
  admin: {
    email: process.env.NEXT_PUBLIC_DEMO_ADMIN_EMAIL,
    password: process.env.NEXT_PUBLIC_DEMO_ADMIN_PASSWORD,
  },
  buyer: {
    email: process.env.NEXT_PUBLIC_DEMO_BUYER_EMAIL,
    password: process.env.NEXT_PUBLIC_DEMO_BUYER_PASSWORD,
  },
} as const;

import { createClient } from "@supabase/supabase-js";

export const SB_URL = process.env.NEXT_PUBLIC_SUPABASE_URL!;
export const SB_KEY = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!;

// A Supabase client that acts as the signed-in user, so row level security applies
export async function userClient(req: Request) {
  const token = req.headers.get("authorization")?.replace(/^Bearer /, "");
  if (!token) return null;
  const sb = createClient(SB_URL, SB_KEY, { global: { headers: { Authorization: `Bearer ${token}` } }, auth: { persistSession: false } });
  const { data, error } = await sb.auth.getUser(token);
  if (error || !data.user) return null;
  return sb;
}


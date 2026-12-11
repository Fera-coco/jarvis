// Reads Fera's public Duolingo profile (no password) and turns French XP gained today
// into a JARVIS study session. Uses Duolingo's unofficial public profile endpoint.
import { createClient } from "npm:@supabase/supabase-js@2";

const sb = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, { auth: { persistSession: false } });
const TZ = "Africa/Porto-Novo";
const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const json = (b: unknown, status = 200) => new Response(JSON.stringify(b), { status, headers: { ...cors, "Content-Type": "application/json" } });
const day = (d: Date) => new Intl.DateTimeFormat("en-CA", { timeZone: TZ }).format(d);

async function secret(key: string) {
  const { data } = await sb.from("app_secrets").select("value").eq("key", key).maybeSingle();
  return data?.value as string | undefined;
}
function same(a: string, b: string) {
  if (a.length !== b.length) return false;
  let d = 0;
  for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return d === 0;
}

interface Course { learningLanguage?: string; title?: string; xp?: number }

async function sync(uid: string) {
  const username = await secret("duolingo_username");
  if (!username) return { ok: false, reason: "no username" };
  const r = await fetch(`https://www.duolingo.com/2017-06-30/users?username=${encodeURIComponent(username)}&fields=users%7Bstreak,totalXp,courses%7D`, {
    headers: { "User-Agent": "Mozilla/5.0 (JARVIS personal dashboard)", Accept: "application/json" },
  });
  if (!r.ok) return { ok: false, reason: `duolingo ${r.status}` };
  const body = await r.json();
  const u = body?.users?.[0];
  if (!u) return { ok: false, reason: "profile not found or private" };
  const courses = ((u.courses ?? []) as Course[]).map((c) => ({ lang: c.learningLanguage, title: c.title, xp: c.xp ?? 0 }));
  const fr = courses.find((c) => c.lang === "fr")?.xp ?? null;
  const t = day(new Date());

  // Baseline for today: yesterday's last reading, or today's first reading if there's no history yet
  const { data: todayRow } = await sb.from("duolingo_daily").select("start_french_xp").eq("user_id", uid).eq("day", t).maybeSingle();
  const { data: prev } = await sb.from("duolingo_daily").select("french_xp,day").eq("user_id", uid).lt("day", t).order("day", { ascending: false }).limit(1).maybeSingle();
  const start = todayRow?.start_french_xp ?? prev?.french_xp ?? fr;
  await sb.from("duolingo_daily").upsert(
    { user_id: uid, day: t, streak: u.streak ?? null, total_xp: u.totalXp ?? null, french_xp: fr, start_french_xp: start, courses, synced_at: new Date().toISOString() },
    { onConflict: "user_id,day" }
  );

  const gained = start != null && fr != null ? Math.max(0, fr - start) : 0;
  if (gained > 0) {
    // Rough estimate: about 3 Duolingo XP per minute of practice
    const minutes = Math.max(5, Math.min(120, Math.round(gained / 3)));
    const topic = `Duolingo · +${gained} XP`;
    const { data: existing } = await sb.from("study_sessions").select("id").eq("user_id", uid).eq("day", t).like("topic", "Duolingo%").maybeSingle();
    if (existing) await sb.from("study_sessions").update({ minutes, topic }).eq("id", existing.id);
    else await sb.from("study_sessions").insert({ user_id: uid, subject: "French", topic, minutes, day: t });
  }
  return { ok: true, streak: u.streak, french_xp: fr, gained_today: gained, start_xp: start };
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return json({ error: "method" }, 405);

  const cron = req.headers.get("x-cron-secret");
  if (cron) {
    const want = await secret("cron_secret");
    if (!want || !same(cron, want)) return json({ error: "forbidden" }, 403);
    const { data } = await sb.auth.admin.listUsers({ page: 1, perPage: 1 });
    const uid = data?.users?.[0]?.id;
    if (!uid) return json({ error: "no owner" }, 404);
    return json(await sync(uid));
  }

  const token = req.headers.get("authorization")?.replace(/^Bearer /, "") ?? "";
  const { data: u } = await sb.auth.getUser(token);
  if (!u?.user) return json({ error: "Please sign in again." }, 401);
  return json(await sync(u.user.id));
});

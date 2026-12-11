// JARVIS reminders. Keys and the cron secret are generated and stored inside Supabase,
// so no secret ever lives in the app code or in Vercel.
import { createClient } from "npm:@supabase/supabase-js@2";
import webpush from "npm:web-push@3.6.7";

const sb = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, { auth: { persistSession: false } });
const TZ = "Africa/Porto-Novo";
const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const json = (b: unknown, status = 200) => new Response(JSON.stringify(b), { status, headers: { ...cors, "Content-Type": "application/json" } });

async function getSecret(key: string) {
  const { data } = await sb.from("app_secrets").select("value").eq("key", key).maybeSingle();
  return data?.value as string | undefined;
}

async function vapid() {
  let pub = await getSecret("vapid_public"), priv = await getSecret("vapid_private");
  if (!pub || !priv) {
    const k = webpush.generateVAPIDKeys();
    await sb.from("app_secrets").upsert([{ key: "vapid_public", value: k.publicKey }, { key: "vapid_private", value: k.privateKey }], { onConflict: "key", ignoreDuplicates: true });
    pub = await getSecret("vapid_public");
    priv = await getSecret("vapid_private");
  }
  webpush.setVapidDetails("mailto:helloferasstudio@gmail.com", pub!, priv!);
  return pub!;
}

function same(a: string, b: string) {
  if (a.length !== b.length) return false;
  let d = 0;
  for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return d === 0;
}

const day = (d: Date) => new Intl.DateTimeFormat("en-CA", { timeZone: TZ }).format(d);

async function send(userId: string, payload: { title: string; body: string; tag: string; url?: string }) {
  const { data: subs } = await sb.from("push_subscriptions").select("endpoint,p256dh,auth").eq("user_id", userId);
  let sent = 0;
  for (const s of subs ?? []) {
    try {
      await webpush.sendNotification({ endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } }, JSON.stringify({ url: "/", ...payload }), { TTL: 3600 });
      sent++;
    } catch (e) {
      const code = (e as { statusCode?: number }).statusCode;
      if (code === 404 || code === 410) await sb.from("push_subscriptions").delete().eq("endpoint", s.endpoint);
    }
  }
  return sent;
}

const RANK: Record<string, number> = { high: 0, med: 1, low: 2 };

async function digest(slot: string) {
  const { data: owner } = await sb.from("push_subscriptions").select("user_id").limit(1).maybeSingle();
  if (!owner) return { skipped: "no devices" };
  const uid = owner.user_id as string;
  const t = day(new Date());
  const yest = day(new Date(Date.now() - 864e5));
  const { data: open } = await sb.from("tasks").select("title,priority,due").eq("user_id", uid).eq("done", false).not("due", "is", null).lte("due", t);
  const { data: doneRows } = await sb.from("tasks").select("done_at").eq("user_id", uid).eq("done", true).gte("done_at", new Date(Date.now() - 2 * 864e5).toISOString());
  const doneToday = (doneRows ?? []).filter((r) => r.done_at && day(new Date(r.done_at)) === t).length;
  const list = (open ?? []).sort((a, b) => RANK[a.priority] - RANK[b.priority]);

  if (slot === "morning") {
    if (!list.length) return { sent: await send(uid, { title: "Good morning, Fera", body: "Nothing due today. Pick one quest that moves you forward.", tag: "morning" }) };
    const top = list.slice(0, 3).map((x) => x.title).join(", ");
    return { sent: await send(uid, { title: `${list.length} due today`, body: top + (list.length > 3 ? ` and ${list.length - 3} more` : ""), tag: "morning" }) };
  }
  if (slot === "evening") {
    if (!list.length) return { skipped: "all clear" };
    return { sent: await send(uid, { title: doneToday ? `${doneToday} done today. Nice.` : "Evening check-in", body: `${list.length} still open. Finish one, or move them to tomorrow from your recap.`, tag: "evening" }) };
  }
  if (slot === "streak") {
    const [h, s, j] = await Promise.all([
      sb.from("habit_logs").select("day").eq("user_id", uid).in("day", [t, yest]),
      sb.from("study_sessions").select("day").eq("user_id", uid).in("day", [t, yest]),
      sb.from("journal_entries").select("day").eq("user_id", uid).in("day", [t, yest]),
    ]);
    const days = new Set([...(h.data ?? []), ...(s.data ?? []), ...(j.data ?? [])].map((r) => r.day as string));
    const activeYesterday = days.has(yest) || (doneRows ?? []).some((r) => r.done_at && day(new Date(r.done_at)) === yest);
    if (doneToday || days.has(t) || !activeYesterday) return { skipped: "streak safe" };
    return { sent: await send(uid, { title: "Your streak is at risk", body: "One small win before midnight keeps it alive. Even a habit tick counts.", tag: "streak" }) };
  }
  return { skipped: "unknown slot" };
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return json({ error: "method" }, 405);
  const body = await req.json().catch(() => ({}));

  if (body.action === "digest") {
    const want = await getSecret("cron_secret");
    const got = req.headers.get("x-cron-secret") ?? "";
    if (!want || !same(got, want)) return json({ error: "forbidden" }, 403);
    await vapid();
    return json(await digest(String(body.slot)));
  }

  const token = req.headers.get("authorization")?.replace(/^Bearer /, "") ?? "";
  const { data: u } = await sb.auth.getUser(token);
  if (!u?.user) return json({ error: "Please sign in again." }, 401);

  if (body.action === "key") return json({ publicKey: await vapid() });
  if (body.action === "test") {
    await vapid();
    const sent = await send(u.user.id, { title: "JARVIS", body: "Reminders are working. I'll nudge you at 8am, 6pm and 8pm.", tag: "test" });
    return sent ? json({ ok: true }) : json({ error: "No devices yet." }, 404);
  }
  return json({ error: "unknown action" }, 400);
});

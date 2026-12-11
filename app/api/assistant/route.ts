import { createClient } from "@supabase/supabase-js";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const URL_ = process.env.NEXT_PUBLIC_SUPABASE_URL!;
const KEY = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!;
const AI_KEY = process.env.ANTHROPIC_API_KEY;
const MODEL = process.env.ANTHROPIC_MODEL || "claude-sonnet-5-5";

export async function GET() {
  return Response.json({ enabled: Boolean(AI_KEY) });
}

type Msg = { role: "user" | "assistant"; content: unknown };

export async function POST(req: Request) {
  if (!AI_KEY) return Response.json({ error: "The assistant isn't switched on yet." }, { status: 503 });
  const token = req.headers.get("authorization")?.replace(/^Bearer /, "");
  if (!token) return Response.json({ error: "Please sign in again." }, { status: 401 });

  // A client that acts as Fera, so row level security still applies to everything below
  const sb = createClient(URL_, KEY, { global: { headers: { Authorization: `Bearer ${token}` } }, auth: { persistSession: false } });
  const { data: u, error: ue } = await sb.auth.getUser(token);
  if (ue || !u.user) return Response.json({ error: "Please sign in again." }, { status: 401 });

  let body: { messages?: { role: string; content: string }[]; localDate?: string };
  try { body = await req.json(); } catch { return Response.json({ error: "Bad request" }, { status: 400 }); }
  const history = (body.messages ?? [])
    .filter((m) => (m.role === "user" || m.role === "assistant") && typeof m.content === "string")
    .slice(-20)
    .map((m) => ({ role: m.role as "user" | "assistant", content: m.content.slice(0, 4000) }));
  if (!history.length || history[history.length - 1].role !== "user") return Response.json({ error: "Bad request" }, { status: 400 });
  const day = /^\d{4}-\d{2}-\d{2}$/.test(body.localDate ?? "") ? body.localDate! : new Date().toISOString().slice(0, 10);

  const [{ data: projects }, { data: open }, { data: recent }] = await Promise.all([
    sb.from("projects").select("id,name,status").order("sort"),
    sb.from("tasks").select("id,title,project_id,priority,due").eq("done", false).order("due", { nullsFirst: false }).limit(80),
    sb.from("tasks").select("title,done_by").eq("done", true).order("done_at", { ascending: false }).limit(10),
  ]);
  const pids = (projects ?? []).map((p) => p.id);

  const system = `You are JARVIS, Fera's personal assistant inside her command centre app. Today is ${day}.
Fera is a product designer and frontend developer in Cotonou. She runs Fera's Studio and is learning French (A1 done, working on A2).
Style: warm, brief, plain words. No em dashes. No emojis. Short lists only when they help.
Projects (id = name, status): ${(projects ?? []).map((p) => `${p.id} = ${p.name} (${p.status ?? ""})`).join("; ")}
Open tasks (id | title | project | priority | due):
${(open ?? []).map((t) => [t.id, t.title, t.project_id, t.priority, t.due ?? "none"].join(" | ")).join("\n")}
Recently done: ${(recent ?? []).map((t) => t.title).join("; ") || "none"}
When she asks you to add, finish or save something, use the tools, then confirm what changed in one line.`;

  const tools = [
    { name: "add_task", description: "Add a task to JARVIS", input_schema: { type: "object", properties: { title: { type: "string" }, project_id: { type: "string", enum: pids }, priority: { type: "string", enum: ["low", "med", "high"] }, due: { type: "string", description: "YYYY-MM-DD, optional" } }, required: ["title"] } },
    { name: "complete_task", description: "Mark an open task done by its id", input_schema: { type: "object", properties: { id: { type: "string" } }, required: ["id"] } },
    { name: "add_note", description: "Save a note or idea to Brain dump", input_schema: { type: "object", properties: { body: { type: "string" }, tag: { type: "string", enum: ["idea", "thought", "note", "french"] } }, required: ["body"] } },
  ];

  async function run(name: string, input: Record<string, string>) {
    if (name === "add_task") {
      const due = /^\d{4}-\d{2}-\d{2}$/.test(input.due ?? "") ? input.due : null;
      const { error } = await sb.from("tasks").insert({ title: String(input.title).slice(0, 200), project_id: pids.includes(input.project_id) ? input.project_id : null, priority: ["low", "med", "high"].includes(input.priority) ? input.priority : "med", due, created_by: "claude" });
      return error ? { ok: false, error: error.message } : { ok: true };
    }
    if (name === "complete_task") {
      const { data, error } = await sb.from("tasks").update({ done: true, done_by: "claude", done_at: new Date().toISOString() }).eq("id", input.id).eq("done", false).select("id");
      return error ? { ok: false, error: error.message } : { ok: (data ?? []).length > 0 };
    }
    if (name === "add_note") {
      const { error } = await sb.from("notes").insert({ body: String(input.body).slice(0, 4000), tag: ["idea", "thought", "note", "french"].includes(input.tag) ? input.tag : "note" });
      return error ? { ok: false, error: error.message } : { ok: true };
    }
    return { ok: false, error: "unknown tool" };
  }

  const messages: Msg[] = [...history];
  for (let step = 0; step < 6; step++) {
    const r = await fetch("https://api.anthropic.com/v1/messages", {
      method: "POST",
      headers: { "content-type": "application/json", "x-api-key": AI_KEY, "anthropic-version": "2023-06-01" },
      body: JSON.stringify({ model: MODEL, max_tokens: 1200, system, tools, messages }),
    });
    if (!r.ok) {
      const status = r.status === 429 ? 429 : 502;
      return Response.json({ error: r.status === 429 ? "Too many questions at once. Give it a minute." : "Claude couldn't answer right now." }, { status });
    }
    const out = await r.json();
    const blocks = out.content as { type: string; text?: string; id?: string; name?: string; input?: Record<string, string> }[];
    if (out.stop_reason !== "tool_use") {
      return Response.json({ text: blocks.filter((b) => b.type === "text").map((b) => b.text).join("\n").trim() });
    }
    messages.push({ role: "assistant", content: blocks });
    const results = [];
    for (const b of blocks.filter((x) => x.type === "tool_use")) {
      results.push({ type: "tool_result", tool_use_id: b.id, content: JSON.stringify(await run(b.name!, b.input ?? {})) });
    }
    messages.push({ role: "user", content: results });
  }
  return Response.json({ text: "Done. I made the changes you asked for." });
}

import { userClient } from "@/lib/server";

export const runtime = "nodejs";

const AI_KEY = process.env.ANTHROPIC_API_KEY;
const MODEL = process.env.ANTHROPIC_MODEL || "claude-sonnet-5-5";

export async function POST(req: Request) {
  if (!AI_KEY) return Response.json({ error: "off" }, { status: 503 });
  const sb = await userClient(req);
  if (!sb) return Response.json({ error: "Please sign in again." }, { status: 401 });
  let body: { text?: string; localDate?: string };
  try { body = await req.json(); } catch { return Response.json({ error: "bad request" }, { status: 400 }); }
  const text = String(body.text ?? "").slice(0, 6000);
  if (!text.trim()) return Response.json({ error: "empty" }, { status: 400 });
  const day = /^\d{4}-\d{2}-\d{2}$/.test(body.localDate ?? "") ? body.localDate : new Date().toISOString().slice(0, 10);

  const r = await fetch("https://api.anthropic.com/v1/messages", {
    method: "POST",
    headers: { "content-type": "application/json", "x-api-key": AI_KEY, "anthropic-version": "2023-06-01" },
    body: JSON.stringify({
      model: MODEL,
      max_tokens: 1500,
      system: `You sort a brain dump into separate items. Today is ${day}. Split it into short, clear items in the speaker's own words, written in the first person where natural. Classify each: "todo" (something to do, including hidden tasks inside a worry, e.g. "not sure I'll make class" becomes "Prepare for class tonight"), "idea", or "thought". If a todo mentions a day, set due as YYYY-MM-DD, else null. Use the record_items tool.`,
      tools: [{
        name: "record_items",
        description: "Record the sorted items",
        input_schema: { type: "object", properties: { items: { type: "array", items: { type: "object", properties: { text: { type: "string" }, kind: { type: "string", enum: ["todo", "idea", "thought"] }, due: { type: ["string", "null"] } }, required: ["text", "kind"] } } }, required: ["items"] },
      }],
      tool_choice: { type: "tool", name: "record_items" },
      messages: [{ role: "user", content: text }],
    }),
  });
  if (!r.ok) return Response.json({ error: "Claude couldn't sort that right now." }, { status: 502 });
  const out = await r.json();
  const use = (out.content as { type: string; input?: { items?: unknown[] } }[]).find((b) => b.type === "tool_use");
  const items = ((use?.input?.items ?? []) as { text?: string; kind?: string; due?: string | null }[])
    .filter((i) => i.text && ["todo", "idea", "thought"].includes(i.kind ?? ""))
    .map((i) => ({ text: String(i.text).slice(0, 300), kind: i.kind, due: /^\d{4}-\d{2}-\d{2}$/.test(i.due ?? "") ? i.due : null }))
    .slice(0, 40);
  return Response.json({ items });
}

"use client";
import { useEffect, useRef, useState } from "react";
import { Icon } from "./Icon";
import { supabase } from "@/lib/supabase";

interface Msg { role: "user" | "assistant"; content: string }
const SUGG = ["Plan my day", "What did I forget?", "Break the DB Voyages rebrand into steps", "Add a task: post a sale reel tonight"];
const SAY = 'Mark "Send DB Voyages moodboard" done in JARVIS.';

export function Assistant({ toast }: { toast: (s: string) => void }) {
  const [msgs, setMsgs] = useState<Msg[]>([]);
  const [input, setInput] = useState("");
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState<"unknown" | "on" | "off">("unknown");
  const box = useRef<HTMLDivElement>(null);

  useEffect(() => {
    fetch("/api/assistant").then((r) => r.json()).then((j) => setStatus(j.enabled ? "on" : "off")).catch(() => setStatus("off"));
    supabase().from("messages").select("role,content").order("created_at", { ascending: false }).limit(20)
      .then(({ data }) => data && setMsgs((data as Msg[]).reverse()));
  }, []);
  useEffect(() => { box.current?.scrollTo(0, 1e9); }, [msgs, busy]);

  async function ask(q: string) {
    if (!q.trim() || busy) return;
    if (status !== "on") { toast("The assistant needs an API key first. See the Claude link card."); return; }
    const next = [...msgs, { role: "user" as const, content: q }];
    setMsgs(next);
    setInput("");
    setBusy(true);
    try {
      const { data } = await supabase().auth.getSession();
      const r = await fetch("/api/assistant", {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${data.session?.access_token}` },
        body: JSON.stringify({ messages: next.slice(-20), localDate: new Date().toLocaleDateString("en-CA") }),
      });
      const j = await r.json();
      if (!r.ok) throw new Error(j.error || "failed");
      setMsgs([...next, { role: "assistant", content: j.text }]);
      await supabase().from("messages").insert([{ role: "user", content: q }, { role: "assistant", content: j.text }]);
    } catch (e) {
      setMsgs(next);
      toast(e instanceof Error && e.message !== "failed" ? e.message : "Something went wrong. Try again.");
    }
    setBusy(false);
  }

  return (
    <div className="cl">
      <div className="card chat">
        <div className="msgs" ref={box} aria-live="polite">
          <div className="m a">Hi Fera. I can see your projects and tasks. Ask me to plan your day, break something down, or add and finish tasks for you.</div>
          {status === "off" && <div className="m t">The assistant isn&apos;t switched on yet, so I won&apos;t pretend to answer. It needs an Anthropic API key in Vercel.</div>}
          {msgs.map((m, i) => <div key={i} className={"m " + (m.role === "user" ? "u" : "a")}>{m.content}</div>)}
          {busy && <div className="m a">Thinking...</div>}
        </div>
        <div className="sugg">{SUGG.map((s) => <button key={s} type="button" onClick={() => ask(s)}>{s}</button>)}</div>
        <form className="cf" onSubmit={(e) => { e.preventDefault(); ask(input); }}>
          <input value={input} onChange={(e) => setInput(e.target.value)} placeholder={status === "off" ? "Assistant not switched on yet" : "Ask JARVIS anything"} aria-label="Message" />
          <button className="btn" aria-label="Send" disabled={busy}><Icon name="send" /></button>
        </form>
      </div>
      <div className="card link">
        <h2>Claude link</h2>
        <p style={{ margin: "6px 0 0" }}>JARVIS and your Claude chats share one database. When you finish something while working with Claude, Claude ticks it off here for you, and you still get the XP.</p>
        <ol>
          <li>Finish the work in any Claude chat.</li>
          <li>Say it&apos;s done, or ask Claude to update JARVIS.</li>
          <li>It shows up here marked <b>by Claude</b>, live.</li>
        </ol>
        <div className="say">{SAY}</div>
        <button className="btn" type="button" onClick={async () => { try { await navigator.clipboard.writeText(SAY); toast("Copied. Paste it in any Claude chat."); } catch { toast("Copy blocked. Long-press the phrase to copy it."); } }}>
          <Icon name="copy" />Copy phrase
        </button>
      </div>
    </div>
  );
}

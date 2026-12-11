"use client";
import { useEffect, useRef, useState } from "react";
import { Icon } from "./Icon";
import { supabase } from "@/lib/supabase";
import type { Jarvis } from "@/lib/useJarvis";

type Kind = "todo" | "idea" | "thought";
interface Item { text: string; kind: Kind; due?: string | null }
const NEXT: Record<Kind, Kind> = { todo: "idea", idea: "thought", thought: "todo" };
const LABEL: Record<Kind, string> = { todo: "To-do", idea: "Idea", thought: "Thought" };

// Simple on-device sorting, used when the assistant isn't switched on
export function sortLocally(text: string): Item[] {
  return text
    .split(/(?<=[.!?])\s+|\n+|\s+(?:and then|also|oh and)\s+/i)
    .map((s) => s.trim().replace(/^[-*•]\s*/, ""))
    .filter((s) => s.length > 2)
    .map((s) => {
      const l = s.toLowerCase();
      const todo = /^(i )?(need to|have to|must|should|gotta|remember to|don't forget|call|send|email|text|buy|pay|book|finish|post|reply|follow up|check|fix|make|write|submit|apply)/.test(l) || /\b(tomorrow|today|tonight|by (monday|tuesday|wednesday|thursday|friday|saturday|sunday))\b/.test(l);
      const idea = /^(what if|idea|maybe (i|we) could|it would be (cool|nice)|imagine)/.test(l) || /\bidea\b/.test(l);
      return { text: s.charAt(0).toUpperCase() + s.slice(1), kind: (todo ? "todo" : idea ? "idea" : "thought") as Kind };
    });
}

export function Voice({ j, toast }: { j: Jarvis; toast: (s: string) => void }) {
  const [supported, setSupported] = useState(false);
  const [rec, setRec] = useState(false);
  const [text, setText] = useState("");
  const [items, setItems] = useState<Item[] | null>(null);
  const [how, setHow] = useState("");
  const [busy, setBusy] = useState(false);
  const r = useRef<{ stop: () => void } | null>(null);
  const base = useRef("");

  useEffect(() => {
    const w = window as unknown as { SpeechRecognition?: unknown; webkitSpeechRecognition?: unknown };
    setSupported(Boolean(w.SpeechRecognition || w.webkitSpeechRecognition));
  }, []);

  function start() {
    const w = window as unknown as { SpeechRecognition?: new () => SR; webkitSpeechRecognition?: new () => SR };
    const C = w.SpeechRecognition || w.webkitSpeechRecognition;
    if (!C) return;
    const s = new C();
    s.lang = "en-GB";
    s.continuous = true;
    s.interimResults = true;
    base.current = text ? text.trim() + " " : "";
    s.onresult = (e: SREvent) => {
      let out = "";
      for (let i = 0; i < e.results.length; i++) out += e.results[i][0].transcript;
      setText(base.current + out);
    };
    s.onerror = () => { setRec(false); toast("The mic stopped. You can type instead."); };
    s.onend = () => setRec(false);
    s.start();
    r.current = s;
    setRec(true);
  }
  const stop = () => { r.current?.stop(); setRec(false); };

  async function sort() {
    if (!text.trim()) return;
    setBusy(true);
    try {
      const { data } = await supabase().auth.getSession();
      const res = await fetch("/api/sort", { method: "POST", headers: { "Content-Type": "application/json", Authorization: `Bearer ${data.session?.access_token}` }, body: JSON.stringify({ text, localDate: new Date().toLocaleDateString("en-CA") }) });
      if (!res.ok) throw new Error();
      const j2 = await res.json();
      setItems(j2.items);
      setHow("Sorted by Claude");
    } catch {
      setItems(sortLocally(text));
      setHow("Sorted on your device. Switch the assistant on for smarter sorting.");
    }
    setBusy(false);
  }

  async function save() {
    if (!items) return;
    let tasks = 0, notes = 0;
    for (const it of items) {
      if (it.kind === "todo") { await j.addTask({ title: it.text.slice(0, 200), due: it.due ?? null }); tasks++; }
      else { await j.addNote(it.text, it.kind); notes++; }
    }
    toast(`Saved ${tasks} to-do${tasks === 1 ? "" : "s"} and ${notes} note${notes === 1 ? "" : "s"}`);
    setItems(null); setText(""); setHow("");
  }

  return (
    <div className="card voice">
      <h2><Icon name="spark" style={{ color: "var(--pink)" }} />Talk it out</h2>
      <p style={{ margin: "0 0 12px" }}>Say everything on your mind. JARVIS pulls out the to-dos and files the rest as ideas and thoughts.</p>
      <div className="vrow">
        {supported ? (
          <button className={"mic" + (rec ? " on" : "")} onClick={rec ? stop : start} aria-pressed={rec} aria-label={rec ? "Stop recording" : "Start recording"}>
            <svg viewBox="0 0 24 24" aria-hidden="true"><rect x="9" y="3" width="6" height="11" rx="3" /><path d="M5 11a7 7 0 0 0 14 0M12 18v3" /></svg>
          </button>
        ) : null}
        <textarea value={text} onChange={(e) => setText(e.target.value)} rows={4} aria-label="What's on your mind"
          placeholder={supported ? "Tap the mic and talk, or type here" : "Type everything on your mind. Voice isn't available in this browser."} />
      </div>
      {!items && <button className="btn" style={{ width: "100%", marginTop: 10 }} disabled={!text.trim() || busy} onClick={sort}>{busy ? "Sorting..." : "Sort it for me"}</button>}
      {items && (
        <div className="sorted">
          <p className="lbl" style={{ margin: "12px 0 6px" }}>{how} Tap a label to change it.</p>
          {items.map((it, i) => (
            <div className="srow" key={i}>
              <button className={"kind " + it.kind} onClick={() => setItems(items.map((x, k) => (k === i ? { ...x, kind: NEXT[x.kind] } : x)))}>{LABEL[it.kind]}</button>
              <span>{it.text}{it.due ? <small> · due {it.due}</small> : null}</span>
              <button className="ico" onClick={() => setItems(items.filter((_, k) => k !== i))} aria-label="Remove"><Icon name="x" size={16} /></button>
            </div>
          ))}
          <div className="acts"><button className="btn ghost" onClick={() => setItems(null)}>Back</button><button className="btn" onClick={save}>Save all</button></div>
        </div>
      )}
    </div>
  );
}

interface SREvent { results: { [i: number]: { [j: number]: { transcript: string } }; length: number } }
interface SR { lang: string; continuous: boolean; interimResults: boolean; onresult: (e: SREvent) => void; onerror: () => void; onend: () => void; start: () => void; stop: () => void }

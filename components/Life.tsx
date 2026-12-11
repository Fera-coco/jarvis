"use client";
import { useState } from "react";
import { Icon } from "./Icon";
import { Push } from "./Push";
import { addDays, dueLabel, parseDay, PALETTE, today, XP_HABIT, XP_JOURNAL } from "@/lib/logic";
import type { Jarvis } from "@/lib/useJarvis";

const MOODS = ["Rough", "Meh", "Okay", "Good", "Great"];
const MOOD_C = ["#FF5A4E", "#FF8A1F", "#FFB800", "#7CC520", "#00B39B"];

export function Life({ j, toast }: { j: Jarvis; toast: (s: string, b?: string) => void }) {
  return (
    <>
      <h2 style={{ fontSize: "clamp(24px,3vw,32px)", marginBottom: 6 }}>Life</h2>
      <p className="lbl" style={{ margin: "0 0 18px" }}>Habits, journal and the dates that matter. Small things, every day.</p>
      <div className="life">
        <Habits j={j} toast={toast} />
        <JournalCard j={j} toast={toast} />
        <Dates j={j} />
        <Push />
      </div>
    </>
  );
}

function Habits({ j, toast }: { j: Jarvis; toast: (s: string, b?: string) => void }) {
  const [name, setName] = useState("");
  const t = today();
  const week = Array.from({ length: 7 }, (_, i) => addDays(t, i - 6));
  const habits = j.data.habits.filter((h) => !h.archived);
  const has = (id: string, d: string) => j.data.habitLogs.some((l) => l.habit_id === id && l.day === d);
  const streak = (id: string) => { let s = 0, k = has(id, t) ? t : addDays(t, -1); while (has(id, k)) { s++; k = addDays(k, -1); } return s; };
  return (
    <div className="card habits">
      <h2><Icon name="flame" style={{ color: "var(--tang)" }} />Habits<span className="n">+{XP_HABIT} XP each</span></h2>
      <div className="hweek" aria-hidden="true"><span />{week.map((d) => <small key={d}>{parseDay(d).toLocaleDateString("en-GB", { weekday: "narrow" })}</small>)}<span /></div>
      {habits.length ? habits.map((h) => (
        <div className="hrow" key={h.id} style={{ ["--c" as string]: h.color }}>
          <div className="hname"><b>{h.name}</b><small>{streak(h.id)} day streak</small></div>
          {week.map((d) => {
            const on = has(h.id, d);
            return (
              <button key={d} className={"hd" + (on ? " on" : "") + (d === t ? " now" : "")} aria-pressed={on}
                aria-label={`${h.name}, ${dueLabel(d) || d}`}
                onClick={async () => { const added = await j.toggleHabit(h.id, d); if (added && d === t) toast(h.name, `+${XP_HABIT} XP`); }}>
                {on && <Icon name="check" size={14} />}
              </button>
            );
          })}
          <button className="ico" onClick={() => j.remove("habits", h.id, "delete that habit")} aria-label={`Delete ${h.name}`}><Icon name="trash" size={16} /></button>
        </div>
      )) : <p className="empty">No habits yet. Add one small thing you want to do daily.</p>}
      <form className="qa" style={{ marginTop: 12 }} onSubmit={(e) => {
        e.preventDefault();
        if (!name.trim()) return;
        j.insert("habits", { id: crypto.randomUUID(), name: name.trim(), color: PALETTE[habits.length % 7], sort: habits.length + 1, archived: false }, "add that habit");
        setName("");
      }}>
        <input value={name} onChange={(e) => setName(e.target.value)} placeholder="New habit" aria-label="New habit" />
        <button className="btn" aria-label="Add habit"><Icon name="plus" /></button>
      </form>
    </div>
  );
}

function JournalCard({ j, toast }: { j: Jarvis; toast: (s: string, b?: string) => void }) {
  const [mood, setMood] = useState<number | null>(null);
  const [body, setBody] = useState("");
  const wrote = j.data.journal.some((e) => e.day === today());
  return (
    <div className="card journal">
      <h2><Icon name="brain" style={{ color: "var(--pink)" }} />Journal<span className="n">+{XP_JOURNAL} XP a day</span></h2>
      <form onSubmit={async (e) => {
        e.preventDefault();
        if (!body.trim()) return;
        const ok = await j.insert("journal_entries", { id: crypto.randomUUID(), day: today(), mood, body: body.trim(), created_at: new Date().toISOString() }, "save that entry");
        if (ok) { setBody(""); setMood(null); toast("Saved to your journal", wrote ? undefined : `+${XP_JOURNAL} XP`); }
      }}>
        <div className="moods" role="radiogroup" aria-label="Mood">
          {MOODS.map((m, i) => (
            <button key={m} type="button" role="radio" aria-checked={mood === i + 1} style={{ ["--c" as string]: MOOD_C[i] }} onClick={() => setMood(mood === i + 1 ? null : i + 1)}>{m}</button>
          ))}
        </div>
        <textarea value={body} onChange={(e) => setBody(e.target.value)} rows={4} aria-label="Journal entry" placeholder="How did today go? What are you proud of?" />
        <button className="btn" style={{ marginTop: 10, width: "100%" }}>Save entry</button>
      </form>
      <div className="entries">
        {j.data.journal.slice(0, 5).map((e) => (
          <div className="entry" key={e.id} style={{ ["--c" as string]: e.mood ? MOOD_C[e.mood - 1] : "var(--line)" }}>
            <div className="meta"><span>{parseDay(e.day).toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short" })}</span>{e.mood && <span>{MOODS[e.mood - 1]}</span>}
              <button className="ico" style={{ marginLeft: "auto", width: 36, height: 36 }} onClick={() => j.remove("journal_entries", e.id, "delete that entry")} aria-label="Delete entry"><Icon name="trash" size={16} /></button>
            </div>
            <p>{e.body}</p>
          </div>
        ))}
      </div>
    </div>
  );
}

function Dates({ j }: { j: Jarvis }) {
  const [title, setTitle] = useState("");
  const [day, setDay] = useState("");
  const [kind, setKind] = useState("Personal");
  const t = today();
  const upcoming = j.data.dates.filter((d) => d.day >= t).sort((a, b) => (a.day < b.day ? -1 : 1));
  return (
    <div className="card">
      <h2><Icon name="cal" style={{ color: "var(--cobalt)" }} />Important dates</h2>
      <form className="dform" onSubmit={(e) => {
        e.preventDefault();
        if (!title.trim() || !day) return;
        j.insert("important_dates", { id: crypto.randomUUID(), title: title.trim(), day, kind }, "save that date");
        setTitle(""); setDay("");
      }}>
        <input value={title} onChange={(e) => setTitle(e.target.value)} placeholder="What's happening?" aria-label="Date title" required />
        <input type="date" value={day} onChange={(e) => setDay(e.target.value)} aria-label="Date" required />
        <select value={kind} onChange={(e) => setKind(e.target.value)} aria-label="Kind">{["Personal", "Studio", "Application", "Learning", "Milestone"].map((k) => <option key={k}>{k}</option>)}</select>
        <button className="btn"><Icon name="plus" />Add</button>
      </form>
      {upcoming.length ? upcoming.map((d) => {
        const p = parseDay(d.day);
        return (
          <div className="when" key={d.id}>
            <div className="d"><small>{p.toLocaleDateString("en-GB", { month: "short" })}</small><b>{p.getDate()}</b></div>
            <div className="tt"><b>{d.title}</b><span className="meta">{d.kind} · {dueLabel(d.day)}</span></div>
            <button className="ico" onClick={() => j.remove("important_dates", d.id, "delete that date")} aria-label={`Delete ${d.title}`}><Icon name="trash" size={16} /></button>
          </div>
        );
      }) : <p className="empty">No dates coming up.</p>}
    </div>
  );
}

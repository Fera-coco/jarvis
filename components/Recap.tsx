"use client";
import { Icon } from "./Icon";
import { doneDay, fmt, sessionXp, taskXp, today, XP_HABIT, XP_JOURNAL } from "@/lib/logic";
import type { Jarvis } from "@/lib/useJarvis";
import type { Task } from "@/lib/types";

export function Recap({ j, onEdit, toast }: { j: Jarvis; onEdit: (t: Task) => void; toast: (s: string) => void }) {
  const t = today();
  const d = j.data;
  const evening = new Date().getHours() >= 17;
  const doneToday = d.tasks.filter((x) => x.done && doneDay(x) === t);
  const habits = d.habitLogs.filter((h) => h.day === t).length;
  const notes = d.notes.filter((n) => fmt(new Date(n.created_at)) === t).length;
  const sess = d.sessions.filter((s) => s.day === t);
  const journaled = d.journal.some((e) => e.day === t);
  const xp = doneToday.reduce((a, x) => a + taskXp(x), 0) + sess.reduce((a, s) => a + sessionXp(s), 0) + habits * XP_HABIT + (journaled ? XP_JOURNAL : 0);
  const left = d.tasks.filter((x) => !x.done && x.due && x.due <= t && !x.recur);
  const stale = d.tasks.filter((x) => !x.done && (x.rollovers ?? 0) >= 3);
  const byClaude = doneToday.filter((x) => x.done_by === "claude").length;

  return (
    <div className="card recap">
      <h2><Icon name="moon" style={{ color: "var(--sun)" }} />{evening ? "End of day" : "Today so far"}<span className="n">+{xp} XP today</span></h2>
      <div className="rstats">
        <div><b>{doneToday.length}</b>tasks done{byClaude ? <small>{byClaude} by Claude</small> : null}</div>
        <div><b>{habits}</b>habits</div>
        <div><b>{notes}</b>thoughts saved</div>
        <div><b>{sess.reduce((a, s) => a + s.minutes, 0)}</b>min French</div>
      </div>
      {left.length > 0 && (
        <div className="roll">
          <p><b>{left.length} still open</b> from today or earlier. No guilt. Move them to tomorrow?</p>
          <button className="btn" onClick={async () => { await j.rollover(left); toast(`Moved ${left.length} to tomorrow`); }}>Move to tomorrow</button>
        </div>
      )}
      {stale.length > 0 && (
        <div className="stale">
          <p className="lbl" style={{ margin: "12px 0 6px" }}>Moved 3 times or more. Still want these?</p>
          {stale.slice(0, 4).map((x) => (
            <div className="srow" key={x.id}>
              <span>{x.title}</span>
              <button className="btn ghost" onClick={() => onEdit(x)}>Rethink</button>
              <button className="btn ghost" onClick={() => j.removeTask(x.id)}>Let go</button>
            </div>
          ))}
        </div>
      )}
      {!left.length && !stale.length && <p className="empty" style={{ paddingBottom: 0 }}>{doneToday.length ? "Everything due is handled. Rest well." : "A fresh day. Pick one quest and start."}</p>}
    </div>
  );
}

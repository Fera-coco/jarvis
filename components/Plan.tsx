"use client";
import { useEffect, useRef, useState } from "react";
import { Icon } from "./Icon";
import { supabase } from "@/lib/supabase";
import { inkOn, XP_PLAN } from "@/lib/logic";
import type { Jarvis } from "@/lib/useJarvis";
import type { PlanCell } from "@/lib/types";

type Toast = (s: string, b?: string) => void;

// In December you plan next year; the rest of the year you work on this one.
export const planYear = () => { const d = new Date(); return d.getMonth() === 11 ? d.getFullYear() + 1 : d.getFullYear(); };
const thisMonth = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`; };
const COLORS = ["#FF4FA3", "#FF5A4E", "#FFB800", "#00B39B", "#3358FF", "#FF8A1F", "#7CC520", "#8B5CF6"];
// 3x3 positions, read left to right: the centre (-1) is the plan itself, the rest are areas 0-7
const BOARD = [0, 1, 2, 3, -1, 4, 5, 6, 7];
const NAME = 8;
const MAX_FOCUS = 3;

export function Plan({ j, toast }: { j: Jarvis; toast: Toast }) {
  const year = planYear();
  const cells = j.data.plan.filter((c) => c.year === year);
  const get = (area: number, slot: number) => cells.find((c) => c.area === area && c.slot === slot);
  const [open, setOpen] = useState<number | null>(null);
  const actions = cells.filter((c) => c.slot < NAME && c.text.trim());
  const done = actions.filter((c) => c.done).length;

  async function save(area: number, slot: number, change: Partial<PlanCell>) {
    const cur = get(area, slot);
    if (cur) {
      const next = { ...cur, ...change };
      if (!next.text.trim() && !next.done && !next.focus_month && !next.task_id) return j.remove("plan_cells", cur.id, "clear that box");
      return j.patch("plan_cells", cur.id, change, "save that");
    }
    if (!change.text?.trim()) return true;
    const row: PlanCell = { id: crypto.randomUUID(), year, area, slot, text: "", done: false, done_at: null, focus_month: null, task_id: null, created_at: new Date().toISOString(), ...change };
    return j.insert("plan_cells", row, "save that");
  }

  async function toggle(c: PlanCell) {
    const ok = await save(c.area, c.slot, c.done ? { done: false, done_at: null } : { done: true, done_at: new Date().toISOString() });
    if (ok && !c.done) toast(c.text, `+${XP_PLAN} XP`);
  }

  async function startOver() {
    if (!cells.length) return;
    if (!window.confirm(`Start over? This clears every area and action on your ${year} plan. Tasks you already added stay in Tasks.`)) return;
    const { error } = await supabase().from("plan_cells").delete().eq("year", year);
    if (error) { toast("Couldn't clear your plan. Check your connection."); return; }
    setOpen(null);
    await j.reload();
    toast("Fresh board. Your plan is empty again.");
  }

  const common = { year, get, save, toggle, j, toast };
  return open === null
    ? <Board {...common} cells={cells} done={done} filled={actions.length} openArea={setOpen} startOver={startOver} />
    : <Area {...common} area={open} back={() => setOpen(null)} />;
}

type Common = {
  year: number;
  get: (area: number, slot: number) => PlanCell | undefined;
  save: (area: number, slot: number, change: Partial<PlanCell>) => Promise<boolean>;
  toggle: (c: PlanCell) => void;
  j: Jarvis;
  toast: Toast;
};

function Board({ year, get, toggle, cells, done, filled, openArea, startOver }: Common & { cells: PlanCell[]; done: number; filled: number; openArea: (a: number) => void; startOver: () => void }) {
  const pct = Math.round((done / 64) * 100);
  const m = thisMonth();
  const focus = cells.filter((c) => c.slot < NAME && c.focus_month === m && c.text.trim());
  return (
    <>
      <div className="plhead">
        <div>
          <h2>My {year} plan</h2>
          <p className="lbl">Name 8 areas around your year, then give each one 8 actions. Tap a box to start.</p>
        </div>
        <button className="btn ghost" onClick={startOver} disabled={!cells.length}><Icon name="repeat" size={18} />Start over</button>
      </div>
      <div className="plan">
        <div className="pboard">
          {BOARD.map((a) => {
            if (a < 0) return (
              <div key="core" className="pcore">
                <small>{year}</small>
                <h3>My plan</h3>
                <div className="pring">
                  <svg viewBox="0 0 96 96"><circle cx="48" cy="48" r="40" stroke="rgba(255,255,255,.25)" /><circle cx="48" cy="48" r="40" stroke="var(--sun)" strokeLinecap="round" strokeDasharray="251.3" strokeDashoffset={251.3 * (1 - done / 64)} /></svg>
                  <b>{pct}%</b>
                </div>
                <span>{done} of 64 actions done</span>
              </div>
            );
            const name = get(a, NAME)?.text.trim();
            const acts = Array.from({ length: 8 }, (_, s) => get(a, s));
            const d = acts.filter((c) => c?.done).length;
            const f = acts.filter((c) => c?.text.trim()).length;
            const c = COLORS[a];
            if (!name && !f) return (
              <button key={a} className="parea blank" onClick={() => openArea(a)}><Icon name="plus" /><span>Area {a + 1}</span></button>
            );
            return (
              <button key={a} className="parea" onClick={() => openArea(a)} style={{ ["--c" as string]: c, color: inkOn(c) }}>
                <h3>{name || `Area ${a + 1}`}</h3>
                <span className="pdots" aria-hidden="true">{acts.map((x, i) => <i key={i} className={x?.done ? "f" : x?.text.trim() ? "h" : ""} />)}</span>
                <span className="pct"><span>{d} of {f || 8} done</span><span>{f ? Math.round((d / 8) * 100) : 0}%</span></span>
              </button>
            );
          })}
        </div>
        <div className="card">
          <h2><Icon name="flame" style={{ color: "var(--tang)" }} />This month&apos;s focus<span className="n">{focus.length} of {MAX_FOCUS}</span></h2>
          {focus.length ? <ul>{focus.map((c) => (
            <li className="pfx" key={c.id} style={{ ["--c" as string]: COLORS[c.area] }}>
              <button className={"pck" + (c.done ? " on" : "")} aria-pressed={c.done} aria-label={`Done: ${c.text}`} onClick={() => toggle(c)}>{c.done && <Icon name="check" size={14} />}</button>
              <div><span className={c.done ? "pdone" : ""}>{c.text}</span><small>{get(c.area, NAME)?.text || `Area ${c.area + 1}`}</small></div>
            </li>
          ))}</ul> : <p className="empty">Nothing picked yet. Open an area, tap an action and choose Focus this month. Pick up to {MAX_FOCUS}.</p>}
          <p className="lbl" style={{ marginTop: 10 }}>Picks reset on the 1st, so each month you choose again.</p>
          {filled > 0 && <p className="lbl">{filled} of 64 boxes filled</p>}
        </div>
      </div>
    </>
  );
}

function Area({ year, area, get, save, toggle, j, toast, back }: Common & { area: number; back: () => void }) {
  const c = COLORS[area];
  const name = get(area, NAME)?.text ?? "";
  const [sel, setSel] = useState<number | null>(name ? null : NAME);
  const acts = Array.from({ length: 8 }, (_, s) => get(area, s));
  const d = acts.filter((x) => x?.done).length;
  // the 3x3 for one area: its name in the centre, actions 0-7 around it
  const MINI = [0, 1, 2, 3, NAME, 4, 5, 6, 7];
  return (
    <>
      <button className="pback" onClick={back}><Icon name="back" size={16} />Back to my {year} plan</button>
      <div className="plhead">
        <div>
          <h2>{name || `Area ${area + 1}`}</h2>
          <p className="lbl">{name ? `${d} of 8 done. Tap a box to write in it or tick it off.` : "Start with the middle box: what is this area about?"}</p>
        </div>
      </div>
      <div className="parea2" style={{ ["--c" as string]: c }}>
        <div className="pmini">
          {MINI.map((s) => {
            const cell = get(area, s);
            const txt = cell?.text.trim();
            if (s === NAME) return (
              <button key="name" className={"pcell pname" + (sel === NAME ? " sel" : "")} style={{ color: inkOn(c) }} onClick={() => setSel(NAME)}>
                {txt ? <span>{txt}</span> : <span className="ph">Name this area</span>}
              </button>
            );
            return (
              <div key={s} className={"pcell" + (cell?.done ? " done" : "") + (txt ? "" : " blank") + (sel === s ? " sel" : "")}>
                {txt ? (
                  <>
                    <div className="prow">
                      <button className={"pck" + (cell!.done ? " on" : "")} aria-pressed={cell!.done} aria-label={`Done: ${txt}`} onClick={() => toggle(cell!)}>{cell!.done && <Icon name="check" size={12} />}</button>
                      {cell!.task_id && <span className="ptag"><Icon name="list" size={12} />Task</span>}
                      {cell!.focus_month === thisMonth() && <span className="ptag"><Icon name="flame" size={12} />Focus</span>}
                    </div>
                    <button className="ptxt" onClick={() => setSel(s)}>{txt}</button>
                  </>
                ) : <button className="ptxt padd" onClick={() => setSel(s)}><Icon name="plus" size={16} />Add</button>}
              </div>
            );
          })}
        </div>
        {sel !== null && <Editor key={`${area}-${sel}`} area={area} slot={sel} cell={get(area, sel)} save={save} toggle={toggle} j={j} toast={toast} close={() => setSel(null)} focusCount={j.data.plan.filter((x) => x.year === year && x.slot < NAME && x.focus_month === thisMonth()).length} />}
      </div>
    </>
  );
}

function Editor({ area, slot, cell, save, toggle, j, toast, close, focusCount }: { area: number; slot: number; cell?: PlanCell; save: Common["save"]; toggle: Common["toggle"]; j: Jarvis; toast: Toast; close: () => void; focusCount: number }) {
  const [text, setText] = useState(cell?.text ?? "");
  useEffect(() => { setText(cell?.text ?? ""); }, [cell?.text]);
  const isName = slot === NAME;
  // blur and the Save button can both fire; only write each change once
  const last = useRef((cell?.text ?? "").trim());
  useEffect(() => { last.current = (cell?.text ?? "").trim(); }, [cell?.text]);
  const commit = async () => {
    const t = text.trim();
    if (t === last.current) return;
    last.current = t;
    await save(area, slot, { text: t });
  };
  const saved = !!cell?.text.trim();
  const focused = cell?.focus_month === thisMonth();
  return (
    <div className="card peditor">
      <label className="lbl" htmlFor="pedit">{isName ? "What is this area about?" : `Action ${slot + 1}`}</label>
      <textarea id="pedit" autoFocus rows={2} value={text} maxLength={140}
        placeholder={isName ? "For example, a part of your life or work" : "One small, clear action"}
        onChange={(e) => setText(e.target.value)} onBlur={commit}
        onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); commit().then(close); } }} />
      <div className="pacts">
        <button className="btn" onClick={() => commit().then(close)}>Save</button>
        {!isName && saved && <button className="btn ghost" onClick={() => toggle(cell!)}>{cell!.done ? "Not done yet" : "Mark done"}</button>}
        {!isName && saved && !cell!.task_id && (
          <button className="btn ghost" onClick={async () => { const id = await j.addTask({ title: cell!.text }); await save(area, slot, { task_id: id }); toast("Added to your tasks"); }}>Add to tasks</button>
        )}
        {!isName && saved && (
          <button className="btn ghost" onClick={async () => {
            if (!focused && focusCount >= MAX_FOCUS) { toast(`You already have ${MAX_FOCUS} focus picks this month`); return; }
            await save(area, slot, { focus_month: focused ? null : thisMonth() });
          }}>{focused ? "Remove from focus" : "Focus this month"}</button>
        )}
        {saved && <button className="btn ghost" onClick={async () => { setText(""); if (cell) await j.remove("plan_cells", cell.id, "clear that box"); close(); }}>Clear box</button>}
      </div>
    </div>
  );
}

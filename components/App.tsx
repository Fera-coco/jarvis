"use client";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Icon } from "./Icon";
import { Auth } from "./Auth";
import { Mind, type MindHandle } from "./Mind";
import { TaskItem } from "./TaskItem";
import { Assistant } from "./Assistant";
import { TaskEditor, ProjectEditor } from "./Editors";
import { Pipeline } from "./Pipeline";
import { Life } from "./Life";
import { Plan } from "./Plan";
import { Flashcards } from "./Flashcards";
import { Recap } from "./Recap";
import { Voice } from "./Voice";
import { Duolingo } from "./Duolingo";
import { JarvisVoice } from "./JarvisVoice";
import { useAuth, useJarvis, type Jarvis, type Signal } from "@/lib/useJarvis";
import { supabase } from "@/lib/supabase";
import { addDays, BADGES, doneDay, dueLabel, inkOn, parseDay, safeUrl, sessionXp, sortOpen, stats, taskXp, today, XP } from "@/lib/logic";
import type { Priority, Project, Recur, Task, View } from "@/lib/types";

const VIEWS: { id: View; label: string; icon: string }[] = [
  { id: "today", label: "Home", icon: "home" },
  { id: "projects", label: "Projects", icon: "grid" },
  { id: "tasks", label: "Tasks", icon: "list" },
  { id: "dump", label: "Dump", icon: "brain" },
  { id: "french", label: "French", icon: "globe" },
  { id: "life", label: "Life", icon: "flame" },
  { id: "plan", label: "Plan", icon: "plan" },
  { id: "claude", label: "Claude", icon: "spark" },
];
const RANK: Record<Priority, number> = { high: 0, med: 1, low: 2 };

export default function App() {
  const session = useAuth();
  useEffect(() => {
    if ("serviceWorker" in navigator && process.env.NODE_ENV === "production") navigator.serviceWorker.register("/sw.js").catch(() => {});
  }, []);
  if (session === undefined) return <div className="loading">Waking up JARVIS...</div>;
  if (!session) return <Auth />;
  return <Shell userId={session.user.id} />;
}

interface Toast { id: number; text: string; badge?: string }

function Shell({ userId }: { userId: string }) {
  const [view, setView] = useState<View>("today");
  const [toasts, setToasts] = useState<Toast[]>([]);
  const [openP, setOpenP] = useState<string | null>(null);
  const [lvlUp, setLvlUp] = useState<number | null>(null);
  const [editTask, setEditTask] = useState<Task | null>(null);
  const [editProject, setEditProject] = useState<Project | "new" | null>(null);
  const mind = useRef<MindHandle>(null);
  const lvlRef = useRef<HTMLDivElement>(null);

  const toast = useCallback((text: string, badge?: string) => {
    const id = Date.now() + Math.random();
    setToasts((t) => [...t, { id, text, badge }]);
    setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), 3600);
  }, []);
  const emit = useCallback((s: Signal) => {
    if (s.kind === "toast") toast(s.text, s.badge);
    else mind.current?.fire(s.project);
  }, [toast]);

  const j = useJarvis(userId, emit);
  const go = useCallback((v: View) => { window.location.hash = v; }, []);
  const { data } = j;
  const st = useMemo(() => stats(data), [data]);
  const P = useCallback((id: string | null) => data.projects.find((p) => p.id === id), [data.projects]);

  // level-up detection
  const lastLvl = useRef(0);
  useEffect(() => {
    if (j.state !== "ready") return;
    if (lastLvl.current && st.level > lastLvl.current) setLvlUp(st.level);
    lastLvl.current = st.level;
  }, [st.level, j.state]);

  // hash routing
  useEffect(() => {
    const read = () => {
      const h = window.location.hash.slice(1) as View;
      setView(VIEWS.some((v) => v.id === h) ? h : "today");
      window.scrollTo(0, 0);
    };
    read();
    window.addEventListener("hashchange", read);
    return () => window.removeEventListener("hashchange", read);
  }, []);

  useEffect(() => {
    const k = (e: KeyboardEvent) => { if (e.key === "Escape") { setOpenP(null); setLvlUp(null); } };
    window.addEventListener("keydown", k);
    return () => window.removeEventListener("keydown", k);
  }, []);

  const reward = (t: Task, e?: React.MouseEvent) => {
    const color = P(t.project_id)?.color ?? "#FF4FA3";
    const xp = taskXp(t);
    mind.current?.fire(t.project_id);
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches || !e || !lvlRef.current) { toast("Nice work", `+${xp} XP`); return; }
    const x = e.clientX, y = e.clientY, tg = lvlRef.current.getBoundingClientRect();
    const o = document.createElement("div");
    o.className = "orb";
    o.style.cssText = `--c:${color};left:${x - 11}px;top:${y - 11}px`;
    document.body.appendChild(o);
    const dx = tg.left + 21 - x, dy = tg.top + 21 - y;
    o.animate(
      [{ transform: "translate(0,0) scale(1)" }, { transform: `translate(${dx * 0.4}px,${dy * 0.4 - 90}px) scale(1.5)`, offset: 0.45 }, { transform: `translate(${dx}px,${dy}px) scale(.4)`, opacity: 0.6 }],
      { duration: 900, easing: "cubic-bezier(.5,0,.3,1)" }
    ).onfinish = () => { o.remove(); lvlRef.current?.animate([{ transform: "scale(1)" }, { transform: "scale(1.12)" }, { transform: "scale(1)" }], { duration: 400 }); };
    const p = document.createElement("div");
    p.className = "pop";
    p.textContent = `+${xp} XP`;
    p.style.cssText = `--c:${color};left:${x + 16}px;top:${y - 24}px`;
    document.body.appendChild(p);
    p.animate([{ transform: "translateY(0)", opacity: 1 }, { transform: "translateY(-46px)", opacity: 0 }], { duration: 1100, easing: "ease-out" }).onfinish = () => p.remove();
  };

  const onToggle = async (t: Task, e: React.MouseEvent) => {
    const ok = await j.toggleTask(t);
    if (ok && !t.done) reward(t, e);
  };

  const hour = new Date().getHours();
  const hello = (hour < 5 ? "Up late, " : hour < 12 ? "Good morning, " : hour < 17 ? "Good afternoon, " : "Good evening, ") + "Fera";
  const common = { data, P, onToggle, onDelete: j.removeTask, openProject: setOpenP, onEdit: setEditTask };

  return (
    <div className="app">
      <nav className="rail" aria-label="Main">
        <div className="logo" aria-hidden="true"><b>J</b></div>
        {VIEWS.map((v) => (
          <a key={v.id} className="nav" href={"#" + v.id} aria-current={view === v.id ? "page" : undefined}>
            <Icon name={v.icon} />{v.label}
          </a>
        ))}
        <button className="signout" onClick={() => supabase().auth.signOut()}>Sign out</button>
      </nav>
      <main>
        <div className="top">
          <h1>{hello}</h1>
          <div className="stat" ref={lvlRef} title="Level progress">
            <div className="lring">
              <svg viewBox="0 0 42 42"><circle cx="21" cy="21" r="18" stroke="var(--soft)" /><circle cx="21" cy="21" r="18" stroke="var(--pink)" strokeLinecap="round" strokeDasharray="113.1" strokeDashoffset={113.1 * (1 - st.rem / st.need)} style={{ transition: "stroke-dashoffset .9s cubic-bezier(.2,.8,.2,1)" }} /></svg>
              <span>{st.level}</span>
            </div>
            <div><span>{st.xp.toLocaleString()} XP</span><small>{st.need - st.rem} XP to level {st.level + 1}</small></div>
          </div>
          <div className="stat" style={{ padding: "10px 16px" }}><Icon name="flame" className="flame" /><div><span>{st.streak}</span> <small style={{ display: "inline" }}>day streak</small></div></div>
          <div className="sync"><i className={"dot" + (j.live ? " on" : "")} /><span>{j.live ? "Claude link live" : "Connecting"}</span></div>
        </div>
        <InstallHint />
        {j.state === "error" && <div className="banner" style={{ display: "block" }}>Couldn&apos;t load your data. <button className="btn ghost" onClick={j.reload}>Try again</button></div>}
        {j.state === "loading" ? <div className="loading">Loading your mind...</div> : (
          <>
            <section className={"view" + (view === "today" ? " on" : "")}>
              <Today {...common} st={st} mind={mind} active={view === "today"} recap={<Recap j={j} onEdit={setEditTask} toast={toast} />} />
            </section>
            {view === "projects" && <section className="view on"><Projects {...common} newProject={() => setEditProject("new")} /><Pipeline j={j} toast={toast} /></section>}
            {view === "tasks" && <section className="view on"><Tasks {...common} j={j} toast={toast} /></section>}
            {view === "dump" && <section className="view on"><Voice j={j} toast={toast} /><Dump j={j} toast={toast} /></section>}
            {view === "french" && <section className="view on"><French {...common} j={j} toast={toast} fire={() => mind.current?.fire("french")} /></section>}
            {view === "life" && <section className="view on"><Life j={j} toast={toast} /></section>}
            {view === "plan" && <section className="view on"><Plan j={j} toast={toast} /></section>}
            {view === "claude" && <section className="view on"><Assistant toast={toast} /></section>}
          </>
        )}
      </main>
      {openP && <Drawer {...common} id={openP} close={() => setOpenP(null)} addTask={j.addTask} toast={toast} editProject={(p) => setEditProject(p)} />}
      {editTask && <TaskEditor t={editTask} j={j} onClose={() => setEditTask(null)} />}
      {editProject && <ProjectEditor p={editProject === "new" ? undefined : editProject} j={j} onClose={() => setEditProject(null)} />}
      {lvlUp && (
        <div className="lvlup on" role="dialog" aria-modal="true" aria-label="Level up">
          <div className="box"><div style={{ fontSize: 15, opacity: 0.9 }}>Level up</div><b>{lvlUp}</b><div>Your mind just grew a little brighter.</div><button className="btn" onClick={() => setLvlUp(null)}>Keep going</button></div>
        </div>
      )}
      <JarvisVoice j={j} go={go} toast={toast} />
      <div>{toasts.map((t) => <div key={t.id} className="toast" role="status">{t.badge && <b>{t.badge}</b>}{t.text}</div>)}</div>
    </div>
  );
}

type Common = {
  data: Jarvis["data"];
  P: (id: string | null) => Project | undefined;
  onToggle: (t: Task, e: React.MouseEvent) => void;
  onDelete: (id: string) => void;
  openProject: (id: string) => void;
  onEdit: (t: Task) => void;
};

function ProjectCard({ p, tasks, onOpen }: { p: Project; tasks: Task[]; onOpen: () => void }) {
  const ts = tasks.filter((t) => t.project_id === p.id);
  const dn = ts.filter((t) => t.done).length;
  const pc = ts.length ? Math.round((dn / ts.length) * 100) : 0;
  return (
    <button className="pc" onClick={onOpen} style={{ ["--c" as string]: p.color, color: inkOn(p.color) }}>
      <h3>{p.name}</h3>
      <span className="st">{p.status}</span>
      <div className="bar"><i style={{ width: pc + "%" }} /></div>
      <span className="pn"><span>{ts.length - dn} open</span><span>{pc}%</span></span>
    </button>
  );
}

function Today({ data, P, onToggle, onDelete, openProject, onEdit, st, mind, active, recap }: Common & { st: ReturnType<typeof stats>; mind: React.RefObject<MindHandle | null>; active: boolean; recap: React.ReactNode }) {
  const [now, setNow] = useState(new Date());
  useEffect(() => { const i = setInterval(() => setNow(new Date()), 15000); return () => clearInterval(i); }, []);
  const t = today();
  const open = sortOpen(data.tasks.filter((x) => !x.done));
  const dueNow = open.filter((x) => x.due && x.due <= t);
  const quests = [...dueNow, ...open.filter((x) => !x.due || x.due > t)].sort((a, b) => RANK[a.priority] - RANK[b.priority]).slice(0, 3);
  const rest = dueNow.filter((x) => !quests.includes(x));
  const doneToday = data.tasks.filter((x) => x.done && doneDay(x) === t).length;
  const soon = [
    ...data.dates.filter((d) => d.day >= t).map((d) => ({ d: d.day, title: d.title, sub: d.kind ?? "Date" })),
    ...open.filter((x) => x.due && x.due > t).map((x) => ({ d: x.due!, title: x.title, sub: P(x.project_id)?.name ?? "Task" })),
  ].sort((a, b) => (a.d < b.d ? -1 : 1)).slice(0, 7);
  const wins = data.tasks.filter((x) => x.done).sort((a, b) => (b.done_at ?? "").localeCompare(a.done_at ?? "")).slice(0, 6);
  const badges = BADGES.map((b) => ({ ...b, ok: b.test(data, st) }));

  return (
    <>
      <div className="today">
        <div className="hero">
          <Mind ref={mind} projects={data.projects} tasks={data.tasks} active={active} onPick={openProject} />
          <div className="date">
            <span>{now.toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long" })}</span>
            <b>{now.toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" })}</b>
          </div>
          <div className="hint">Drag to spin, tap a lobe</div>
          <div className="legend">{data.projects.map((p) => <span key={p.id}><i style={{ background: p.color }} />{p.name}</span>)}</div>
          <div className="cap">
            <p>{dueNow.length} due today · {doneToday} done today · Level {st.level}</p>
            <h2>{dueNow.length === 0 ? "Clear skies. Pick something that moves you forward." : doneToday ? "You're lighting up. Keep the streak alive." : "Three quests. One focused you. Let's go."}</h2>
          </div>
        </div>
        <div className="card quests">
          <h2><Icon name="trophy" style={{ color: "var(--sun)" }} />Today&apos;s quests<span className="n lbl">Top 3 by priority</span></h2>
          <ul>{quests.length ? quests.map((x) => <TaskItem key={x.id} t={x} project={P(x.project_id)} onToggle={onToggle} onEdit={onEdit} />) : <li className="empty" style={{ color: "inherit" }}>No quests. Add a task to start your day.</li>}</ul>
        </div>
        <div className="card">
          <h2><Icon name="cal" style={{ color: "var(--coral)" }} />Due and overdue<span className="n">{dueNow.length} total</span></h2>
          <ul>{rest.length ? rest.map((x) => <TaskItem key={x.id} t={x} project={P(x.project_id)} onToggle={onToggle} onDelete={onDelete} onEdit={onEdit} />) : <li className="empty">Nothing else due today. Lovely.</li>}</ul>
        </div>
      </div>
      <div style={{ marginTop: 18 }}>{recap}</div>
      <div className="prail">{data.projects.map((p) => <ProjectCard key={p.id} p={p} tasks={data.tasks} onOpen={() => openProject(p.id)} />)}</div>
      <div className="row2">
        <div className="card">
          <h2><Icon name="cal" style={{ color: "var(--cobalt)" }} />Coming up</h2>
          {soon.length ? soon.map((x, i) => {
            const d = parseDay(x.d);
            return (
              <div className="when" key={i}>
                <div className="d"><small>{d.toLocaleDateString("en-GB", { month: "short" })}</small><b>{d.getDate()}</b></div>
                <div className="tt"><b>{x.title}</b><span className="meta">{x.sub} · {dueLabel(x.d)}</span></div>
              </div>
            );
          }) : <p className="empty">Nothing scheduled yet.</p>}
        </div>
        <div className="card">
          <h2><Icon name="check" style={{ color: "var(--teal)" }} />Recent wins</h2>
          <ul>{wins.length ? wins.map((x) => <TaskItem key={x.id} t={x} project={P(x.project_id)} onToggle={onToggle} onEdit={onEdit} />) : <li className="empty">Your finished tasks will land here.</li>}</ul>
        </div>
      </div>
      <div className="card" style={{ marginTop: 18 }}>
        <h2><Icon name="trophy" style={{ color: "var(--pink)" }} />Badges<span className="n">{badges.filter((b) => b.ok).length} of {badges.length}</span></h2>
        <div className="badges">
          {badges.map((b) => (
            <div key={b.id} className={"bd" + (b.ok ? "" : " lock")} style={{ ["--c" as string]: b.color }}>
              <div className="h"><Icon name={b.icon} size={24} /></div><b>{b.name}</b><small>{b.desc}</small>
            </div>
          ))}
        </div>
      </div>
    </>
  );
}

function Projects({ data, openProject, newProject }: Common & { newProject: () => void }) {
  return (
    <>
      <div className="pipehd" style={{ marginBottom: 18 }}>
        <div><h2 style={{ fontSize: "clamp(24px,3vw,32px)", marginBottom: 6 }}>Your projects</h2>
        <p className="lbl" style={{ margin: 0 }}>Each one is a lobe of the mind on Home. Tap to open.</p></div>
        <button className="btn" onClick={newProject}><Icon name="plus" />Project</button>
      </div>
      <div className="pgrid" style={{ marginBottom: 18 }}>{data.projects.map((p) => <ProjectCard key={p.id} p={p} tasks={data.tasks} onOpen={() => openProject(p.id)} />)}</div>
    </>
  );
}

function Drawer({ id, data, onToggle, onDelete, onEdit, close, addTask, toast, editProject }: Common & { id: string; close: () => void; addTask: Jarvis["addTask"]; toast: (s: string) => void; editProject: (p: Project) => void }) {
  const p = data.projects.find((x) => x.id === id);
  const [v, setV] = useState("");
  const closeRef = useRef<HTMLButtonElement>(null);
  useEffect(() => { closeRef.current?.focus(); }, []);
  if (!p) return null;
  const ts = data.tasks.filter((t) => t.project_id === id);
  const op = sortOpen(ts.filter((t) => !t.done)), dn = ts.filter((t) => t.done);
  const pc = ts.length ? Math.round((dn.length / ts.length) * 100) : 0;
  return (
    <div className="drawer on" role="dialog" aria-modal="true" aria-labelledby="dTitle">
      <div className="sc" onClick={close} />
      <div className="pane">
        <div className="ph" style={{ ["--c" as string]: p.color, color: inkOn(p.color) }}>
          <button ref={closeRef} className="ico x" style={{ color: "inherit" }} onClick={close} aria-label="Close"><Icon name="x" /></button>
          <button className="ico x" style={{ color: "inherit", right: 60 }} onClick={() => { close(); editProject(p); }} aria-label="Edit project"><Icon name="pen" /></button>
          <h2 id="dTitle">{p.name}</h2>
          <div style={{ opacity: 0.92 }}>{p.status}</div>
          <div className="bar" style={{ marginTop: 14 }}><i style={{ width: pc + "%" }} /></div>
          <div style={{ fontSize: 13, marginTop: 6 }}>{dn.length} of {ts.length} done · {pc}%</div>
        </div>
        <div className="pb">
          {p.description && <p style={{ margin: 0 }}>{p.description}</p>}
          {p.links?.length > 0 && (
            <div className="links">
              {p.links.map((l, i) => { const u = safeUrl(l.url); return u ? <a key={i} href={u} target="_blank" rel="noopener noreferrer"><Icon name="link" size={16} />{l.label || u}</a> : null; })}
            </div>
          )}
          <form className="qa" onSubmit={(e) => { e.preventDefault(); if (!v.trim()) return; addTask({ title: v.trim(), project_id: id }); setV(""); toast("Added to " + p.name); }}>
            <input value={v} onChange={(e) => setV(e.target.value)} placeholder={"Add a task to " + p.name} aria-label="New task" />
            <button className="btn" aria-label="Add"><Icon name="plus" /></button>
          </form>
          <div><h3 style={{ fontSize: 15, marginBottom: 4 }}>Open</h3><ul>{op.length ? op.map((t) => <TaskItem key={t.id} t={t} project={p} hideProject onToggle={onToggle} onDelete={onDelete} onEdit={onEdit} />) : <li className="empty">All clear here.</li>}</ul></div>
          {dn.length > 0 && <div><h3 style={{ fontSize: 15, marginBottom: 4 }}>Done</h3><ul>{dn.map((t) => <TaskItem key={t.id} t={t} project={p} hideProject onToggle={onToggle} onDelete={onDelete} onEdit={onEdit} />)}</ul></div>}
        </div>
      </div>
    </div>
  );
}

function Tasks({ data, P, onToggle, onDelete, onEdit, j, toast }: Common & { j: Jarvis; toast: (s: string, b?: string) => void }) {
  const [f, setF] = useState<"open" | "today" | "claude" | "done">("open");
  const [title, setTitle] = useState("");
  const [proj, setProj] = useState(data.projects[0]?.id ?? "");
  const [pri, setPri] = useState<Priority>("med");
  const [due, setDue] = useState("");
  const [rec, setRec] = useState<string>("");
  const t = today();
  const open = sortOpen(data.tasks.filter((x) => !x.done));
  const done = data.tasks.filter((x) => x.done).sort((a, b) => (b.done_at ?? "").localeCompare(a.done_at ?? ""));
  const item = (x: Task) => <TaskItem key={x.id} t={x} project={P(x.project_id)} onToggle={onToggle} onDelete={onDelete} onEdit={onEdit} />;
  const groups: [string, Task[]][] = [
    ["Overdue", open.filter((x) => x.due && x.due < t)],
    ["Today", open.filter((x) => x.due === t)],
    ["Upcoming", open.filter((x) => x.due && x.due > t)],
    ["Someday", open.filter((x) => !x.due)],
  ];
  const list = f === "today" ? open.filter((x) => x.due && x.due <= t) : f === "claude" ? done.filter((x) => x.done_by === "claude") : done.slice(0, 50);
  return (
    <div className="card">
      <form className="tform" onSubmit={(e) => {
        e.preventDefault();
        if (!title.trim()) return;
        j.addTask({ title: title.trim(), project_id: proj || null, priority: pri, due: due || null, recur: (rec || null) as Recur });
        setTitle(""); toast("Task added", `+${XP[pri]} XP waiting`);
      }}>
        <input value={title} onChange={(e) => setTitle(e.target.value)} placeholder="What needs doing?" aria-label="Task" required />
        <select value={proj} onChange={(e) => setProj(e.target.value)} aria-label="Project">{data.projects.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select>
        <select value={pri} onChange={(e) => setPri(e.target.value as Priority)} aria-label="Priority"><option value="low">Low · 10 XP</option><option value="med">Medium · 20 XP</option><option value="high">High · 40 XP</option></select>
        <input type="date" value={due} onChange={(e) => setDue(e.target.value)} aria-label="Due date" />
        <select value={rec} onChange={(e) => setRec(e.target.value)} aria-label="Repeat"><option value="">No repeat</option><option value="daily">Daily</option><option value="weekdays">Weekdays</option><option value="weekly">Weekly</option></select>
        <button className="btn"><Icon name="plus" />Add</button>
      </form>
      <div className="seg">
        {(["open", "today", "claude", "done"] as const).map((k) => (
          <button key={k} type="button" aria-pressed={f === k} onClick={() => setF(k)}>{{ open: "Open", today: "Today", claude: "Done by Claude", done: "Done" }[k]}</button>
        ))}
      </div>
      {f === "open"
        ? (open.length ? groups.filter((g) => g[1].length).map(([n, a]) => <div className="grp" key={n}><h3>{n} · {a.length}</h3><ul>{a.map(item)}</ul></div>) : <p className="empty">Nothing open. Enjoy it.</p>)
        : (list.length ? <ul>{list.map(item)}</ul> : <p className="empty">Nothing here.</p>)}
    </div>
  );
}

const KC: Record<string, string> = { idea: "#FF4FA3", thought: "#3358FF", note: "#00B39B", french: "#FFB800" };

function Dump({ j, toast }: { j: Jarvis; toast: (s: string) => void }) {
  const [text, setText] = useState("");
  const [kind, setKind] = useState("idea");
  const [q, setQ] = useState("");
  const notes = j.data.notes
    .filter((n) => !q || `${n.title} ${n.body} ${n.tag}`.toLowerCase().includes(q.toLowerCase()))
    .sort((a, b) => Number(b.pinned) - Number(a.pinned) || b.created_at.localeCompare(a.created_at));
  return (
    <div className="dump">
      <form className="card cap2" onSubmit={(e) => {
        e.preventDefault();
        const v = text.trim();
        if (!v) return;
        if (kind === "todo") { j.addTask({ title: v.split("\n")[0].slice(0, 140) }); toast("Turned into a task"); }
        else { j.addNote(v, kind); toast("Saved to your brain"); }
        setText("");
      }}>
        <h2>Brain dump</h2>
        <p style={{ margin: "0 0 12px", opacity: 0.9 }}>Get it out of your head. Pick To-do and it becomes a task.</p>
        <textarea value={text} onChange={(e) => setText(e.target.value)} aria-label="Thought" placeholder="That idea you had at 3am..." />
        <div className="chips">
          {[["idea", "Idea"], ["thought", "Thought"], ["todo", "To-do"], ["note", "Note"], ["french", "French"]].map(([k, l]) => (
            <button key={k} type="button" aria-pressed={kind === k} onClick={() => setKind(k)}>{l}</button>
          ))}
        </div>
        <button className="btn">Save it</button>
      </form>
      <div>
        <div className="srch"><Icon name="search" /><input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search notes and ideas" aria-label="Search notes" /></div>
        <div className="notes">
          {notes.length ? notes.map((n) => (
            <div key={n.id} className={"note" + (n.pinned ? " pinned" : "")} style={{ ["--c" as string]: KC[n.tag] ?? "#FF8A1F" }}>
              {n.title && <b>{n.title}</b>}
              <p>{n.body}</p>
              <div className="nf">
                <span>{n.tag}</span>
                <button className="ico pn" onClick={() => j.updateNote(n, { pinned: !n.pinned })} aria-label={n.pinned ? "Unpin" : "Pin"}><Icon name="pin" /></button>
                <button className="ico" onClick={() => j.removeNote(n.id)} aria-label="Delete note"><Icon name="trash" /></button>
              </div>
            </div>
          )) : <p className="empty">Nothing saved yet. Dump your first thought.</p>}
        </div>
      </div>
    </div>
  );
}

function French({ data, onToggle, onDelete, onEdit, P, j, toast, fire }: Common & { j: Jarvis; toast: (s: string, b?: string) => void; fire: () => void }) {
  const [min, setMin] = useState(20);
  const [topic, setTopic] = useState("");
  const goals = data.tasks.filter((t) => t.project_id === "french" && !t.recur);
  const pc = goals.length ? goals.filter((t) => t.done).length / goals.length : 0;
  const wk = addDays(today(), -6);
  const days = new Set(data.sessions.map((s) => s.day));
  let streak = 0, k = today();
  if (!days.has(k)) k = addDays(k, -1);
  while (days.has(k)) { streak++; k = addDays(k, -1); }
  const vocab = data.notes.filter((n) => n.tag === "french");
  return (
    <>
      <div className="fr">
        <div className="card frh">
          <div className="big">
            <svg viewBox="0 0 150 150"><circle cx="75" cy="75" r="64" fill="none" stroke="rgba(255,255,255,.2)" strokeWidth="14" /><circle cx="75" cy="75" r="64" fill="none" stroke="var(--sun)" strokeWidth="14" strokeLinecap="round" strokeDasharray="402.1" strokeDashoffset={402.1 * (1 - pc)} style={{ transition: "stroke-dashoffset 1s" }} /></svg>
            <div><b>{Math.round(pc * 100)}%</b><small>A2 goals</small></div>
          </div>
          <div>
            <h2>Bonjour, Fera. A1 is done.</h2>
            <p style={{ margin: "8px 0 0", opacity: 0.9 }}>On to A2. Every session you log earns XP and feeds your streak.</p>
            <div className="frs">
              <div><b>{data.sessions.filter((s) => s.day >= wk).reduce((a, s) => a + s.minutes, 0)}</b>min this week</div>
              <div><b>{data.sessions.length}</b>sessions</div>
              <div><b>{streak}</b>days in a row</div>
            </div>
          </div>
        </div>
        <div className="card">
          <h2>Log a study session</h2>
          <form className="sform" onSubmit={async (e) => {
            e.preventDefault();
            const s = await j.addSession(min, topic.trim() || "Study session");
            if (s) { setTopic(""); toast("Session logged", `+${sessionXp(s)} XP`); fire(); }
          }}>
            <select value={min} onChange={(e) => setMin(+e.target.value)} aria-label="Minutes">{[10, 15, 20, 30, 45, 60].map((m) => <option key={m} value={m}>{m} min</option>)}</select>
            <input value={topic} onChange={(e) => setTopic(e.target.value)} placeholder="What did you study?" aria-label="Topic" />
            <button className="btn"><Icon name="plus" />Log</button>
          </form>
          <ul style={{ marginTop: 10 }}>
            {data.sessions.length ? data.sessions.slice(0, 6).map((s) => (
              <li key={s.id} className="task" style={{ ["--c" as string]: "var(--cobalt)" }}>
                <div className="tt"><b>{s.topic || "Study session"}</b><span className="meta">{dueLabel(s.day) === "Today" ? "Today" : parseDay(s.day).toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short" })} · {s.minutes} min</span></div>
                <span className="xp">+{sessionXp(s)}</span>
                <button className="ico del" onClick={() => j.removeSession(s.id)} aria-label="Delete session"><Icon name="trash" /></button>
              </li>
            )) : <li className="empty">No sessions yet. Three of them unlock the Bonjour badge.</li>}
          </ul>
        </div>
      </div>
      <div className="row2"><Duolingo j={j} toast={toast} /><Flashcards j={j} toast={toast} /></div>
      <div className="row2">
        <div className="card"><h2>A2 goals<span className="n">French project tasks</span></h2><ul>{sortOpen(data.tasks.filter((t) => t.project_id === "french")).map((t) => <TaskItem key={t.id} t={t} project={P(t.project_id)} hideProject onToggle={onToggle} onDelete={onDelete} onEdit={onEdit} />)}</ul></div>
        <div className="card">
          <h2>Vocabulary and corrections</h2>
          {vocab.length ? vocab.map((n) => <div className="when" key={n.id}><div className="tt"><b>{n.title}</b><span className="meta" style={{ whiteSpace: "pre-wrap" }}>{n.body}</span></div></div>) : <p className="empty">No vocabulary saved yet.</p>}
          <p className="lbl" style={{ margin: "10px 0 0" }}>Add more from Brain dump with the French tag.</p>
        </div>
      </div>
    </>
  );
}

function InstallHint() {
  const [show, setShow] = useState(false);
  useEffect(() => {
    const ios = /iphone|ipad|ipod/i.test(navigator.userAgent);
    const standalone = window.matchMedia("(display-mode: standalone)").matches || (navigator as unknown as { standalone?: boolean }).standalone;
    let dismissed = false;
    try { dismissed = localStorage.getItem("jarvis-install-dismissed") === "1"; } catch {}
    setShow(ios && !standalone && !dismissed);
  }, []);
  if (!show) return null;
  return (
    <div className="install">
      <Icon name="share" />
      <span>Install JARVIS: tap <b>Share</b>, then <b>Add to Home Screen</b>.</span>
      <button className="ico" aria-label="Dismiss" onClick={() => { setShow(false); try { localStorage.setItem("jarvis-install-dismissed", "1"); } catch {} }}><Icon name="x" /></button>
    </div>
  );
}

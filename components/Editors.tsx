"use client";
import { useState } from "react";
import { Sheet } from "./Sheet";
import { Icon } from "./Icon";
import { PALETTE } from "@/lib/logic";
import type { Jarvis } from "@/lib/useJarvis";
import type { Client, Priority, Project, Recur, Stage, Task } from "@/lib/types";

export function TaskEditor({ t, j, onClose }: { t: Task; j: Jarvis; onClose: () => void }) {
  const [title, setTitle] = useState(t.title);
  const [proj, setProj] = useState(t.project_id ?? "");
  const [pri, setPri] = useState<Priority>(t.priority);
  const [due, setDue] = useState(t.due ?? "");
  const [rec, setRec] = useState(t.recur ?? "");
  const color = j.data.projects.find((p) => p.id === proj)?.color;
  return (
    <Sheet title="Edit task" onClose={onClose} color={color}>
      <form className="sform2" onSubmit={async (e) => {
        e.preventDefault();
        if (!title.trim()) return;
        await j.patch("tasks", t.id, { title: title.trim(), project_id: proj || null, priority: pri, due: due || null, recur: (rec || null) as Recur }, "save that task");
        onClose();
      }}>
        <label>Task<input value={title} onChange={(e) => setTitle(e.target.value)} required /></label>
        <label>Project<select value={proj} onChange={(e) => setProj(e.target.value)}><option value="">Inbox</option>{j.data.projects.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select></label>
        <div className="two">
          <label>Priority<select value={pri} onChange={(e) => setPri(e.target.value as Priority)}><option value="low">Low · 10 XP</option><option value="med">Medium · 20 XP</option><option value="high">High · 40 XP</option></select></label>
          <label>Due<input type="date" value={due} onChange={(e) => setDue(e.target.value)} /></label>
        </div>
        <label>Repeat<select value={rec} onChange={(e) => setRec(e.target.value)}><option value="">No repeat</option><option value="daily">Daily</option><option value="weekdays">Weekdays</option><option value="weekly">Weekly</option></select></label>
        <div className="acts">
          <button type="button" className="btn ghost" onClick={async () => { await j.removeTask(t.id); onClose(); }}><Icon name="trash" />Delete</button>
          <button className="btn">Save</button>
        </div>
      </form>
    </Sheet>
  );
}

export function ProjectEditor({ p, j, onClose }: { p?: Project; j: Jarvis; onClose: () => void }) {
  const [name, setName] = useState(p?.name ?? "");
  const [color, setColor] = useState(p?.color ?? PALETTE[0]);
  const [status, setStatus] = useState(p?.status ?? "");
  const [desc, setDesc] = useState(p?.description ?? "");
  const [links, setLinks] = useState((p?.links ?? []).map((l) => (l.label ? `${l.label} | ${l.url}` : l.url)).join("\n"));
  const parseLinks = () => links.split("\n").map((l) => l.trim()).filter(Boolean).map((l) => {
    const [a, b] = l.includes("|") ? l.split("|").map((x) => x.trim()) : ["", l];
    return { label: a || undefined, url: b };
  }).filter((l) => /^https:\/\//.test(l.url));
  return (
    <Sheet title={p ? "Edit project" : "New project"} onClose={onClose} color={color}>
      <form className="sform2" onSubmit={async (e) => {
        e.preventDefault();
        if (!name.trim()) return;
        const row = { name: name.trim(), color, status: status.trim() || null, description: desc.trim() || null, links: parseLinks() };
        if (p) await j.patch("projects", p.id, row, "save that project");
        else await j.insert("projects", { id: crypto.randomUUID(), ...row, sort: j.data.projects.length + 1 }, "create that project");
        onClose();
      }}>
        <label>Name<input value={name} onChange={(e) => setName(e.target.value)} required /></label>
        <div className="lbl">Colour</div>
        <div className="swatches" role="radiogroup" aria-label="Colour">
          {PALETTE.map((c) => <button key={c} type="button" role="radio" aria-checked={color === c} aria-label={c} style={{ background: c }} onClick={() => setColor(c)} />)}
        </div>
        <label>Status<input value={status} onChange={(e) => setStatus(e.target.value)} placeholder="Where it stands right now" /></label>
        <label>Description<textarea value={desc} onChange={(e) => setDesc(e.target.value)} rows={3} /></label>
        <label>Links, one per line<textarea value={links} onChange={(e) => setLinks(e.target.value)} rows={3} placeholder="Site | https://example.com" /></label>
        <div className="acts">
          {p && <button type="button" className="btn ghost" onClick={async () => { await j.remove("projects", p.id, "delete that project"); onClose(); }}><Icon name="trash" />Delete</button>}
          <button className="btn">{p ? "Save" : "Create"}</button>
        </div>
        {p && <p className="lbl" style={{ margin: 0 }}>Deleting a project keeps its tasks. They move to Inbox.</p>}
      </form>
    </Sheet>
  );
}

export const STAGES: { id: Stage; label: string; color: string }[] = [
  { id: "lead", label: "Lead", color: "#8A7F8E" },
  { id: "quoted", label: "Quoted", color: "#FFB800" },
  { id: "paid", label: "Paid", color: "#00B39B" },
  { id: "delivered", label: "Delivered", color: "#3358FF" },
  { id: "lost", label: "Lost", color: "#FF5A4E" },
];

export function ClientEditor({ c, j, onClose }: { c?: Client; j: Jarvis; onClose: () => void }) {
  const [name, setName] = useState(c?.name ?? "");
  const [service, setService] = useState(c?.service ?? "");
  const [stage, setStage] = useState<Stage>(c?.stage ?? "lead");
  const [amount, setAmount] = useState(c?.amount != null ? String(c.amount) : "");
  const [note, setNote] = useState(c?.note ?? "");
  return (
    <Sheet title={c ? "Edit client" : "New client"} onClose={onClose} color={STAGES.find((s) => s.id === stage)?.color}>
      <form className="sform2" onSubmit={async (e) => {
        e.preventDefault();
        if (!name.trim()) return;
        const n = amount.replace(/[^\d.]/g, "");
        const row = { name: name.trim(), service: service.trim() || null, stage, amount: n ? Number(n) : null, note: note.trim() || null, updated_at: new Date().toISOString() };
        if (c) await j.patch("clients", c.id, row, "save that client");
        else await j.insert("clients", { id: crypto.randomUUID(), ...row, created_at: new Date().toISOString() }, "add that client");
        onClose();
      }}>
        <label>Client<input value={name} onChange={(e) => setName(e.target.value)} required /></label>
        <label>Service<input value={service} onChange={(e) => setService(e.target.value)} placeholder="Starter website, rebrand..." /></label>
        <div className="two">
          <label>Stage<select value={stage} onChange={(e) => setStage(e.target.value as Stage)}>{STAGES.map((s) => <option key={s.id} value={s.id}>{s.label}</option>)}</select></label>
          <label>Amount (₦)<input inputMode="numeric" value={amount} onChange={(e) => setAmount(e.target.value)} placeholder="165000" /></label>
        </div>
        <label>Note<textarea value={note} onChange={(e) => setNote(e.target.value)} rows={3} /></label>
        <div className="acts">
          {c && <button type="button" className="btn ghost" onClick={async () => { await j.remove("clients", c.id, "delete that client"); onClose(); }}><Icon name="trash" />Delete</button>}
          <button className="btn">{c ? "Save" : "Add client"}</button>
        </div>
      </form>
    </Sheet>
  );
}

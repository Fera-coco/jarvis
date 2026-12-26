"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import type { Session as AuthSession } from "@supabase/supabase-js";
import { supabase } from "./supabase";
import { BOX_DAYS, addDays, nextDue, today, XP } from "./logic";
import type { Card, Data, Note, Priority, Recur, Session, Task } from "./types";

const EMPTY: Data = { projects: [], tasks: [], notes: [], sessions: [], dates: [], habits: [], habitLogs: [], journal: [], clients: [], cards: [], duo: [], plan: [] };

// database table -> key in Data
export const TABLES = {
  projects: "projects",
  tasks: "tasks",
  notes: "notes",
  study_sessions: "sessions",
  important_dates: "dates",
  habits: "habits",
  habit_logs: "habitLogs",
  journal_entries: "journal",
  clients: "clients",
  cards: "cards",
  duolingo_daily: "duo",
  plan_cells: "plan",
} as const satisfies Record<string, keyof Data>;
export type Table = keyof typeof TABLES;
type Row = { id: string };

const ORDER: Record<Table, [string, boolean]> = {
  projects: ["sort", true],
  tasks: ["created_at", true],
  notes: ["created_at", false],
  study_sessions: ["created_at", false],
  important_dates: ["day", true],
  habits: ["sort", true],
  habit_logs: ["day", false],
  journal_entries: ["created_at", false],
  clients: ["created_at", true],
  cards: ["created_at", true],
  duolingo_daily: ["day", false],
  plan_cells: ["created_at", true],
};

export type Signal = { kind: "toast"; text: string; badge?: string } | { kind: "fire"; project: string | null };

export function useAuth() {
  const [session, setSession] = useState<AuthSession | null | undefined>(undefined);
  useEffect(() => {
    const sb = supabase();
    sb.auth.getSession().then(({ data }) => setSession(data.session));
    const { data } = sb.auth.onAuthStateChange((_e, s) => setSession(s));
    return () => data.subscription.unsubscribe();
  }, []);
  return session;
}

export function useJarvis(userId: string, emit: (s: Signal) => void) {
  const [data, setData] = useState<Data>(EMPTY);
  const [state, setState] = useState<"loading" | "ready" | "error">("loading");
  const [live, setLive] = useState(false);
  const mine = useRef(new Set<string>());
  const dataRef = useRef(data);
  dataRef.current = data;
  const emitRef = useRef(emit);
  emitRef.current = emit;
  const fail = (what: string) => emitRef.current({ kind: "toast", text: `Couldn't ${what}. Check your connection.` });

  const load = useCallback(async () => {
    const sb = supabase();
    const tables = Object.keys(TABLES) as Table[];
    const res = await Promise.all(tables.map((t) => sb.from(t).select("*").order(ORDER[t][0], { ascending: ORDER[t][1] }).limit(2000)));
    if (res.some((r) => r.error)) { setState("error"); return; }
    const next = { ...EMPTY } as Record<keyof Data, unknown[]>;
    tables.forEach((t, i) => { next[TABLES[t]] = res[i].data ?? []; });
    setData(next as unknown as Data);
    setState("ready");
  }, []);

  useEffect(() => {
    load();
    const sb = supabase();
    const ch = sb.channel("jarvis-" + userId);
    (Object.keys(TABLES) as Table[]).forEach((table) => {
      const k = TABLES[table];
      ch.on("postgres_changes", { event: "*", schema: "public", table, filter: `user_id=eq.${userId}` }, (payload) => {
        setData((prev) => {
          const list = prev[k] as unknown as Row[];
          if (payload.eventType === "DELETE") {
            const id = (payload.old as Row).id;
            return { ...prev, [k]: list.filter((x) => x.id !== id) };
          }
          const row = payload.new as Row;
          if (table === "tasks" && !mine.current.has(row.id)) {
            const t = row as unknown as Task;
            const old = prev.tasks.find((x) => x.id === t.id);
            if (old && !old.done && t.done && t.done_by === "claude") {
              emitRef.current({ kind: "toast", text: `Claude finished "${t.title}"`, badge: `+${XP[t.priority]} XP` });
              emitRef.current({ kind: "fire", project: t.project_id });
            } else if (!old && t.created_by === "claude") {
              emitRef.current({ kind: "toast", text: `Claude added "${t.title}"` });
            }
          }
          mine.current.delete(row.id);
          const exists = list.some((x) => x.id === row.id);
          return { ...prev, [k]: exists ? list.map((x) => (x.id === row.id ? row : x)) : [...list, row] };
        });
      });
    });
    ch.subscribe((status) => setLive(status === "SUBSCRIBED"));
    const onFocus = () => load();
    window.addEventListener("focus", onFocus);
    return () => { sb.removeChannel(ch); window.removeEventListener("focus", onFocus); };
  }, [userId, load]);

  const local = useCallback(<K extends keyof Data>(k: K, fn: (l: Data[K]) => Data[K]) => setData((p) => ({ ...p, [k]: fn(p[k]) })), []);

  // ---- generic optimistic writes ----
  const insert = useCallback(async <T extends Row>(table: Table, row: T, what = "save that") => {
    const k = TABLES[table];
    mine.current.add(row.id);
    local(k, (l) => [...(l as unknown as Row[]), row] as unknown as Data[typeof k]);
    const { error } = await supabase().from(table).insert(row);
    if (error) { local(k, (l) => (l as unknown as Row[]).filter((x) => x.id !== row.id) as unknown as Data[typeof k]); fail(what); return false; }
    return true;
  }, [local]);

  const patch = useCallback(async (table: Table, id: string, change: Record<string, unknown>, what = "update that") => {
    const k = TABLES[table];
    let before: Row | undefined;
    mine.current.add(id);
    local(k, (l) => (l as unknown as Row[]).map((x) => { if (x.id !== id) return x; before = x; return { ...x, ...change }; }) as unknown as Data[typeof k]);
    const { error } = await supabase().from(table).update(change).eq("id", id);
    if (error) { if (before) { const b = before; local(k, (l) => (l as unknown as Row[]).map((x) => (x.id === id ? b : x)) as unknown as Data[typeof k]); } fail(what); return false; }
    return true;
  }, [local]);

  const remove = useCallback(async (table: Table, id: string, what = "delete that") => {
    const k = TABLES[table];
    local(k, (l) => (l as unknown as Row[]).filter((x) => x.id !== id) as unknown as Data[typeof k]);
    const { error } = await supabase().from(table).delete().eq("id", id);
    if (error) { fail(what); load(); return false; }
    return true;
  }, [local, load]);

  // ---- tasks ----
  const addTask = useCallback(async (o: { title: string; project_id?: string | null; priority?: Priority; due?: string | null; recur?: Recur }) => {
    const row: Task = {
      id: crypto.randomUUID(), title: o.title, project_id: o.project_id ?? null, priority: o.priority ?? "med",
      due: o.due || null, recur: o.recur ?? null, done: false, done_by: null, done_at: null,
      created_by: "you", created_at: new Date().toISOString(), rollovers: 0,
    };
    await insert("tasks", row, "save that task");
    return row.id;
  }, [insert]);

  const toggleTask = useCallback(async (t: Task) => {
    const change = t.done ? { done: false, done_by: null, done_at: null } : { done: true, done_by: "you", done_at: new Date().toISOString() };
    const ok = await patch("tasks", t.id, change, "update that task");
    if (ok && !t.done && t.recur) await addTask({ title: t.title, project_id: t.project_id, priority: t.priority, due: nextDue(t.due, t.recur), recur: t.recur });
    return ok;
  }, [patch, addTask]);

  const rollover = useCallback(async (tasks: Task[]) => {
    const tm = addDays(today(), 1);
    await Promise.all(tasks.map((t) => patch("tasks", t.id, { due: tm, rollovers: (t.rollovers ?? 0) + 1 }, "move that task")));
  }, [patch]);

  // ---- notes, sessions ----
  const addNote = useCallback((body: string, tag: string, title = "") => {
    const row: Note = { id: crypto.randomUUID(), title, body, tag, pinned: false, created_at: new Date().toISOString() };
    return insert("notes", row, "save that note");
  }, [insert]);

  const addSession = useCallback(async (minutes: number, topic: string) => {
    const row: Session = { id: crypto.randomUUID(), subject: "French", topic, minutes, day: today(), created_at: new Date().toISOString() };
    return (await insert("study_sessions", row, "log that session")) ? row : null;
  }, [insert]);

  // ---- habits ----
  const toggleHabit = useCallback(async (habitId: string, day = today()) => {
    const existing = dataRef.current.habitLogs.find((l) => l.habit_id === habitId && l.day === day)?.id;
    if (existing) { await remove("habit_logs", existing, "undo that"); return false; }
    await insert("habit_logs", { id: crypto.randomUUID(), habit_id: habitId, day }, "tick that habit");
    return true;
  }, [insert, remove]);

  // ---- flashcards ----
  const reviewCard = useCallback((c: Card, knew: boolean) => {
    const box = knew ? Math.min(6, c.box + 1) : 1;
    return patch("cards", c.id, { box, due: addDays(today(), BOX_DAYS[box]), reviews: c.reviews + 1 }, "save that review");
  }, [patch]);

  return {
    data, state, live, reload: load, insert, patch, remove,
    addTask, toggleTask, rollover,
    removeTask: (id: string) => remove("tasks", id, "delete that task"),
    addNote,
    updateNote: (n: Note, change: Partial<Note>) => patch("notes", n.id, change, "update that note"),
    removeNote: (id: string) => remove("notes", id, "delete that note"),
    addSession,
    removeSession: (id: string) => remove("study_sessions", id, "delete that session"),
    toggleHabit, reviewCard,
  };
}

export type Jarvis = ReturnType<typeof useJarvis>;

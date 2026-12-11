"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import type { Session as AuthSession } from "@supabase/supabase-js";
import { supabase } from "./supabase";
import { nextDue, today, XP } from "./logic";
import type { Data, Note, Priority, Project, Recur, Session, Task, ImportantDate } from "./types";

const EMPTY: Data = { projects: [], tasks: [], notes: [], sessions: [], dates: [] };
type Tbl = "projects" | "tasks" | "notes" | "study_sessions" | "important_dates";
const KEY: Record<Tbl, keyof Data> = {
  projects: "projects",
  tasks: "tasks",
  notes: "notes",
  study_sessions: "sessions",
  important_dates: "dates",
};

export type Signal =
  | { kind: "toast"; text: string; badge?: string }
  | { kind: "fire"; project: string | null };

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
  const emitRef = useRef(emit);
  emitRef.current = emit;

  const load = useCallback(async () => {
    const sb = supabase();
    const [p, t, n, s, d] = await Promise.all([
      sb.from("projects").select("*").order("sort"),
      sb.from("tasks").select("*").order("created_at"),
      sb.from("notes").select("*").order("created_at", { ascending: false }),
      sb.from("study_sessions").select("*").order("created_at", { ascending: false }),
      sb.from("important_dates").select("*").order("day"),
    ]);
    const err = p.error || t.error || n.error || s.error || d.error;
    if (err) {
      setState("error");
      return;
    }
    setData({
      projects: (p.data ?? []) as Project[],
      tasks: (t.data ?? []) as Task[],
      notes: (n.data ?? []) as Note[],
      sessions: (s.data ?? []) as Session[],
      dates: (d.data ?? []) as ImportantDate[],
    });
    setState("ready");
  }, []);

  useEffect(() => {
    load();
    const sb = supabase();
    const ch = sb.channel("jarvis-" + userId);
    (Object.keys(KEY) as Tbl[]).forEach((table) => {
      ch.on("postgres_changes", { event: "*", schema: "public", table, filter: `user_id=eq.${userId}` }, (payload) => {
        const k = KEY[table];
        setData((prev) => {
          const list = prev[k] as { id: string }[];
          if (payload.eventType === "DELETE") {
            const id = (payload.old as { id: string }).id;
            return { ...prev, [k]: list.filter((x) => x.id !== id) };
          }
          const row = payload.new as { id: string };
          if (table === "tasks") {
            const t = row as unknown as Task;
            const old = (prev.tasks as Task[]).find((x) => x.id === t.id);
            if (!mine.current.has(t.id)) {
              if (old && !old.done && t.done && t.done_by === "claude") {
                emitRef.current({ kind: "toast", text: `Claude finished "${t.title}"`, badge: `+${XP[t.priority]} XP` });
                emitRef.current({ kind: "fire", project: t.project_id });
              } else if (!old && t.created_by === "claude") {
                emitRef.current({ kind: "toast", text: `Claude added "${t.title}"` });
              }
            }
            mine.current.delete(t.id);
          }
          const exists = list.some((x) => x.id === row.id);
          return { ...prev, [k]: exists ? list.map((x) => (x.id === row.id ? row : x)) : [...list, row] };
        });
      });
    });
    ch.subscribe((status) => setLive(status === "SUBSCRIBED"));
    const onFocus = () => load();
    window.addEventListener("focus", onFocus);
    return () => {
      sb.removeChannel(ch);
      window.removeEventListener("focus", onFocus);
    };
  }, [userId, load]);

  const fail = (what: string) => emitRef.current({ kind: "toast", text: `Couldn't ${what}. Check your connection.` });

  const patchLocal = <K extends keyof Data>(k: K, fn: (l: Data[K]) => Data[K]) =>
    setData((prev) => ({ ...prev, [k]: fn(prev[k]) }));

  const addTask = useCallback(
    async (o: { title: string; project_id?: string | null; priority?: Priority; due?: string | null; recur?: Recur }) => {
      const row: Task = {
        id: crypto.randomUUID(),
        title: o.title,
        project_id: o.project_id ?? null,
        priority: o.priority ?? "med",
        due: o.due || null,
        recur: o.recur ?? null,
        done: false,
        done_by: null,
        done_at: null,
        created_by: "you",
        created_at: new Date().toISOString(),
      };
      mine.current.add(row.id);
      patchLocal("tasks", (l) => [...l, row]);
      const { error } = await supabase().from("tasks").insert(row);
      if (error) {
        patchLocal("tasks", (l) => l.filter((x) => x.id !== row.id));
        fail("save that task");
      }
      return row.id;
    },
    []
  );

  const toggleTask = useCallback(async (t: Task) => {
    const now = new Date().toISOString();
    const patch = t.done
      ? { done: false, done_by: null, done_at: null }
      : { done: true, done_by: "you" as const, done_at: now };
    mine.current.add(t.id);
    patchLocal("tasks", (l) => l.map((x) => (x.id === t.id ? { ...x, ...patch } : x)));
    const { error } = await supabase().from("tasks").update(patch).eq("id", t.id);
    if (error) {
      patchLocal("tasks", (l) => l.map((x) => (x.id === t.id ? t : x)));
      fail("update that task");
      return false;
    }
    if (!t.done && t.recur) {
      await addTask({ title: t.title, project_id: t.project_id, priority: t.priority, due: nextDue(t.due, t.recur), recur: t.recur });
    }
    return true;
  }, [addTask]);

  const removeTask = useCallback(async (id: string) => {
    let old: Task | undefined;
    patchLocal("tasks", (l) => {
      old = l.find((x) => x.id === id);
      return l.filter((x) => x.id !== id);
    });
    const { error } = await supabase().from("tasks").delete().eq("id", id);
    if (error && old) {
      const o = old;
      patchLocal("tasks", (l) => [...l, o]);
      fail("delete that task");
    }
  }, []);

  const addNote = useCallback(async (body: string, tag: string, title = "") => {
    const row: Note = { id: crypto.randomUUID(), title, body, tag, pinned: false, created_at: new Date().toISOString() };
    patchLocal("notes", (l) => [row, ...l]);
    const { error } = await supabase().from("notes").insert(row);
    if (error) {
      patchLocal("notes", (l) => l.filter((x) => x.id !== row.id));
      fail("save that note");
    }
  }, []);

  const updateNote = useCallback(async (n: Note, patch: Partial<Note>) => {
    patchLocal("notes", (l) => l.map((x) => (x.id === n.id ? { ...x, ...patch } : x)));
    const { error } = await supabase().from("notes").update(patch).eq("id", n.id);
    if (error) {
      patchLocal("notes", (l) => l.map((x) => (x.id === n.id ? n : x)));
      fail("update that note");
    }
  }, []);

  const removeNote = useCallback(async (id: string) => {
    patchLocal("notes", (l) => l.filter((x) => x.id !== id));
    const { error } = await supabase().from("notes").delete().eq("id", id);
    if (error) {
      fail("delete that note");
      load();
    }
  }, [load]);

  const addSession = useCallback(async (minutes: number, topic: string) => {
    const row: Session = { id: crypto.randomUUID(), subject: "French", topic, minutes, day: today(), created_at: new Date().toISOString() };
    patchLocal("sessions", (l) => [row, ...l]);
    const { error } = await supabase().from("study_sessions").insert(row);
    if (error) {
      patchLocal("sessions", (l) => l.filter((x) => x.id !== row.id));
      fail("log that session");
      return null;
    }
    return row;
  }, []);

  const removeSession = useCallback(async (id: string) => {
    patchLocal("sessions", (l) => l.filter((x) => x.id !== id));
    const { error } = await supabase().from("study_sessions").delete().eq("id", id);
    if (error) {
      fail("delete that session");
      load();
    }
  }, [load]);

  return { data, state, live, reload: load, addTask, toggleTask, removeTask, addNote, updateNote, removeNote, addSession, removeSession };
}

export type Jarvis = ReturnType<typeof useJarvis>;

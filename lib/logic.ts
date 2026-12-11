import type { Data, Priority, Recur, Session, Task } from "./types";

export const XP: Record<Priority, number> = { low: 10, med: 20, high: 40 };
const RANK: Record<Priority, number> = { high: 0, med: 1, low: 2 };

export const fmt = (d: Date) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
export const parseDay = (s: string) => {
  const [y, m, d] = s.split("-").map(Number);
  return new Date(y, m - 1, d);
};
export const today = () => fmt(new Date());
export const addDays = (s: string, n: number) => {
  const d = parseDay(s);
  d.setDate(d.getDate() + n);
  return fmt(d);
};
export const doneDay = (t: Task) => (t.done_at ? fmt(new Date(t.done_at)) : null);

export const sessionXp = (s: Session) => 10 + Math.floor(s.minutes / 5);
export const taskXp = (t: Task) => XP[t.priority] ?? 20;

export function sortOpen(list: Task[]) {
  return [...list].sort((a, b) => {
    const da = a.due ?? "9999", db = b.due ?? "9999";
    if (da !== db) return da < db ? -1 : 1;
    return RANK[a.priority] - RANK[b.priority];
  });
}

export function nextDue(from: string | null, recur: Recur) {
  const base = from ?? today();
  let n = addDays(base, recur === "weekly" ? 7 : 1);
  if (recur === "weekdays") while ([0, 6].includes(parseDay(n).getDay())) n = addDays(n, 1);
  // never schedule into the past
  while (n < today()) n = addDays(n, recur === "weekly" ? 7 : 1);
  return n;
}

export function streakOf(days: Set<string>) {
  let s = 0;
  let k = today();
  if (!days.has(k)) k = addDays(k, -1);
  while (days.has(k)) {
    s++;
    k = addDays(k, -1);
  }
  return s;
}

export function stats(d: Data) {
  const done = d.tasks.filter((t) => t.done);
  const xp = done.reduce((a, t) => a + taskXp(t), 0) + d.sessions.reduce((a, s) => a + sessionXp(s), 0);
  let level = 1, need = 120, rem = xp;
  while (rem >= need) {
    rem -= need;
    level++;
    need = 120 + level * 30;
  }
  const days = new Set<string>([...done.map(doneDay).filter(Boolean) as string[], ...d.sessions.map((s) => s.day)]);
  return { xp, level, rem, need, streak: streakOf(days), done: done.length };
}

export function dueLabel(d: string | null) {
  if (!d) return "";
  const t = today();
  const short = (s: string, o: Intl.DateTimeFormatOptions) => parseDay(s).toLocaleDateString("en-GB", o);
  if (d < t) return "Overdue · " + short(d, { day: "numeric", month: "short" });
  if (d === t) return "Today";
  if (d === addDays(t, 1)) return "Tomorrow";
  return short(d, { weekday: "short", day: "numeric", month: "short" });
}

export function inkOn(hex: string) {
  const m = /^#([0-9a-f]{6})$/i.exec(hex || "");
  if (!m) return "#fff";
  const n = parseInt(m[1], 16);
  const r = n >> 16, g = (n >> 8) & 255, b = n & 255;
  return 0.299 * r + 0.587 * g + 0.114 * b > 170 ? "#1B1420" : "#fff";
}

export const safeUrl = (u: string) => (/^https:\/\//.test(u) ? u : null);

export const BADGES = [
  { id: "first", name: "First spark", desc: "Finish a task", icon: "spark", color: "#FF5A4E", test: (d: Data, s: ReturnType<typeof stats>) => s.done >= 1 },
  { id: "ten", name: "Ten down", desc: "Finish 10 tasks", icon: "check", color: "#00B39B", test: (_d: Data, s: ReturnType<typeof stats>) => s.done >= 10 },
  { id: "roll", name: "On a roll", desc: "3 day streak", icon: "flame", color: "#FF8A1F", test: (_d: Data, s: ReturnType<typeof stats>) => s.streak >= 3 },
  { id: "bonjour", name: "Bonjour", desc: "Log 3 French sessions", icon: "globe", color: "#3358FF", test: (d: Data) => d.sessions.length >= 3 },
  { id: "oc", name: "Open Call hero", desc: "Finish 5 Open Call tasks", icon: "trophy", color: "#FFB800", test: (d: Data) => d.tasks.filter((t) => t.done && t.project_id === "opencall").length >= 5 },
  { id: "duo", name: "Tag team", desc: "Claude finished a task", icon: "link", color: "#FF4FA3", test: (d: Data) => d.tasks.some((t) => t.done && t.done_by === "claude") },
  { id: "owl", name: "Night owl", desc: "Finish a task after midnight", icon: "moon", color: "#7CC520", test: (d: Data) => d.tasks.some((t) => t.done && t.done_at && new Date(t.done_at).getHours() < 4) },
] as const;

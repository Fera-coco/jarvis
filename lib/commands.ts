import { addDays, sessionXp, sortOpen, stats, taskXp, today } from "./logic";
import type { Jarvis } from "./useJarvis";
import type { Task, View } from "./types";

export interface Reply { say: string; done?: boolean }

const VIEWS: Record<string, View> = {
  home: "today", today: "today", dashboard: "today", projects: "projects", project: "projects", tasks: "tasks", task: "tasks",
  dump: "dump", notes: "dump", "brain dump": "dump", french: "french", life: "life", habits: "life", journal: "life", claude: "claude", assistant: "claude",
};

const pick = <T,>(a: T[]) => a[Math.floor(Math.random() * a.length)];
const ACK = ["Right away.", "Done.", "Consider it done.", "Of course."];

const words = (s: string) => s.toLowerCase().replace(/[^a-z0-9\s]/g, " ").split(/\s+/).filter((w) => w.length > 2);

// Best fuzzy match by shared words, so "mark the moodboard done" finds "Send DB Voyages rebrand moodboard"
export function match<T>(list: T[], text: string, get: (x: T) => string): T | undefined {
  const q = new Set(words(text).filter((w) => !["the", "and", "task", "mark", "done", "finished", "with", "for", "habit"].includes(w)));
  if (!q.size) return undefined;
  let best: T | undefined, score = 0;
  for (const x of list) {
    const w = words(get(x));
    const hit = w.filter((t) => q.has(t) || [...q].some((k) => k.length > 3 && (t.startsWith(k) || k.startsWith(t)))).length;
    const s = hit / Math.max(1, Math.min(q.size, w.length));
    if (hit > 0 && s > score) { score = s; best = x; }
  }
  return score >= 0.34 ? best : undefined;
}

function when(text: string) {
  if (/\btomorrow\b/.test(text)) return addDays(today(), 1);
  if (/\b(today|tonight)\b/.test(text)) return today();
  return null;
}

export async function run(raw: string, j: Jarvis, go: (v: View) => void): Promise<Reply | null> {
  const cased = raw.replace(/^(hey |ok |okay )?jarvis[,.!]?\s*/i, "").trim();
  const t = cased.toLowerCase();
  const d = j.data;
  if (!t) return { say: pick(["Yes, Fera?", "At your service.", "I'm listening."]) };

  // Navigation
  const nav = t.match(/^(?:open|go to|show(?: me)?|take me to)\s+(?:the\s+|my\s+)?([a-z ]+?)(?:\s+(?:tab|page|screen))?$/);
  if (nav && VIEWS[nav[1].trim()]) { go(VIEWS[nav[1].trim()]); return { say: pick(["Here you go.", "Opening it now."]), done: true }; }

  // Briefing
  if (/(what('?s| is| do i have)?\s*(on|due|up|planned)?\s*(for\s+)?today|brief me|morning brief|what('?s| is) next|my day)/.test(t)) {
    const due = sortOpen(d.tasks.filter((x) => !x.done && x.due && x.due <= today()));
    if (!due.length) return { say: "Nothing is due today. A clear runway. Pick one quest that moves you forward." };
    const top = [...due].sort((a, b) => ({ high: 0, med: 1, low: 2 }[a.priority] - { high: 0, med: 1, low: 2 }[b.priority])).slice(0, 3).map((x) => x.title);
    return { say: `You have ${due.length} thing${due.length === 1 ? "" : "s"} due. Top of the list: ${top.join("; ")}.` };
  }

  // Progress
  if (/(how am i doing|my (level|streak|xp|progress)|status report)/.test(t)) {
    const s = stats(d);
    return { say: `You're level ${s.level} with ${s.xp} XP, on a ${s.streak} day streak. ${s.need - s.rem} XP to the next level.` };
  }

  // Add a task. A project is only used when named: "add a task to post the reel for content"
  const addRe = [/^(?:add|create|new)\s+(?:a\s+)?task(?:\s+to)?\s+(.+)$/i, /^remind me to\s+(.+)$/i, /^i need to\s+(.+)$/i];
  const add = addRe.map((r) => cased.match(r)).find(Boolean);
  if (add) {
    let body = add[1];
    const due = when(body.toLowerCase());
    let proj;
    const pm = body.match(/\s+(?:for|in|under|on)\s+(?:the\s+|my\s+)?([\w' .-]+?)(?:\s+project)?$/i);
    if (pm) { proj = match(d.projects, pm[1], (p) => p.name); if (proj) body = body.slice(0, pm.index); }
    const title = body.replace(/\b(tomorrow|today|tonight)\b/gi, "").replace(/\s+/g, " ").trim();
    if (!title) return { say: "What should the task say?" };
    const nice = title.charAt(0).toUpperCase() + title.slice(1);
    await j.addTask({ title: nice, project_id: proj?.id ?? null, due, priority: /\b(urgent|important)\b/.test(t) ? "high" : "med" });
    return { say: `${pick(ACK)} Added "${nice}"${due ? (due === today() ? " for today" : " for tomorrow") : ""}${proj ? ` to ${proj.name}` : ""}.`, done: true };
  }

  // Finish a task
  const fin = t.match(/^(?:mark|tick|check off)\s+(.+?)\s+(?:as\s+)?(?:done|complete|finished)$/) || t.match(/^(?:i(?:'ve| have)?\s+)?(?:finished|completed|done with|did)\s+(.+)$/);
  if (fin) {
    const open = d.tasks.filter((x) => !x.done);
    const task = match<Task>(open, fin[1], (x) => x.title);
    if (task) {
      await j.toggleTask(task);
      return { say: `${pick(["Nicely done.", "Excellent work.", "Another one down."])} "${task.title}" is complete. Plus ${taskXp(task)} XP.`, done: true };
    }
    const habit = match(d.habits, fin[1], (h) => h.name);
    if (habit) { await j.toggleHabit(habit.id); return { say: `${habit.name}, ticked for today.`, done: true }; }
    return { say: `I couldn't find an open task matching "${fin[1]}".` };
  }

  // Log French
  const fr = t.match(/(?:log|i did|i studied|add)\s+(\d+)\s*(?:min(?:ute)?s?)\s+(?:of\s+)?french(?:\s+(.+))?/);
  if (fr) {
    const s = await j.addSession(Number(fr[1]), fr[2]?.replace(/^(on|about)\s+/, "") || "Study session");
    return { say: s ? `Logged ${fr[1]} minutes of French. Plus ${sessionXp(s)} XP. Très bien.` : "I couldn't log that session.", done: true };
  }

  // Notes and ideas
  const note = cased.match(/^(?:note|save|remember|idea|new idea|write down)[:,]?\s+(?:that\s+)?(.+)$/i);
  if (note) {
    await j.addNote(note[1].charAt(0).toUpperCase() + note[1].slice(1), /idea/.test(t) ? "idea" : "note");
    return { say: pick(["Saved to your brain.", "Noted.", "Filed away."]), done: true };
  }

  // Small talk
  if (/^(thank you|thanks)/.test(t)) return { say: pick(["Always a pleasure.", "Anytime, Fera."]) };
  if (/^(hello|hi|hey|good (morning|afternoon|evening))/.test(t)) return { say: "Hello, Fera. What shall we tackle?" };

  return null; // not a built-in command
}

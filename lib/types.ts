export type Priority = "low" | "med" | "high";
export type Recur = "daily" | "weekdays" | "weekly" | null;

export interface Project {
  id: string;
  name: string;
  color: string;
  status: string | null;
  description: string | null;
  links: { label?: string; url: string }[];
  sort: number;
}

export interface Task {
  id: string;
  title: string;
  project_id: string | null;
  priority: Priority;
  due: string | null;
  recur: Recur;
  done: boolean;
  done_by: "you" | "claude" | null;
  done_at: string | null;
  created_by: string;
  created_at: string;
  rollovers: number;
}

export interface Note {
  id: string;
  title: string | null;
  body: string;
  tag: string;
  pinned: boolean;
  created_at: string;
}

export interface Session {
  id: string;
  subject: string;
  topic: string | null;
  minutes: number;
  day: string;
  created_at: string;
}

export interface ImportantDate {
  id: string;
  title: string;
  day: string;
  kind: string | null;
}

export interface Habit {
  id: string;
  name: string;
  color: string;
  sort: number;
  archived: boolean;
}

export interface HabitLog {
  id: string;
  habit_id: string;
  day: string;
}

export interface Journal {
  id: string;
  day: string;
  mood: number | null;
  body: string;
  created_at: string;
}

export type Stage = "lead" | "quoted" | "paid" | "delivered" | "lost";
export interface Client {
  id: string;
  name: string;
  service: string | null;
  stage: Stage;
  amount: number | null;
  note: string | null;
  created_at: string;
  updated_at: string;
}

export interface Card {
  id: string;
  front: string;
  back: string;
  box: number;
  due: string;
  reviews: number;
}

export interface DuoDay {
  id: string;
  day: string;
  streak: number | null;
  total_xp: number | null;
  french_xp: number | null;
  start_french_xp: number | null;
  courses: { lang: string; title: string; xp: number }[];
  synced_at: string;
}

export interface PlanCell {
  id: string;
  year: number;
  area: number; // 0-7
  slot: number; // 8 = the area's name, 0-7 = its actions
  text: string;
  done: boolean;
  done_at: string | null;
  focus_month: string | null;
  task_id: string | null;
  created_at: string;
}

export interface Data {
  projects: Project[];
  tasks: Task[];
  notes: Note[];
  sessions: Session[];
  dates: ImportantDate[];
  habits: Habit[];
  habitLogs: HabitLog[];
  journal: Journal[];
  clients: Client[];
  cards: Card[];
  duo: DuoDay[];
  plan: PlanCell[];
}

export type View = "today" | "projects" | "tasks" | "dump" | "french" | "life" | "plan" | "claude";

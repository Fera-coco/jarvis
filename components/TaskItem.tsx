"use client";
import { Icon } from "./Icon";
import { dueLabel, taskXp, today } from "@/lib/logic";
import type { Project, Task } from "@/lib/types";

export function TaskItem({
  t, project, onToggle, onDelete, hideProject, onEdit,
}: {
  t: Task;
  project?: Project;
  onToggle: (t: Task, e: React.MouseEvent) => void;
  onDelete?: (id: string) => void;
  hideProject?: boolean;
  onEdit?: (t: Task) => void;
}) {
  const color = project?.color ?? "#8A7F8E";
  const dl = dueLabel(t.due);
  return (
    <li className={"task" + (t.done ? " done" : "")} style={{ ["--c" as string]: color }}>
      <button className="chk" onClick={(e) => onToggle(t, e)} aria-label={`${t.done ? "Mark not done" : "Mark done"}: ${t.title}`}>
        <Icon name="check" />
      </button>
      <div className="tt">
        {onEdit ? <button className="tedit" onClick={() => onEdit(t)} aria-label={`Edit task: ${t.title}`}><b>{t.title}</b></button> : <b>{t.title}</b>}
        <span className="meta">
          {!hideProject && (
            <span className="pj"><i />{project?.name ?? "Inbox"}</span>
          )}
          {dl && !t.done && <span className={t.due! < today() ? "late" : ""}>{dl}</span>}
          {t.recur && (
            <span className="pj"><Icon name="repeat" size={13} />{t.recur}</span>
          )}
          {!t.done && (t.rollovers ?? 0) >= 3 && <span className="late">moved {t.rollovers}x</span>}
          {t.done && t.done_by === "claude" && (
            <span className="by"><Icon name="spark" />by Claude</span>
          )}
        </span>
      </div>
      <span className="xp">+{taskXp(t)}</span>
      {onDelete && (
        <button className="ico del" onClick={() => onDelete(t.id)} aria-label={`Delete task: ${t.title}`}>
          <Icon name="trash" />
        </button>
      )}
    </li>
  );
}

"use client";
import { useState } from "react";
import { Icon } from "./Icon";
import { ClientEditor, STAGES } from "./Editors";
import { isWon, naira, XP_CLIENT } from "@/lib/logic";
import type { Jarvis } from "@/lib/useJarvis";
import type { Client } from "@/lib/types";

const TARGET = 10;
const FLOW = ["lead", "quoted", "paid", "delivered"] as const;

export function Pipeline({ j, toast }: { j: Jarvis; toast: (s: string, b?: string) => void }) {
  const [edit, setEdit] = useState<Client | "new" | null>(null);
  const cs = j.data.clients;
  const won = cs.filter((c) => isWon(c));
  const value = won.reduce((a, c) => a + (c.amount ?? 0), 0);
  const pc = Math.min(1, won.length / TARGET);

  const move = async (c: Client, dir: 1 | -1) => {
    const i = FLOW.indexOf(c.stage as (typeof FLOW)[number]);
    const to = FLOW[Math.max(0, Math.min(FLOW.length - 1, i + dir))];
    if (to === c.stage) return;
    const ok = await j.patch("clients", c.id, { stage: to, updated_at: new Date().toISOString() }, "move that client");
    if (ok && to === "paid" && c.stage !== "delivered" && c.amount !== 0) toast(`${c.name} paid. Nice one.`, `+${XP_CLIENT} XP`);
  };

  return (
    <div className="card pipe">
      <div className="pipehd">
        <div>
          <h2 style={{ marginBottom: 4 }}>Studio pipeline</h2>
          <p className="lbl" style={{ margin: 0 }}>{won.length} of {TARGET} paying clients{value ? ` · ${naira(value)} won` : ""} · +{XP_CLIENT} XP each</p>
        </div>
        <button className="btn" onClick={() => setEdit("new")}><Icon name="plus" />Client</button>
      </div>
      <div className="bar wide"><i style={{ width: pc * 100 + "%" }} /></div>
      <div className="cols">
        {FLOW.map((s) => {
          const st = STAGES.find((x) => x.id === s)!;
          const list = cs.filter((c) => c.stage === s);
          return (
            <div className="col" key={s} style={{ ["--c" as string]: st.color }}>
              <h3><i />{st.label}<span>{list.length}</span></h3>
              {list.length ? list.map((c) => (
                <div className="cc" key={c.id}>
                  <button className="cmain" onClick={() => setEdit(c)}>
                    <b>{c.name}</b>
                    <span>{[c.service, naira(c.amount)].filter(Boolean).join(" · ")}</span>
                  </button>
                  <div className="cmv">
                    <button className="ico" disabled={s === "lead"} onClick={() => move(c, -1)} aria-label={`Move ${c.name} back`}>‹</button>
                    <button className="ico" disabled={s === "delivered"} onClick={() => move(c, 1)} aria-label={`Move ${c.name} forward`}>›</button>
                  </div>
                </div>
              )) : <p className="empty">None yet</p>}
            </div>
          );
        })}
      </div>
      {cs.some((c) => c.stage === "lost") && <p className="lbl" style={{ margin: "10px 0 0" }}>{cs.filter((c) => c.stage === "lost").length} marked lost. Open a client to change its stage.</p>}
      {edit && <ClientEditor c={edit === "new" ? undefined : edit} j={j} onClose={() => setEdit(null)} />}
    </div>
  );
}

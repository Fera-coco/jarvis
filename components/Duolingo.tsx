"use client";
import { useState } from "react";
import { Icon } from "./Icon";
import { supabase } from "@/lib/supabase";
import type { Jarvis } from "@/lib/useJarvis";

export function Duolingo({ j, toast }: { j: Jarvis; toast: (s: string) => void }) {
  const [busy, setBusy] = useState(false);
  const latest = [...j.data.duo].sort((a, b) => (a.day < b.day ? 1 : -1))[0];
  const gained = latest?.french_xp != null && latest.start_french_xp != null ? latest.french_xp - latest.start_french_xp : 0;
  const others = (latest?.courses ?? []).filter((c) => c.lang !== "fr");

  async function sync() {
    setBusy(true);
    const { data, error } = await supabase().functions.invoke("duolingo", { body: {} });
    setBusy(false);
    if (error || !data?.ok) toast("Duolingo sync paused. Duolingo may have changed something on their side.");
    else { toast(data.gained_today ? `Synced. +${data.gained_today} French XP today` : "Synced. No new French XP yet today"); j.reload(); }
  }

  return (
    <div className="card duo">
      <div className="duohd">
        <h2>Duolingo</h2>
        <button className="btn" onClick={sync} disabled={busy}>{busy ? "Syncing..." : "Sync now"}</button>
      </div>
      {latest ? (
        <>
          <div className="duost">
            <div><Icon name="flame" size={22} /><b>{latest.streak ?? 0}</b><span>day streak</span></div>
            <div><b>{(latest.french_xp ?? 0).toLocaleString("en-GB")}</b><span>French XP</span></div>
            <div><b>+{gained}</b><span>today</span></div>
          </div>
          <p className="duon">
            New French XP on Duolingo is logged here as a study session, so it counts towards your JARVIS XP and streak.
            {others.length ? ` Also learning: ${others.map((c) => `${c.title} (${c.xp.toLocaleString("en-GB")} XP)`).join(", ")}.` : ""}
            {" "}Last synced {new Date(latest.synced_at).toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" })}.
          </p>
        </>
      ) : <p className="duon">Not synced yet. Tap Sync now.</p>}
    </div>
  );
}

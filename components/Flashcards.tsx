"use client";
import { useState } from "react";
import { Icon } from "./Icon";
import { today, XP_CARD } from "@/lib/logic";
import type { Jarvis } from "@/lib/useJarvis";

export function Flashcards({ j, toast }: { j: Jarvis; toast: (s: string, b?: string) => void }) {
  const [flip, setFlip] = useState(false);
  const [front, setFront] = useState("");
  const [back, setBack] = useState("");
  const [done, setDone] = useState(0);
  const due = j.data.cards.filter((c) => c.due <= today()).sort((a, b) => a.box - b.box);
  const card = due[0];
  const mastered = j.data.cards.filter((c) => c.box >= 5).length;

  const answer = async (knew: boolean) => {
    if (!card) return;
    setFlip(false);
    const ok = await j.reviewCard(card, knew);
    if (ok) { setDone((d) => d + 1); if (due.length === 1) toast("All caught up. Bravo.", `+${(done + 1) * XP_CARD} XP`); }
  };

  return (
    <div className="card flash">
      <h2><Icon name="globe" style={{ color: "var(--cobalt)" }} />Flashcards<span className="n">{due.length} due · {mastered} mastered</span></h2>
      {card ? (
        <>
          <button className={"fcard" + (flip ? " flip" : "")} onClick={() => setFlip(!flip)} aria-label={flip ? "Show English" : "Show French"}>
            <span className="side front"><small>English</small><b>{card.front}</b><em>Tap to see the French</em></span>
            <span className="side back"><small>Francais</small><b>{card.back}</b><em>Did you know it?</em></span>
          </button>
          <div className="acts">
            <button className="btn ghost" disabled={!flip} onClick={() => answer(false)}>Again</button>
            <button className="btn" disabled={!flip} onClick={() => answer(true)}>Got it · +{XP_CARD} XP</button>
          </div>
        </>
      ) : <p className="empty">{j.data.cards.length ? "Nothing due. Come back tomorrow, or add new cards." : "No cards yet. Add your first one below."}</p>}
      <form className="cform" onSubmit={(e) => {
        e.preventDefault();
        if (!front.trim() || !back.trim()) return;
        j.insert("cards", { id: crypto.randomUUID(), front: front.trim(), back: back.trim(), box: 1, due: today(), reviews: 0 }, "save that card");
        setFront(""); setBack(""); toast("Card added");
      }}>
        <input value={front} onChange={(e) => setFront(e.target.value)} placeholder="English" aria-label="English side" />
        <input value={back} onChange={(e) => setBack(e.target.value)} placeholder="Francais" aria-label="French side" />
        <button className="btn" aria-label="Add card"><Icon name="plus" /></button>
      </form>
    </div>
  );
}

"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { Icon } from "./Icon";
import { run } from "@/lib/commands";
import { supabase } from "@/lib/supabase";
import type { Jarvis } from "@/lib/useJarvis";
import type { View } from "@/lib/types";

interface SRResult { isFinal: boolean; 0: { transcript: string } }
interface SREvent { resultIndex: number; results: { length: number; [i: number]: SRResult } }
interface SR { lang: string; continuous: boolean; interimResults: boolean; onresult: ((e: SREvent) => void) | null; onerror: ((e: { error: string }) => void) | null; onend: (() => void) | null; start: () => void; stop: () => void; abort: () => void }

type Phase = "idle" | "wake" | "listening" | "thinking" | "speaking";

function britishVoice() {
  const vs = typeof speechSynthesis !== "undefined" ? speechSynthesis.getVoices() : [];
  const want = ["Daniel", "Arthur", "Google UK English Male", "Microsoft Ryan", "Oliver", "Malcolm"];
  for (const n of want) { const v = vs.find((x) => x.name.includes(n)); if (v) return v; }
  return vs.find((x) => x.lang === "en-GB") ?? vs.find((x) => x.lang.startsWith("en"));
}

export function JarvisVoice({ j, go, toast }: { j: Jarvis; go: (v: View) => void; toast: (s: string) => void }) {
  const [supported, setSupported] = useState(false);
  const [phase, setPhase] = useState<Phase>("idle");
  const [open, setOpen] = useState(false);
  const [heard, setHeard] = useState("");
  const [reply, setReply] = useState("");
  const [wake, setWake] = useState(false);
  const rec = useRef<SR | null>(null);
  const wakeRef = useRef(false);
  const phaseRef = useRef<Phase>("idle");
  const handleRef = useRef<(t: string) => void>(() => {});
  const jRef = useRef(j);
  jRef.current = j;
  const set = (p: Phase) => { phaseRef.current = p; setPhase(p); };

  useEffect(() => {
    const w = window as unknown as { SpeechRecognition?: unknown; webkitSpeechRecognition?: unknown };
    setSupported(Boolean(w.SpeechRecognition || w.webkitSpeechRecognition));
    if (typeof speechSynthesis !== "undefined") speechSynthesis.getVoices();
  }, []);

  const speak = useCallback((text: string) => new Promise<void>((res) => {
    setReply(text);
    if (typeof speechSynthesis === "undefined") { res(); return; }
    speechSynthesis.cancel();
    const u = new SpeechSynthesisUtterance(text);
    const v = britishVoice();
    if (v) { u.voice = v; u.lang = v.lang; } else u.lang = "en-GB";
    u.rate = 1.03; u.pitch = 0.92;
    u.onend = () => res(); u.onerror = () => res();
    set("speaking");
    speechSynthesis.speak(u);
    setTimeout(res, Math.min(15000, 1500 + text.length * 70)); // safety net if onend never fires
  }), []);

  const listen = useCallback((mode: "command" | "wake") => {
    const w = window as unknown as { SpeechRecognition?: new () => SR; webkitSpeechRecognition?: new () => SR };
    const C = w.SpeechRecognition || w.webkitSpeechRecognition;
    if (!C) return;
    try { rec.current?.abort(); } catch {}
    const s = new C();
    s.lang = "en-GB";
    s.continuous = mode === "wake";
    s.interimResults = true;
    let final = "";
    s.onresult = (e) => {
      let interim = "";
      for (let i = e.resultIndex; i < e.results.length; i++) {
        const r = e.results[i];
        if (r.isFinal) final += r[0].transcript + " "; else interim += r[0].transcript;
      }
      const text = (final + interim).trim();
      if (mode === "wake") {
        const m = text.match(/\b(?:hey\s+)?jarvis\b[,.!]?\s*(.*)$/i);
        if (m && (final || /jarvis\s*$/i.test(text))) {
          s.onend = null; try { s.abort(); } catch {}
          setOpen(true);
          handleRef.current(final ? m[0] : "jarvis");
        }
        return;
      }
      setHeard(text);
    };
    s.onerror = (e) => {
      if (e.error === "not-allowed" || e.error === "service-not-allowed") {
        wakeRef.current = false; setWake(false); set("idle");
        toast("Microphone access is off for JARVIS. Allow it in your browser settings.");
      }
    };
    s.onend = () => {
      if (mode === "command") {
        if (final.trim()) handleRef.current(final.trim());
        else if (phaseRef.current === "listening") { set(wakeRef.current ? "wake" : "idle"); if (wakeRef.current) setTimeout(() => listen("wake"), 300); }
      } else if (wakeRef.current && phaseRef.current === "wake") {
        setTimeout(() => wakeRef.current && listen("wake"), 300); // keep listening for "Jarvis"
      }
    };
    rec.current = s;
    try { s.start(); set(mode === "wake" ? "wake" : "listening"); } catch { set("idle"); }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);


  const handle = useCallback(async (text: string) => {
    setHeard(text);
    set("thinking");
    let out = await run(text, jRef.current, go).catch(() => null);
    if (!out) {
      // Not a built-in command: ask Claude, if the assistant is switched on
      try {
        const { data } = await supabase().auth.getSession();
        const r = await fetch("/api/assistant", {
          method: "POST",
          headers: { "Content-Type": "application/json", Authorization: `Bearer ${data.session?.access_token}` },
          body: JSON.stringify({ messages: [{ role: "user", content: text.replace(/^(hey )?jarvis[,.!]?\s*/i, "") + "\n\n(Reply in one or two short spoken sentences.)" }], localDate: new Date().toLocaleDateString("en-CA") }),
        });
        const jj = await r.json();
        out = r.ok ? { say: jj.text } : { say: "I only know my built-in commands for now. Try: what's due today, or add a task." };
        if (r.ok) jRef.current.reload();
      } catch { out = { say: "I couldn't reach my brain just now. Try again in a moment." }; }
    }
    await speak(out.say);
    const reply = /\?$/.test(out.say) && !out.done; // JARVIS asked a question: keep listening
    if (reply) { listen("command"); return; }
    set(wakeRef.current ? "wake" : "idle");
    if (wakeRef.current) setTimeout(() => listen("wake"), 400);
  }, [go, speak, listen]);
  handleRef.current = handle;

  const tap = () => {
    if (typeof speechSynthesis !== "undefined") speechSynthesis.speak(new SpeechSynthesisUtterance("")); // unlocks audio on iPhone
    setOpen(true);
    setHeard("");
    setReply("");
    if (!supported) { setReply("Voice isn't available in this browser. Try Safari or Chrome."); return; }
    listen("command");
  };

  const toggleWake = () => {
    const on = !wakeRef.current;
    wakeRef.current = on;
    setWake(on);
    try { localStorage.setItem("jarvis-wake", on ? "1" : "0"); } catch {}
    if (typeof speechSynthesis !== "undefined") speechSynthesis.speak(new SpeechSynthesisUtterance(""));
    if (on) { listen("wake"); speak("Listening. Just say Jarvis."); }
    else { try { rec.current?.abort(); } catch {} set("idle"); }
  };

  // Shortcut link: /#listen opens straight into listening (use it with a Siri Shortcut)
  useEffect(() => {
    if (window.location.hash === "#listen" && supported) {
      history.replaceState(null, "", "#today");
      setOpen(true);
      setReply("Tap the orb to talk. iPhone needs one tap before I can listen.");
    }
  }, [supported]);

  const close = () => { try { rec.current?.abort(); } catch {} if (typeof speechSynthesis !== "undefined") speechSynthesis.cancel(); setOpen(false); set(wakeRef.current ? "wake" : "idle"); if (wakeRef.current) setTimeout(() => listen("wake"), 300); };

  return (
    <>
      <button className={"jorb " + phase} onClick={tap} aria-label="Talk to JARVIS">
        <span className="core" /><span className="ring r1" /><span className="ring r2" />
        <Icon name="spark" size={22} />
      </button>
      {wake && !open && <div className="wakechip" role="status"><i />Say &ldquo;Jarvis&rdquo;</div>}
      {open && (
        <div className="jvo" role="dialog" aria-modal="true" aria-label="Talk to JARVIS">
          <div className="sc" onClick={close} />
          <div className="jbox">
            <button className="ico jx" onClick={close} aria-label="Close"><Icon name="x" /></button>
            <button className={"bigorb " + phase} onClick={phase === "listening" ? () => rec.current?.stop() : tap} aria-label={phase === "listening" ? "Stop listening" : "Talk"}>
              <span className="core" /><span className="ring r1" /><span className="ring r2" /><span className="ring r3" />
            </button>
            <p className="jstate">{{ idle: "Tap the orb and speak", wake: "Waiting for “Jarvis”", listening: "Listening...", thinking: "Thinking...", speaking: "JARVIS" }[phase]}</p>
            {heard && <p className="jheard">&ldquo;{heard}&rdquo;</p>}
            {reply && <p className="jreply">{reply}</p>}
            <div className="jtry">
              {["What's due today?", "Add a task to call Laurent tomorrow for studio", "Mark moodboard done", "Log 20 minutes of French", "How am I doing?", "Open Life"].map((s) => (
                <button key={s} onClick={() => { setOpen(true); handle(s); }}>{s}</button>
              ))}
            </div>
            {supported && (
              <button className={"btn" + (wake ? "" : " ghost")} onClick={toggleWake} style={{ width: "100%", marginTop: 12 }}>
                {wake ? "Hands-free is on. Tap to stop" : "Turn on hands-free: just say “Jarvis”"}
              </button>
            )}
          </div>
        </div>
      )}
    </>
  );
}

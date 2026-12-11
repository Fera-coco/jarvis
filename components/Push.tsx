"use client";
import { useEffect, useState } from "react";
import { Icon } from "./Icon";
import { supabase } from "@/lib/supabase";

function toBytes(b64: string) {
  const pad = "=".repeat((4 - (b64.length % 4)) % 4);
  const raw = atob((b64 + pad).replace(/-/g, "+").replace(/_/g, "/"));
  return Uint8Array.from(raw, (c) => c.charCodeAt(0));
}

type State = "checking" | "unsupported" | "install" | "off" | "on" | "blocked" | "busy";

export function Push() {
  const [st, setSt] = useState<State>("checking");
  const [msg, setMsg] = useState("");

  useEffect(() => {
    (async () => {
      const ios = /iphone|ipad|ipod/i.test(navigator.userAgent);
      const standalone = window.matchMedia("(display-mode: standalone)").matches || (navigator as unknown as { standalone?: boolean }).standalone;
      if (!("serviceWorker" in navigator) || !("PushManager" in window)) { setSt(ios && !standalone ? "install" : "unsupported"); return; }
      if (Notification.permission === "denied") { setSt("blocked"); return; }
      const reg = await navigator.serviceWorker.getRegistration();
      const sub = await reg?.pushManager.getSubscription();
      setSt(sub ? "on" : "off");
    })().catch(() => setSt("unsupported"));
  }, []);

  async function enable() {
    setSt("busy");
    setMsg("");
    try {
      const perm = await Notification.requestPermission();
      if (perm !== "granted") { setSt(perm === "denied" ? "blocked" : "off"); return; }
      const { data: k, error: ke } = await supabase().functions.invoke("push", { body: { action: "key" } });
      if (ke || !k?.publicKey) throw ke ?? new Error("no key");
      const reg = (await navigator.serviceWorker.getRegistration()) ?? (await navigator.serviceWorker.register("/sw.js"));
      await navigator.serviceWorker.ready;
      const sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: toBytes(k.publicKey) });
      const j = sub.toJSON() as { endpoint: string; keys: { p256dh: string; auth: string } };
      const { error } = await supabase().from("push_subscriptions").upsert({ endpoint: j.endpoint, p256dh: j.keys.p256dh, auth: j.keys.auth });
      if (error) throw error;
      setSt("on");
      setMsg("Reminders are on for this device.");
    } catch {
      setSt("off");
      setMsg("Couldn't turn reminders on. Try again.");
    }
  }

  async function disable() {
    setSt("busy");
    const reg = await navigator.serviceWorker.getRegistration();
    const sub = await reg?.pushManager.getSubscription();
    if (sub) { await supabase().from("push_subscriptions").delete().eq("endpoint", sub.endpoint); await sub.unsubscribe(); }
    setSt("off");
    setMsg("Reminders are off for this device.");
  }

  async function test() {
    const { error } = await supabase().functions.invoke("push", { body: { action: "test" } });
    setMsg(!error ? "Test sent. It should arrive in a few seconds." : "The test didn't send. Try turning reminders off and on.");
  }

  return (
    <div className="card push">
      <h2><Icon name="cal" style={{ color: "var(--sun)" }} />Reminders</h2>
      <p style={{ margin: "0 0 12px" }}>A nudge at 8am with what&apos;s due, a 6pm check-in on what&apos;s left, and an 8pm warning if your streak is at risk.</p>
      {st === "install" && <p className="lbl">On iPhone, reminders work once JARVIS is on your Home Screen. Tap Share, then Add to Home Screen, and open it from there.</p>}
      {st === "unsupported" && <p className="lbl">This browser can&apos;t receive reminders. Open JARVIS from your Home Screen app.</p>}
      {st === "blocked" && <p className="lbl">Notifications are blocked for JARVIS. Turn them on in your phone&apos;s Settings, under Notifications.</p>}
      <div className="acts" style={{ justifyContent: "flex-start" }}>
        {(st === "off" || st === "busy") && <button className="btn" disabled={st === "busy"} onClick={enable}>Turn on reminders</button>}
        {st === "on" && <><button className="btn" onClick={test}>Send a test</button><button className="btn ghost" onClick={disable}>Turn off</button></>}
      </div>
      {msg && <p className="lbl" role="status" style={{ margin: "10px 0 0" }}>{msg}</p>}
    </div>
  );
}

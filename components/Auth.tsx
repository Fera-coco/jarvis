"use client";
import { useState } from "react";
import { supabase } from "@/lib/supabase";

export function Auth() {
  const [mode, setMode] = useState<"in" | "up">("in");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [msg, setMsg] = useState("");
  const [busy, setBusy] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setMsg("");
    const sb = supabase();
    if (mode === "in") {
      const { error } = await sb.auth.signInWithPassword({ email, password });
      if (error) setMsg(error.message === "Email not confirmed" ? "Confirm your email first, then sign in here." : "That email and password don't match.");
    } else {
      const { data, error } = await sb.auth.signUp({ email, password, options: { emailRedirectTo: window.location.origin } });
      if (error) setMsg(/database error/i.test(error.message) ? "JARVIS is private to its owner." : error.message);
      else if (!data.session) setMsg("Check your inbox to confirm your email, then come back and sign in.");
    }
    setBusy(false);
  }

  return (
    <div className="auth">
      <div className="box">
        <div className="logo" aria-hidden="true" style={{ margin: 0 }}><b>J</b></div>
        <h1>{mode === "in" ? "Welcome back, Fera" : "Set up JARVIS"}</h1>
        <p className="lbl" style={{ margin: 0 }}>Your private command centre. Only you can get in.</p>
        <form onSubmit={submit}>
          <input type="email" autoComplete="email" placeholder="Email" aria-label="Email" value={email} onChange={(e) => setEmail(e.target.value)} required />
          <input type="password" autoComplete={mode === "in" ? "current-password" : "new-password"} placeholder="Password" aria-label="Password" minLength={8} value={password} onChange={(e) => setPassword(e.target.value)} required />
          <div className="err" role="status">{msg}</div>
          <button className="btn" disabled={busy}>{busy ? "One moment..." : mode === "in" ? "Sign in" : "Create my account"}</button>
        </form>
        <button className="sw" onClick={() => { setMode(mode === "in" ? "up" : "in"); setMsg(""); }}>
          {mode === "in" ? "First time? Create your account" : "Already set up? Sign in"}
        </button>
      </div>
    </div>
  );
}

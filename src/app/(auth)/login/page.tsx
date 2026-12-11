"use client";
import { useState } from "react";
import { api, Wordmark } from "@/components/ui";

export default function Login() {
  const [email, setEmail] = useState(""), [password, setPassword] = useState("");
  const [err, setErr] = useState<string | null>(null), [busy, setBusy] = useState(false);
  const submit = async (e: React.FormEvent) => {
    e.preventDefault(); setBusy(true); setErr(null);
    try {
      const r = await api("/api/auth/login", { body: { email, password } });
      const next = new URLSearchParams(location.search).get("next");
      location.href = next?.startsWith("/") ? next : r.user.adminRole !== "NONE" ? "/admin" : r.user.isAdvertiser ? "/business" : "/feed";
    } catch (e) { setErr(e instanceof Error ? e.message : "Couldn't sign in."); setBusy(false); }
  };
  return (
    <main className="auth">
      <form className="card stack-lg" onSubmit={submit}>
        <div><Wordmark /><h1 style={{ marginTop: 18, fontSize: 30 }}>Welcome back</h1></div>
        <div className="stack">
          <label className="field"><span>Email</span><input className="input" type="email" required autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} /></label>
          <label className="field"><span>Password</span><input className="input" type="password" required autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} /></label>
        </div>
        {err && <p className="notice bad" role="alert">{err}</p>}
        <button className="btn block" disabled={busy}>{busy ? "Signing in…" : "Sign in"}</button>
        <p className="small muted" style={{ textAlign: "center" }}>New to Adiverse? <a href="/register">Create an account</a></p>
      </form>
    </main>
  );
}

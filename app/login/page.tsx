"use client";

import Link from "next/link";
import { FormEvent, useState } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";

export default function LoginPage() {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setError("");
    const supabase = createClient();
    const { error } = await supabase.auth.signInWithPassword({ email: email.trim(), password });
    setBusy(false);
    if (error) { setError(error.message); return; }
    router.push("/admin/invitations");
    router.refresh();
  }

  return <main className="min-h-screen px-5 py-12"><div className="mx-auto max-w-md rounded-3xl border border-slate-200 bg-white p-8 shadow-sm"><Link href="/" className="text-sm font-semibold text-indigo-600">INTERVIEWIQ</Link><h1 className="mt-7 text-2xl font-bold text-slate-900">Sign in</h1><p className="mt-2 text-sm text-slate-500">Access your college placement workspace.</p><form onSubmit={handleSubmit} className="mt-7 space-y-4"><div><label htmlFor="email" className="text-sm font-medium text-slate-700">College email</label><input id="email" type="email" autoComplete="email" required value={email} onChange={e=>setEmail(e.target.value)} className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-3 text-sm outline-none focus:border-indigo-500"/></div><div><label htmlFor="password" className="text-sm font-medium text-slate-700">Password</label><input id="password" type="password" autoComplete="current-password" required value={password} onChange={e=>setPassword(e.target.value)} className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-3 text-sm outline-none focus:border-indigo-500"/></div>{error && <p role="alert" className="text-sm text-red-600">{error}</p>}<button disabled={busy} className="w-full rounded-xl bg-indigo-600 px-4 py-3 text-sm font-semibold text-white disabled:opacity-60">{busy ? "Signing in..." : "Sign in"}</button></form><p className="mt-6 text-sm text-slate-500">Invited as a student? <Link href="/signup" className="font-semibold text-indigo-600">Create your account</Link></p></div></main>;
}

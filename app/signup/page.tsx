"use client";

import Link from "next/link";
import { FormEvent, useState } from "react";
import { createClient } from "@/lib/supabase/client";

export default function SignupPage() {
  const [fullName,setFullName]=useState("");
  const [email,setEmail]=useState("");
  const [password,setPassword]=useState("");
  const [code,setCode]=useState("");
  const [message,setMessage]=useState("");
  const [error,setError]=useState("");
  const [busy,setBusy]=useState(false);

  async function handleSubmit(event:FormEvent<HTMLFormElement>) {
    event.preventDefault(); setBusy(true); setError(""); setMessage("");
    const supabase=createClient();
    const nextPath=`/invite?code=${encodeURIComponent(code.trim())}&name=${encodeURIComponent(fullName.trim())}`;
    const {error}=await supabase.auth.signUp({
      email:email.trim().toLowerCase(),
      password,
      options:{data:{full_name:fullName.trim()},emailRedirectTo:`${window.location.origin}/auth/callback?next=${encodeURIComponent(nextPath)}`}
    });
    setBusy(false);
    if(error){setError(error.message);return;}
    setMessage("Account request received. Check your email and confirm your address. After verification, you will return to INTERVIEWIQ to activate your student access.");
  }

  return <main className="min-h-screen px-5 py-12"><div className="mx-auto max-w-lg rounded-3xl border border-slate-200 bg-white p-8 shadow-sm"><Link href="/" className="text-sm font-semibold text-indigo-600">INTERVIEWIQ</Link><h1 className="mt-7 text-2xl font-bold text-slate-900">Student registration</h1><p className="mt-2 text-sm leading-6 text-slate-500">Registration is invitation-only. Use the college email address that received your invitation.</p><form onSubmit={handleSubmit} className="mt-7 space-y-4"><div><label htmlFor="name" className="text-sm font-medium text-slate-700">Full name</label><input id="name" required value={fullName} onChange={e=>setFullName(e.target.value)} className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-3 text-sm"/></div><div><label htmlFor="email" className="text-sm font-medium text-slate-700">College email</label><input id="email" type="email" required value={email} onChange={e=>setEmail(e.target.value)} className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-3 text-sm"/></div><div><label htmlFor="code" className="text-sm font-medium text-slate-700">Invitation code</label><input id="code" required autoComplete="off" value={code} onChange={e=>setCode(e.target.value)} className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-3 text-sm"/></div><div><label htmlFor="password" className="text-sm font-medium text-slate-700">Create password</label><input id="password" type="password" minLength={8} autoComplete="new-password" required value={password} onChange={e=>setPassword(e.target.value)} className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-3 text-sm"/><p className="mt-1 text-xs text-slate-400">Use at least 8 characters and follow your college account security guidance.</p></div>{error&&<p role="alert" className="text-sm text-red-600">{error}</p>}{message&&<p role="status" className="rounded-xl bg-emerald-50 p-3 text-sm leading-6 text-emerald-800">{message}</p>}<button disabled={busy} className="w-full rounded-xl bg-indigo-600 px-4 py-3 text-sm font-semibold text-white disabled:opacity-60">{busy?"Creating account...":"Create student account"}</button></form><p className="mt-6 text-sm text-slate-500">Already registered? <Link href="/login" className="font-semibold text-indigo-600">Sign in</Link></p></div></main>;
}

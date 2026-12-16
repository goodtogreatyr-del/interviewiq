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
    const { data: authData, error: signInError } = await supabase.auth.signInWithPassword({
      email: email.trim().toLowerCase(),
      password,
    });

    if (signInError || !authData.user) {
      setBusy(false);
      setError(signInError?.message ?? "We could not verify your account. Please try again.");
      return;
    }

    const { data: memberships, error: membershipError } = await supabase
      .from("college_memberships")
      .select("role")
      .eq("user_id", authData.user.id);

    setBusy(false);

    if (membershipError) {
      setError("We signed you in, but could not load your college access. Please contact your placement administrator.");
      return;
    }

    const roles = (memberships ?? []).map((membership) => membership.role);
    if (roles.includes("college_admin") || roles.includes("placement_head")) {
      router.push("/admin/invitations");
      router.refresh();
      return;
    }

    if (roles.includes("student")) {
      router.push("/student");
      router.refresh();
      return;
    }

    if (roles.includes("placement_staff")) {
      router.push("/workspace/overview");
      router.refresh();
      return;
    }

    setError("Your email is verified, but your college access has not been activated yet. Please complete your student invitation activation or contact your college placement team.");
  }

  return <main className="min-h-screen px-5 py-12"><div className="mx-auto max-w-md rounded-3xl border border-slate-200 bg-white p-8 shadow-sm"><Link href="/" className="text-sm font-semibold text-indigo-600">INTERVIEWIQ</Link><h1 className="mt-7 text-2xl font-bold text-slate-900">Sign in</h1><p className="mt-2 text-sm text-slate-500">Access your college placement workspace.</p><form onSubmit={handleSubmit} className="mt-7 space-y-4"><div><label htmlFor="email" className="text-sm font-medium text-slate-700">College email</label><input id="email" type="email" autoComplete="email" required value={email} onChange={e=>setEmail(e.target.value)} className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-3 text-sm outline-none focus:border-indigo-500"/></div><div><label htmlFor="password" className="text-sm font-medium text-slate-700">Password</label><input id="password" type="password" autoComplete="current-password" required value={password} onChange={e=>setPassword(e.target.value)} className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-3 text-sm outline-none focus:border-indigo-500"/></div>{error && <p role="alert" className="text-sm text-red-600">{error}</p>}<button disabled={busy} className="w-full rounded-xl bg-indigo-600 px-4 py-3 text-sm font-semibold text-white disabled:opacity-60">{busy ? "Signing in..." : "Sign in"}</button></form><p className="mt-6 text-sm text-slate-500">Invited as a student? <Link href="/signup" className="font-semibold text-indigo-600">Create your account</Link></p></div></main>;
}

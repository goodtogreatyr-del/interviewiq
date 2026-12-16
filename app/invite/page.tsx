"use client";

import Link from "next/link";
import { FormEvent, useState } from "react";
import { useSearchParams } from "next/navigation";
import { createClient } from "@/lib/supabase/client";

export default function RedeemInvitationPage() {
  const params=useSearchParams();
  const [code,setCode]=useState(params.get("code")??"");
  const [name,setName]=useState(params.get("name")??"");
  const [specialization,setSpecialization]=useState("Finance");
  const [admissionYear,setAdmissionYear]=useState("");
  const [message,setMessage]=useState("");
  const [error,setError]=useState("");
  const [busy,setBusy]=useState(false);

  async function handleSubmit(event:FormEvent<HTMLFormElement>) {
    event.preventDefault();setBusy(true);setError("");setMessage("");
    const supabase=createClient();
    const {data:authData}=await supabase.auth.getUser();
    if(!authData.user){setBusy(false);setError("Please sign in with the verified college email address first.");return;}
    const {error}=await supabase.rpc("redeem_student_invitation",{
      p_invitation_code:code.trim(),
      p_full_name:name.trim(),
      p_specialization:specialization,
      p_admission_year:admissionYear?Number(admissionYear):null
    });
    setBusy(false);
    if(error){setError(error.message);return;}
    setMessage("Your student invitation has been activated. Your college membership and student profile are now created. You can sign in to continue.");
  }

  return <main className="min-h-screen px-5 py-12"><div className="mx-auto max-w-lg rounded-3xl border border-slate-200 bg-white p-8 shadow-sm"><Link href="/" className="text-sm font-semibold text-indigo-600">INTERVIEWIQ</Link><h1 className="mt-7 text-2xl font-bold text-slate-900">Activate student access</h1><p className="mt-2 text-sm text-slate-500">Your email must be verified and must match the address invited by your college.</p><form onSubmit={handleSubmit} className="mt-7 space-y-4"><div><label htmlFor="code" className="text-sm font-medium text-slate-700">Invitation code</label><input id="code" required value={code} onChange={e=>setCode(e.target.value)} className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-3 text-sm"/></div><div><label htmlFor="name" className="text-sm font-medium text-slate-700">Full name</label><input id="name" required value={name} onChange={e=>setName(e.target.value)} className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-3 text-sm"/></div><div><label htmlFor="specialization" className="text-sm font-medium text-slate-700">MBA specialization</label><select id="specialization" value={specialization} onChange={e=>setSpecialization(e.target.value)} className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-3 text-sm"><option>Finance</option><option>Marketing</option><option>Human Resources</option><option>Operations</option><option>Business Analytics</option><option>Strategy & Consulting</option></select></div><div><label htmlFor="year" className="text-sm font-medium text-slate-700">Admission year (optional)</label><input id="year" type="number" min="2000" max="2100" value={admissionYear} onChange={e=>setAdmissionYear(e.target.value)} className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-3 text-sm"/></div>{error&&<p role="alert" className="text-sm text-red-600">{error}</p>}{message&&<p role="status" className="rounded-xl bg-emerald-50 p-3 text-sm text-emerald-800">{message}</p>}<button disabled={busy} className="w-full rounded-xl bg-indigo-600 px-4 py-3 text-sm font-semibold text-white disabled:opacity-60">{busy?"Activating...":"Activate student access"}</button></form><p className="mt-6 text-sm text-slate-500">Need to sign in first? <Link href="/login" className="font-semibold text-indigo-600">Sign in</Link></p></div></main>;
}

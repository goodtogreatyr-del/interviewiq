"use client";

import { FormEvent,useState } from "react";
import { createClient } from "@/lib/supabase/client";

type College={id:string;name:string};
export default function InvitationManager({colleges}:{colleges:College[]}) {
  const [collegeId,setCollegeId]=useState(colleges[0]?.id??"");
  const [email,setEmail]=useState("");
  const [code,setCode]=useState("");
  const [expires,setExpires]=useState("");
  const [error,setError]=useState("");
  const [busy,setBusy]=useState(false);

  async function handleSubmit(event:FormEvent<HTMLFormElement>) {
    event.preventDefault();setBusy(true);setError("");setCode("");setExpires("");
    const supabase=createClient();
    const {data,error}=await supabase.rpc("create_student_invitation",{
      p_college_id:collegeId,p_email:email.trim().toLowerCase(),p_expires_in_days:7
    });
    setBusy(false);
    if(error){setError(error.message);return;}
    const row=Array.isArray(data)?data[0]:data;
    if(!row?.invitation_code){setError("The invitation was created but no code was returned. Contact the system administrator before retrying.");return;}
    setCode(row.invitation_code);
    setExpires(row.expires_at);
    setEmail("");
  }

  return <section className="mt-7 rounded-2xl border border-slate-200 bg-white p-6 shadow-sm"><h2 className="text-lg font-bold text-slate-900">Create a student invitation</h2><form onSubmit={handleSubmit} className="mt-5 space-y-4"><div><label htmlFor="college" className="text-sm font-medium text-slate-700">College</label><select id="college" value={collegeId} onChange={e=>setCollegeId(e.target.value)} className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-3 text-sm">{colleges.map(c=><option key={c.id} value={c.id}>{c.name}</option>)}</select></div><div><label htmlFor="email" className="text-sm font-medium text-slate-700">Student college email</label><input id="email" type="email" required value={email} onChange={e=>setEmail(e.target.value)} placeholder="student@college.edu" className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-3 text-sm"/></div><button disabled={busy||!collegeId} className="rounded-xl bg-indigo-600 px-5 py-3 text-sm font-semibold text-white disabled:opacity-60">{busy?"Creating invitation...":"Generate invitation code"}</button></form>{error&&<p role="alert" className="mt-4 text-sm text-red-600">{error}</p>}{code&&<div className="mt-6 rounded-xl border border-emerald-200 bg-emerald-50 p-4"><p className="text-sm font-semibold text-emerald-900">Invitation created</p><p className="mt-2 break-all rounded-lg bg-white p-3 font-mono text-sm text-slate-900">{code}</p><button type="button" onClick={()=>navigator.clipboard.writeText(code)} className="mt-3 rounded-lg border border-emerald-300 px-3 py-2 text-xs font-semibold text-emerald-900">Copy invitation code</button><p className="mt-3 text-xs text-emerald-800">Expires: {new Date(expires).toLocaleString()}</p><p className="mt-2 text-xs leading-5 text-emerald-800">This code is shown only now. Share it privately with the invited student and remind them to register using the exact invited email address.</p></div>}</section>;
}

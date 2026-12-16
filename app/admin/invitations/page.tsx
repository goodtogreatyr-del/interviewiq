import Link from "next/link";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import InvitationManager from "./invitation-manager";

type MembershipRow={college_id:string;role:string;colleges:{name:string}|{name:string}[]|null};

export default async function AdminInvitationsPage() {
  const supabase=await createClient();
  const {data:{user}}=await supabase.auth.getUser();
  if(!user) redirect("/login");
  const {data,error}=await supabase.from("college_memberships").select("college_id,role,colleges(name)").eq("user_id",user.id).in("role",["college_admin","placement_head"]);
  const memberships=(data??[]) as MembershipRow[];
  const colleges=memberships.map(row=>({id:row.college_id,name:Array.isArray(row.colleges)?row.colleges[0]?.name??"College":row.colleges?.name??"College"}));
  return <main className="min-h-screen px-5 py-10"><div className="mx-auto max-w-3xl"><Link href="/" className="text-sm font-semibold text-indigo-600">INTERVIEWIQ</Link><header className="mt-7 flex flex-wrap items-start justify-between gap-4"><div><h1 className="text-3xl font-bold text-slate-900">Student invitations</h1><p className="mt-2 text-sm text-slate-500">Invite students using their college email. Invitation codes are displayed once; share them securely with the intended student.</p></div><Link href="/workspace/overview" className="inline-flex items-center rounded-xl bg-indigo-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-indigo-700">Open placement dashboard</Link></header>{error&&<p className="mt-5 rounded-xl bg-amber-50 p-4 text-sm text-amber-800">We could not load your college membership. Please check your account permissions.</p>}{colleges.length? <InvitationManager colleges={colleges}/> : <div className="mt-7 rounded-2xl border border-slate-200 bg-white p-6"><h2 className="font-semibold text-slate-900">No placement administrator membership found</h2><p className="mt-2 text-sm leading-6 text-slate-500">Your account must first be assigned the college_admin or placement_head role by an authorized database administrator. Student self-selection of a college is not allowed.</p></div>}<p className="mt-8"><Link href="/login" className="text-sm font-semibold text-slate-500">Return to sign-in</Link></p></div></main>;
}

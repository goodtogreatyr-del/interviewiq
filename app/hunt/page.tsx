import Link from "next/link";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import HuntClient, { type SavedContact } from "./hunt-client";

export const dynamic = "force-dynamic";

export default async function HuntPage() {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect("/login");

  const { data: memberships } = await supabase.from("college_memberships").select("college_id, role").eq("user_id", user.id);
  const team = (memberships ?? []).filter((m) => ["college_admin", "placement_head", "placement_staff"].includes(m.role as string));
  if (!team.length) redirect("/");
  const collegeId = team[0].college_id as string;
  const isLeader = team.some((m) => m.role === "college_admin" || m.role === "placement_head");

  const [settings, contacts, college] = await Promise.all([
    supabase.from("hunt_settings").select("apollo_key_enc, key_hint").eq("college_id", collegeId).maybeSingle(),
    supabase
      .from("hunt_contacts")
      .select("id, apollo_person_id, full_name, title, company, linkedin_url, email, phone, phone_status, phone_request_id, ai_score, ai_note, ai_draft, created_at")
      .eq("college_id", collegeId)
      .order("created_at", { ascending: false })
      .limit(1000),
    supabase.from("colleges").select("name").eq("id", collegeId).maybeSingle(),
  ]);

  return (
    <main className="min-h-screen bg-[#f6f7fb] px-4 py-8 md:px-10">
      <div className="mx-auto max-w-6xl">
        <Link href="/" className="text-sm font-semibold text-indigo-600">← All stacks</Link>
        <div className="mt-3 text-xs font-bold uppercase tracking-[0.2em] text-amber-600">Placement Hunt</div>
        <h1 className="mt-1 text-2xl font-extrabold tracking-tight text-slate-900 md:text-3xl">Find companies and HR heads to bring on campus</h1>
        <p className="mt-1 max-w-2xl text-sm text-slate-500">{(college.data?.name as string | undefined) ?? "Your college"} · contacts you reveal are saved here for your college only.</p>
        <HuntClient
          isLeader={isLeader}
          keyHint={(settings.data?.key_hint as string | null | undefined) ?? null}
          hasKey={Boolean(settings.data?.apollo_key_enc)}
          initialSaved={(contacts.data ?? []) as SavedContact[]}
        />
      </div>
    </main>
  );
}

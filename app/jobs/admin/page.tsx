import Link from "next/link";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import AdminClient from "./admin-client";
import HealthPanel from "@/components/health-panel";
import InterviewerSetting from "@/components/interviewer-setting";
import VideoAccessPanel from "@/components/video-access-panel";
import { getHealthSnapshot } from "@/lib/health/server";

export const dynamic = "force-dynamic";

// Asks OpenAI whether this account may use the full-video model. Looking a model up is free.
async function deepModelReady(): Promise<boolean | null> {
  if (!process.env.OPENAI_API_KEY) return false;
  try {
    const response = await fetch("https://api.openai.com/v1/models/gpt-6.3-astra", {
      headers: { Authorization: `Bearer ${process.env.OPENAI_API_KEY}` }, cache: "no-store", signal: AbortSignal.timeout(5000),
    });
    return response.ok ? true : response.status === 404 || response.status === 403 ? false : null;
  } catch {
    return null;
  }
}

export default async function JobsAdminPage() {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect("/login");
  const { data: memberships } = await supabase.from("college_memberships").select("role").eq("user_id", user.id);
  const roles = (memberships ?? []).map((m) => m.role as string);
  const isLeader = roles.includes("college_admin") || roles.includes("placement_head");
  const isTeam = isLeader || roles.includes("placement_staff");
  if (!isTeam) redirect("/");

  if (isLeader) await supabase.rpc("jobs_init"); // creates settings and the four actor slots on first visit

  // The whole technical setup lives on this page, so system health and the tech helper belong here too.
  const { data: ownMembership } = await supabase.from("college_memberships").select("college_id").eq("user_id", user.id).limit(1).maybeSingle();
  const collegeId = (ownMembership?.college_id as string | undefined) ?? "";
  const snapshot = collegeId ? await getHealthSnapshot(supabase, collegeId) : null;

  const [deepReady, { data: college }] = await Promise.all([
    deepModelReady(),
    supabase.from("colleges").select("interviewer_persona").eq("id", collegeId || "00000000-0000-0000-0000-000000000000").maybeSingle(),
  ]);

  return (
    <main className="min-h-screen bg-[#f6f7fb] px-4 py-8 md:px-10">
      <div className="mx-auto max-w-5xl">
        <div className="flex items-center justify-between gap-3 pt-10 lg:pt-0 lg:pr-24 2xl:pr-0">
          <Link href="/" className="text-sm font-semibold text-slate-500 hover:text-indigo-600">← All apps</Link>
          <Link href="/jobs/analytics" className="rounded-full bg-indigo-600 px-4 py-2 text-sm font-semibold text-white hover:bg-indigo-700">Student activity →</Link>
        </div>
        <h1 className="mt-5 text-2xl font-extrabold tracking-tight text-slate-900">Job Search setup</h1>
        <p className="mt-1 text-sm text-slate-500">
          Students search for the roles they want. Here you set the limits, choose the portals and switch the student board on.
          {!isLeader && " You have view-only access."}
        </p>
        <AdminClient canEdit={isLeader} />

        {collegeId && <InterviewerSetting collegeId={collegeId} current={(college?.interviewer_persona as string | undefined) ?? "female"} canEdit={isLeader} />}

        {collegeId && <VideoAccessPanel collegeId={collegeId} canEdit={isLeader} deepReady={deepReady} />}

        {snapshot && (
          <section id="system-health" className="mt-12 scroll-mt-6 border-t border-slate-200 pt-10">
            <h2 className="text-xl font-extrabold tracking-tight text-slate-900">System health and tech help</h2>
            <p className="mt-1 text-sm text-slate-500">Live status of the whole platform, the errors it recorded, and step-by-step fixes. Ask Techie Hustle whenever something looks wrong.</p>
            <div className="mt-5"><HealthPanel snapshot={snapshot} collegeId={collegeId} canManage={isLeader} /></div>
          </section>
        )}
      </div>
    </main>
  );
}

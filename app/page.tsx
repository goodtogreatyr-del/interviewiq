import Link from "next/link";
import { redirect } from "next/navigation";
import { Award, Briefcase, Building2, GraduationCap, Lock, Megaphone } from "lucide-react";
import { createClient } from "@/lib/supabase/server";
import { PLATFORM_NAME, PLATFORM_TAGLINE } from "@/lib/platform";

export const dynamic = "force-dynamic";

type Card = {
  title: string;
  text: string;
  icon: React.ReactNode;
  href: string | null;
  badge?: string;
  cta: string;
  tone: string;
};

// Home hub: after sign-in everyone lands here and picks an app. INTERVIEWIQ is one app among several.
export default async function Home() {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect("/login");

  const { data: memberships } = await supabase.from("college_memberships").select("role").eq("user_id", user.id);
  const roles = (memberships ?? []).map((membership) => membership.role as string);
  const isLeader = roles.includes("college_admin") || roles.includes("placement_head");
  const isTeam = isLeader || roles.includes("placement_staff");
  const isStudent = roles.includes("student");
  if (!isTeam && !isStudent) redirect("/login");

  const { data: status } = await supabase.rpc("jobs_board_status");
  const jobsOpen = Boolean((status as { open?: boolean } | null)?.open);

  const cards: Card[] = [
    {
      title: "Interview Stack",
      text: isStudent && !isTeam
        ? "Practice HR and domain interviews by voice or video with an AI interviewer, then see your growth, your video analysis and what to fix."
        : "Interview practice results, video interviews with on-camera analysis, student growth, batch-wise gaps and the placement Copilot.",
      icon: <GraduationCap size={26} />,
      href: isTeam ? "/workspace/overview" : "/student",
      cta: "Open INTERVIEWIQ",
      tone: "bg-indigo-600"
    },
    {
      title: "Job Search Stack",
      text: isTeam
        ? "See which roles students search for, set the daily search limits and choose the job portals."
        : "Fresh jobs from Naukri, LinkedIn and more, filtered for you. Apply in one click.",
      icon: <Briefcase size={26} />,
      href: isTeam ? "/jobs/admin" : jobsOpen ? "/jobs" : null,
      badge: !isTeam && !jobsOpen ? "Coming soon" : undefined,
      cta: isTeam ? "Manage job search" : "Browse jobs",
      tone: "bg-emerald-600"
    },
    {
      title: isTeam ? "Campus Job Board" : "Opportunity Hub",
      text: isTeam
        ? "Post the jobs your team sources: paste or upload the JD, check the details, push to students, receive applications and email them to employers."
        : "Jobs your placement team found for you. Apply with the right CV, make a CV for the job, and track every application.",
      icon: <Megaphone size={26} />,
      href: isTeam ? "/board" : "/opportunities",
      cta: isTeam ? "Open Campus Job Board" : "See opportunities",
      tone: "bg-violet-600"
    },
    ...(isTeam
      ? [{
          title: "Placement Hunt",
          text: "Search companies and HR executives to onboard for campus placements.",
          icon: <Building2 size={26} />,
          href: "/hunt",
          cta: "Open Placement Hunt",
          tone: "bg-amber-600"
        } satisfies Card]
      : []),
    {
      title: "International Certifications",
      text: "Upskill with globally recognised certifications picked for your career track.",
      icon: <Award size={26} />,
      href: null,
      badge: "Coming soon",
      cta: "Coming soon",
      tone: "bg-fuchsia-600"
    }
  ];

  return (
    <main className="min-h-screen bg-[#f6f7fb] px-5 py-14 md:px-10">
      <div className="mx-auto max-w-5xl">
        <div className="text-xs font-bold uppercase tracking-[0.2em] text-indigo-600">{PLATFORM_NAME}</div>
        <h1 className="mt-3 text-3xl font-extrabold tracking-tight text-slate-900 md:text-4xl">What would you like to do today?</h1>
        <p className="mt-2 max-w-2xl text-sm text-slate-500 md:text-base">{PLATFORM_TAGLINE}</p>

        <div className="mt-10 grid gap-5 sm:grid-cols-2">
          {cards.map((card) => {
            const inner = (
              <>
                <div className="flex items-start justify-between">
                  <div className={`grid h-12 w-12 place-items-center rounded-2xl text-white ${card.tone} ${card.href ? "" : "opacity-60"}`}>{card.icon}</div>
                  {card.badge && (
                    <span className="inline-flex items-center gap-1 rounded-full bg-slate-100 px-3 py-1 text-xs font-semibold text-slate-500"><Lock size={12} /> {card.badge}</span>
                  )}
                </div>
                <h2 className="mt-5 text-xl font-bold text-slate-900">{card.title}</h2>
                <p className="mt-2 text-sm leading-6 text-slate-500">{card.text}</p>
                <div className={`mt-6 text-sm font-semibold ${card.href ? "text-indigo-600" : "text-slate-400"}`}>{card.href ? `${card.cta} →` : card.cta}</div>
              </>
            );
            return card.href ? (
              <Link key={card.title} href={card.href} className="rounded-3xl border border-slate-200 bg-white p-7 shadow-soft transition hover:-translate-y-0.5 hover:border-indigo-300">
                {inner}
              </Link>
            ) : (
              <div key={card.title} aria-disabled="true" className="rounded-3xl border border-dashed border-slate-300 bg-white/60 p-7">
                {inner}
              </div>
            );
          })}
        </div>
        {isLeader && (
          <p className="mt-8 text-sm text-slate-500">
            Need to add students or placement staff? <Link href="/admin/invitations" className="font-semibold text-indigo-600">Manage invitations →</Link>
          </p>
        )}
      </div>
    </main>
  );
}

import Link from "next/link";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import HuntClient, { type SavedContact } from "./hunt-client";
import type { HuntPost, HuntRun, PlatformSettings } from "./hunt-posts";
import type { Hirer, Startup } from "./hunt-startups";
import { KIND_RANK, roleKind } from "@/lib/hunt/roles";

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

  const { data: ownerRow } = await supabase.from("platform_admins").select("user_id").eq("user_id", user.id).maybeSingle();
  const isOwner = Boolean(ownerRow);

  const [settings, contacts, college, postsRes, startupsRes, platformRes, runsRes, jobsRes] = await Promise.all([
    supabase.from("hunt_settings").select("apollo_key_enc, key_hint").eq("college_id", collegeId).maybeSingle(),
    supabase
      .from("hunt_contacts")
      .select("id, apollo_person_id, full_name, title, company, linkedin_url, email, phone, phone_status, phone_request_id, ai_score, ai_note, ai_draft, created_at")
      .eq("college_id", collegeId)
      .order("created_at", { ascending: false })
      .limit(1000),
    supabase.from("colleges").select("name").eq("id", collegeId).maybeSingle(),
    supabase.from("hunt_posts").select("id, post_url, author_name, author_headline, body, tags, posted_at, created_at").order("posted_at", { ascending: false, nullsFirst: false }).limit(300),
    supabase.from("hunt_startups").select("id, name, domain, website, sector, hq, india_angle, funding_round, funding_amount, funding_date, source_url, blurb, careers_url, jobs, jobs_status, jobs_checked_at, signal, signal_note, created_at").order("funding_date", { ascending: false, nullsFirst: false }).limit(300),
    isOwner ? supabase.from("hunt_platform").select("posts_actor_id, posts_input, posts_queries, posts_max").eq("id", 1).maybeSingle() : Promise.resolve({ data: null }),
    isOwner ? supabase.from("hunt_runs").select("id, query, status, fetched, added, dropped, error, created_at").eq("kind", "posts").order("created_at", { ascending: false }).limit(8) : Promise.resolve({ data: [] }),
    supabase.from("jobs").select("company, title, city, portal, job_link").eq("college_id", collegeId).lte("exp_min", 1).order("last_seen", { ascending: false }).limit(3000),
  ]);

  // Companies with fresher-level openings on the job boards (from the Job Search stack data).
  const byCompany = new Map<string, Hirer & { all: string[] }>();
  for (const j of (jobsRes.data ?? []) as Array<{ company: string; title: string; city: string; portal: string; job_link: string }>) {
    const key = j.company.trim().toLowerCase();
    if (!key) continue;
    const h = byCompany.get(key) ?? { name: j.company.trim(), count: 0, mgmt: 0, tech: 0, titles: [], cities: [], portals: [], link: j.job_link, all: [] };
    h.count += 1;
    const kind = roleKind(j.title);
    if (kind === "mgmt") h.mgmt += 1; else if (kind === "tech") h.tech += 1;
    if (h.all.length < 40 && !h.all.includes(j.title)) h.all.push(j.title);
    if (h.cities.length < 3 && j.city && !h.cities.includes(j.city)) h.cities.push(j.city);
    if (j.portal && !h.portals.includes(j.portal)) h.portals.push(j.portal);
    byCompany.set(key, h);
  }
  // management-type titles are shown first
  const hirers: Hirer[] = [...byCompany.values()]
    .map(({ all, ...h }) => ({ ...h, titles: [...all].sort((a, b) => KIND_RANK[roleKind(a)] - KIND_RANK[roleKind(b)]).slice(0, 3) }))
    .sort((a, b) => b.count - a.count).slice(0, 200);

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
          posts={(postsRes.data ?? []) as HuntPost[]}
          startups={(startupsRes.data ?? []) as Startup[]}
          hirers={hirers}
          isOwner={isOwner}
          platform={(platformRes.data ?? null) as PlatformSettings | null}
          runs={(runsRes.data ?? []) as HuntRun[]}
        />
      </div>
    </main>
  );
}

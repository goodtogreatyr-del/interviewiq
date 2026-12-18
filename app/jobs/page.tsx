import Link from "next/link";
import { redirect } from "next/navigation";
import { Briefcase, ExternalLink, MapPin } from "lucide-react";
import { createClient } from "@/lib/supabase/server";
import JobActions from "./job-actions";

export const dynamic = "force-dynamic";

const PAGE_SIZE = 25;
const CATEGORIES = ["it", "finance", "marketing", "hr", "sales", "operations", "other"];
const PORTALS: Record<string, string> = { naukri: "Naukri", linkedin: "LinkedIn", iimjobs: "iimjobs", linkedin_post: "LinkedIn post" };

type Search = Record<string, string | string[] | undefined>;
const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) ?? "";
const safe = (v: string) => v.replace(/[^\p{L}\p{N} +#.&-]/gu, "").trim().slice(0, 60);

function money(min: number | null, max: number | null) {
  if (min == null && max == null) return null;
  if (min != null && max != null && min !== max) return `${min}–${max} LPA`;
  return `${min ?? max} LPA`;
}
function years(min: number | null, max: number | null) {
  if (min == null && max == null) return null;
  if (min != null && max != null && min !== max) return `${min}–${max} yrs`;
  if (min != null && max == null) return `${min}+ yrs`;
  return `${min ?? max} yrs`;
}
function ago(date: string | null, firstSeen: string) {
  const d = new Date(date ?? firstSeen);
  const days = Math.max(0, Math.floor((Date.now() - d.getTime()) / 86400000));
  return days === 0 ? "Today" : days === 1 ? "1 day ago" : `${days} days ago`;
}

export default async function JobsPage({ searchParams }: { searchParams: Promise<Search> }) {
  const sp = await searchParams;
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect("/login");

  const { data: status } = await supabase.rpc("jobs_board_status");
  const info = (status ?? {}) as { role?: string | null; open?: boolean };
  const isTeam = ["college_admin", "placement_head", "placement_staff"].includes(info.role ?? "");
  if (!info.role) redirect("/login");

  if (!isTeam && !info.open) {
    return (
      <main className="min-h-screen bg-[#f6f7fb] px-5 py-16">
        <div className="mx-auto max-w-lg rounded-3xl border border-slate-200 bg-white p-8 text-center shadow-soft">
          <Briefcase className="mx-auto text-emerald-600" size={32} />
          <h1 className="mt-4 text-xl font-bold text-slate-900">Job Search is coming soon</h1>
          <p className="mt-2 text-sm text-slate-500">Your placement team is getting it ready. You will see fresh jobs here once it is switched on.</p>
          <Link href="/" className="mt-6 inline-block text-sm font-semibold text-indigo-600">← Back to all apps</Link>
        </div>
      </main>
    );
  }

  const q = safe(one(sp.q));
  const city = safe(one(sp.city));
  const category = CATEGORIES.includes(one(sp.category)) ? one(sp.category) : "";
  const portal = Object.keys(PORTALS).includes(one(sp.portal)) ? one(sp.portal) : "";
  const exp = one(sp.exp) !== "" && Number.isFinite(Number(one(sp.exp))) ? Number(one(sp.exp)) : null;
  const days = [1, 3, 7, 14].includes(Number(one(sp.days))) ? Number(one(sp.days)) : null;
  const minSalary = one(sp.salary) !== "" && Number.isFinite(Number(one(sp.salary))) ? Number(one(sp.salary)) : null;
  const sort = one(sp.sort) === "salary" ? "salary" : "new";
  const page = Math.max(1, Math.floor(Number(one(sp.page)) || 1));

  let query = supabase.from("jobs").select("*", { count: "exact" });
  if (q) query = query.or(`title.ilike.%${q}%,company.ilike.%${q}%,matched_keyword.ilike.%${q}%`);
  if (city) query = query.ilike("city", `%${city}%`);
  if (category) query = query.eq("category", category);
  if (portal) query = query.eq("portal", portal);
  if (exp !== null) query = query.or(`exp_min.is.null,exp_min.lte.${exp}`).or(`exp_max.is.null,exp_max.gte.${exp}`);
  if (days) query = query.gte("first_seen", new Date(Date.now() - days * 86400000).toISOString());
  if (minSalary !== null) query = query.gte("salary_max", minSalary);
  query = sort === "salary"
    ? query.order("salary_max", { ascending: false, nullsFirst: false })
    : query.order("posted_date", { ascending: false, nullsFirst: false }).order("first_seen", { ascending: false });
  const from = (page - 1) * PAGE_SIZE;
  const { data: jobs, count } = await query.range(from, from + PAGE_SIZE - 1);

  const ids = (jobs ?? []).map((j) => j.id as string);
  const { data: actions } = ids.length
    ? await supabase.from("job_student_actions").select("job_id, applied, saved").in("job_id", ids)
    : { data: [] as { job_id: string; applied: boolean; saved: boolean }[] };
  const byJob = new Map((actions ?? []).map((a) => [a.job_id, a]));

  const total = count ?? 0;
  const pages = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const params = new URLSearchParams();
  for (const [k, v] of Object.entries({ q, city, category, portal, exp: exp ?? "", days: days ?? "", salary: minSalary ?? "", sort })) {
    if (v !== "" && v !== "new") params.set(k, String(v));
  }
  const pageHref = (p: number) => `/jobs?${new URLSearchParams([...params, ["page", String(p)]]).toString()}`;
  const field = "mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-sm outline-none focus:border-indigo-500";

  return (
    <main className="min-h-screen bg-[#f6f7fb] px-4 py-8 md:px-10">
      <div className="mx-auto max-w-5xl">
        <Link href="/" className="text-sm font-semibold text-slate-500 hover:text-indigo-600">← All apps</Link>
        <header className="mt-6 flex items-center gap-3">
          <div className="grid h-11 w-11 place-items-center rounded-xl bg-emerald-600 text-white"><Briefcase size={22} /></div>
          <div>
            <h1 className="text-xl font-extrabold tracking-tight text-slate-900">Job Search</h1>
            <p className="text-xs text-slate-500">Fresh jobs from the last two weeks. {isTeam ? "Preview of the student view." : ""}</p>
          </div>
        </header>

        <form method="get" className="mt-6 grid gap-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-soft sm:grid-cols-2 lg:grid-cols-4">
          <label className="text-xs font-semibold text-slate-600 sm:col-span-2">Role, skill or company<input name="q" defaultValue={q} placeholder="e.g. marketing analyst" className={field} /></label>
          <label className="text-xs font-semibold text-slate-600">City<input name="city" defaultValue={city} placeholder="e.g. Delhi" className={field} /></label>
          <label className="text-xs font-semibold text-slate-600">Your experience (years)<input name="exp" type="number" min={0} max={40} step={0.5} defaultValue={exp ?? ""} placeholder="0 for fresher" className={field} /></label>
          <label className="text-xs font-semibold text-slate-600">Field
            <select name="category" defaultValue={category} className={field}><option value="">All</option>{CATEGORIES.map((c) => <option key={c} value={c}>{c === "it" ? "IT" : c === "hr" ? "HR" : c[0].toUpperCase() + c.slice(1)}</option>)}</select>
          </label>
          <label className="text-xs font-semibold text-slate-600">Portal
            <select name="portal" defaultValue={portal} className={field}><option value="">All</option>{Object.entries(PORTALS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select>
          </label>
          <label className="text-xs font-semibold text-slate-600">Posted
            <select name="days" defaultValue={days ?? ""} className={field}><option value="">Any time</option><option value="1">Last 24 hours</option><option value="3">Last 3 days</option><option value="7">Last 7 days</option><option value="14">Last 14 days</option></select>
          </label>
          <label className="text-xs font-semibold text-slate-600">Min salary (LPA)<input name="salary" type="number" min={0} defaultValue={minSalary ?? ""} placeholder="e.g. 4" className={field} /></label>
          <label className="text-xs font-semibold text-slate-600">Sort by
            <select name="sort" defaultValue={sort} className={field}><option value="new">Newest first</option><option value="salary">Highest salary</option></select>
          </label>
          <div className="flex items-end gap-2 sm:col-span-2 lg:col-span-3">
            <button className="rounded-xl bg-indigo-600 px-5 py-2.5 text-sm font-semibold text-white">Search</button>
            <Link href="/jobs" className="rounded-xl border border-slate-300 px-4 py-2.5 text-sm font-semibold text-slate-600">Clear</Link>
          </div>
        </form>

        <p className="mt-5 text-sm text-slate-500">{total === 0 ? "No jobs match yet." : `${total} job${total === 1 ? "" : "s"} found`}</p>

        <ul className="mt-3 space-y-3">
          {(jobs ?? []).map((job) => {
            const act = byJob.get(job.id as string);
            const meta = [years(job.exp_min, job.exp_max), money(job.salary_min, job.salary_max), job.remote_type].filter(Boolean) as string[];
            return (
              <li key={job.id as string} className="rounded-2xl border border-slate-200 bg-white p-4 shadow-soft md:p-5">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0">
                    <h2 className="text-base font-bold text-slate-900">{job.title}</h2>
                    <p className="mt-0.5 text-sm font-medium text-slate-600">{job.company}</p>
                  </div>
                  <span className="rounded-full bg-slate-100 px-3 py-1 text-xs font-semibold text-slate-500">{PORTALS[job.portal as string] ?? job.portal}</span>
                </div>
                <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-500">
                  <span className="inline-flex items-center gap-1"><MapPin size={13} /> {job.city}</span>
                  {meta.map((m) => <span key={m}>{m}</span>)}
                  <span>{ago(job.posted_date, job.first_seen)}</span>
                </div>
                {Array.isArray(job.skills) && job.skills.length > 0 && (
                  <div className="mt-3 flex flex-wrap gap-1.5">{job.skills.slice(0, 6).map((s: string) => <span key={s} className="rounded-md bg-indigo-50 px-2 py-0.5 text-[11px] font-medium text-indigo-700">{s}</span>)}</div>
                )}
                <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
                  <a href={`/api/jobs/go/${job.id}`} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-700">{job.portal === "linkedin_post" ? "View post" : `Apply on ${PORTALS[job.portal as string] ?? "portal"}`} <ExternalLink size={14} /></a>
                  {!isTeam && <JobActions jobId={job.id as string} applied={act?.applied ?? false} saved={act?.saved ?? false} />}
                </div>
              </li>
            );
          })}
        </ul>

        {pages > 1 && (
          <nav className="mt-6 flex items-center justify-between text-sm">
            {page > 1 ? <Link href={pageHref(page - 1)} className="font-semibold text-indigo-600">← Previous</Link> : <span />}
            <span className="text-slate-500">Page {page} of {pages}</span>
            {page < pages ? <Link href={pageHref(page + 1)} className="font-semibold text-indigo-600">Next →</Link> : <span />}
          </nav>
        )}
      </div>
    </main>
  );
}

import { Fragment } from "react";
import Link from "next/link";
import { redirect } from "next/navigation";
import { Briefcase, ExternalLink, Flame, MapPin } from "lucide-react";
import { categorize } from "@/lib/jobs/mappers";
import { PRESETS, cleanKeyword, parseCity, presetByKey, resolveCustom, resolvePreset, type Resolved } from "@/lib/jobs/hot";
import { looksForeign } from "@/lib/jobs/mappers";
import HotPanel, { type HotChip } from "./hot-panel";
import { createClient } from "@/lib/supabase/server";
import JobActions from "./job-actions";

export const dynamic = "force-dynamic";

const PAGE_SIZE = 25;
const CATEGORIES = ["it", "finance", "marketing", "hr", "sales", "operations", "other"];
const REGULAR_PORTALS = ["naukri", "linkedin", "iimjobs"];
// Hot posts are grouped by the field being hired for, in this order.
const FIELD_ORDER = ["it", "sales", "marketing", "operations", "finance", "hr", "other"];
const FIELD_LABEL: Record<string, string> = { it: "Tech", sales: "Sales", marketing: "Marketing", operations: "Operations", finance: "Finance", hr: "HR", other: "Other" };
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
  const type = one(sp.type) === "hot" ? "hot" : "regular";
  const hk = presetByKey(one(sp.hk)) ? one(sp.hk) : "";
  const hq = !hk ? cleanKeyword(one(sp.hq)) : "";
  const page = Math.max(1, Math.floor(Number(one(sp.page)) || 1));
  const parsedCity = parseCity(city);
  const cityOk = parsedCity && !("error" in parsedCity) ? parsedCity : null;
  const cityError = parsedCity && "error" in parsedCity ? parsedCity.error : null;
  const cityLike = cityOk?.name ?? city; // "Bengaluru" is stored as "Bangalore"

  type JobRow = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
  // filters shared by both lists
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const common = (qb: any) => {
    if (q) qb = qb.or(`title.ilike.%${q}%,company.ilike.%${q}%,matched_keyword.ilike.%${q}%`);
    if (cityLike && !cityError) qb = type === "hot" ? qb.or(`city.ilike.%${cityLike}%,city.eq.India`) : qb.ilike("city", `%${cityLike}%`); // hot posts often name no place: they stay, shown after the city matches
    if (exp !== null) qb = qb.or(`exp_min.is.null,exp_min.lte.${exp}`).or(`exp_max.is.null,exp_max.gte.${exp}`);
    if (days) qb = qb.gte("first_seen", new Date(Date.now() - days * 86400000).toISOString());
    if (minSalary !== null) qb = qb.gte("salary_max", minSalary);
    return qb;
  };
  const [regCount, hotCount] = await Promise.all([
    supabase.from("jobs").select("id", { count: "exact", head: true }).in("portal", REGULAR_PORTALS),
    supabase.from("jobs").select("id", { count: "exact", head: true }).eq("portal", "linkedin_post"),
  ]);

  let jobs: JobRow[] = [];
  let count = 0;
  const fieldOf = (j: JobRow) => {
    const c = (j.category as string) || "other";
    if (c !== "other") return c;
    return categorize(`${j.title ?? ""} ${j.matched_keyword ?? ""} ${String(j.description ?? "").slice(0, 400)}`, Array.isArray(j.skills) ? (j.skills as string[]) : []);
  };
  type HotRow = { query_key: string; label: string; status: string; fetched_at: string | null; post_count: number };
  let hotRows: HotRow[] = [];
  let active: Resolved | null = null;
  if (type === "hot") {
    const { data: rows } = await supabase.from("hot_searches").select("query_key, label, status, fetched_at, post_count");
    hotRows = (rows ?? []) as HotRow[];
    if (hk) active = resolvePreset(presetByKey(hk)!);
    else if (hq) { const r = resolveCustom(hq, hotRows); if (!("error" in r)) active = r; }

    let ids: string[] | null = null;
    if (active) {
      // the domain's saved India-wide posts; the city box below only sorts and narrows them
      const { data: links } = await supabase.from("hot_search_results").select("job_id").eq("query_key", active.key).limit(1000);
      ids = [...new Set((links ?? []).map((l) => l.job_id as string))];
    }
    if (ids !== null && ids.length === 0) {
      jobs = [];
    } else {
      let hotQuery = common(supabase.from("jobs").select("*").eq("portal", "linkedin_post"));
      if (ids) hotQuery = hotQuery.in("id", ids);
      const { data } = await hotQuery.order("posted_date", { ascending: false, nullsFirst: false }).order("first_seen", { ascending: false }).limit(200);
      // India only: posts that name a foreign place and nothing Indian are hidden (older saved posts included)
      jobs = ((data ?? []) as JobRow[]).filter((j) => (!category || fieldOf(j) === category) && !looksForeign(String(j.description ?? "") + " " + String(j.city ?? "")));
    }
    jobs.sort((a, b) => FIELD_ORDER.indexOf(fieldOf(a)) - FIELD_ORDER.indexOf(fieldOf(b)) || Number(a.city === "India") - Number(b.city === "India"));
    count = jobs.length;
  } else {
    let query = common(supabase.from("jobs").select("*", { count: "exact" })).in("portal", portal ? [portal] : REGULAR_PORTALS);
    if (category) query = query.eq("category", category);
    query = sort === "salary"
      ? query.order("salary_max", { ascending: false, nullsFirst: false })
      : query.order("posted_date", { ascending: false, nullsFirst: false }).order("first_seen", { ascending: false });
    const from = (page - 1) * PAGE_SIZE;
    const res = await query.range(from, from + PAGE_SIZE - 1);
    jobs = ((res.data ?? []) as JobRow[]).filter((j) => !looksForeign(String(j.city ?? "")));
    count = res.count ?? 0;
  }

  const ids = (jobs ?? []).map((j) => j.id as string);
  const { data: actions } = ids.length
    ? await supabase.from("job_student_actions").select("job_id, applied, saved").in("job_id", ids)
    : { data: [] as { job_id: string; applied: boolean; saved: boolean }[] };
  const byJob = new Map((actions ?? []).map((a) => [a.job_id, a]));

  const total = count;
  const hasFilters = Boolean(q || city || category || portal || exp !== null || days || minSalary !== null);
  const tabTotal = type === "hot" ? hotCount.count ?? 0 : regCount.count ?? 0;
  const pages = type === "hot" ? 1 : Math.max(1, Math.ceil(total / PAGE_SIZE));
  const params = new URLSearchParams();
  for (const [k, v] of Object.entries({ type: type === "hot" ? "hot" : "", hk, hq, q, city, category, portal, exp: exp ?? "", days: days ?? "", salary: minSalary ?? "", sort })) {
    if (v !== "" && v !== "new") params.set(k, String(v));
  }
  const tabHref = (t: "regular" | "hot") => { const x = new URLSearchParams(params); x.delete("page"); x.delete("portal"); x.delete("hk"); x.delete("hq"); if (t === "hot") x.set("type", "hot"); else x.delete("type"); const qs = x.toString(); return qs ? `/jobs?${qs}` : "/jobs"; };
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

        <div className="mt-6 flex flex-wrap gap-2">
          <Link href={tabHref("regular")} className={`rounded-xl border px-4 py-2.5 text-sm font-bold ${type === "regular" ? "border-indigo-600 bg-indigo-600 text-white" : "border-slate-300 bg-white text-slate-600"}`}>Regular jobs <span className="ml-1 opacity-80">({regCount.count ?? 0})</span><span className="block text-[11px] font-medium opacity-80">Naukri · LinkedIn · iimjobs</span></Link>
          <Link href={tabHref("hot")} className={`rounded-xl border px-4 py-2.5 text-sm font-bold ${type === "hot" ? "border-orange-500 bg-orange-500 text-white" : "border-orange-300 bg-white text-orange-700"}`}><Flame size={14} className="mr-1 inline" />Hot <span className="ml-1 opacity-80">({hotCount.count ?? 0})</span><span className="block text-[11px] font-medium opacity-80">Fresh LinkedIn hiring posts</span></Link>
        </div>

        {type === "hot" && (
          <HotPanel
            chips={PRESETS.map<HotChip>((p) => { const r = hotRows.find((h) => h.query_key === `preset:${p.key}`); return { key: p.key, label: p.label, count: r?.post_count ?? 0, state: !r ? "none" : r.fetched_at && Date.now() - new Date(r.fetched_at).getTime() < 24 * 3600e3 ? "fresh" : "old" }; })}
            activeHk={hk || null}
            activeHq={hq || null}
            activeLabel={active?.label ?? null}
            cityText={city}
            cityError={cityError}
            fetchedAt={hotRows.find((h) => h.query_key === active?.key)?.fetched_at ?? null}
            leader={["college_admin", "placement_head"].includes(info.role ?? "")}
          />
        )}

        <form method="get" className="mt-4 grid gap-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-soft sm:grid-cols-2 lg:grid-cols-4">
          {type === "hot" && <input type="hidden" name="type" value="hot" />}
          {type === "hot" && hk && <input type="hidden" name="hk" value={hk} />}
          {type === "hot" && hq && <input type="hidden" name="hq" value={hq} />}
          {type === "hot" && city && <input type="hidden" name="city" value={city} />}
          {type === "hot" && <p className="text-sm font-bold text-slate-800 sm:col-span-2 lg:col-span-4">Narrow down the posts below <span className="font-medium text-slate-500">(optional, works on what is already shown)</span></p>}
          <label className="text-xs font-semibold text-slate-600 sm:col-span-2">Role, skill or company<input name="q" defaultValue={q} placeholder="e.g. marketing analyst" className={field} /></label>
          {type === "regular" && <label className="text-xs font-semibold text-slate-600">City<input name="city" defaultValue={city} placeholder="Any city in India, e.g. Pune" className={field} /></label>}
          <label className="text-xs font-semibold text-slate-600">Your experience (years)<input name="exp" type="number" min={0} max={40} step={0.5} defaultValue={exp ?? ""} placeholder="0 for fresher" className={field} /></label>
          {type === "regular" && <label className="text-xs font-semibold text-slate-600">Field
            <select name="category" defaultValue={category} className={field}><option value="">All</option>{CATEGORIES.map((c) => <option key={c} value={c}>{c === "it" ? "IT" : c === "hr" ? "HR" : c[0].toUpperCase() + c.slice(1)}</option>)}</select>
          </label>}
          {type === "regular" && (
            <label className="text-xs font-semibold text-slate-600">Portal
              <select name="portal" defaultValue={portal} className={field}><option value="">All</option>{Object.entries(PORTALS).filter(([k]) => REGULAR_PORTALS.includes(k)).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select>
            </label>)}
          <label className="text-xs font-semibold text-slate-600">Posted
            <select name="days" defaultValue={days ?? ""} className={field}><option value="">Any time</option><option value="1">Last 24 hours</option><option value="3">Last 3 days</option><option value="7">Last 7 days</option><option value="14">Last 14 days</option></select>
          </label>
          {type === "regular" && <label className="text-xs font-semibold text-slate-600">Min salary (LPA)<input name="salary" type="number" min={0} defaultValue={minSalary ?? ""} placeholder="e.g. 4" className={field} /></label>}
          {type === "regular" && <label className="text-xs font-semibold text-slate-600">Sort by
            <select name="sort" defaultValue={sort} className={field}><option value="new">Newest first</option><option value="salary">Highest salary</option></select>
          </label>}
          <div className="flex items-end gap-2 sm:col-span-2 lg:col-span-3">
            <button className="rounded-xl bg-indigo-600 px-5 py-2.5 text-sm font-semibold text-white">Search</button>
            <Link href={type === "hot" ? "/jobs?type=hot" : "/jobs"} className="rounded-xl border border-slate-300 px-4 py-2.5 text-sm font-semibold text-slate-600">Clear</Link>
          </div>
        </form>

        {total === 0 && hasFilters && tabTotal > 0 ? (
          <div className="mt-5 rounded-2xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">
            Nothing matches these filters, but this tab has <b>{tabTotal}</b> {type === "hot" ? "hiring post" : "job"}{tabTotal === 1 ? "" : "s"} without them. Try a broader role, remove the city or choose a longer “Posted” period.
            <Link href={type === "hot" ? "/jobs?type=hot" : "/jobs"} className="ml-2 font-bold text-indigo-700 underline">Clear filters and show all</Link>
          </div>
        ) : (
          <p className="mt-5 text-sm text-slate-500">{total === 0 ? (type === "hot" ? (active ? `No posts saved for “${active.label}” yet. If it says fetching above, they will appear in a minute or two.` : "No hot hiring posts yet.") : "No jobs yet.") : type === "hot" ? `${total} hiring post${total === 1 ? "" : "s"}, grouped by field` : `${total} job${total === 1 ? "" : "s"} found`}</p>
        )}

        <ul className="mt-3 space-y-3">
          {(jobs ?? []).map((job, idx) => {
            const field = fieldOf(job);
            const newGroup = type === "hot" && (idx === 0 || fieldOf(jobs[idx - 1]) !== field);
            const act = byJob.get(job.id as string);
            const meta = [years(job.exp_min, job.exp_max), money(job.salary_min, job.salary_max), job.remote_type].filter(Boolean) as string[];
            return (
              <Fragment key={job.id as string}>
              {newGroup && <li className="pt-3 text-xs font-extrabold uppercase tracking-widest text-orange-600">{FIELD_LABEL[field] ?? "Other"} <span className="text-slate-400">· {jobs.filter((j) => fieldOf(j) === field).length}</span></li>}
              <li className={`rounded-2xl border bg-white p-4 shadow-soft md:p-5 ${type === "hot" ? "border-orange-200" : "border-slate-200"}`}>
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0">
                    <h2 className="text-base font-bold text-slate-900">{job.title}</h2>
                    <p className="mt-0.5 text-sm font-medium text-slate-600">{job.company}</p>
                  </div>
                  <div className="flex flex-wrap items-center gap-1.5">
                    {type === "hot" && <span className="inline-flex items-center gap-1 rounded-full bg-orange-100 px-3 py-1 text-xs font-bold text-orange-700"><Flame size={12} /> Hot</span>}
                    {type === "hot" && <span className="rounded-full bg-indigo-50 px-3 py-1 text-xs font-bold text-indigo-700">Hiring: {FIELD_LABEL[field] ?? "Other"}</span>}
                    <span className="rounded-full bg-slate-100 px-3 py-1 text-xs font-semibold text-slate-500">{PORTALS[job.portal as string] ?? job.portal}</span>
                  </div>
                </div>
                <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-500">
                  <span className="inline-flex items-center gap-1"><MapPin size={13} /> {type === "hot" && job.city === "India" ? "India · city not mentioned" : job.city}</span>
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
              </Fragment>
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

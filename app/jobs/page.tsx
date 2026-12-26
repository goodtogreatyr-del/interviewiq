import { Fragment } from "react";
import Link from "next/link";
import { redirect } from "next/navigation";
import { Briefcase, ExternalLink, Flame, Mail, MapPin, Phone, X } from "lucide-react";
import { categorize } from "@/lib/jobs/mappers";
import { PRESETS, narrowMatcher, cleanKeyword, parseCity, presetByKey, resolveCustom, resolvePreset, type Resolved } from "@/lib/jobs/hot";
import { looksForeign } from "@/lib/jobs/mappers";
import HotPanel, { type HotChip } from "./hot-panel";
import { emailsIn, phonesIn, postExperience } from "@/lib/jobs/contacts";
import { createClient } from "@/lib/supabase/server";
import JobActions from "./job-actions";
import JobFilters from "./job-filters";
import JobTabs from "./job-tabs";
import LiveSearch from "./live-search";
import { SelectBar, SelectBox, SelectPage } from "./select-jobs";
import { applyHref, MAX_SELECTED, FIELD_NAMES, FRESH_DAYS, PORTAL_NAMES, REGULAR_PORTALS, searchWords, supportOf, notInTitle, titleFilters, toFacets, type Facets } from "@/lib/jobs/board";

export const dynamic = "force-dynamic";

// One page is one batch: the most jobs a student can apply to at one time.
const PAGE_SIZE = MAX_SELECTED;
const CATEGORIES = ["it", "finance", "marketing", "hr", "sales", "operations", "other"];
// Hot posts are grouped by the field being hired for, in this order.
const FIELD_ORDER = ["it", "sales", "marketing", "operations", "finance", "hr", "other"];
const FIELD_LABEL = FIELD_NAMES;
const PORTALS = PORTAL_NAMES;
// "NCR" means all of these to a student, but each job names only one of them.
const NCR = ["Delhi", "Noida", "Gurugram", "Ghaziabad", "Faridabad"];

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
  // "Find jobs on the portals" also asks for a company and how fresh the jobs must be; the list below follows the same choice
  const company = one(sp.type) === "hot" ? "" : safe(one(sp.company)).slice(0, 40);
  const days = one(sp.type) !== "hot" && ["1", "3"].includes(one(sp.days)) ? Number(one(sp.days)) : FRESH_DAYS;
  const city = safe(one(sp.city));
  const category = CATEGORIES.includes(one(sp.category)) ? one(sp.category) : "";
  const portal = REGULAR_PORTALS.includes(one(sp.portal)) ? one(sp.portal) : "";
  const { data: facetData } = await supabase.rpc("jobs_board_facets");
  const facets: Facets = toFacets(facetData);
  const can = supportOf(facets, portal); // a detail this portal does not give is neither shown as a filter nor applied
  const number = (v: string) => (v !== "" && Number.isFinite(Number(v)) && Number(v) >= 0 ? Number(v) : null);
  const hotAsked = one(sp.type) === "hot";
  // the blue box is always offered. Salary keeps only jobs that state at least that salary; experience also keeps jobs
  // that state none (most LinkedIn jobs), after the ones that fit, marked "not mentioned"
  void can;
  const exp = number(one(sp.exp));
  const minSalary = !hotAsked ? number(one(sp.salary)) : null;
  // "Find jobs on the portals" has its own portal and experience (sp, se): they go to the scrapers only.
  // The blue box has its own portal, experience and salary, which filter the jobs already found. The two never mix.
  const searchPortal = REGULAR_PORTALS.includes(one(sp.sp)) ? one(sp.sp) : "";
  const askExp = searchPortal === "linkedin" ? null : number(one(sp.se));
  const sort = !hotAsked && one(sp.sort) === "salary" ? "salary" : "new";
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
  const common = (qb: any, part: "all" | "title" | "rest" = "all") => {
    qb = qb.eq("closed", false);
    const words = type === "hot" ? [] : searchWords(q); // every word must be there, in any order; hot posts are matched below
    if (part === "title") for (const f of titleFilters(words)) qb = qb.or(f);
    else for (const w of words) qb = qb.filter("search_text", "imatch", w);
    if (part === "rest" && words.length) qb = qb.or(notInTitle(words));
    if (company) qb = qb.ilike("company", `%${company}%`);
    // hot posts often name no place: they stay, shown after the city matches
    if (cityLike && !cityError) qb = qb.or([...(/\bncr\b/i.test(cityLike) ? NCR : NCR.includes(cityLike) ? [cityLike, "Delhi NCR"] : [cityLike]).map((c) => `city.ilike.%${c}%`), ...(type === "hot" ? ["city.eq.India"] : [])].join(","));
    if (exp !== null && type === "regular") qb = qb.or(`exp_min.is.null,exp_min.lte.${exp}`).or(`exp_max.is.null,exp_max.gte.${exp}`);
    {
      // the date on the card; the day we found the job only when the portal gave no date
      const today = new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" });
      const since = new Date(Date.parse(`${today}T00:00:00Z`) - (type === "hot" ? FRESH_DAYS : days) * 86400000).toISOString().slice(0, 10);
      qb = qb.or(`posted_date.gte.${since},and(posted_date.is.null,first_seen.gte.${since}T00:00:00+05:30)`);
    }
    // a job that states no salary (or no experience, above) is not dropped: that filter is simply ignored for it
    if (minSalary !== null) qb = qb.or(`salary_max.gte.${minSalary},and(salary_max.is.null,salary_min.gte.${minSalary})`);
    return qb;
  };
  const regTotal = REGULAR_PORTALS.reduce((n, p) => n + (facets.portals[p]?.jobs ?? 0), 0);
  const hotTotal = facets.portals.linkedin_post?.jobs ?? 0;

  let jobs: JobRow[] = [];
  let count = 0;
  let exact = 0; // how many jobs match in the title; these come first, then the related ones
  let pageStart = 0;
  const fieldOf = (j: JobRow) => {
    const c = (j.category as string) || "other";
    if (c !== "other") return c;
    return categorize(`${j.title ?? ""} ${j.matched_keyword ?? ""} ${String(j.description ?? "").slice(0, 400)}`, Array.isArray(j.skills) ? (j.skills as string[]) : []);
  };
  // experience a hot post asks for: from the saved columns, else read from the post text
  const expOf = (j: JobRow) => (j.exp_min !== null || j.exp_max !== null ? { min: j.exp_min as number | null, max: j.exp_max as number | null } : postExperience(String(j.description ?? "")));
  const stated = (j: JobRow) => { const e = expOf(j); return e.min !== null || e.max !== null; };
  type HotRow = { query_key: string; label: string; status: string; fetched_at: string | null; post_count: number };
  let hotRows: HotRow[] = [];
  let active: Resolved | null = null;
  if (type === "hot") {
    const { data: rows } = await supabase.from("hot_searches").select("query_key, label, status, fetched_at, post_count");
    hotRows = (rows ?? []) as HotRow[];
    // a typed role, skill or company wins over a domain chip; the city is part of the saved search
    if (hq) { const r = resolveCustom(hq, hotRows, cityOk); if (!("error" in r)) active = r; }
    else if (hk) active = resolvePreset(presetByKey(hk)!, cityOk);

    let ids: string[] | null = null;
    if (active) {
      // the domain's saved India-wide posts; the city box below only sorts and narrows them
      // with a city: the posts found for that city and the India-wide posts of the same search
      const keys = [...new Set([active.key, active.key.split("@")[0]])];
      const { data: links } = await supabase.from("hot_search_results").select("job_id").in("query_key", keys).limit(2000);
      ids = [...new Set((links ?? []).map((l) => l.job_id as string))];
    }
    // nothing is listed until the student picks one domain or types one: one field at a time
    if (ids === null || ids.length === 0) {
      jobs = [];
    } else {
      let hotQuery = common(supabase.from("jobs").select("*").eq("portal", "linkedin_post"));
      if (ids) hotQuery = hotQuery.in("id", ids);
      const { data } = await hotQuery.order("posted_date", { ascending: false, nullsFirst: false }).order("first_seen", { ascending: false }).limit(200);
      // India only: posts that name a foreign place and nothing Indian are hidden (older saved posts included)
      // experience is read from the post itself: LinkedIn post search has no experience filter
      const fits = (j: JobRow) => { if (exp === null) return true; const e = expOf(j); return (e.min === null || e.min <= exp) && (e.max === null || e.max >= exp); };
      // the blue box narrows the saved posts; related words count ("sales" finds "BDE"), best matches first
      const score = narrowMatcher(q);
      const rank = (j: JobRow) => (score ? score(String(j.title ?? ""), `${j.company ?? ""} ${j.description ?? ""}`) : 1);
      jobs = ((data ?? []) as JobRow[]).filter((j) => (!category || fieldOf(j) === category) && fits(j) && rank(j) > 0 && !looksForeign(String(j.description ?? "") + " " + String(j.city ?? "")));
      if (score) jobs.sort((a, b) => rank(b) - rank(a));
    }
    if (!q) jobs.sort((a, b) => FIELD_ORDER.indexOf(fieldOf(a)) - FIELD_ORDER.indexOf(fieldOf(b)) || Number(a.city === "India") - Number(b.city === "India"));
    // with an experience chosen: posts that state a fitting experience first, then those that state none
    if (exp !== null) jobs.sort((a, b) => Number(!stated(a)) - Number(!stated(b)));
    count = jobs.length;
  } else {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const board = (qb: any, part: "all" | "title" | "rest") => { let x = common(qb, part).in("portal", portal ? [portal] : REGULAR_PORTALS); if (category) x = x.eq("category", category); return x; };
    const load = async (part: "all" | "title" | "rest", from: number, size: number) => {
      let query = board(supabase.from("jobs").select("*", { count: "exact" }), part);
      if (minSalary !== null && sort !== "salary") query = query.order("has_salary", { ascending: false });
      if (exp !== null) query = query.order("has_experience", { ascending: false });
      query = sort === "salary"
        ? query.order("salary_max", { ascending: false, nullsFirst: false })
        : query.order("posted_date", { ascending: false, nullsFirst: false }).order("first_seen", { ascending: false });
      const res = await query.order("id").range(from, from + size - 1);
      return { rows: (res.data ?? []) as JobRow[], count: (res.count ?? 0) as number };
    };
    pageStart = (page - 1) * PAGE_SIZE;
    if (searchWords(q).length) {
      const totals = await Promise.all((["title", "rest"] as const).map(async (part) => { const { count: n } = await board(supabase.from("jobs").select("id", { count: "exact", head: true }), part); return (n ?? 0) as number; }));
      exact = totals[0];
      count = totals[0] + totals[1];
      if (pageStart < exact) jobs = (await load("title", pageStart, Math.min(PAGE_SIZE, exact - pageStart))).rows;
      const left = PAGE_SIZE - jobs.length;
      if (left > 0 && totals[1] > 0 && pageStart < count) jobs = [...jobs, ...(await load("rest", Math.max(0, pageStart - exact), left)).rows];
    } else {
      const res = await load("all", pageStart, PAGE_SIZE);
      jobs = res.rows; count = res.count;
    }
  }

  const ids = (jobs ?? []).map((j) => j.id as string);
  const { data: actions } = ids.length
    ? await supabase.from("job_student_actions").select("job_id, applied, applied_at, saved, clicks, resume_role").in("job_id", ids)
    : { data: [] as { job_id: string; applied: boolean; applied_at: string | null; saved: boolean; clicks: number; resume_role: string | null }[] };
  const byJob = new Map((actions ?? []).map((a) => [a.job_id, a]));

  const total = count;
  const hasFilters = Boolean(q || company || days !== FRESH_DAYS || city || category || portal || exp !== null || minSalary !== null);
  const tabTotal = type === "hot" ? hotTotal : regTotal;
  const pages = type === "hot" ? 1 : Math.max(1, Math.ceil(total / PAGE_SIZE));
  const params = new URLSearchParams();
  for (const [k, v] of Object.entries({ type: type === "hot" ? "hot" : "", hk, hq, q, company, days: days === FRESH_DAYS ? "" : days, sp: searchPortal, se: askExp ?? "", city, category, portal, exp: exp ?? "", salary: minSalary ?? "", sort })) {
    if (v !== "" && v !== "new") params.set(k, String(v));
  }
  const pageHref = (p: number) => `/jobs?${new URLSearchParams([...params, ["page", String(p)]]).toString()}`;
  const without = (key: string) => { const x = new URLSearchParams(params); x.delete(key); const qs = x.toString(); return qs ? `/jobs?${qs}` : "/jobs"; };
  const chips = [
    q && { key: "q", text: `“${q}”` }, company && { key: "company", text: `at “${company}”` }, days !== FRESH_DAYS && { key: "days", text: days === 1 ? "Posted in the last 24 hours" : `Posted in the last ${days} days` }, type === "regular" && city && { key: "city", text: city }, portal && { key: "portal", text: PORTALS[portal] }, category && { key: "category", text: FIELD_LABEL[category] },
    exp !== null && { key: "exp", text: exp === 0 ? "Fresher" : `${exp} ${exp === 1 ? "year" : "years"} experience` },
    minSalary !== null && { key: "salary", text: `${minSalary} LPA or more` },
  ].filter(Boolean) as { key: string; text: string }[];
  const { data: pastRoles } = type === "regular" ? await supabase.from("job_searches").select("role").order("times_requested", { ascending: false }).limit(200) : { data: null };
  const searched = [...new Set((pastRoles ?? []).map((x) => String(x.role)))];
  // "Already searched by students": the latest searches of the last 7 days, one per role and city
  const { data: recent } = type === "regular" ? await supabase.from("job_searches").select("role, city, last_requested_at").gte("last_requested_at", new Date(Date.now() - 7 * 86400000).toISOString()).order("last_requested_at", { ascending: false }).limit(60) : { data: null };
  const latest = new Map<string, { role: string; city: string; at: string }>();
  for (const x of recent ?? []) { const k = `${String(x.role).toLowerCase()}|${String(x.city ?? "").toLowerCase()}`; if (!latest.has(k)) latest.set(k, { role: String(x.role), city: String(x.city ?? ""), at: String(x.last_requested_at) }); }
  const past = [...latest.values()].filter((x) => !(x.role.toLowerCase() === q.toLowerCase() && x.city.toLowerCase() === city.toLowerCase())).slice(0, 10);
  const { data: mine } = isTeam ? { data: null } : await supabase.from("job_student_actions").select("job_id").eq("applied", true);
  // hot posts that name an email address: these can get the CV by email, in bulk
  const emailable = type === "hot" && !isTeam ? jobs.filter((j) => emailsIn(String(j.description ?? "")).length > 0).map((j) => ({ id: j.id as string, title: String(j.title), portal: String(j.portal) })) : [];
  const selectable = type === "regular" && !isTeam ? jobs.filter((j) => !byJob.get(j.id as string)?.applied).map((j) => ({ id: j.id as string, title: String(j.title), portal: String(j.portal) })) : [];

  // ticks belong to this search and this page: the next page starts empty, so all its jobs can be ticked
  const scopeParams = new URLSearchParams(params);
  scopeParams.delete("sort");
  const scope = `jobs?${scopeParams.toString()}&p=${page}`;
  const here = page > 1 ? pageHref(page) : params.size ? `/jobs?${params.toString()}` : "/jobs";

  return (
    <main className="min-h-screen bg-[#f6f7fb] px-4 pb-32 pt-8 md:px-10">
      <div className="mx-auto max-w-5xl">
        <Link href="/" className="text-sm font-semibold text-slate-500 hover:text-indigo-600">← All apps</Link>
        <header className="mt-6 flex items-center gap-3">
          <div className="grid h-11 w-11 place-items-center rounded-xl bg-emerald-600 text-white"><Briefcase size={22} /></div>
          <div>
            <h1 className="text-xl font-extrabold tracking-tight text-slate-900">Job Search</h1>
            <p className="text-xs text-slate-500">{isTeam ? "Preview of the student view." : "Find jobs, choose the right resume and keep track of where you applied."}</p>
          </div>
        </header>

        <JobTabs active={type} regular={regTotal} hot={hotTotal} applied={mine?.length ?? 0} student={!isTeam} />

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
            keepText={`${q ? `&q=${encodeURIComponent(q)}` : ""}${exp === null ? "" : `&exp=${exp}`}`}
            suggestions={hotRows.filter((h) => h.fetched_at && Date.now() - new Date(h.fetched_at).getTime() < FRESH_DAYS * 86400000 && h.query_key !== active?.key).sort((a, b) => String(b.fetched_at).localeCompare(String(a.fetched_at))).slice(0, 12).map((h) => ({ label: h.label, count: h.post_count, fetchedAt: h.fetched_at, hk: h.query_key.startsWith("preset:") ? h.query_key.slice(7).split("@")[0] : null, hq: h.label.split(" · ")[0], city: h.query_key.includes("@") ? (h.label.split(" · ")[1] ?? "") : "" }))}
          />
        )}

        <JobFilters key={params.toString()} hot={type === "hot"} hk={hk} hq={hq} facets={facets}
          searched={searched} past={past} values={{ q, company, days: String(days), sp: searchPortal, se: askExp === null ? "" : String(askExp), city, category, portal, exp: exp === null ? "" : String(exp), salary: minSalary === null ? "" : String(minSalary), sort }} />
        {type === "regular" && cityError && <p role="alert" className="mt-3 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">{cityError} The city was left out of this search.</p>}
        {chips.length > 0 && (
          <div className="mt-4 flex flex-wrap items-center gap-2 text-xs font-semibold">
            <span className="text-slate-500">Showing only:</span>
            {chips.map((c) => <Link key={c.key} href={without(c.key)} aria-label={`Remove filter ${c.text}`} className="inline-flex items-center gap-1 rounded-full border border-indigo-200 bg-indigo-50 px-3 py-1.5 text-indigo-700 hover:border-indigo-400">{c.text} <X size={13} /></Link>)}
          </div>
        )}

        {type === "regular" && searchWords(q).length > 0 && !cityError && <LiveSearch key={`${q}|${cityLike}|${company}|${searchPortal}|${askExp}|${days}`} role={q} city={cityLike} company={company} portal={searchPortal} exp={askExp} salary={null} days={days} />}

        {total === 0 && hasFilters && tabTotal > 0 && (type !== "hot" || active) ? (
          <div className="mt-5 rounded-2xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">
            {type === "hot" ? <>Nothing matches these filters, but this tab has <b>{tabTotal}</b> hiring {tabTotal === 1 ? "post" : "posts"} without them. Try a broader role.</> : <>No saved job from the last {days === 1 ? "24 hours" : `${days} days`} matches yet. New jobs from the portals will appear here if they are found. You can also try a broader role or remove a filter.</>}
            <Link href={type === "hot" ? "/jobs?type=hot" : "/jobs"} className="ml-2 font-bold text-indigo-700 underline">Clear filters and show all</Link>
          </div>
        ) : (
          <p className="mt-5 text-sm text-slate-500">{total === 0 ? (type === "hot" ? (active ? `No posts saved for “${active.label}” yet. If it says fetching above, they will appear in a minute or two.` : "Pick one domain above, type a role, or open one that students already searched.") : `No jobs from the last ${days === 1 ? "24 hours" : `${days} days`} yet. Search for a role to bring new ones.`) : type === "hot" ? (exp !== null ? `${total} hiring post${total === 1 ? "" : "s"}: ${jobs.filter(stated).length} say they fit your experience, ${jobs.filter((j) => !stated(j)).length} do not mention experience` : q ? `${total} hiring post${total === 1 ? "" : "s"} for “${q}”, best matches first` : `${total} hiring post${total === 1 ? "" : "s"}${active ? ` for “${active.label.replace(/\s*·.*$/, "")}”${cityOk ? ` in ${cityOk.name}` : ""}` : ""}, grouped by field`) : `${total} job${total === 1 ? "" : "s"} from the last ${days === 1 ? "24 hours" : `${days} days`}${exact > 0 && exact < total ? `, ${exact} with “${q}” in the title` : ""}`}</p>
        )}

        {type === "regular" && !isTeam && jobs.length > 0 && <SelectPage jobs={selectable} scope={scope} page={page} pages={pages} />}
        {type === "hot" && !isTeam && emailable.length > 0 && <SelectPage jobs={emailable} scope={scope} page={1} pages={1} noun="posts with an email" />}
        <ul className="mt-3 space-y-3">
          {(jobs ?? []).map((job, idx) => {
            const field = fieldOf(job);
            // hot posts are grouped by field, or, with an experience chosen, by whether the post states one
            // a search typed in the blue box shows the best matches first, without field headings
            const groupOf = (j: JobRow) => (exp !== null ? (stated(j) ? "stated" : "unstated") : q ? "" : fieldOf(j));
            const group = groupOf(job);
            const newGroup = type === "hot" && group !== "" && (idx === 0 || groupOf(jobs[idx - 1]) !== group);
            const groupLabel = group === "stated" ? (exp === 0 ? "Open to freshers, as the post says" : `Fits ${exp} ${exp === 1 ? "year" : "years"} of experience, as the post says`) : group === "unstated" ? "Experience not mentioned in the post: read it before applying" : (FIELD_LABEL[field] ?? "Other");
            const hotYears = type === "hot" ? (() => { const e = expOf(job); return years(e.min, e.max); })() : null;
            const act = byJob.get(job.id as string);
            const meta = [(type === "hot" ? hotYears : years(job.exp_min, job.exp_max)) ?? (type === "regular" ? "Experience not mentioned" : null), money(job.salary_min, job.salary_max) ?? (type === "regular" && minSalary !== null ? "Salary not mentioned" : null), job.remote_type].filter(Boolean) as string[];
            return (
              <Fragment key={job.id as string}>
              {type === "regular" && searchWords(q).length > 0 && pageStart + idx === exact && total > exact && <li className="pt-4 text-sm font-bold text-slate-900">Related jobs <span className="font-normal text-slate-500">found for this search, with a different title</span></li>}
              {newGroup && <li className="pt-3 text-xs font-extrabold uppercase tracking-widest text-orange-600">{groupLabel} <span className="text-slate-400">· {jobs.filter((j) => groupOf(j) === group).length}</span></li>}
              <li className={`rounded-2xl border bg-white p-4 shadow-soft md:p-5 ${type === "hot" ? "border-orange-200" : "border-slate-200"}`}>
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="flex min-w-0 flex-1 items-start gap-3">
                    {type === "regular" && !isTeam && <SelectBox job={{ id: job.id as string, title: String(job.title), portal: String(job.portal) }} applied={act?.applied ?? false} scope={scope} />}
                    {type === "hot" && !isTeam && emailsIn(job.description as string).length > 0 && <SelectBox job={{ id: job.id as string, title: String(job.title), portal: String(job.portal) }} applied={false} scope={scope} />}
                    <div className="min-w-0"><h2 className="text-base font-bold text-slate-900">{job.title}</h2>
                    <p className="mt-0.5 text-sm font-medium text-slate-600">{job.company}</p></div>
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
                {type === "hot" && (emailsIn(job.description as string).length > 0 || phonesIn(job.description as string).length > 0) && (
                  <div className="mt-3 flex flex-wrap items-center gap-2 text-xs">
                    <span className="font-semibold text-slate-500">Contact in the post:</span>
                    {emailsIn(job.description as string).map((e) => <a key={e} href={`mailto:${e}`} className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2.5 py-1 font-semibold text-emerald-800 hover:underline"><Mail size={12} /> {e}</a>)}
                    {phonesIn(job.description as string).map((ph) => <a key={ph} href={`tel:${ph.replace(/\s/g, "")}`} className="inline-flex items-center gap-1 rounded-full bg-slate-100 px-2.5 py-1 font-semibold text-slate-700 hover:underline"><Phone size={12} /> {ph}</a>)}
                  </div>
                )}
                {Array.isArray(job.skills) && job.skills.length > 0 && (
                  <div className="mt-3 flex flex-wrap gap-1.5">{job.skills.slice(0, 6).map((s: string) => <span key={s} className="rounded-md bg-indigo-50 px-2 py-0.5 text-[11px] font-medium text-indigo-700">{s}</span>)}</div>
                )}
                <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
                  {type === "regular" && !isTeam
                    ? <Link href={applyHref([job.id as string], q, here)} className={`inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-sm font-semibold ${act?.applied ? "border border-slate-300 text-slate-600" : "bg-emerald-600 text-white hover:bg-emerald-700"}`}>{act?.applied ? "Open again" : "Apply"}</Link>
                    : <a href={`/api/jobs/go/${job.id}`} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-700">{type === "hot" ? "View post" : `Open on ${PORTALS[job.portal as string] ?? "portal"}`} <ExternalLink size={14} /></a>}
                  {!isTeam && <JobActions jobId={job.id as string} applied={act?.applied ?? false} appliedAt={act?.applied_at ?? null} resumeRole={act?.resume_role ?? null} opened={(act?.clicks ?? 0) > 0} saved={act?.saved ?? false} />}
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
        {!isTeam && <SelectBar scope={scope} role={q} from={here} mode={type === "hot" ? "email" : "apply"} />}
      </div>
    </main>
  );
}

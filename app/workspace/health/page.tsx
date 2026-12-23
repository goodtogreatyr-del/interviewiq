import Link from "next/link";
import { redirect } from "next/navigation";
import { Activity, AlertTriangle, BarChart3, BookOpen, CheckCircle2, GraduationCap, HeartPulse, RefreshCw, ShieldCheck, Users, Video, TrendingUp, XCircle } from "lucide-react";
import { createClient } from "@/lib/supabase/server";
import GrantExtra from "./grant-extra";

// System health for the placement team. Everything here is read from the live database at request time:
// recorded errors, stuck interviews and whether the keys the interviews need are configured on the server.
export const dynamic = "force-dynamic";

const nav = [
  ["Overview", "/workspace/overview", BarChart3],
  ["Students", "/workspace/students", Users],
  ["Interview activity", "/workspace/activity", Video],
  ["Analytics & reports", "/workspace/analytics", Activity],
  ["Improvement hub", "/workspace/improvement", TrendingUp],
  ["Interview tracks", "/workspace/tracks", BookOpen],
  ["System health", "/workspace/health", HeartPulse],
] as const;

type ErrorRow = { id: string; source: string; area: string; message: string; detail: string | null; created_at: string };
type Summary = { last_hour: number; last_day: number; last_week: number; newest: string | null };

const when = (iso: string) => new Date(iso).toLocaleString("en-IN", { dateStyle: "medium", timeStyle: "short" });

function Light({ ok, label, note }: { ok: boolean; label: string; note: string }) {
  return (
    <div className={`flex items-start gap-3 rounded-xl border p-4 ${ok ? "border-emerald-200 bg-emerald-50" : "border-rose-200 bg-rose-50"}`}>
      {ok ? <CheckCircle2 size={18} className="mt-0.5 shrink-0 text-emerald-600" /> : <XCircle size={18} className="mt-0.5 shrink-0 text-rose-600" />}
      <div>
        <p className={`text-sm font-bold ${ok ? "text-emerald-900" : "text-rose-900"}`}>{label}</p>
        <p className={`mt-0.5 text-xs leading-5 ${ok ? "text-emerald-800/80" : "text-rose-800/80"}`}>{note}</p>
      </div>
    </div>
  );
}

export default async function SystemHealth() {
  const supabase = await createClient();
  const { data: { user }, error: authError } = await supabase.auth.getUser();
  if (authError || !user) redirect("/login");

  const { data: memberships } = await supabase
    .from("college_memberships")
    .select("college_id, role")
    .eq("user_id", user.id)
    .in("role", ["college_admin", "placement_head"])
    .limit(1);

  const membership = memberships?.[0];
  if (!membership) {
    return <main className="grid min-h-screen place-items-center bg-slate-50 p-6"><section className="max-w-lg rounded-2xl border border-slate-200 bg-white p-8"><h1 className="text-xl font-bold text-slate-900">System health is restricted</h1><p className="mt-2 text-sm leading-6 text-slate-600">Only a college administrator or placement head can open this page.</p><Link href="/workspace/overview" className="mt-5 inline-flex rounded-lg bg-indigo-600 px-4 py-2 text-sm font-semibold text-white">Back to overview</Link></section></main>;
  }

  const since = new Date(Date.now() - 24 * 3600 * 1000).toISOString();
  const [collegeResult, summaryResult, errorsResult, stuckResult, recentInterview, limitsResult] = await Promise.all([
    supabase.from("colleges").select("name, hr_interview_limit, domain_interview_limit").eq("id", membership.college_id).maybeSingle(),
    supabase.rpc("get_error_summary"),
    supabase.from("app_errors").select("id, source, area, message, detail, created_at").order("created_at", { ascending: false }).limit(40),
    supabase.from("interview_sessions").select("id", { count: "exact", head: true }).eq("college_id", membership.college_id).eq("status", "in_progress").lt("started_at", since),
    supabase.from("interview_sessions").select("created_at, status, interview_type").eq("college_id", membership.college_id).order("created_at", { ascending: false }).limit(1).maybeSingle(),
    supabase.from("interview_sessions").select("id", { count: "exact", head: true }).eq("college_id", membership.college_id).gte("created_at", since),
  ]);

  const collegeName = collegeResult.data?.name ?? "College workspace";
  const summary = (summaryResult.data ?? { last_hour: 0, last_day: 0, last_week: 0, newest: null }) as Summary;
  const errors = (errorsResult.data ?? []) as ErrorRow[];
  const stuck = stuckResult.count ?? 0;
  const interviews24h = limitsResult.count ?? 0;
  const dbOk = !errorsResult.error && !collegeResult.error;
  const openaiOk = Boolean(process.env.OPENAI_API_KEY);
  const apifyOk = Boolean(process.env.APIFY_TOKEN);
  const quiet = summary.last_day === 0;

  return <main className="min-h-screen bg-[#f6f7fb] md:flex">
    <aside className="w-full border-b border-slate-200 bg-white px-5 py-5 md:min-h-screen md:w-64 md:border-b-0 md:border-r md:px-4">
      <Link href="/workspace/overview" className="mb-8 flex items-center gap-3 px-2"><div className="grid h-10 w-10 place-items-center rounded-xl bg-indigo-600 text-white"><GraduationCap size={22}/></div><div><div className="text-lg font-extrabold tracking-tight text-slate-900">INTERVIEW<span className="text-indigo-600">IQ</span></div><div className="text-[10px] font-semibold uppercase tracking-[0.18em] text-slate-400">Placement intelligence</div></div></Link>
      <div className="mb-2 px-3 text-[10px] font-bold uppercase tracking-[0.16em] text-slate-400">Workspace</div>
      <nav className="space-y-1">{nav.map(([label, href, Icon]) => <Link key={href} href={href} aria-current={href === "/workspace/health" ? "page" : undefined} className={`flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-medium ${href === "/workspace/health" ? "bg-indigo-50 text-indigo-700" : "text-slate-500 hover:bg-slate-50 hover:text-slate-900"}`}><Icon size={18}/>{label}</Link>)}</nav>
      <div className="mt-10 rounded-2xl bg-slate-900 p-4 text-white"><div className="mb-2 flex items-center gap-2 text-xs font-semibold text-indigo-200"><ShieldCheck size={15}/> Authorized workspace</div><p className="text-sm font-semibold">{collegeName}</p></div>
    </aside>

    <section className="min-w-0 flex-1 px-5 py-7 md:px-9 md:py-9">
      <header className="mb-8 flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="text-sm font-medium text-slate-500">{collegeName}</p>
          <h1 className="mt-1 text-2xl font-bold tracking-tight text-slate-900 md:text-3xl">System health</h1>
          <p className="mt-2 text-sm text-slate-500">Check this page before a demo or a batch of interviews. Everything is read live, nothing is cached.</p>
        </div>
        <Link href="/workspace/health" className="inline-flex items-center gap-2 rounded-xl border border-slate-300 bg-white px-4 py-2.5 text-sm font-semibold text-slate-700"><RefreshCw size={15}/> Refresh</Link>
      </header>

      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <Light ok={dbOk} label="Database" note={dbOk ? "Reachable and answering queries." : "The database did not answer. Students cannot sign in or save interviews."} />
        <Light ok={openaiOk} label="Interview voice key" note={openaiOk ? "OpenAI key is configured on the server." : "OPENAI_API_KEY is missing on the server. Voice interviews will not start."} />
        <Light ok={apifyOk} label="Job search key" note={apifyOk ? "Apify token is configured." : "APIFY_TOKEN is missing. Job fetching will not run."} />
        <Light ok={summary.last_hour === 0} label="Errors in the last hour" note={summary.last_hour === 0 ? "No errors recorded in the last hour." : `${summary.last_hour} error${summary.last_hour === 1 ? "" : "s"} recorded in the last hour. See the list below.`} />
      </div>

      <div className="mt-6 grid gap-6 xl:grid-cols-[1fr_1.4fr]">
        <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
          <h2 className="font-bold text-slate-900">Last 24 hours</h2>
          <dl className="mt-4 space-y-3 text-sm">
            <div className="flex items-baseline justify-between gap-3"><dt className="text-slate-600">Interviews started</dt><dd className="text-lg font-bold text-slate-900">{interviews24h}</dd></div>
            <div className="flex items-baseline justify-between gap-3"><dt className="text-slate-600">Errors recorded</dt><dd className={`text-lg font-bold ${summary.last_day ? "text-rose-600" : "text-emerald-600"}`}>{summary.last_day}</dd></div>
            <div className="flex items-baseline justify-between gap-3"><dt className="text-slate-600">Errors this week</dt><dd className="text-lg font-bold text-slate-900">{summary.last_week}</dd></div>
            <div className="flex items-baseline justify-between gap-3"><dt className="text-slate-600">Interviews stuck over a day</dt><dd className={`text-lg font-bold ${stuck ? "text-amber-600" : "text-emerald-600"}`}>{stuck}</dd></div>
          </dl>
          <p className="mt-4 rounded-xl bg-slate-50 p-3 text-xs leading-5 text-slate-500">
            A stuck interview is one a student opened but never finished, usually a closed tab or a dropped connection. A few are normal; a sudden jump means the voice connection is failing.
          </p>
          <div className="mt-4 rounded-xl border border-slate-200 p-4">
            <p className="text-sm font-semibold text-slate-800">Interview limits per student</p>
            <p className="mt-1 text-sm text-slate-600">HR: <b>{collegeResult.data?.hr_interview_limit ?? "no limit"}</b> · Domain: <b>{collegeResult.data?.domain_interview_limit ?? "no limit"}</b></p>
            <p className="mt-2 text-xs leading-5 text-slate-500">Each voice interview costs money, so students cannot exceed this. An attempt counts only when the interview actually records something.</p>
          </div>
          {membership.role === "college_admin" || membership.role === "placement_head" ? <GrantExtra collegeId={membership.college_id} /> : null}
          <div className="mt-4 rounded-xl border border-slate-200 p-4">
            <p className="text-sm font-semibold text-slate-800">Uptime monitoring</p>
            <p className="mt-1 text-xs leading-5 text-slate-500">Point any free uptime service at <code className="rounded bg-slate-100 px-1.5 py-0.5 text-[11px]">/api/health</code>. It answers 200 when the app and database are healthy, and 503 when they are not.</p>
          </div>
        </section>

        <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <h2 className="font-bold text-slate-900">Recent errors</h2>
            <span className="text-xs text-slate-400">{summary.newest ? `Newest: ${when(summary.newest)}` : "Nothing recorded yet"}</span>
          </div>
          {quiet && errors.length === 0 ? (
            <div className="mt-5 flex items-start gap-3 rounded-xl bg-emerald-50 p-4"><CheckCircle2 size={18} className="mt-0.5 shrink-0 text-emerald-600" /><p className="text-sm leading-6 text-emerald-900">No errors recorded. Anything that breaks for a signed-in user from now on appears here within seconds.</p></div>
          ) : (
            <ul className="mt-4 divide-y divide-slate-100">
              {errors.map((row) => (
                <li key={row.id} className="py-3">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${row.source === "client" ? "bg-amber-50 text-amber-700" : "bg-rose-50 text-rose-700"}`}>{row.source === "client" ? "Browser" : "Server"}</span>
                    <span className="text-xs font-semibold text-slate-700">{row.area}</span>
                    <span className="text-xs text-slate-400">{when(row.created_at)}</span>
                  </div>
                  <p className="mt-1 text-sm text-slate-800">{row.message}</p>
                  {row.detail && <details className="mt-1"><summary className="cursor-pointer text-xs font-medium text-slate-500">Technical detail</summary><pre className="mt-1 max-h-40 overflow-auto whitespace-pre-wrap rounded-lg bg-slate-50 p-2 text-[11px] leading-5 text-slate-600">{row.detail}</pre></details>}
                </li>
              ))}
            </ul>
          )}
          {errors.length >= 40 && <p className="mt-3 text-xs text-slate-400">Showing the 40 newest. Older entries are kept for 30 days.</p>}
          {!quiet && errors.length === 0 && (
            <div className="mt-5 flex items-start gap-3 rounded-xl bg-amber-50 p-4"><AlertTriangle size={18} className="mt-0.5 shrink-0 text-amber-600" /><p className="text-sm leading-6 text-amber-900">Errors were counted but none can be shown here, which means they belong to another college.</p></div>
          )}
        </section>
      </div>
    </section>
  </main>;
}

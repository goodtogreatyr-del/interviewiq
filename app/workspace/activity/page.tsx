import Link from "next/link";
import { redirect } from "next/navigation";
import { FileText, Camera, Activity,
  ArrowLeft,
  BarChart3,
  BookOpen,
  ChevronLeft,
  ChevronRight,
  Clock3,
  GraduationCap,
  ShieldCheck,
  Users,
  Video,
  TrendingUp, HeartPulse } from "lucide-react";
import { createClient } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";

const PAGE_SIZE = 25;
const STATUSES = ["scheduled", "in_progress", "completed", "cancelled"] as const;
const TYPES = ["HR", "DOMAIN"] as const;

type SearchParams = Promise<{
  page?: string;
  status?: string;
  type?: string;
  q?: string;
}>;

type Membership = { college_id: string; role: string };
type StudentRelation = {
  full_name: string;
  specialization: string | null;
  batch_id: string | null;
};
type InterviewRow = {
  id: string;
  student_id: string;
  interview_type: string;
  status: string;
  created_at: string;
  started_at: string | null;
  completed_at: string | null;
  interview_context: Record<string, unknown> | null;
  student_profiles: StudentRelation | StudentRelation[] | null;
};
type ReportRow = {
  interview_id: string;
  overall_score: number | null;
  created_at: string;
};

const nav = [
  ["Overview", "/workspace/overview", BarChart3],
  ["Students", "/workspace/students", Users],
  ["Interview activity", "/workspace/activity", Video],
  ["Student reports", "/workspace/reports", FileText],
  ["Video interviews", "/workspace/videos", Camera],
  ["Analytics & reports", "/workspace/analytics", Activity],
  ["Improvement hub", "/workspace/improvement", TrendingUp],
  ["Interview tracks", "/workspace/tracks", BookOpen],
  ["System health", "/workspace/health", HeartPulse],
] as const;

function formatDate(value: string | null) {
  if (!value) return "—";
  const date = new Date(value);
  return Number.isNaN(date.getTime())
    ? "—"
    : new Intl.DateTimeFormat("en-IN", {
        day: "2-digit",
        month: "short",
        year: "numeric",
        hour: "2-digit",
        minute: "2-digit",
      }).format(date);
}

function targetLabel(context: Record<string, unknown> | null) {
  const role = typeof context?.target_role === "string" ? context.target_role.trim() : "";
  const company = typeof context?.target_company === "string" ? context.target_company.trim() : "";
  if (!role) return null;
  return company ? `${role} at ${company}` : role;
}

function statusClass(status: string) {
  switch (status) {
    case "completed":
      return "bg-emerald-50 text-emerald-700";
    case "in_progress":
      return "bg-blue-50 text-blue-700";
    case "scheduled":
      return "bg-amber-50 text-amber-700";
    case "cancelled":
      return "bg-slate-100 text-slate-600";
    default:
      return "bg-slate-100 text-slate-600";
  }
}

function pageHref(page: number, status: string, type: string, q: string) {
  const params = new URLSearchParams();
  if (page > 1) params.set("page", String(page));
  if (status !== "all") params.set("status", status);
  if (type !== "all") params.set("type", type);
  if (q) params.set("q", q);
  const query = params.toString();
  return query ? `/workspace/activity?${query}` : "/workspace/activity";
}

function AccessMessage({ title, message }: { title: string; message: string }) {
  return (
    <main className="grid min-h-screen place-items-center bg-slate-50 p-6">
      <section className="max-w-lg rounded-2xl border border-slate-200 bg-white p-8">
        <h1 className="text-xl font-bold text-slate-900">{title}</h1>
        <p className="mt-2 text-sm leading-6 text-slate-600">{message}</p>
        <Link href="/workspace/overview" className="mt-5 inline-flex rounded-lg bg-indigo-600 px-4 py-2 text-sm font-semibold text-white">
          Return to placement overview
        </Link>
      </section>
    </main>
  );
}

export default async function InterviewActivityPage({
  searchParams,
}: {
  searchParams: SearchParams;
}) {
  const params = await searchParams;
  const requestedPage = Number(params.page ?? "1");
  const page = Number.isInteger(requestedPage) && requestedPage > 0
    ? Math.min(requestedPage, 100000)
    : 1;
  const status = STATUSES.includes(params.status as (typeof STATUSES)[number])
    ? params.status!
    : "all";
  const interviewType = TYPES.includes(params.type as (typeof TYPES)[number])
    ? params.type!
    : "all";
  const search = (params.q ?? "").trim().replace(/[\u0000-\u001F\u007F]/g, "").slice(0, 80);

  const supabase = await createClient();
  const { data: { user }, error: authError } = await supabase.auth.getUser();
  if (authError || !user) redirect("/login");

  const { data: memberships, error: membershipError } = await supabase
    .from("college_memberships")
    .select("college_id, role")
    .eq("user_id", user.id)
    .in("role", ["college_admin", "placement_head", "placement_staff"])
    .limit(2);

  if (membershipError || !memberships?.length) {
    return <AccessMessage title="Interview activity unavailable" message="An active placement-team membership is required to view interview activity." />;
  }

  if (memberships.length > 1) {
    return <AccessMessage title="Choose an institution" message="This account is linked to more than one college. Select an institution before viewing its interview records, so college data is never combined." />;
  }

  const membership = memberships[0] as Membership;
  const collegeId = membership.college_id;

  let sessionQuery = supabase
    .from("interview_sessions")
    .select(
      "id, student_id, interview_type, status, created_at, started_at, completed_at, interview_context, student_profiles!interview_sessions_student_college_fkey!inner(full_name, specialization, batch_id)",
      { count: "exact" }
    )
    .eq("college_id", collegeId)
    .order("created_at", { ascending: false })
    .range((page - 1) * PAGE_SIZE, page * PAGE_SIZE - 1);

  if (status !== "all") sessionQuery = sessionQuery.eq("status", status);
  if (interviewType !== "all") sessionQuery = sessionQuery.eq("interview_type", interviewType);
  if (search) sessionQuery = sessionQuery.filter("student_profiles.full_name", "ilike", `%${search}%`);

  const [collegeResult, batchesResult, sessionsResult] = await Promise.all([
    supabase.from("colleges").select("name").eq("id", collegeId).maybeSingle(),
    supabase.from("college_batches").select("id, name").eq("college_id", collegeId),
    sessionQuery,
  ]);

  if (collegeResult.error || batchesResult.error || sessionsResult.error) {
    console.error("Placement activity query failed", {
      college: collegeResult.error,
      batches: batchesResult.error,
      sessions: sessionsResult.error,
    });
    return <AccessMessage title="Interview activity could not be loaded" message="Please refresh the page. If the issue continues, ask your administrator to verify the placement workspace permissions." />;
  }

  const sessions = (sessionsResult.data ?? []) as unknown as InterviewRow[];
  const total = sessionsResult.count ?? 0;
  const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const sessionIds = sessions.map((session) => session.id);

  const reportsResult = sessionIds.length
    ? await supabase
        .from("assessment_reports")
        .select("interview_id, overall_score, created_at")
        .eq("college_id", collegeId)
        .in("interview_id", sessionIds)
    : { data: [], error: null };

  if (reportsResult.error) {
    console.error("Placement activity assessment lookup failed", reportsResult.error);
    return <AccessMessage title="Assessment summaries could not be loaded" message="Interview records are available, but their assessment summaries could not be retrieved. Please refresh or contact your administrator." />;
  }

  const reportByInterview = new Map(
    ((reportsResult.data ?? []) as ReportRow[]).map((report) => [report.interview_id, report])
  );
  const batchNames = new Map(
    (batchesResult.data ?? []).map((batch) => [batch.id as string, batch.name as string])
  );
  const collegeName = collegeResult.data?.name ?? "College workspace";

  return (
    <main className="min-h-screen bg-[#f6f7fb] md:flex">
      <aside className="w-full border-b border-slate-200 bg-white px-5 py-5 md:min-h-screen md:w-64 md:border-b-0 md:border-r md:px-4">
        <Link href="/workspace/overview" className="mb-8 flex items-center gap-3 px-2">
          <div className="grid h-10 w-10 place-items-center rounded-xl bg-indigo-600 text-white"><GraduationCap size={22} /></div>
          <div><div className="text-lg font-extrabold tracking-tight text-slate-900">INTERVIEW<span className="text-indigo-600">IQ</span></div><div className="text-[10px] font-semibold uppercase tracking-[0.18em] text-slate-400">Placement intelligence</div></div>
        </Link>
        <div className="mb-2 px-3 text-[10px] font-bold uppercase tracking-[0.16em] text-slate-400">Workspace</div>
        <nav className="space-y-1">
          {nav.map(([label, href, Icon]) => {
            const active = href === "/workspace/activity";
            return <Link key={href} href={href} aria-current={active ? "page" : undefined} className={`flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-medium ${active ? "bg-indigo-50 text-indigo-700" : "text-slate-500 hover:bg-slate-50 hover:text-slate-900"}`}><Icon size={18} />{label}</Link>;
          })}
        </nav>
        <div className="mt-10 rounded-2xl bg-slate-900 p-4 text-white">
          <div className="mb-2 flex items-center gap-2 text-xs font-semibold text-indigo-200"><ShieldCheck size={15} /> Authorized workspace</div>
          <p className="text-sm font-semibold">{collegeName}</p>
          <p className="mt-2 text-xs leading-5 text-slate-300">Records follow your active college role and batch assignments.</p>
        </div>
        <div className="mt-6 border-t border-slate-100 px-2 pt-5">
          <p className="truncate text-sm font-semibold text-slate-800">{user.email}</p>
          <p className="mt-1 text-xs capitalize text-slate-400">{membership.role.replaceAll("_", " ")}</p>
        </div>
      </aside>

      <section className="min-w-0 flex-1 px-5 py-7 md:px-9 md:py-9">
        <header className="mb-7">
          <Link href="/workspace/overview" className="inline-flex items-center gap-2 text-xs font-semibold text-slate-500 hover:text-indigo-600"><ArrowLeft size={14} /> Placement overview</Link>
          <p className="mt-5 text-sm font-medium text-slate-500">{collegeName}</p>
          <h1 className="mt-1 text-3xl font-bold tracking-tight text-slate-900">Interview activity</h1>
          <p className="mt-2 max-w-2xl text-sm leading-6 text-slate-500">Review interview status and saved practice-assessment scores. Transcript content is not displayed in this overview.</p>
        </header>

        <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm md:p-6">
          <form method="get" action="/workspace/activity" className="grid gap-3 md:grid-cols-[1.5fr_1fr_1fr_auto_auto] md:items-end">
            <div>
              <label htmlFor="activity-search" className="text-xs font-semibold text-slate-600">Student name</label>
              <input id="activity-search" name="q" defaultValue={search} maxLength={80} placeholder="Search by student name" className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2.5 text-sm outline-none focus:border-indigo-500" />
            </div>
            <div>
              <label htmlFor="activity-status" className="text-xs font-semibold text-slate-600">Status</label>
              <select id="activity-status" name="status" defaultValue={status} className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2.5 text-sm">
                <option value="all">All statuses</option>
                <option value="scheduled">Scheduled</option>
                <option value="in_progress">In progress</option>
                <option value="completed">Completed</option>
                <option value="cancelled">Cancelled</option>
              </select>
            </div>
            <div>
              <label htmlFor="activity-type" className="text-xs font-semibold text-slate-600">Interview type</label>
              <select id="activity-type" name="type" defaultValue={interviewType} className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2.5 text-sm">
                <option value="all">All interview types</option>
                <option value="HR">HR</option>
                <option value="DOMAIN">Domain</option>
              </select>
            </div>
            <button type="submit" className="rounded-xl bg-indigo-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-indigo-700">Apply filters</button>
            <Link href="/workspace/activity" className="rounded-xl border border-slate-200 px-4 py-2.5 text-center text-sm font-semibold text-slate-600 hover:bg-slate-50">Reset</Link>
          </form>
        </section>

        <section className="mt-6 overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 px-5 py-5 md:px-6">
            <div><h2 className="font-bold text-slate-900">Interview records</h2><p className="mt-1 text-sm text-slate-500">{total.toLocaleString("en-IN")} matching records · page {page} of {totalPages}</p></div>
            <div className="inline-flex items-center gap-2 rounded-full border border-slate-200 px-3 py-2 text-xs font-semibold text-slate-500"><Clock3 size={14} /> Updated when the page is refreshed</div>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full min-w-[1000px] text-left text-sm">
              <thead className="bg-slate-50 text-xs uppercase tracking-wide text-slate-400">
                <tr><th className="px-5 py-3 font-semibold md:px-6">Student</th><th className="px-4 py-3 font-semibold">Interview</th><th className="px-4 py-3 font-semibold">Target role / company</th><th className="px-4 py-3 font-semibold">Batch</th><th className="px-4 py-3 font-semibold">Status</th><th className="px-4 py-3 font-semibold">Activity date</th><th className="px-5 py-3 font-semibold md:px-6">Practice score</th></tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {sessions.map((session) => {
                  const related = Array.isArray(session.student_profiles) ? session.student_profiles[0] : session.student_profiles;
                  const report = reportByInterview.get(session.id);
                  return (
                    <tr key={session.id} className="hover:bg-slate-50/70">
                      <td className="px-5 py-4 md:px-6">
                        <Link href={`/workspace/reports?student=${session.student_id}`} title="Open this student's reports" className="font-semibold text-slate-800 hover:text-indigo-700 hover:underline">{related?.full_name ?? "Student record unavailable"}</Link>
                        <p className="mt-1 text-xs text-slate-400">{related?.specialization || "Specialization not specified"}</p>
                      </td>
                      <td className="px-4 py-4 text-slate-600">{session.interview_type === "HR" ? "HR interview" : "Domain interview"}<p className="mt-1 text-[11px] text-slate-400">ID {session.id.slice(0, 8)}</p></td>
                      <td className="px-4 py-4 text-slate-600">{targetLabel(session.interview_context) ?? <span className="text-slate-400">{session.interview_type === "DOMAIN" ? "General practice" : "—"}</span>}</td>
                      <td className="px-4 py-4 text-slate-600">{related?.batch_id ? batchNames.get(related.batch_id) ?? "Assigned batch" : "Not assigned"}</td>
                      <td className="px-4 py-4"><span className={`inline-flex rounded-full px-2.5 py-1 text-xs font-semibold ${statusClass(session.status)}`}>{session.status.replaceAll("_", " ")}</span></td>
                      <td className="px-4 py-4 whitespace-nowrap text-slate-500">{formatDate(session.completed_at ?? session.started_at ?? session.created_at)}</td>
                      <td className="px-5 py-4 font-semibold text-slate-800 md:px-6">{report?.overall_score === null || report?.overall_score === undefined ? <span className="font-normal text-slate-400">{session.status === "completed" ? "Awaiting assessment" : "—"}</span> : `${Math.round(Number(report.overall_score))}/100`}</td>
                    </tr>
                  );
                })}
                {sessions.length === 0 && <tr><td colSpan={7} className="px-6 py-14 text-center"><p className="font-semibold text-slate-700">No interview records found</p><p className="mt-1 text-sm text-slate-500">Try adjusting the filters, or check whether students have started their practice sessions.</p></td></tr>}
              </tbody>
            </table>
          </div>
          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 px-5 py-4 md:px-6">
            <p className="text-xs text-slate-500">Showing {total === 0 ? 0 : (page - 1) * PAGE_SIZE + 1}–{Math.min(page * PAGE_SIZE, total)} of {total.toLocaleString("en-IN")}</p>
            <div className="flex items-center gap-2">
              <Link aria-disabled={page <= 1} tabIndex={page <= 1 ? -1 : undefined} href={pageHref(Math.max(1, page - 1), status, interviewType, search)} className={`inline-flex items-center gap-1 rounded-lg border border-slate-200 px-3 py-2 text-xs font-semibold ${page <= 1 ? "pointer-events-none opacity-40" : "text-slate-600 hover:bg-slate-50"}`}><ChevronLeft size={14} /> Previous</Link>
              <span className="min-w-20 text-center text-xs font-semibold text-slate-600">Page {page} of {totalPages}</span>
              <Link aria-disabled={page >= totalPages} tabIndex={page >= totalPages ? -1 : undefined} href={pageHref(Math.min(totalPages, page + 1), status, interviewType, search)} className={`inline-flex items-center gap-1 rounded-lg border border-slate-200 px-3 py-2 text-xs font-semibold ${page >= totalPages ? "pointer-events-none opacity-40" : "text-slate-600 hover:bg-slate-50"}`}>Next <ChevronRight size={14} /></Link>
            </div>
          </div>
          <div className="border-t border-slate-100 bg-slate-50/70 px-5 py-4 md:px-6"><p className="text-xs leading-5 text-slate-500">Records are filtered by database row-level security. Placement staff have read-only access to their own college's records. Scores are practice indicators and must not be used as standalone hiring decisions.</p></div>
        </section>
      </section>
    </main>
  );
}

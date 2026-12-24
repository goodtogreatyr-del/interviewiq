import Link from "next/link";
import { redirect } from "next/navigation";
import { ArrowLeft, ChevronDown } from "lucide-react";
import { createClient } from "@/lib/supabase/server";
import VideoReport from "@/components/video-report";
import { canWatch, daysLeft, MODE_LABELS } from "@/lib/interviews/modes";
import { recordingsFor } from "@/lib/interviews/recordings";
import { MIN_ANSWERS } from "@/lib/interviews/last-answer";
import type { PresenceData } from "@/lib/interviews/presence";

export const dynamic = "force-dynamic";
const PAGE = 20;
const MODES = ["frames", "full", "deep"];

type Student = { full_name: string; section: string | null; specialization: string | null };
type Report = { interview_id: string; overall_score: number | null; presence_overall: number | null; presence_scores: PresenceData | null };
type Row = { id: string; student_id: string; interview_type: string; media_mode: string; status: string; started_at: string | null; transcript: unknown; student_profiles: Student | Student[] | null };

export default async function VideoInterviewsPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const params = await searchParams;
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect("/login");
  const { data: memberships } = await supabase.from("college_memberships").select("college_id").eq("user_id", user.id)
    .in("role", ["college_admin", "placement_head", "placement_staff"]).limit(2);
  if (memberships?.length !== 1) redirect("/workspace/overview");
  const collegeId = memberships[0].college_id as string;

  const mode = MODES.includes(params.mode ?? "") ? params.mode! : "";
  const type = ["HR", "DOMAIN"].includes(params.type ?? "") ? params.type! : "";
  const section = ["A", "B", "IB"].includes(params.section ?? "") ? params.section! : "";
  const q = (params.q ?? "").replace(/[%_\\\u0000-\u001F]/g, "").trim().slice(0, 80);
  const page = Math.max(1, Math.min(10000, Math.trunc(Number(params.page ?? 1)) || 1));

  let query = supabase.from("interview_sessions")
    .select("id, student_id, interview_type, media_mode, status, started_at, transcript, student_profiles!interview_sessions_student_college_fkey!inner(full_name, section, specialization)", { count: "exact" })
    .eq("college_id", collegeId).eq("status", "completed").in("media_mode", mode ? [mode] : MODES)
    .order("started_at", { ascending: false }).range((page - 1) * PAGE, page * PAGE - 1);
  if (type) query = query.eq("interview_type", type);
  if (section) query = query.eq("student_profiles.section", section);
  if (q) query = query.ilike("student_profiles.full_name", `%${q}%`);
  const { data, count, error } = await query;
  const rows = (data ?? []) as unknown as Row[];
  const ids = rows.map((r) => r.id);
  const [recordings, { data: reportRows }] = await Promise.all([
    recordingsFor(supabase, ids),
    ids.length ? supabase.from("assessment_reports").select("interview_id, overall_score, presence_overall, presence_scores").in("interview_id", ids) : Promise.resolve({ data: [] }),
  ]);
  const reports = new Map(((reportRows ?? []) as Report[]).map((r) => [r.interview_id, r]));
  const pages = Math.max(1, Math.ceil((count ?? 0) / PAGE));
  const link = (p: number) => `/workspace/videos?${new URLSearchParams(Object.entries({ mode, type, section, q, page: String(p) }).filter(([, v]) => v))}`;
  const select = "mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm";

  return (
    <main className="min-h-screen bg-[#f6f7fb] px-5 py-8 md:px-10">
      <div className="mx-auto max-w-5xl">
        <Link href="/workspace/overview" className="inline-flex items-center gap-2 text-sm font-semibold text-slate-500 hover:text-indigo-600"><ArrowLeft size={15} /> Placement overview</Link>
        <h1 className="mt-5 text-2xl font-extrabold tracking-tight text-slate-900">Video interviews</h1>
        <p className="mt-1 max-w-2xl text-sm leading-6 text-slate-500">Open a student to watch the interview and read the on-camera analysis. A report needs at least {MIN_ANSWERS} answers from the student. Videos are deleted after 15 days; the analysis stays.</p>

        <form method="get" className="mt-6 grid gap-3 rounded-2xl border border-slate-200 bg-white p-4 sm:grid-cols-2 lg:grid-cols-[1.4fr_1.4fr_1fr_1fr_auto] lg:items-end">
          <label className="text-xs font-semibold text-slate-600">Student name<input name="q" defaultValue={q} className={select} /></label>
          <label className="text-xs font-semibold text-slate-600">Mode<select name="mode" defaultValue={mode} className={select}><option value="">All video modes</option>{MODES.map((m) => <option key={m} value={m}>{MODE_LABELS[m]}</option>)}</select></label>
          <label className="text-xs font-semibold text-slate-600">Interview<select name="type" defaultValue={type} className={select}><option value="">HR and Domain</option><option value="HR">HR</option><option value="DOMAIN">Domain</option></select></label>
          <label className="text-xs font-semibold text-slate-600">Section<select name="section" defaultValue={section} className={select}><option value="">All</option><option>A</option><option>B</option><option>IB</option></select></label>
          <button className="rounded-lg bg-indigo-600 px-4 py-2 text-sm font-semibold text-white hover:bg-indigo-700">Show</button>
        </form>

        {error && <p role="alert" className="mt-5 rounded-xl bg-rose-50 p-4 text-sm text-rose-700">Video interviews could not be loaded. Please refresh.</p>}
        {!error && !rows.length && <p className="mt-5 rounded-2xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-600">No video interviews {q || mode || type || section ? "match these filters" : "yet. They appear here as soon as a student finishes one"}.</p>}

        <div className="mt-5 space-y-3">
          {rows.map((row) => {
            const student = Array.isArray(row.student_profiles) ? row.student_profiles[0] : row.student_profiles;
            const report = reports.get(row.id);
            const recording = recordings.get(row.id) ?? null;
            const answers = Array.isArray(row.transcript) ? row.transcript.filter((e: { speaker?: string }) => e.speaker === "You").length : 0;
            return (
              <details key={row.id} className="group rounded-2xl border border-slate-200 bg-white">
                <summary className="flex cursor-pointer list-none flex-wrap items-center gap-x-6 gap-y-2 p-4">
                  <span className="min-w-[180px] flex-1"><b className="text-slate-900">{student?.full_name ?? "Student"}</b><span className="mt-0.5 block text-xs text-slate-500">Section {student?.section ?? "not set"} · {student?.specialization || "Domain not set"}</span></span>
                  <span className="text-xs leading-5 text-slate-600"><b className="text-violet-700">{MODE_LABELS[row.media_mode]}</b><br />{row.interview_type === "HR" ? "HR" : "Domain"} · {row.started_at ? new Date(row.started_at).toLocaleDateString("en-IN", { day: "numeric", month: "short", timeZone: "Asia/Kolkata" }) : ""}</span>
                  <span className="text-xs leading-5 text-slate-600">Answers <b className="text-base text-indigo-700">{report?.overall_score != null ? Math.round(Number(report.overall_score)) : "–"}</b><br />On camera <b className="text-base text-violet-700">{report?.presence_overall ?? "–"}</b></span>
                  <span className="w-28 text-xs text-slate-500">{recording ? (canWatch(recording) ? `Video: ${daysLeft(recording.expires_at)} ${daysLeft(recording.expires_at) === 1 ? "day" : "days"} left` : "Video deleted") : "No video saved"}</span>
                  <ChevronDown size={18} className="text-slate-400 transition group-open:rotate-180" />
                </summary>
                <div className="border-t border-slate-100 p-4">
                  <VideoReport interviewId={row.id} mode={row.media_mode} presence={report?.presence_scores ?? null} overall={report?.presence_overall ?? null} recording={recording} hasReport={!!report} />
                  <Link href={`/workspace/reports?student=${row.student_id}`} className="mt-4 inline-block text-sm font-semibold text-indigo-700 hover:underline">Compare all reports of this student</Link>
                  {!report && <p className="mt-3 text-sm text-slate-500">{answers < MIN_ANSWERS ? `No analysis: the student ended after ${answers} ${answers === 1 ? "answer" : "answers"}, and a report needs ${MIN_ANSWERS}.` : "The student has not generated the assessment for this interview yet."}</p>}
                  {report && !report.presence_scores && row.media_mode !== "deep" && <p className="mt-3 text-sm text-slate-500">No on-camera analysis was saved for this interview.</p>}
                </div>
              </details>
            );
          })}
        </div>

        {pages > 1 && <div className="mt-5 flex items-center justify-between text-sm text-slate-600">{page > 1 ? <Link href={link(page - 1)} className="font-semibold text-indigo-600">Previous</Link> : <span />}<span>Page {page} of {pages}</span>{page < pages ? <Link href={link(page + 1)} className="font-semibold text-indigo-600">Next</Link> : <span />}</div>}
      </div>
    </main>
  );
}

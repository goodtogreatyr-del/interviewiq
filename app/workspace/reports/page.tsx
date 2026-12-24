import Link from "next/link";
import { redirect } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { createClient } from "@/lib/supabase/server";
import ReportExplorer from "@/components/reports/report-explorer";
import StudentPicker, { type PickStudent } from "./student-picker";

export const dynamic = "force-dynamic";
const CHUNK = 1000;

export default async function StudentReportsPage({ searchParams }: { searchParams: Promise<{ student?: string }> }) {
  const { student } = await searchParams;
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect("/login");
  const { data: memberships } = await supabase.from("college_memberships").select("college_id").eq("user_id", user.id)
    .in("role", ["college_admin", "placement_head", "placement_staff"]).limit(2);
  if (memberships?.length !== 1) redirect("/workspace/overview");
  const collegeId = memberships[0].college_id as string;

  type Profile = { id: string; full_name: string; section: string | null; specialization: string | null };
  type Score = { overall_score: number | null; interview_sessions: { student_id: string } | { student_id: string }[] };
  const profiles: Profile[] = [];
  const scores: Score[] = [];
  let failed = false;
  for (let from = 0; from < 5000; from += CHUNK) {
    const { data, error } = await supabase.from("student_profiles").select("id, full_name, section, specialization").eq("college_id", collegeId).order("full_name").order("id").range(from, from + CHUNK - 1);
    if (error) { failed = true; break; }
    profiles.push(...((data ?? []) as Profile[]));
    if ((data ?? []).length < CHUNK) break;
  }
  for (let from = 0; from < 20000; from += CHUNK) {
    const { data, error } = await supabase.from("assessment_reports")
      .select("overall_score, interview_sessions!assessment_reports_interview_id_college_id_fkey!inner(student_id)")
      .eq("college_id", collegeId).order("created_at", { ascending: false }).order("id").range(from, from + CHUNK - 1);
    if (error) { failed = true; break; }
    scores.push(...((data ?? []) as unknown as Score[]));
    if ((data ?? []).length < CHUNK) break;
  }
  const tally = new Map<string, { n: number; latest: number | null }>();
  for (const s of scores) {
    const id = (Array.isArray(s.interview_sessions) ? s.interview_sessions[0] : s.interview_sessions).student_id;
    const t = tally.get(id);
    if (t) t.n += 1; else tally.set(id, { n: 1, latest: s.overall_score === null ? null : Math.round(Number(s.overall_score)) });
  }
  const students: PickStudent[] = profiles.map((p) => ({ id: p.id, name: p.full_name, section: p.section, domain: p.specialization, reports: tally.get(p.id)?.n ?? 0, latest: tally.get(p.id)?.latest ?? null }))
    .sort((a, b) => Number(b.reports > 0) - Number(a.reports > 0) || a.name.localeCompare(b.name));
  const chosen = students.find((s) => s.id === student) ?? null;

  return (
    <main className="min-h-screen bg-[#f6f7fb] px-4 py-8 md:px-8">
      <div className="mx-auto max-w-[1400px]">
        <Link href="/workspace/overview" className="inline-flex items-center gap-2 text-sm font-semibold text-slate-500 hover:text-indigo-600"><ArrowLeft size={15} /> Placement overview</Link>
        <h1 className="mt-5 text-2xl font-extrabold tracking-tight text-slate-900">Student reports</h1>
        <p className="mt-1 max-w-2xl text-sm leading-6 text-slate-500">The same report view your students see: the overall picture first, then interview by interview, then every skill side by side.</p>
        {failed && <p role="alert" className="mt-4 rounded-xl bg-rose-50 p-4 text-sm text-rose-700">Some student records could not be loaded. Refresh the page.</p>}
        <div className="mt-6 grid gap-5 lg:grid-cols-[270px_minmax(0,1fr)]">
          <StudentPicker key={chosen?.id ?? "none"} students={students} current={chosen?.id ?? null} />
          {chosen
            ? <ReportExplorer key={chosen.id} studentId={chosen.id} heading={chosen.name} note={`${chosen.section ? `Section ${chosen.section} · ` : ""}${chosen.domain || "Domain not set"} · ${chosen.reports} ${chosen.reports === 1 ? "report" : "reports"}`} />
            : <p className="rounded-2xl border border-dashed border-slate-300 bg-white p-10 text-center text-sm text-slate-500">Choose a student to see their reports. The number beside each name is their latest score.</p>}
        </div>
      </div>
    </main>
  );
}

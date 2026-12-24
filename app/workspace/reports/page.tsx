import { WorkspaceMessage, WorkspacePage } from "@/components/workspace-shell";
import ReportExplorer from "@/components/reports/report-explorer";
import { sectionName, toDashData } from "@/lib/dashboard";
import { getWorkspace } from "@/lib/workspace";
import StudentPicker from "./student-picker";

export const dynamic = "force-dynamic";

// One page for a student's HR, Domain and Video reports.
export default async function StudentReportsPage({ searchParams }: { searchParams: Promise<{ student?: string; interview?: string }> }) {
  const access = await getWorkspace();
  if (!access.ok) return <WorkspaceMessage title={access.title} message={access.message} />;
  const { supabase, user, collegeId, collegeName, role } = access.workspace;
  const { data: raw, error } = await supabase.rpc("get_placement_dashboard", { p_college_id: collegeId });
  if (error) return <WorkspaceMessage title="Student reports could not be loaded" message="Refresh the page. If it keeps happening, open Manage job search and check System health." />;
  const data = toDashData(raw);
  const { student, interview } = await searchParams;
  const chosen = data.students.find((s) => s.id === student) ?? null;

  return (
    <WorkspacePage active="/workspace/reports" collegeName={collegeName} email={user.email} role={role} title="Student reports" note="One student at a time: strengths, every interview side by side, and the videos.">
      <div className="grid gap-5 lg:grid-cols-[250px_minmax(0,1fr)]">
        <StudentPicker key="picker" data={data} current={chosen?.id ?? null} />
        <div key="report" className="min-w-0">
          {chosen
            ? <ReportExplorer key={`${chosen.id}|${interview ?? ""}`} studentId={chosen.id} openInterview={interview} heading={chosen.name} note={`${chosen.batch} · ${sectionName(chosen.section)} · ${chosen.email}`} />
            : <p className="rounded-2xl border border-dashed border-slate-300 bg-white p-10 text-center text-sm text-slate-600">Choose a student to see their HR, Domain and Video reports.</p>}
        </div>
      </div>
    </WorkspacePage>
  );
}

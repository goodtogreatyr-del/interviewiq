import { WorkspaceMessage, WorkspacePage } from "@/components/workspace-shell";
import { toDashData } from "@/lib/dashboard";
import { getWorkspace } from "@/lib/workspace";
import DashboardClient from "./dashboard-client";

export const dynamic = "force-dynamic";

export default async function PlacementDashboard() {
  const access = await getWorkspace();
  if (!access.ok) return <WorkspaceMessage title={access.title} message={access.message} />;
  const { supabase, user, collegeId, collegeName, role } = access.workspace;
  const { data, error } = await supabase.rpc("get_placement_dashboard", { p_college_id: collegeId });
  if (error) {
    console.error("Placement dashboard query failed", error);
    return <WorkspaceMessage title="The dashboard could not be loaded" message="Refresh the page. If it keeps happening, open Manage job search and check System health." />;
  }
  return (
    <WorkspacePage active="/workspace/overview" collegeName={collegeName} email={user.email} role={role} title="Placement dashboard" note="Who has given interviews, how they scored, and every interview in detail. All numbers come from completed interviews.">
      <DashboardClient data={toDashData(data)} />
    </WorkspacePage>
  );
}

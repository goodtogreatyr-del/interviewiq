import { redirect } from "next/navigation";

// Any workspace address without a page of its own goes to the dashboard.
export default function WorkspaceSection() {
  redirect("/workspace/overview");
}

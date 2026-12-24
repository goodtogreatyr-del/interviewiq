import { redirect } from "next/navigation";

// System health lives in Manage job search, together with the rest of the setup. Old links still work.
export default function SystemHealth() {
  redirect("/jobs/admin#system-health");
}

import Link from "next/link";
import { redirect } from "next/navigation";
import { GraduationCap, ShieldCheck } from "lucide-react";
import { createClient } from "@/lib/supabase/server";
import StudentPortalClient from "./student-portal-client";

export const dynamic = "force-dynamic";

export default async function StudentPortalPage() {
  const supabase = await createClient();
  const { data: { user }, error: authError } = await supabase.auth.getUser();

  if (authError || !user) redirect("/login");

  const { data: memberships, error: membershipError } = await supabase
    .from("college_memberships")
    .select("college_id")
    .eq("user_id", user.id)
    .eq("role", "student")
    .limit(2);

  if (membershipError || !memberships || memberships.length !== 1) {
    return (
      <main className="grid min-h-screen place-items-center bg-slate-50 p-6">
        <section className="w-full max-w-lg rounded-2xl border border-slate-200 bg-white p-8 shadow-sm">
          <div className="mb-5 grid h-11 w-11 place-items-center rounded-xl bg-indigo-50 text-indigo-700">
            <GraduationCap size={22} />
          </div>
          <h1 className="text-xl font-bold text-slate-900">Student access unavailable</h1>
          <p className="mt-2 text-sm leading-6 text-slate-600">
            This portal is available only to an account with exactly one active student membership.
            Please sign in with your college-issued student account or contact your college administrator.
          </p>
          <div className="mt-6 flex flex-wrap gap-3">
            <Link href="/login" className="inline-flex rounded-lg bg-indigo-600 px-4 py-2 text-sm font-semibold text-white">
              Return to login
            </Link>
            <Link href="/workspace/overview" className="inline-flex items-center gap-2 rounded-lg border border-slate-200 px-4 py-2 text-sm font-semibold text-slate-700">
              <ShieldCheck size={16} /> Placement workspace
            </Link>
          </div>
        </section>
      </main>
    );
  }

  return <StudentPortalClient />;
}

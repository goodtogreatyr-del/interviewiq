import { NextResponse, type NextRequest } from "next/server";
import { createClient } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";

// Student "Apply" button: counts the click (so placement can see who acted) and forwards to the real portal page.
export async function GET(_request: NextRequest, context: { params: Promise<{ id: string }> }) {
  const { id } = await context.params;
  const origin = _request.nextUrl.origin;
  if (!/^[0-9a-f-]{36}$/i.test(id)) return NextResponse.redirect(new URL("/jobs", origin));
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.redirect(new URL("/login", origin));

  const { data: job } = await supabase.from("jobs").select("job_link").eq("id", id).maybeSingle();
  const link = String(job?.job_link ?? "");
  if (!/^https?:\/\//i.test(link)) return NextResponse.redirect(new URL("/jobs", origin));

  await supabase.rpc("job_record_action", { p_job_id: id, p_action: "click" }); // only students are counted
  return NextResponse.redirect(link, 302);
}

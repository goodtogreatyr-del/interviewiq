import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  const supabase = await createClient();
  const { data: { user }, error: authError } = await supabase.auth.getUser();
  if (authError || !user) {
    return NextResponse.json({ error: "Please sign in first." }, { status: 401 });
  }

  let body: { interviewId?: string };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid request." }, { status: 400 });
  }

  if (typeof body.interviewId !== "string" || !/^[0-9a-f-]{36}$/i.test(body.interviewId)) {
    return NextResponse.json({ error: "A valid interview ID is required." }, { status: 400 });
  }

  const { data, error } = await supabase.rpc("dismiss_my_interview", { p_interview_id: body.interviewId });
  if (error) {
    console.error("Dismiss interview failed:", error);
    return NextResponse.json({ error: "Could not remove this interview. Please try again." }, { status: 500 });
  }
  if (!data) {
    return NextResponse.json({ error: "This interview can no longer be removed." }, { status: 409 });
  }
  return NextResponse.json({ ok: true });
}

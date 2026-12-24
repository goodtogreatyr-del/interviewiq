import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { canWatch } from "@/lib/interviews/modes";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// A private link that works for one hour. Row-level security decides who may ask: the student who recorded the
// video, or the placement team of the same college.
export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) return NextResponse.json({ error: "Invalid video." }, { status: 400 });
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "Please sign in." }, { status: 401 });

  const { data: row } = await supabase.from("interview_recordings").select("path, expires_at, deleted_at").eq("id", id).maybeSingle();
  if (!row) return NextResponse.json({ error: "This video is not available to your account." }, { status: 404 });
  if (!canWatch(row)) return NextResponse.json({ error: "This video was deleted after 15 days. Its analysis is still in the report." }, { status: 410 });
  const { data, error } = await supabase.storage.from("interview-videos").createSignedUrl(row.path, 3600);
  if (error || !data) return NextResponse.json({ error: "The video could not be opened. Please try again." }, { status: 502 });
  return NextResponse.json({ url: data.signedUrl }, { headers: { "Cache-Control": "private, no-store" } });
}

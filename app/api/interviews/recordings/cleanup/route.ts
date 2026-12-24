import { NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// Called once a day by the database. Files must be removed through the Storage API: deleting the table row alone
// would leave the video itself behind. This route holds no master key; storage rules let it remove expired files only.
export async function GET(request: Request) {
  const secret = new URL(request.url).searchParams.get("secret") ?? "";
  if (secret.length < 32) return NextResponse.json({ error: "Not allowed." }, { status: 403 });
  const supabase = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!, { auth: { persistSession: false } });

  const { data: waiting, error } = await supabase.rpc("expired_interview_videos", { p_secret: secret });
  if (error) {
    const refused = /not allowed/i.test(error.message);
    if (!refused) console.error("[video-cleanup]", error.message);
    return NextResponse.json({ error: refused ? "Not allowed." : "The cleanup could not run." }, { status: refused ? 403 : 500 });
  }
  const paths = (waiting ?? []) as string[];
  let removed = 0;
  for (let i = 0; i < paths.length; i += 100) {
    const { data } = await supabase.storage.from("interview-videos").remove(paths.slice(i, i + 100));
    removed += data?.length ?? 0;
  }
  // the second call records which files are really gone
  const { data: left } = await supabase.rpc("expired_interview_videos", { p_secret: secret });
  return NextResponse.json({ found: paths.length, removed, waiting: (left as string[] | null)?.length ?? null });
}

import { NextResponse, type NextRequest } from "next/server";
import { tick } from "@/lib/jobs/engine";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

// Called by the scheduler (daily with plan=1, every few minutes without) to start and collect job pulls.
// The secret is the college's ingest secret shown to admins on the Job Search admin page.
async function handle(request: NextRequest) {
  const secret = request.nextUrl.searchParams.get("secret") ?? "";
  const plan = request.nextUrl.searchParams.get("plan") === "1";
  if (secret.length < 32) return NextResponse.json({ error: "Not allowed" }, { status: 401 });
  try {
    return NextResponse.json({ ok: true, ...(await tick(secret, { plan })) });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Failed";
    if (/invalid secret/i.test(message)) return NextResponse.json({ error: "Not allowed" }, { status: 401 });
    return NextResponse.json({ error: "Job tick failed" }, { status: 500 });
  }
}

export const GET = handle;
export const POST = handle;

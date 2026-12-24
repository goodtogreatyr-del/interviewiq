import { NextResponse, type NextRequest } from "next/server";
import { tick } from "@/lib/jobs/engine";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

// Called by the database: with fast=1 while a student waits for a search, or by the (paused) daily schedule.
// Starts waiting job pulls and collects finished ones.
// The secret is the college's ingest secret shown to admins on the Job Search admin page.
async function handle(request: NextRequest) {
  const secret = request.nextUrl.searchParams.get("secret") ?? "";
  const plan = request.nextUrl.searchParams.get("plan") === "1";
  if (secret.length < 32) return NextResponse.json({ error: "Not allowed" }, { status: 401 });
  try {
    return NextResponse.json({ ok: true, ...(await tick(secret, { plan, fast: request.nextUrl.searchParams.get("fast") === "1" })) });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Failed";
    if (/invalid secret/i.test(message)) return NextResponse.json({ error: "Not allowed" }, { status: 401 });
    return NextResponse.json({ error: "Job tick failed" }, { status: 500 });
  }
}

export const GET = handle;
export const POST = handle;

import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { teamMember } from "@/lib/campus/team";
import { applicationCv } from "@/lib/campus/cv";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// The placement team downloads the CV a student applied with.
export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const supabase = await createClient();
  if (!(await teamMember(supabase))) return NextResponse.json({ error: "Placement-team access is required." }, { status: 403 });
  if (!/^[0-9a-f-]{36}$/i.test(id)) return NextResponse.json({ error: "Not found." }, { status: 404 });
  const cv = await applicationCv(supabase, id);
  if (!cv) return NextResponse.json({ error: "This CV is not available." }, { status: 404 });
  return new NextResponse(new Uint8Array(cv.data), { headers: { "Content-Type": "application/pdf", "Content-Disposition": `attachment; filename="${cv.name}"`, "Cache-Control": "private, no-store" } });
}

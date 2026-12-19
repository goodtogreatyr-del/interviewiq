import { NextResponse } from "next/server";
import { huntContext } from "@/lib/hunt/auth";
import { buildXlsx } from "@/lib/copilot/xlsx";

export const dynamic = "force-dynamic";

export async function GET() {
  const ctx = await huntContext();
  if (ctx instanceof NextResponse) return ctx;
  const { data } = await ctx.supabase
    .from("hunt_contacts")
    .select("full_name, title, company, company_domain, city, country, linkedin_url, email, email_status, phone, ai_score, ai_note, ai_draft, created_at")
    .eq("college_id", ctx.collegeId)
    .order("created_at", { ascending: false })
    .limit(4000);
  const rows = (data ?? []).map((r) => [
    r.full_name, r.title, r.company, r.company_domain, [r.city, r.country].filter(Boolean).join(", "),
    r.linkedin_url, r.email, r.email_status, r.phone, r.ai_score, r.ai_note, r.ai_draft,
  ]);
  const workbook = buildXlsx([{
    name: "HR contacts",
    rows: [["Name", "Title", "Company", "Website", "Location", "LinkedIn", "Email", "Email status", "Phone", "Fit (1-10)", "Why", "Draft outreach"], ...rows],
  }]);
  return new NextResponse(new Uint8Array(workbook), {
    status: 200,
    headers: {
      "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "Content-Disposition": 'attachment; filename="placement-hunt-contacts.xlsx"',
      "Cache-Control": "private, no-store, max-age=0",
    },
  });
}

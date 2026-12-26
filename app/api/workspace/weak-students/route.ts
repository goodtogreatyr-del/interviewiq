import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { buildXlsx, type WorkbookCell, type WorkbookSheet } from "@/lib/copilot/xlsx";
import { loadCollegeReports, loadStudentInfo, weakByGroup } from "@/lib/improvement";
import type { Track } from "@/lib/growth";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const day = (iso: string) => new Date(iso).toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" });
const BY = ["domain", "industry", "section", "batch", "all"];

// Improvement hub download: the students who are weak (below 60) in a skill.
//   ?track=domain|hr&by=...                     every group and every skill (a summary sheet, then the names)
//   ?track=...&by=...&group=<name>&skill=<key>  one skill of one group
// Same rule as the page: each student's latest assessment in that group.
export async function GET(request: Request) {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "Please sign in." }, { status: 401 });
  const { data: memberships } = await supabase.from("college_memberships").select("college_id").eq("user_id", user.id).in("role", ["college_admin", "placement_head", "placement_staff"]).limit(2);
  if (memberships?.length !== 1) return NextResponse.json({ error: "Placement-team access is required." }, { status: 403 });
  const collegeId = memberships[0].college_id as string;

  const q = new URL(request.url).searchParams;
  const track: Track = q.get("track") === "hr" ? "HR" : "DOMAIN";
  const by = BY.includes(q.get("by") ?? "") ? (q.get("by") as string) : track === "HR" ? "all" : "domain";
  const onlyGroup = q.get("group");
  const onlySkill = q.get("skill");

  const [loaded, people] = await Promise.all([loadCollegeReports(supabase, collegeId), loadStudentInfo(supabase, collegeId)]);
  if (loaded.error) return NextResponse.json({ error: "The list could not be prepared. Please try again." }, { status: 500 });
  const groups = weakByGroup(loaded.reports, track, by);
  const kind = track === "HR" ? "HR" : "Domain";
  const groupHead = by === "all" ? "Group" : by[0].toUpperCase() + by.slice(1);

  const list: Array<{ group: string; skill: string; scored: number; weak: { studentId: string; score: number; date: string }[] }> = [];
  for (const [group, skills] of groups) {
    if (onlyGroup && group !== onlyGroup) continue;
    for (const s of skills) {
      if (onlySkill && s.key !== onlySkill) continue;
      list.push({ group, skill: s.label, scored: s.scored, weak: s.weak });
    }
  }
  if (onlyGroup && onlySkill && !list.length) return NextResponse.json({ error: "Nothing found for that skill." }, { status: 404 });

  const graded = (v: number): WorkbookCell => ({ v, style: v >= 70 ? "good" : v >= 60 ? "warn" : "bad" });
  const header = [groupHead, "Skill", "Score", "Student", "Email", "Batch", "Section", "Assessed on"];
  const rows: WorkbookCell[][] = list.flatMap((x) => x.weak.map((w) => {
    const p = people.get(w.studentId);
    return [x.group, x.skill, graded(w.score), p?.name ?? "Student", p?.email ?? "", p?.batch ?? "", p?.section ?? "", day(w.date)];
  }));
  const sheets: WorkbookSheet[] = [];
  if (!(onlyGroup && onlySkill)) {
    sheets.push({ name: "Summary", rows: [[groupHead, "Skill", "Weak students", "Students assessed", "% weak"], ...list.sort((a, b) => a.group.localeCompare(b.group) || b.weak.length / b.scored - a.weak.length / a.scored).map((x) => [x.group, x.skill, x.weak.length, x.scored, Math.round((x.weak.length / x.scored) * 100)] as WorkbookCell[])] });
  }
  for (let i = 0; i < Math.max(1, Math.ceil(rows.length / 4900)); i += 1) sheets.push({ name: i ? `Weak students ${i + 1}` : "Weak students", rows: [header, ...rows.slice(i * 4900, (i + 1) * 4900)] });

  const safe = (v: string) => v.replace(/[^A-Za-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 40);
  const file = onlyGroup && onlySkill ? `weak-${safe(list[0].skill)}-${safe(onlyGroup)}` : `weak-students-${kind.toLowerCase()}-by-${by}`;
  return new NextResponse(new Uint8Array(buildXlsx(sheets.slice(0, 20))), {
    headers: { "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", "Content-Disposition": `attachment; filename="${file}.xlsx"`, "Cache-Control": "private, no-store" },
  });
}

import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { buildXlsx, type WorkbookCell, type WorkbookSheet } from "@/lib/copilot/xlsx";
import { givenIds, isKind, KINDS, matches, scopeTo, sectionRows, splitStudents, toDashData, trackScores, type DashInterview, type Kind } from "@/lib/dashboard";
import { MODE_LABELS } from "@/lib/interviews/modes";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const day = (iso: string) => new Date(iso).toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" });
const time = (iso: string) => new Date(iso).toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit", timeZone: "Asia/Kolkata" });
const graded = (v: number | null): WorkbookCell => (v === null ? "" : { v, style: v >= 70 ? "good" : v >= 60 ? "warn" : "bad" });

// One sheet holds at most 5,000 rows, so a very large list continues on the next sheet.
function sheets(name: string, header: string[], rows: WorkbookCell[][]): WorkbookSheet[] {
  const size = 4900;
  return Array.from({ length: Math.max(1, Math.ceil(rows.length / size)) }, (_, i) => ({ name: i ? `${name} ${i + 1}` : name, rows: [header, ...rows.slice(i * size, (i + 1) * size)] }));
}

// The download uses the same data and the same rules as the screen.
export async function GET(request: Request) {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "Please sign in." }, { status: 401 });
  const { data: memberships } = await supabase.from("college_memberships").select("college_id").eq("user_id", user.id).in("role", ["college_admin", "placement_head", "placement_staff"]).limit(2);
  if (memberships?.length !== 1) return NextResponse.json({ error: "Placement-team access is required." }, { status: 403 });
  const { data: raw, error } = await supabase.rpc("get_placement_dashboard", { p_college_id: memberships[0].college_id });
  if (error) return NextResponse.json({ error: "The report could not be prepared. Please try again." }, { status: 500 });

  const query = new URL(request.url).searchParams;
  const batch = query.get("batch") ?? "";
  const section = query.get("section") ?? "";
  const kind: Kind = isKind(query.get("kind")) ? (query.get("kind") as Kind) : "any";
  const scoped = scopeTo(toDashData(raw), batch, section);
  const place = [batch, section && `Section ${section}`].filter(Boolean).join(" ") || "All batches";
  let book: WorkbookSheet[];
  let title: string;

  if (query.get("report") === "interviews") {
    const people = new Map(scoped.students.map((s) => [s.id, s]));
    const list = scoped.interviews.filter((i) => matches(i, kind));
    title = `Interviews ${place}`;
    book = sheets("Interviews", ["Date", "Time", "Batch", "Section", "Student", "Email", "Interview", "Domain", "Mode", "Duration (min)", "Answers", "Score / 100", "On camera / 100"], list.map((i) => {
      const s = people.get(i.student);
      return [day(i.date), time(i.date), s?.batch ?? "", s?.section ?? "", s?.name ?? "", s?.email ?? "", i.type === "HR" ? "HR" : "Domain", i.domain ?? "", MODE_LABELS[i.mode] ?? i.mode, i.seconds === null ? "" : Math.round(i.seconds / 6) / 10, i.answers, i.score === null ? "Not assessed" : graded(i.score), graded(i.camera)];
    }));
  } else {
    const status = ["given", "pending"].includes(query.get("status") ?? "") ? query.get("status")! : "all";
    const split = splitStudents(scoped, kind);
    const list = (status === "given" ? split.given : status === "pending" ? split.pending : scoped.students)
      .slice().sort((a, b) => a.batch.localeCompare(b.batch) || a.section.localeCompare(b.section) || a.name.localeCompare(b.name));
    const mine = new Map<string, DashInterview[]>();
    for (const i of scoped.interviews) mine.set(i.student, [...(mine.get(i.student) ?? []), i]);
    const label = KINDS.find((k) => k.id === kind)!.label;
    title = `${status === "pending" ? `Not given ${label}` : status === "given" ? `Given ${label}` : "All students"} ${place}`;
    const yes = (items: DashInterview[], k: Kind): WorkbookCell => { const n = items.filter((i) => matches(i, k)).length; return n ? { v: `Yes (${n})`, style: "good" } : { v: "No", style: "bad" }; };
    book = [
      ...sheets("Students", ["Batch", "Section", "Student", "Email", "HR", "Domain", "Voice", "Video", "Domains practised", "Latest HR score", "Latest Domain score", "Latest on camera", "Last interview"], list.map((s) => {
        const items = mine.get(s.id) ?? [];
        const t = trackScores(items);
        return [s.batch, s.section, s.name, s.email, yes(items, "hr"), yes(items, "domain"), yes(items, "voice"), yes(items, "video"), [...new Set(items.flatMap((i) => (i.domain ? [i.domain] : [])))].join(", "), graded(t.hr.avg), graded(t.domain.avg), graded(t.camera.avg), items[0] ? day(items[0].date) : "Never"];
      })),
      { name: "Count by section", rows: [["Batch", "Section", "Students", ...KINDS.map((k) => k.label), "HR score", "Domain score", "On camera"], ...sectionRows(scoped).map((r) => { const t = trackScores(r.data.interviews); return [r.batch, r.section ?? r.only ?? "Whole batch", r.data.students.length, ...KINDS.map((k) => givenIds(r.data, k.id).size), graded(t.hr.avg), graded(t.domain.avg), graded(t.camera.avg)]; })] },
    ];
  }
  const file = `${title}`.replace(/[^A-Za-z0-9 _-]/g, "").trim().replace(/\s+/g, "-").slice(0, 90) || "report";
  return new NextResponse(new Uint8Array(buildXlsx(book)), {
    headers: { "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", "Content-Disposition": `attachment; filename="${file}.xlsx"`, "Cache-Control": "private, no-store" },
  });
}

import type { WorkbookCell, WorkbookSheet } from "@/lib/copilot/xlsx";
import { SKILL_ACTIONS, aggregateByGroup, buildGroupSummary, scoreBand, skillLabels, statusCounts, weakShareBand, type CollegeReport, type GroupSummaryRow, type OverallStatus, type StudentRow, type Track } from "@/lib/growth";

export type Analytics = {
  student_count?: number;
  session_count?: number;
  completed_sessions?: number;
  pending_sessions?: number;
  report_count?: number;
  average_score?: number | null;
  interview_type_scores?: Array<{ interview_type: string; report_count: number; average_score: number | null }>;
  competency_scores?: Array<{ interview_type: string; competency: string; assessment_count: number; average_score: number | null }>;
  specialization_scores?: Array<{ interview_type: string; specialization: string; report_count: number; average_score: number | null }>;
  batch_scores?: Array<{ interview_type: string; batch_name: string; report_count: number; average_score: number | null }>;
  monthly_trend?: Array<{ month: string; report_count: number; average_score: number | null }>;
};

function array<T>(value: unknown): T[] {
  return Array.isArray(value) ? value as T[] : [];
}

export type SessionBreakdown = {
  total_sessions: number;
  other_or_unclassified_sessions: number;
  by_type: {
    HR: { sessions: number; completed_sessions: number; saved_reports: number; sessions_without_saved_report: number; completed_sessions_awaiting_assessment: number };
    DOMAIN: { sessions: number; completed_sessions: number; saved_reports: number; sessions_without_saved_report: number; completed_sessions_awaiting_assessment: number };
  };
};

const scoreCell = (value: number | null): WorkbookCell => (value === null ? "" : { v: value, style: scoreBand(value) ?? undefined });
const statusCell = (status: OverallStatus): WorkbookCell => ({ v: status, style: status === "Strong" ? "good" : status === "Watch" ? "warn" : status === "Needs support" ? "bad" : undefined });
const shareCell = (pct: number): WorkbookCell => ({ v: pct, style: weakShareBand(pct) });
// Green only for a top-5 place with a score of 60 or more, so a weak score never looks like a win.
const rankCell = (rank: number | null, of: number, score: number | null): WorkbookCell => (rank === null ? "" : { v: `${rank} of ${of}`, style: rank <= 5 && score !== null && score >= 60 ? "good" : undefined });

export function studentDetailsSheet(rows: StudentRow[]): WorkbookSheet {
  const header: WorkbookCell[] = [
    "Batch", "Section", "Student", "Domain", "Industry track", "On-camera presence", "Domain score", "HR score", "Overall status", "Rank in domain", "Rank in industry",
    "Domain interviews", "Weakest Domain skill", "Weakest HR skill", "Target role", "Target company", "Last interview",
  ];
  const body: WorkbookCell[][] = rows.map((r) => [
    r.batch, r.section, r.student, r.domain, r.industry, r.presenceScore ?? "Not on camera", scoreCell(r.domainScore), scoreCell(r.hrScore), statusCell(r.status),
    rankCell(r.domainRank, r.domainRankOf, r.domainScore), rankCell(r.industryRank, r.industryRankOf, r.domainScore),
    r.interviews, r.weakestDomain, r.weakestHr, r.targetRole, r.targetCompany, r.date,
  ]);
  return { name: "Student Details", rows: [header, ...(body.length ? body : [["No assessed interviews yet", ...Array(16).fill("")]])], freezeColumns: 3 };
}

export function summarySheet(reports: CollegeReport[], analytics: Analytics, breakdown: SessionBreakdown, scope: string): WorkbookSheet {
  const width = 9;
  const blank: WorkbookCell[] = [];
  const band = (text: string): WorkbookCell[] => [{ v: text, style: "band" }, ...Array.from({ length: width - 1 }, () => ({ v: "", style: "band" as const }))];
  const head = (labels: string[]): WorkbookCell[] => labels.map((v) => ({ v, style: "head" as const }));
  const trackScores = array<{ interview_type: string; average_score: number | null }>(analytics.interview_type_scores);
  const avgFor = (type: string) => trackScores.find((item) => item.interview_type === type)?.average_score ?? null;
  const counts = statusCounts(reports);
  const small = (g: GroupSummaryRow) => (g.smallSample ? `${g.name} *` : g.name);

  const rows: WorkbookCell[][] = [
    [{ v: "INTERVIEWIQ: Placement Summary", style: "title" }],
    [{ v: `Generated ${new Date().toISOString().slice(0, 16).replace("T", " ")} UTC. Scope: ${scope}. No student names are shown on this sheet.`, style: "note" }],
    [{ v: "Colours: green = 70 or more, amber = 60 to 69, red = below 60. For % columns: green under 30%, amber 30 to 49%, red 50% or more.", style: "note" }],
    blank,
    band("Overview"),
    ["Students with assessed interviews", counts.students],
    ["Students visible to you", analytics.student_count ?? ""],
    ["Total interview sessions", breakdown.total_sessions],
    ["Completed sessions awaiting assessment", breakdown.by_type.HR.completed_sessions_awaiting_assessment + breakdown.by_type.DOMAIN.completed_sessions_awaiting_assessment],
    ["Saved reports: HR / Domain", `${breakdown.by_type.HR.saved_reports} / ${breakdown.by_type.DOMAIN.saved_reports}`],
    ["HR average score", scoreCell(avgFor("HR"))],
    ["Domain average score", scoreCell(avgFor("DOMAIN"))],
    ["Students: Strong", { v: counts.strong, style: "good" }],
    ["Students: Watch", { v: counts.watch, style: "warn" }],
    ["Students: Needs support", { v: counts.needs, style: counts.needs > 0 ? "bad" : "good" }],
    blank,
  ];

  // By batch (both tracks)
  rows.push(band("By batch"));
  rows.push(head(["Batch", "Students", "Domain average", "Domain % below 60", "HR average", "HR % below 60", "Students needing support", "Weakest Domain skill", "Suggested faculty action (Domain)"]));
  const domainByBatch = new Map(buildGroupSummary(reports, "DOMAIN", "batch").map((g) => [g.name, g]));
  const hrByBatch = new Map(buildGroupSummary(reports, "HR", "batch").map((g) => [g.name, g]));
  const batchNames = [...new Set([...domainByBatch.keys(), ...hrByBatch.keys()])].sort((a, b) => a.localeCompare(b));
  if (!batchNames.length) rows.push(["No assessed interviews yet"]);
  for (const name of batchNames) {
    const d = domainByBatch.get(name);
    const h = hrByBatch.get(name);
    const inBatch = counts.students ? statusCounts(reports.filter((r) => r.batch === name)) : { students: 0, strong: 0, watch: 0, needs: 0 };
    rows.push([
      name, inBatch.students, scoreCell(d?.avg ?? null), d ? shareCell(d.weakPct) : "", scoreCell(h?.avg ?? null), h ? shareCell(h.weakPct) : "",
      { v: inBatch.needs, style: inBatch.needs > 0 ? "bad" : "good" }, d?.weakest ?? "", d?.action ?? "",
    ]);
  }
  rows.push(blank);

  const groupTable = (title: string, label: string, groups: GroupSummaryRow[]) => {
    rows.push(band(title));
    rows.push(head([label, "Students", "Average score", "% below 60", "Strong", "Watch", "Needs support", "Weakest skill (average)", "Suggested faculty action"]));
    if (!groups.length) rows.push(["No assessed domain interviews yet"]);
    for (const g of groups) {
      rows.push([small(g), g.students, scoreCell(g.avg), shareCell(g.weakPct), { v: g.strong, style: "good" }, { v: g.watch, style: "warn" }, { v: g.needs, style: g.needs > 0 ? "bad" : "good" }, g.weakest, g.action]);
    }
    rows.push(blank);
  };
  groupTable("By section (Domain interviews)", "Section", buildGroupSummary(reports, "DOMAIN", "section"));
  groupTable("By domain (Domain interviews)", "Domain", buildGroupSummary(reports, "DOMAIN", "domain"));
  groupTable("By industry track (Domain interviews)", "Industry track", buildGroupSummary(reports, "DOMAIN", "industry"));

  // College-wide skill gaps, weakest first within each track
  rows.push(band("College-wide skills, weakest first"));
  rows.push(head(["Skill", "Track", "Average score", "% below 60", "Priority", "", "", "", "Suggested faculty action"]));
  let anySkill = false;
  for (const track of ["DOMAIN", "HR"] as Track[]) {
    const all = aggregateByGroup(reports, track, "all")[0];
    if (!all) continue;
    const labels = skillLabels(track);
    for (const skill of [...all.skills].filter((s) => s.n > 0).sort((a, b) => a.avg - b.avg)) {
      anySkill = true;
      const priority = skill.weakPct >= 50 ? "High" : skill.weakPct >= 30 ? "Medium" : "";
      rows.push([labels[skill.key] ?? skill.label, track === "HR" ? "HR" : "Domain", scoreCell(skill.avg), shareCell(skill.weakPct), priority ? { v: priority, style: priority === "High" ? "bad" : "warn" } : "", "", "", "", priority ? (SKILL_ACTIONS[skill.key] ?? "") : ""]);
    }
  }
  if (!anySkill) rows.push(["No assessed interviews yet"]);
  rows.push(blank);
  rows.push([{ v: "* Fewer than 3 students, so read this row with care.", style: "note" }]);
  rows.push([{ v: "Averages use each student's latest assessment in that group. HR and Domain scores use different rubrics and are never added together.", style: "note" }]);
  rows.push([{ v: "Overall status: Needs support if any latest score is below 60; Strong if all latest scores are 70 or more; otherwise Watch. Practice indicators only, not hiring decisions.", style: "note" }]);
  return { name: "Summary", rows, layout: "report", widths: [34, 13, 15, 15, 13, 13, 17, 34, 80] };
}

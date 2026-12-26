// The placement dashboard's arithmetic. Pure functions, used by the screen and by the Excel download, so both
// always show the same numbers. Order everywhere: batch, then section, then HR, Domain, Voice and Video.

export type DashStudent = { id: string; name: string; email: string; batch: string; section: string };
export type DashInterview = {
  id: string; student: string; type: "HR" | "DOMAIN"; mode: string; domain: string | null;
  date: string; answers: number; seconds: number | null; score: number | null; camera: number | null;
};
export type DashData = { students: DashStudent[]; interviews: DashInterview[] };

export type Kind = "any" | "hr" | "domain" | "voice" | "video";
export const KINDS: Array<{ id: Kind; label: string }> = [
  { id: "any", label: "Any interview" },
  { id: "hr", label: "HR interview" },
  { id: "domain", label: "Domain interview" },
  { id: "voice", label: "Voice interview" },
  { id: "video", label: "Video observations" },
];
export const isKind = (v: unknown): v is Kind => KINDS.some((k) => k.id === v);

export function matches(i: DashInterview, kind: Kind): boolean {
  return kind === "any" || (kind === "hr" && i.type === "HR") || (kind === "domain" && i.type === "DOMAIN") || (kind === "voice" && i.mode === "audio") || (kind === "video" && i.mode !== "audio");
}

const SECTION_ORDER = ["A", "B", "IB"];
export function sortSections(list: string[]): string[] {
  const rank = (s: string) => (SECTION_ORDER.includes(s) ? SECTION_ORDER.indexOf(s) : s === "Not set" ? 99 : 50);
  return [...new Set(list)].sort((a, b) => rank(a) - rank(b) || a.localeCompare(b));
}
export const sectionName = (s: string) => (s === "Not set" ? "Section not set" : `Section ${s}`);
export const batchesOf = (d: DashData) => [...new Set(d.students.map((s) => s.batch))].sort((a, b) => a.localeCompare(b));

export function scopeTo(d: DashData, batch: string, section: string): DashData {
  const students = d.students.filter((s) => (!batch || s.batch === batch) && (!section || s.section === section));
  const ids = new Set(students.map((s) => s.id));
  return { students, interviews: d.interviews.filter((i) => ids.has(i.student)) };
}

export function givenIds(d: DashData, kind: Kind): Set<string> {
  return new Set(d.interviews.filter((i) => matches(i, kind)).map((i) => i.student));
}
export function splitStudents(d: DashData, kind: Kind) {
  const given = givenIds(d, kind);
  return { given: d.students.filter((s) => given.has(s.id)), pending: d.students.filter((s) => !given.has(s.id)) };
}

// Each student counts once, with their latest scored interview, so one keen student cannot lift a whole section.
export function latestAverage(interviews: DashInterview[], pick: (i: DashInterview) => number | null): { avg: number | null; n: number } {
  const latest = new Map<string, { date: string; value: number }>();
  for (const i of interviews) {
    const value = pick(i);
    if (value === null) continue;
    const seen = latest.get(i.student);
    if (!seen || seen.date < i.date) latest.set(i.student, { date: i.date, value });
  }
  const values = [...latest.values()].map((v) => v.value);
  return { avg: values.length ? Math.round(values.reduce((a, b) => a + b, 0) / values.length) : null, n: values.length };
}
export function trackScores(interviews: DashInterview[]) {
  return {
    hr: latestAverage(interviews.filter((i) => i.type === "HR"), (i) => i.score),
    domain: latestAverage(interviews.filter((i) => i.type === "DOMAIN"), (i) => i.score),
    camera: latestAverage(interviews, (i) => i.camera),
  };
}

export type SectionRow = { batch: string; section: string | null; only?: string; data: DashData };
// A total row for each batch, followed by its sections. With a single section the two rows would be identical,
// so there is one row, and `only` names that section.
export function sectionRows(d: DashData): SectionRow[] {
  return batchesOf(d).flatMap((batch) => {
    const inBatch = scopeTo(d, batch, "");
    const sections = sortSections(inBatch.students.map((s) => s.section));
    if (sections.length === 1) return [{ batch, section: null, only: sections[0], data: inBatch }];
    return [
      { batch, section: null, data: inBatch },
      ...sections.map((section) => ({ batch, section, data: scopeTo(inBatch, batch, section) })),
    ];
  });
}

export const domainsOf = (interviews: DashInterview[]) => [...new Set(interviews.flatMap((i) => (i.type === "DOMAIN" && i.domain ? [i.domain] : [])))].sort((a, b) => a.localeCompare(b));

export const DURATIONS = ["Under 5 min", "5 to 10 min", "10 to 20 min", "Over 20 min", "Time not recorded"];
export function durationBand(seconds: number | null): string {
  if (seconds === null) return DURATIONS[4];
  return seconds < 300 ? DURATIONS[0] : seconds < 600 ? DURATIONS[1] : seconds < 1200 ? DURATIONS[2] : DURATIONS[3];
}

// Only the known parts of the answer are trusted; an empty college is not an error.
export function toDashData(raw: unknown): DashData {
  const v = (raw ?? {}) as Partial<DashData>;
  return { students: Array.isArray(v.students) ? v.students : [], interviews: Array.isArray(v.interviews) ? v.interviews : [] };
}

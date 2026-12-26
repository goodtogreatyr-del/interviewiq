// Campus Job Board (placement team) and Opportunity Hub (students): shared shapes and words.
export const BOARD_NAME = "Campus Job Board";
export const HUB_NAME = "Opportunity Hub";

export const CAMPUS_FIELDS: Record<string, string> = { sales: "Sales", marketing: "Marketing", finance: "Finance", hr: "HR", operations: "Operations", it: "Tech", other: "Other" };

export type CampusJob = {
  id: string; company: string; location: string; position: string; salary: string; skills: string[]; description: string;
  field: string; apply_by: string | null; employer_email: string; status: "draft" | "published" | "closed";
  created_at: string; published_at: string | null; closed_at: string | null;
};
export const JOB_COLUMNS = "id, company, location, position, salary, skills, description, field, apply_by, status, created_at, published_at, closed_at";

export type Extracted = { company: string; location: string; position: string; salary: string; skills: string[]; description: string; field: string; employer_email: string; apply_by: string };

export const STATUS_NAMES: Record<string, string> = { applied: "Applied", forwarded: "Sent to employer", shortlisted: "Shortlisted", not_selected: "Not selected", withdrawn: "Withdrawn" };

export function toJob(r: Record<string, unknown>): CampusJob {
  return {
    id: String(r.id), company: String(r.company ?? ""), location: String(r.location ?? ""), position: String(r.position ?? ""), salary: String(r.salary ?? ""),
    skills: Array.isArray(r.skills) ? r.skills.map(String) : [], description: String(r.description ?? ""), field: String(r.field ?? "other"),
    apply_by: r.apply_by ? String(r.apply_by) : null, employer_email: String(r.employer_email ?? ""), status: (String(r.status) as CampusJob["status"]) ?? "draft",
    created_at: String(r.created_at), published_at: r.published_at ? String(r.published_at) : null, closed_at: r.closed_at ? String(r.closed_at) : null,
  };
}

const today = () => new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" });
// open to applications: pushed, not closed, last date not passed
export const isOpen = (j: Pick<CampusJob, "status" | "apply_by">) => j.status === "published" && (!j.apply_by || j.apply_by >= today());
export const dayText = (iso: string | null) => (iso ? new Date(iso.length === 10 ? `${iso}T00:00:00+05:30` : iso).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric", timeZone: "Asia/Kolkata" }) : "");

// how many of the job's skills a resume shows, 0 to 100
export function matchOf(skills: string[], resumeText: string): number | null {
  const list = skills.map((s) => s.trim().toLowerCase()).filter((s) => s.length > 1);
  if (!list.length) return null;
  const text = resumeText.toLowerCase();
  const hit = list.filter((s) => text.includes(s) || s.split(/\s+/).filter((w) => w.length > 3).some((w) => text.includes(w))).length;
  return Math.round((hit / list.length) * 100);
}

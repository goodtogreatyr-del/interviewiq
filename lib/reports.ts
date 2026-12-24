// One shape for every report (HR, Domain and Video), so the student's page and the placement team's page
// read and compare them in the same way. Pure functions: no database access here.
import { DOMAIN_SKILLS, HR_SKILLS } from "./growth";
import { DELIVERY_LABELS, PRESENCE_LABELS, type PresenceData } from "./interviews/presence";
import type { RecordingInfo } from "./interviews/modes";

export type ReportTab = "HR" | "DOMAIN" | "VIDEO";

export type ReportEntry = {
  id: string; // interview id
  type: "HR" | "DOMAIN";
  mode: string;
  domain: string | null;
  target: string | null;
  date: string;
  seconds: number | null;
  answers: number;
  hasReport: boolean;
  overall: number | null;
  rubric: Record<string, number>;
  feedback: string;
  strengths: string[];
  weaknesses: string[];
  recommendations: string[];
  evidence: Array<{ competency: string; quote: string; interpretation: string }>;
  presence: PresenceData | null;
  presenceOverall: number | null;
  recording: RecordingInfo | null;
};

type Context = { specialization?: string; specialization_other?: string; industry?: string; industry_other?: string; target_role?: string; target_company?: string } | null;

export function domainName(context: Context): string | null {
  if (!context?.specialization) return null;
  return context.specialization === "Other" && context.specialization_other ? context.specialization_other : context.specialization;
}
export function targetName(context: Context): string | null {
  const role = context?.target_role?.trim();
  if (role) return context?.target_company ? `${role} at ${context.target_company}` : role;
  const industry = context?.industry === "Other" && context.industry_other ? context.industry_other : context?.industry;
  return industry ?? null;
}

export function durationText(seconds: number | null): string {
  if (seconds === null) return "Time not recorded";
  return seconds < 60 ? `${seconds} sec` : `${Math.round(seconds / 60)} min`;
}
export const dayText = (iso: string) => new Date(iso).toLocaleDateString("en-IN", { day: "numeric", month: "short", timeZone: "Asia/Kolkata" });
export const timeText = (iso: string) => new Date(iso).toLocaleTimeString("en-IN", { hour: "numeric", minute: "2-digit", timeZone: "Asia/Kolkata" });
export const typeText = (e: Pick<ReportEntry, "type" | "domain">) => (e.type === "HR" ? "HR" : e.domain ?? "Domain");

export function entriesFor(tab: ReportTab, entries: ReportEntry[]): ReportEntry[] {
  const list = tab === "VIDEO" ? entries.filter((e) => e.presence && e.presenceOverall !== null) : entries.filter((e) => e.hasReport && e.type === tab);
  return [...list].sort((a, b) => a.date.localeCompare(b.date)); // oldest first: progress reads left to right
}
export const scoreOf = (tab: ReportTab, e: ReportEntry) => (tab === "VIDEO" ? e.presenceOverall : e.overall);

export type Kpi = { key: string; label: string; group: string; values: Array<number | null> };
const value = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? Math.round(v) : null);

export function kpisFor(tab: ReportTab, list: ReportEntry[]): Kpi[] {
  const rows: Kpi[] = tab === "VIDEO"
    ? [
        ...Object.entries(PRESENCE_LABELS).map(([key, label]) => ({ key, label, group: "What was seen", values: list.map((e) => value(e.presence?.[key])) })),
        ...Object.entries(DELIVERY_LABELS).map(([key, label]) => ({ key, label, group: "How it sounded (Deep & Intense only)", values: list.map((e) => value(e.presence?._delivery?.[key])) })),
        ...([["start", "First third"], ["middle", "Middle"], ["end", "Last third"]] as const).map(([key, label]) => ({ key: `phase_${key}`, label, group: "Through the interview", values: list.map((e) => value(e.presence?._phases?.[key])) })),
      ]
    : Object.entries(tab === "HR" ? HR_SKILLS : DOMAIN_SKILLS).map(([key, label]) => ({ key, label, group: "", values: list.map((e) => value(e.rubric[key])) }));
  return rows.filter((r) => r.values.some((v) => v !== null));
}

export type Theme = { label: string; average: number };
// The overall picture: the best and the weakest skills on average, never the same skill on both sides.
export function themesFor(tab: ReportTab, list: ReportEntry[]): { strong: Theme[]; weak: Theme[] } {
  const averaged = kpisFor(tab, list).filter((k) => !k.key.startsWith("phase_")).map((k) => {
    const seen = k.values.filter((v): v is number => v !== null);
    return { label: k.label, average: Math.round(seen.reduce((a, b) => a + b, 0) / seen.length) };
  }).sort((a, b) => b.average - a.average);
  const half = Math.min(3, Math.floor(averaged.length / 2));
  return { strong: averaged.slice(0, half), weak: averaged.slice(averaged.length - half).reverse() };
}

export function pointsFor(tab: ReportTab, e: ReportEntry, side: "strong" | "weak"): string[] {
  if (tab !== "VIDEO") return side === "strong" ? e.strengths : e.weaknesses;
  const moments = (e.presence?._moments ?? []).filter((m) => m.kind === side).map((m) => m.what);
  if (side === "weak") return [...moments, ...(e.presence?._improvements ?? [])].slice(0, 6);
  return moments.length ? moments : (e.presence?._observations ?? []).slice(0, 3);
}

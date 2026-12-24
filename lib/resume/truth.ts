import { skillList, type ResumeContent } from "./content";

// Checks a rewritten resume against the old one. The AI is told not to invent anything; this does not rely on it.
const flat = (s: string) => ` ${s.toLowerCase().replace(/[^a-z0-9+#%.]+/g, " ").replace(/\.(?=\s|$)/g, "").trim()} `;
const small = new Set(["ms", "microsoft", "skills", "skill", "and", "of", "the", "for", "in"]);

const stem = (w: string) => w.replace(/(?<=[a-z]{3})(ing|ed|es|s)$/, "").replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

// A skill counts as known only if its words stand together in the old resume; endings may differ (report, reporting).
export function knownIn(skill: string, source: string): boolean {
  const words = flat(skill).trim().split(" ").filter((w) => w && !small.has(w));
  if (!words.length) return false;
  return new RegExp(` ${words.map((w) => `${stem(w)}(?:s|es|ed|ing)?`).join(" ")} `).test(flat(source));
}

export function checkAgainst(source: string, made: ResumeContent): { content: ResumeContent; unproven: string[]; numbers: string[] } {
  const skills = skillList(made.skills);
  const unproven = skills.filter((s) => !knownIn(s, source));
  const digits = new Set(source.replace(/(\d),(?=\d)/g, "$1").match(/\d+(?:\.\d+)?/g) ?? []);
  const lines = [made.summary, ...[...made.experience, ...made.projects].flatMap((w) => w.points.split("\n")), ...made.certifications.split("\n"), ...made.achievements.split("\n"), ...made.education.flatMap((e) => [e.year, e.score])].map((l) => l.trim()).filter(Boolean);
  const numbers = lines.filter((l) => (l.replace(/(\d),(?=\d)/g, "$1").match(/\d+(?:\.\d+)?/g) ?? []).some((n) => !digits.has(n)));
  return { content: { ...made, skills: skills.filter((s) => !unproven.includes(s)).join(", ") }, unproven, numbers };
}

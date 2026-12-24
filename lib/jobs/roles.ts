// Well-known entry roles, offered while a student types. The student can still type anything.
export const POPULAR_ROLES = ["Marketing executive", "Sales executive", "Business development executive", "Financial analyst", "HR executive", "Operations executive", "Business analyst", "Management trainee"];

export const ROLE_POOL = [
  ...POPULAR_ROLES,
  "Digital marketing executive", "Social media executive", "Brand executive", "Assistant brand manager", "Content marketing executive", "SEO executive", "Performance marketing executive", "Product marketing associate", "Market research analyst", "Marketing manager", "Marketing trainee", "Event executive", "Public relations executive",
  "Inside sales executive", "Field sales executive", "Area sales manager", "Territory sales executive", "Key account executive", "Account manager", "Corporate sales executive", "Channel sales executive", "Sales trainee", "Retail store manager", "Customer success executive", "Customer relationship executive",
  "Relationship manager", "Relationship officer", "Credit analyst", "Investment banking analyst", "Equity research analyst", "Wealth manager", "Accounts executive", "Audit associate", "Tax associate", "Finance executive", "Finance trainee", "Risk analyst", "Loan officer", "Insurance advisor", "Mutual fund executive", "Branch banking officer",
  "HR generalist", "HR recruiter", "Talent acquisition executive", "HR trainee", "Payroll executive", "Learning and development executive", "HR business partner",
  "Supply chain executive", "Logistics executive", "Procurement executive", "Purchase executive", "Warehouse executive", "Operations analyst", "Process associate", "Project coordinator", "Project management trainee", "Quality executive", "Office administrator",
  "Data analyst", "MIS executive", "Associate consultant", "Strategy analyst", "Product analyst", "Associate product manager", "Research analyst", "E-commerce executive", "Founder's office", "Graduate trainee",
];

const words = (s: string) => s.toLowerCase().split(/[^a-z0-9+#]+/).filter(Boolean);
// Every typed word must begin some word of the role. Roles that begin with what was typed come first.
export function suggestRoles(typed: string, pool: string[], limit = 8): string[] {
  const need = words(typed);
  if (!need.length) return [];
  const seen = new Set<string>();
  return pool.filter((r) => { const k = r.toLowerCase(); if (seen.has(k)) return false; seen.add(k); const have = words(r); return need.every((n) => have.some((h) => h.startsWith(n))); })
    .sort((a, b) => Number(b.toLowerCase().startsWith(need[0])) - Number(a.toLowerCase().startsWith(need[0]))).slice(0, limit);
}

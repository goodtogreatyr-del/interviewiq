// Role grouping for MBA / management institutes: management-type roles are shown first, tech and other roles below.
export type RoleKind = "mgmt" | "other" | "tech";

const TECH = /\b(engineer|developer|software|devops|sdet|qa|tester|data scientist|machine learning|ml|ai|programmer|full.?stack|back.?end|front.?end|architect|sre|cloud|cyber|security analyst|database|dba|embedded|firmware|java|python|react|node|android|ios)\b/i;
const MGMT = /(management|manager|business development|bdm|sales|marketing|finance|financial|accounts?|audit|tax|treasury|credit|risk|investment|banking|equity|research analyst|business analyst|analyst|strategy|consult|operations|ops|supply chain|procurement|logistics|hr\b|human resource|talent|recruit|people|brand|product|growth|customer success|account executive|relationship|key account|category|merchandis|retail|admin|executive|associate|trainee|mba|pgdm|generalist|communications|content|pr\b|public relations)/i;

export function roleKind(title: string): RoleKind {
  if (TECH.test(title) && !/\b(product manager|business analyst|sales engineer|management trainee)\b/i.test(title)) return "tech";
  if (MGMT.test(title)) return "mgmt";
  return "other";
}

// lower number shows first
export const KIND_RANK: Record<RoleKind, number> = { mgmt: 0, other: 1, tech: 2 };
export const KIND_LABEL: Record<RoleKind, string> = { mgmt: "Management", other: "Other", tech: "Tech" };

import { categorize } from "@/lib/jobs/mappers";

// Subjects most PGDM programmes in India teach. A fresher has studied them, so they are real evidence of knowledge
// for a role (never of work done). The student ticks only the ones they actually studied.
const CORE = ["Marketing Management", "Financial Accounting", "Managerial Economics", "Organisational Behaviour", "Business Statistics", "Business Communication", "Operations Management", "Human Resource Management", "Business Research Methods", "Corporate Finance", "Business Analytics", "Legal Aspects of Business"];
const BY_FIELD: Record<string, string[]> = {
  sales: ["Sales and Distribution Management", "Customer Relationship Management", "B2B Marketing", "Retail Management", "Consumer Behaviour", "Marketing Research", "Negotiation Skills", "Services Marketing"],
  marketing: ["Digital Marketing", "Consumer Behaviour", "Brand Management", "Marketing Research", "Integrated Marketing Communication", "Sales and Distribution Management", "Retail Management", "Services Marketing", "Customer Relationship Management", "B2B Marketing"],
  finance: ["Financial Statement Analysis", "Financial Modelling", "Security Analysis and Portfolio Management", "Corporate Valuation", "Financial Markets and Services", "Banking and Insurance", "Derivatives", "Direct and Indirect Taxation", "Mergers and Acquisitions", "Investment Banking"],
  hr: ["Talent Acquisition", "Compensation and Benefits", "Performance Management", "Training and Development", "Labour Laws", "HR Analytics", "Employee Relations", "Organisation Development"],
  operations: ["Supply Chain Management", "Logistics Management", "Project Management", "Inventory Management", "Total Quality Management", "Operations Research", "Procurement and Vendor Management", "Service Operations"],
  it: ["Data Visualization", "Python for Business", "Database Management and SQL", "Predictive Analytics", "Machine Learning for Business", "Excel for Business Analytics", "Business Intelligence", "Management Information Systems"],
  other: ["International Business", "Export Import Management", "Entrepreneurship", "Strategic Management", "Project Management", "Digital Marketing"],
};

// The subjects that matter for this role first, then the core ones every PGDM student read.
export function subjectsFor(role: string): string[] {
  const field = categorize(role, []);
  return [...(BY_FIELD[field] ?? BY_FIELD.other), ...CORE].filter((s, i, all) => all.indexOf(s) === i);
}

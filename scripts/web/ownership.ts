import { readdirSync } from "node:fs"
import { resolve } from "node:path"
import composition from "../../apps/web/api-route-composition.manifest.json"

export const coreRoot = resolve(import.meta.dirname, "../../packages/core/src")
export const contextsRoot = resolve(coreRoot, "contexts")
export const webRoot = resolve(import.meta.dirname, "../../apps/web/src")
export const domains = [
  "system",
  "company",
  "talent",
  "attendance",
  "safety",
  "external",
  "catalog",
  "marketing",
  "commerce",
  "work",
  "accounting",
  "governance",
  "support",
  "compliance",
  "goal",
  "asset",
  "knowledge",
  "app",
] as const
export const owners = domains.flatMap((domain) =>
  readdirSync(resolve(contextsRoot, domain), { withFileTypes: true })
    .filter((e) => e.isDirectory())
    .map((e) => domain + "/" + e.name),
)
export const composed = new Set(composition.groups.flatMap((group) => group.routes))
/** `api/http` に置ける話題。業務の分類のほかは、複数の分類にまたがる入口の仕組み。 */
export const httpTopics: ReadonlySet<string> = new Set([
  ...domains,
  "accounts",
  "application-requests",
  "application-templates",
  "audit",
  "auth",
  "dashboard",
  "features",
  "middlewares",
  "notifications",
  "permissions",
  "risk",
])

/** 話題のフォルダの所有者。SystemとCompanyの入口の部品は、ほかの業務を読まない。会社の申請の部品は、Companyが持つ。 */
export function httpOwner(topic: string | undefined) {
  if (topic === "application-requests") {
    return "company"
  }

  return topic === "system" || topic === "company" ? topic : null
}

const routes: Readonly<Record<string, readonly string[]>> = {
  "company/employment": ["employment-start-corrections", "employments"],
  "company/audit": ["audit-event-exports", "audit-events"],
  "company/revision": ["changes", "resource-history"],
  "company/organization": [
    "bootstrap",
    "organization-profile",
    "authority-resolutions",
    "my-direct-reports",
    "my-organization-units",
    "my-unit-access",
    "organization-changes",
    "organization-snapshots",
    "organization-tree",
    "organization-units",
    "reporting-lines",
    "unit-roles",
    "units",
  ],
  "company/procedure": ["application-requests", "application-templates", "approval-delegations"],
  "company/personnel": [
    "employee-lifecycle",
    "employee-registrations",
    "grade-assignment-history",
    "personnel-action-events",
    "personnel-action-executions",
    "personnel-action-requests",
    "personnel-actions",
    "personnel-annotations",
  ],
  "company/profile": [
    "account-directory",
    "account-employee-links",
    "external-identity-imports",
    "my-profile",
  ],
  "company/officer": ["officers"],
  "company/calendar": ["calendars"],
  "talent/review": ["reviews"],
  "company/workforce": [
    "capabilities",
    "current-profile",
    "dashboard",
    "definitions",
    "employee-directory",
    "employees",
    "features",
    "inbox",
    "notifications",
    "people",
    "person-external-accounts",
    "personal-data-erasure-requests",
    "profile",
  ],
  "system/attachment": ["attachments"],
  "system/authorization": ["applications", "permission-definitions", "roles", "principals"],
  "system/audit": ["audit-disclosure-policies", "audit-events", "operation-controls"],
  "system/identity": [
    "accounts",
    "auth",
    "bootstrap",
    "health",
    "machine-sessions",
    "passkey-recoveries",
    "step-up-grants",
  ],
  "system/integration": ["connectors"],
  "system/delivery": ["batch-jobs"],
  "system/notification": ["notifications"],
  "external/counterparty": ["counterparties"],
  "external/bank-account": ["bank-accounts"],
  "external/credit-limit": ["credit-limits"],
  "external/screening": ["screenings"],
  "external/contact": ["contacts"],
  "external/organization": ["organizations"],
  "external/person": ["people"],
  "external/affiliation": ["affiliations"],
  "talent/survey": ["surveys", "responses"],
  "talent/meeting": ["meetings"],
  "talent/development": ["development"],
  "knowledge/document": ["documents"],
  "knowledge/file": ["files"],
  "knowledge/announcement": ["announcements"],
  "attendance/leave": ["leave"],
  "attendance/schedule": ["schedules"],
  "attendance/shift": ["shifts"],
  "asset/equipment": ["equipment"],
  "asset/booking": ["bookings"],
  "asset/license": ["licenses"],
  "asset/vehicle": ["vehicles"],
  "safety/driving": ["driving"],
  "safety/committee": ["committees"],
  "safety/accident": ["accidents"],
  "safety/health": ["health"],
  "goal/objective": ["objectives"],
  "governance/regulation": ["regulations"],
  "governance/shareholder": [
    "shareholders",
    "shareholder-classes",
    "shareholder-movements",
    "shareholder-register",
    "shareholder-inspections",
  ],
  "governance/resolution": [
    "meetings",
    "written-resolutions",
    "resolution-articles",
    "resolution-inspections",
  ],
  "support/feedback": ["feedback"],
  "support/inquiry": ["inquiries"],
  "compliance/privacy": ["privacy-requests", "privacy-provisions", "privacy-notices"],
  "compliance/incident": ["incidents", "incident-deadlines"],
  "compliance/whistleblowing": [
    "whistleblowing-submissions",
    "whistleblowing-follow-ups",
    "whistleblowing-reports",
    "whistleblowing-report-contents",
    "whistleblowing-report-revisions",
    "whistleblowing-entries",
    "whistleblowing-access-events",
    "whistleblowing-designations",
    "whistleblowing-handlers",
    "whistleblowing-notices",
    "whistleblowing-exclusions",
    "whistleblowing-summaries",
  ],
  "talent/recognition": ["recognition"],
  "talent/recruitment": ["recruitments"],
  "commerce/order": ["orders"],
  "commerce/target": ["targets"],
  "commerce/contract": ["contracts"],
  "commerce/purchase": ["purchases"],
  "commerce/signature": ["signatures"],
  "commerce/inventory": ["inventory"],
  "commerce/quotation": ["quotations"],
  "commerce/activity": ["activities"],
  "commerce/opportunity": ["opportunities"],
  "marketing/campaign": ["campaigns"],
  "marketing/lead": ["leads"],
  "catalog/offering": ["offerings", "price-lists"],
  "work/project": ["projects"],
  "work/plan": ["plans"],
  "app/collection": ["collections"],
  "work/routine": ["routines"],
  "work/task": ["tasks"],
  "accounting/tax": ["taxes"],
  "accounting/journal": ["journals"],
  "accounting/budget": ["budgets"],
  "accounting/fixed-asset": ["fixed-assets"],
  "accounting/invoice": ["invoices"],
  "accounting/billing": ["billing-plans"],
  "accounting/revenue": ["revenue-schedules"],
  "accounting/profitability": ["profitability"],
  "accounting/payroll": ["payroll"],
  "accounting/cash": ["cash"],
  "accounting/payment-request": ["payment-requests"],
  "accounting/expense": ["expenses"],
}
const byPrefix = new Map<string, string>()
for (const [owner, names] of Object.entries(routes)) {
  if (!owners.includes(owner)) {
    throw new Error("Unknown owner " + owner)
  }
  for (const name of names) {
    const prefix = owner.split("/")[0] + "." + name
    if (byPrefix.has(prefix)) {
      throw new Error("Duplicate route owner " + prefix)
    }
    byPrefix.set(prefix, owner)
  }
}

export function routeOwner(file: string) {
  const name = file.replace(/(?:\.d1)?(?:\.test)?\.tsx?$/, "")
  if (name === "company" || name === "system") {
    return name
  }
  return byPrefix.get(name.split(".").slice(0, 2).join(".")) ?? null
}

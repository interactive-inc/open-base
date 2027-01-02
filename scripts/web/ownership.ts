import { readdirSync } from "node:fs"
import { resolve } from "node:path"
import composition from "../../apps/web/api-route-composition.manifest.json"

export const coreRoot = resolve(import.meta.dirname, "../../packages/core/src")
export const contextsRoot = resolve(coreRoot, "contexts")
export const webRoot = resolve(import.meta.dirname, "../../apps/web/src")
/** 境界（`.docs/boundaries`）。Coreの `contexts` の一段目。 */
export const domains = [
  "company",
  "party",
  "catalog",
  "sales",
  "contract",
  "procurement",
  "delivery",
  "billing",
  "ledger",
  "attendance",
  "inventory",
  "work",
  "tax",
  "expense",
  "payroll",
  "cash",
  "profitability",
  "recruitment",
  "review",
  "people",
  "goal",
  "governance",
  "regulation",
  "incident",
  "privacy",
  "whistleblowing",
  "safety",
  "fleet",
  "asset",
  "support",
  "feedback",
  "knowledge",
  "access",
  "approval",
  "audit",
  "attachment",
  "messaging",
  "collection",
] as const
/** 基盤の境界。会社の言葉を持たず、どの業務からも使える。業務と会社の境界には依存しない。 */
const platform: ReadonlySet<string> = new Set([
  "access",
  "approval",
  "attachment",
  "audit",
  "messaging",
])
/** HTTPの経路の先頭。利用者が機能を探す見出しで、境界の名前とは別に保つ。変えると公開した経路が壊れる。 */
export const httpAreas = [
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

/** 基盤の所有者か。`system` は、複数の基盤の境界をまとめるHTTPの入口を指す。 */
export function isPlatform(owner: string) {
  return owner === "system" || platform.has(owner.split("/")[0] ?? "")
}

/** 会社の所有者か。`company` は、会社の境界をまとめるHTTPの入口を指す。 */
export function isCompany(owner: string) {
  return owner.split("/")[0] === "company"
}

export const owners = domains.flatMap((domain) =>
  readdirSync(resolve(contextsRoot, domain), { withFileTypes: true })
    .filter((e) => e.isDirectory())
    .map((e) => domain + "/" + e.name),
)
export const composed = new Set(composition.groups.flatMap((group) => group.routes))
/** `api/http` に置ける話題。業務の分類のほかは、複数の分類にまたがる入口の仕組み。 */
export const httpTopics: ReadonlySet<string> = new Set([
  ...httpAreas,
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

/** HTTPの先頭ごとに、二つ目の名前とそれを持つ所有者を並べる。 */
const routes: Readonly<
  Record<(typeof httpAreas)[number], Readonly<Record<string, readonly string[]>>>
> = {
  system: {
    "attachment/attachment": ["attachments"],
    "access/authorization": ["applications", "permission-definitions", "roles", "principals"],
    "audit/audit": ["audit-disclosure-policies", "audit-events", "operation-controls"],
    "access/identity": [
      "accounts",
      "auth",
      "bootstrap",
      "health",
      "machine-sessions",
      "passkey-recoveries",
      "step-up-grants",
    ],
    "access/integration": ["connectors"],
    "messaging/delivery": ["batch-jobs"],
    "messaging/notification": ["notifications"],
  },
  company: {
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
  },
  talent: {
    "review/review": ["reviews"],
    "people/survey": ["surveys", "responses"],
    "people/meeting": ["meetings"],
    "people/development": ["development"],
    "people/recognition": ["recognition"],
    "recruitment/recruitment": ["recruitments"],
  },
  attendance: {
    "attendance/leave": ["leave"],
    "attendance/schedule": ["schedules"],
    "attendance/shift": ["shifts"],
  },
  safety: {
    "fleet/driving": ["driving"],
    "safety/committee": ["committees"],
    "safety/accident": ["accidents"],
    "safety/health": ["health"],
  },
  external: {
    "party/counterparty": ["counterparties"],
    "party/bank-account": ["bank-accounts"],
    "party/credit-limit": ["credit-limits"],
    "party/screening": ["screenings"],
    "party/contact": ["contacts"],
    "party/organization": ["organizations"],
    "party/person": ["people"],
    "party/affiliation": ["affiliations"],
  },
  catalog: {
    "catalog/offering": ["offerings", "price-lists"],
  },
  marketing: {
    "sales/campaign": ["campaigns"],
    "sales/lead": ["leads"],
  },
  commerce: {
    "sales/order": ["orders"],
    "sales/target": ["targets"],
    "contract/contract": ["contracts"],
    "procurement/purchase": ["purchases"],
    "contract/signature": ["signatures"],
    "inventory/inventory": ["inventory"],
    "sales/quotation": ["quotations"],
    "sales/activity": ["activities"],
    "sales/opportunity": ["opportunities"],
  },
  work: {
    "delivery/project": ["projects"],
    "delivery/plan": ["plans"],
    "work/routine": ["routines"],
    "work/task": ["tasks"],
  },
  accounting: {
    "tax/tax": ["taxes"],
    "ledger/journal": ["journals"],
    "ledger/budget": ["budgets"],
    "ledger/fixed-asset": ["fixed-assets"],
    "billing/invoice": ["invoices"],
    "billing/billing": ["billing-plans"],
    "billing/revenue": ["revenue-schedules"],
    "profitability/profitability": ["profitability"],
    "payroll/payroll": ["payroll"],
    "cash/cash": ["cash"],
    "procurement/payment-request": ["payment-requests"],
    "expense/expense": ["expenses"],
  },
  governance: {
    "regulation/regulation": ["regulations"],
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
  },
  support: {
    "feedback/feedback": ["feedback"],
    "support/inquiry": ["inquiries"],
  },
  compliance: {
    "privacy/privacy": ["privacy-requests", "privacy-provisions", "privacy-notices"],
    "incident/incident": ["incidents", "incident-deadlines"],
    "whistleblowing/whistleblowing": [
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
  },
  goal: {
    "goal/objective": ["objectives"],
  },
  asset: {
    "asset/equipment": ["equipment"],
    "asset/booking": ["bookings"],
    "asset/license": ["licenses"],
    "fleet/vehicle": ["vehicles"],
  },
  knowledge: {
    "knowledge/document": ["documents"],
    "knowledge/file": ["files"],
    "knowledge/announcement": ["announcements"],
  },
  app: {
    "collection/collection": ["collections"],
  },
}
const byPrefix = new Map<string, string>()
for (const [area, owned] of Object.entries(routes)) {
  for (const [owner, names] of Object.entries(owned)) {
    if (!owners.includes(owner)) {
      throw new Error("Unknown owner " + owner)
    }
    for (const name of names) {
      const prefix = area + "." + name
      if (byPrefix.has(prefix)) {
        throw new Error("Duplicate route owner " + prefix)
      }
      byPrefix.set(prefix, owner)
    }
  }
}

export function routeOwner(file: string) {
  const name = file.replace(/(?:\.d1)?(?:\.test)?\.tsx?$/, "")
  if (name === "company" || name === "system") {
    return name
  }
  return byPrefix.get(name.split(".").slice(0, 2).join(".")) ?? null
}

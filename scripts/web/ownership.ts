import { readdirSync } from "node:fs"
import { resolve } from "node:path"
import composition from "../../apps/web/api-route-composition.manifest.json"

export const coreRoot = resolve(import.meta.dirname, "../../packages/core/src")
export const contextsRoot = resolve(coreRoot, "contexts")
export const webRoot = resolve(import.meta.dirname, "../../apps/web/src")
export const domains = [
  "system",
  "company",
  "people",
  "directory",
  "knowledge",
  "attendance",
  "assets",
  "catalog",
  "apps",
  "sales",
  "operations",
] as const
export const owners = domains.flatMap((domain) =>
  readdirSync(resolve(contextsRoot, domain), { withFileTypes: true })
    .filter((e) => e.isDirectory())
    .map((e) => domain + "/" + e.name),
)
export const composed = new Set(composition.groups.flatMap((group) => group.routes))
export const httpOwners: Readonly<Record<string, string>> = {
  system: "system",
  company: "company",
  reviews: "people/reviews",
  customer: "directory/customers",
  offering: "catalog/offerings",
  "client-project": "operations/projects",
  tasks: "operations/tasks",
  apps: "apps/collections",
  work: "operations/work",
}

const routes: Readonly<Record<string, readonly string[]>> = {
  "company/employment": ["employment-start-corrections", "employments"],
  "company/audit": ["audit-event-exports", "audit-events"],
  "company/ledger": ["changes", "resource-history"],
  "company/organization": [
    "bootstrap",
    "organization-profile",
    "assignment-resource-adoptions",
    "authority-resolutions",
    "my-direct-reports",
    "my-organization-units",
    "organization-changes",
    "organization-resource-adoptions",
    "organization-snapshots",
    "organization-tree",
    "organization-units",
    "reporting-lines",
    "responsibility-resource-adoptions",
    "application-requests",
    "application-templates",
    "approval-delegations",
  ],
  "company/personnel": [
    "employee-lifecycle",
    "employee-registrations",
    "grade-assignment-history",
    "grade-award-archives",
    "legacy-personnel-action-records",
    "personnel-action-events",
    "personnel-action-executions",
    "personnel-action-requests",
    "personnel-actions",
    "personnel-annotations",
  ],
  "company/profiles": [
    "account-directory",
    "account-employee-links",
    "external-identity-imports",
    "my-profile",
  ],
  "people/reviews": ["reviews"],
  "company/workforce": [
    "capabilities",
    "current-profile",
    "dashboard",
    "definition-resource-adoptions",
    "definitions",
    "employee-directory",
    "employee-resource-adoption-batches",
    "employee-resource-adoptions",
    "employees",
    "features",
    "inbox",
    "notifications",
    "people",
    "personal-data-erasure-requests",
    "profile",
    "workforce-connection-completions",
  ],
  "system/attachments": ["attachments"],
  "system/authorization": ["permission-definitions", "roles", "principals"],
  "system/audit": ["audit-disclosure-policies", "audit-events"],
  "system/identity": [
    "accounts",
    "auth",
    "bootstrap",
    "browser-login-codes",
    "browser-sessions",
    "cli-authorization-callback",
    "cli-authorizations",
    "cli-sessions",
    "health",
    "identity-sessions",
    "machine-sessions",
    "oauth",
    "passkey-recoveries",
    "sessions",
    "step-up-grants",
  ],
  "system/integrations": ["connectors", "integration-exchanges"],
  "system/delivery": ["batch-jobs", "dead-letters", "deliveries", "inbox-messages"],
  "system/notifications": ["notifications"],
  "system/records": ["preserved-records"],
  "system/workflow": ["proposals"],
  "directory/customers": ["customers"],
  "directory/contacts": ["contacts"],
  "people/surveys": ["surveys", "responses"],
  "people/meetings": ["meetings"],
  "people/development": ["development"],
  "knowledge/library": ["library"],
  "attendance/leave": ["leave"],
  "attendance/schedules": ["schedules"],
  "attendance/shifts": ["shifts"],
  "assets/inventory": ["inventory"],
  "assets/bookings": ["bookings"],
  "people/recognition": ["recognition"],
  "sales/orders": ["orders"],
  "sales/quotations": ["quotations"],
  "sales/activities": ["activities"],
  "sales/opportunities": ["opportunities"],
  "catalog/offerings": ["offerings"],
  "operations/projects": ["projects"],
  "apps/collections": ["collections"],
  "operations/work": ["work"],
  "operations/tasks": ["tasks"],
}
const byPrefix = new Map<string, string>()
for (const [owner, names] of Object.entries(routes)) {
  if (!owners.includes(owner)) throw new Error("Unknown owner " + owner)
  for (const name of names) {
    const prefix = owner.split("/")[0] + "." + name
    if (byPrefix.has(prefix)) throw new Error("Duplicate route owner " + prefix)
    byPrefix.set(prefix, owner)
  }
}

export function routeOwner(file: string) {
  const name = file.replace(/(?:\.d1)?(?:\.test)?\.tsx?$/, "")
  if (name === "company" || name === "system") return name
  return byPrefix.get(name.split(".").slice(0, 2).join(".")) ?? null
}

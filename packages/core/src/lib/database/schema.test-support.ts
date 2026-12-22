import type { DatabaseSync } from "node:sqlite"
import { readFileSync } from "node:fs"
import { resolve } from "node:path"

// SQLの適用順は外部キー、トリガー、移行時の照合に必要。各ファイルは定義元の業務が所有する。
const fixtures: Readonly<Record<string, readonly string[]>> = {
  "company.sql": [
    "database/schema/company/revision/organizations.sql",
    "database/schema/company/profile/account-profiles.sql",
    "database/schema/company/revision/resource-heads.sql",
    "database/schema/company/workforce/employees.sql",
    "database/schema/company/employment/employments.sql",
    "database/schema/company/profile/account-employee-links.sql",
    "database/schema/company/employment/personnel-actions.sql",
    "database/schema/company/employment/employment-period-versions.sql",
    "database/schema/company/employment/employee-status-period-versions.sql",
    "database/schema/company/workforce/workforce-resource-bindings.sql",
    "database/schema/company/profile/external-identity-imports.sql",
    "database/schema/company/workforce/employee-resource-adoptions.sql",
    "database/schema/company/organization/organization-assignment-period-versions.sql",
    "database/schema/company/organization/bootstrap-receipts.sql",
    "database/schema/company/organization/assignment-resource-bindings.sql",
    "database/schema/company/profile/account-employee-resource-bindings.sql",
    "database/schema/company/organization/responsibility-resource-bindings.sql",
    "database/schema/company/workforce/definition-resource-adoptions.sql",
    "database/schema/company/personnel/grade-award-archives.sql",
    "database/schema/company/organization/responsibility-source-adoptions.sql",
    "database/schema/company/officer/officer-terms.sql",
  ],
  "system-attachment.sql": ["database/schema/system/attachment/system-attachment.sql"],
  "system-audit-disclosure.sql": ["database/schema/system/audit/system-audit-disclosure.sql"],
  "system-core.sql": [
    "database/schema/system/identity/accounts.sql",
    "database/schema/system/authorization/iam-roles.sql",
    "database/schema/system/authorization/account-invitations.sql",
    "database/schema/system/notification/notification-messages.sql",
    "database/schema/system/delivery/batch-jobs.sql",
    "database/schema/system/audit/audit-events.sql",
    "database/schema/system/authorization/bootstrap-state.sql",
    "database/schema/system/audit/audit-disclosure-policy-revisions.sql",
    "database/schema/system/identity/passkey-enrollments.sql",
  ],
  "system-decision-policy.sql": ["database/schema/system/workflow/system-decision-policy.sql"],
  "system-delivery-handler.sql": ["database/schema/system/delivery/system-delivery-handler.sql"],
  "system-delivery.sql": ["database/schema/system/delivery/system-delivery.sql"],
  "system-human-decision.sql": ["database/schema/system/workflow/system-human-decision.sql"],
  "system-integration.sql": ["database/schema/system/integration/system-integration.sql"],
  "system-operation-receipt.sql": ["database/schema/system/delivery/system-operation-receipt.sql"],
  "system-principal.sql": ["database/schema/system/identity/system-principal.sql"],
  "system-procedure-delegation.sql": [
    "database/schema/system/workflow/system-procedure-delegation.sql",
  ],
  "system-procedure.sql": ["database/schema/system/workflow/system-procedure.sql"],
  "system-record-coverage.sql": ["database/schema/system/record/system-record-coverage.sql"],
  "system-record-preservation.sql": [
    "database/schema/system/record/system-record-preservation.sql",
  ],
  "system-record-retirement.sql": ["database/schema/system/record/system-record-retirement.sql"],
  "system-record-source-freeze.sql": [
    "database/schema/system/record/system-record-source-freeze.sql",
  ],
  "system-record-source-retirement.sql": [
    "database/schema/system/record/system-record-source-retirement.sql",
  ],
  "tasks.sql": ["database/schema/work/task/tasks.sql"],
  "system-workflow.sql": ["database/schema/system/workflow/system-workflow.sql"],
}

export function readSchemaSql(name: string) {
  const files = fixtures[name]
  if (!files) {
    throw new Error("Unknown SQL fixture: " + name)
  }
  return files
    .map((file) => readFileSync(resolve(import.meta.dirname, "../..", file), "utf8"))
    .join("\n")
}

export function readColumnNames(database: DatabaseSync, table: string): string[] {
  return database
    .prepare("SELECT name FROM pragma_table_info(?) ORDER BY cid")
    .all(table)
    .map(({ name }) => {
      if (typeof name !== "string") {
        throw new Error("Invalid column name in " + table)
      }
      return name
    })
}

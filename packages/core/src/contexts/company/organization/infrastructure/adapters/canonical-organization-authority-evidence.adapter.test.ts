import { CalendarDateValue } from "@open-base/core/company/kernel/domain/values/calendar-date.value"
import { WorkforceIdValue } from "@open-base/core/company/kernel/domain/values/workforce-id.value"
import { CanonicalOrganizationAuthorityEvidenceAdapter } from "@open-base/core/company/organization/infrastructure/adapters/canonical-organization-authority-evidence.adapter"
import { unitContext } from "@open-base/core/lib/database/context.test-support"
import { testLiteralId } from "@tests/system/system-test-id.test-support"
import { expect, test } from "vitest"

const employeeId = WorkforceIdValue.restore("employee", testLiteralId("subject"))
const managerEmployeeId = WorkforceIdValue.restore("employee", testLiteralId("manager"))
const organizationUnitId = WorkforceIdValue.restore("organization_unit", testLiteralId("product"))
const asOf = CalendarDateValue.restore("2026-06-01")
const relation = {
  employeeId,
  managerEmployeeId,
  organizationUnitId,
  reportingRelationId: "relation-manager",
  reportingRelationRevision: 2,
}
const recorded = {
  employee_id: employeeId,
  manager_employee_id: managerEmployeeId,
  organization_unit_id: organizationUnitId,
  reporting_relation_id: "relation-manager",
  reporting_relation_revision: 2,
  as_of: "2026-06-01",
}

test("根拠にした上長の関係の、台帳の記録と版を証拠に残す", () => {
  const adapter = new CanonicalOrganizationAuthorityEvidenceAdapter(unitContext)

  expect(adapter.serialize({ kind: "direct_manager", relation }, asOf)).toEqual({
    type: "reporting_relation",
    ...recorded,
  })
  expect(adapter.serialize({ kind: "management_chain", path: [relation] }, asOf)).toEqual({
    type: "management_chain",
    path: [recorded],
  })
})

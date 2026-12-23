import { unitContext } from "@open-base/core/lib/database/context.test-support"
import { testLiteralId } from "@tests/system/system-test-id.test-support"
import { expect, test } from "vitest"
import type { ManagementRelation } from "@open-base/core/company/organization/domain/values/management-relation.value"
import { CalendarDateValue } from "@open-base/core/company/kernel/domain/values/calendar-date.value"
import { WorkforceIdValue } from "@open-base/core/company/kernel/domain/values/workforce-id.value"
import { CanonicalOrganizationAuthorityEvidenceAdapter } from "@open-base/core/company/organization/infrastructure/adapters/canonical-organization-authority-evidence.adapter"

const assignment: Extract<ManagementRelation, Readonly<{ assignmentPeriodId: unknown }>> = {
  employeeId: WorkforceIdValue.restore("employee", testLiteralId("employee-subject")),
  managerEmployeeId: WorkforceIdValue.restore("employee", testLiteralId("employee-manager")),
  organizationUnitId: WorkforceIdValue.restore("organization_unit", testLiteralId("unit-product")),
  assignmentPeriodId: WorkforceIdValue.restore("period", testLiteralId("assignment-subject")),
  assignmentRevision: 3,
  asOf: CalendarDateValue.restore("2026-06-01"),
}
const relation: Extract<ManagementRelation, Readonly<{ reportingRelationId: unknown }>> = {
  employeeId: assignment.managerEmployeeId,
  managerEmployeeId: WorkforceIdValue.restore("employee", testLiteralId("employee-executive")),
  organizationUnitId: assignment.organizationUnitId,
  reportingRelationId: "relation-manager",
  reportingRelationRevision: 2,
  asOf: assignment.asOf,
}

test("keeps the existing assignment evidence wire contract", () => {
  expect(
    new CanonicalOrganizationAuthorityEvidenceAdapter(unitContext).serialize({
      kind: "direct_manager",
      assignment,
    }),
  ).toEqual({
    type: "lifecycle_assignment",
    employee_id: testLiteralId("employee-subject"),
    manager_employee_id: testLiteralId("employee-manager"),
    organization_unit_id: testLiteralId("unit-product"),
    assignment_period_id: testLiteralId("assignment-subject"),
    assignment_revision: 3,
    as_of: "2026-06-01",
  })
})

test("serializes an independent relation without claiming assignment provenance", () => {
  expect(
    new CanonicalOrganizationAuthorityEvidenceAdapter(unitContext).serialize({
      kind: "direct_manager",
      reportingRelation: relation,
    }),
  ).toEqual({
    type: "reporting_relation",
    employee_id: testLiteralId("employee-manager"),
    manager_employee_id: testLiteralId("employee-executive"),
    organization_unit_id: testLiteralId("unit-product"),
    reporting_relation_id: "relation-manager",
    reporting_relation_revision: 2,
    as_of: "2026-06-01",
  })
})

test("preserves the source of every edge in a mixed management path", () => {
  expect(
    new CanonicalOrganizationAuthorityEvidenceAdapter(unitContext).serialize({
      kind: "management_chain",
      path: [assignment, relation],
    }),
  ).toEqual({
    type: "management_chain",
    path: [
      {
        employee_id: testLiteralId("employee-subject"),
        manager_employee_id: testLiteralId("employee-manager"),
        organization_unit_id: testLiteralId("unit-product"),
        assignment_period_id: testLiteralId("assignment-subject"),
        assignment_revision: 3,
        as_of: "2026-06-01",
      },
      {
        employee_id: testLiteralId("employee-manager"),
        manager_employee_id: testLiteralId("employee-executive"),
        organization_unit_id: testLiteralId("unit-product"),
        reporting_relation_id: "relation-manager",
        reporting_relation_revision: 2,
        as_of: "2026-06-01",
      },
    ],
  })
})

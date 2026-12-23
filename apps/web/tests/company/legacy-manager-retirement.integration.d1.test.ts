import { expect, test } from "vitest"
import { createCompanyAssignmentResourceTestContext } from "@tests/company/company-assignment-resource.test-support"
import { ReadEmployeeLifecycle } from "@open-base/core/company/organization/interface/queries/read-employee-lifecycle"
import { CalendarDateValue } from "@open-base/core/company/kernel/domain/values/calendar-date.value"

async function fixture() {
  const base = await createCompanyAssignmentResourceTestContext()
  await base.assignEmployeeCode()
  const managerId = base.people[1]!.employeeId
  await base.assignEmployeeCode(managerId, "MANAGER-001")
  const revision = await base.database
    .prepare("SELECT revision FROM company_organization_lifecycle_states WHERE id = 1")
    .first<number>("revision")
  const code = await base.database
    .prepare(
      "SELECT code FROM company_organization_unit_period_versions WHERE organization_unit_id = ?1 LIMIT 1",
    )
    .bind(base.root.id)
    .first<string>("code")
  if (revision === null || code === null) {
    throw new Error("organization missing")
  }
  await base.database.batch([
    base.database
      .prepare(`INSERT INTO company_organization_change_operations
      (id, expected_revision, change_count, applied_count, resulting_revision, status, recorded_at)
      VALUES ('58d585a9-e426-485a-82a9-51843a004ecf', ?1, 1, 0, ?1 + 1, 'PENDING', 0)`)
      .bind(revision),
    base.database
      .prepare(`INSERT INTO company_organization_assignment_period_versions
      (period_id, revision, employment_id, employee_id, organization_unit_id, assignment_type,
        position_title, manager_employee_id, starts_on, ends_on, is_void, recorded_by_action_id, recorded_at)
      VALUES ('assignment:legacy-manager-retirement', 1, ?1, ?2, ?3, 'PRIMARY', 'Coordinator', ?4,
        '2030-01-01', NULL, 0, '58d585a9-e426-485a-82a9-51843a004ecf', 0)`)
      .bind(
        base.assignment.attributes.employmentId,
        base.people[0]!.employeeId,
        base.root.id,
        managerId,
      ),
    base.database.prepare(
      "UPDATE company_organization_change_operations SET status = 'COMPLETED' WHERE id = '58d585a9-e426-485a-82a9-51843a004ecf'",
    ),
  ])
  const lifecycle = new ReadEmployeeLifecycle(base.context)
  const request = async () => {
    const revisions = await lifecycle.loadRevisions(managerId)
    if (revisions instanceof Error) {
      throw revisions
    }
    return {
      json: {
        action: {
          kind: "retired",
          employeeCode: "MANAGER-001",
          retirementOn: CalendarDateValue.restore("2030-06-30"),
        },
        expected_company_revision: await base.companyRevision(),
        expected_employee_revision: revisions.employeeRevision,
        expected_organization_revision: revisions.organizationRevision,
      },
    } satisfies Parameters<typeof base.client.executions.$post>[0]
  }
  const assignments = async () => {
    const schedule = await lifecycle.loadSchedule(base.people[0]!.employeeId)
    if (schedule instanceof Error) {
      throw schedule
    }
    return schedule.assignments.map((period) => ({
      startsOn: period.startsOn,
      endsOn: period.endsOn,
      managerEmployeeId: period.managerEmployeeId,
      positionTitle: period.positionTitle,
    }))
  }
  return { ...base, managerId, request, assignments, code }
}

test("未接続の所属に上長として残る従業員の退職は、何も保存せずに拒否する", async () => {
  const context = await fixture()
  const before = await context.persisted()
  const assignments = await context.assignments()
  const response = await context.client.executions.$post(await context.request(), {
    headers: { "idempotency-key": "legacy:manager-exit" },
  })
  expect(Number(response.status)).toBe(422)
  expect(await response.json()).toMatchObject({ code: "unconnected_employee" })
  expect(await context.persisted()).toEqual(before)
  expect(await context.assignments()).toEqual(assignments)
})

test("未接続の所属を変える発令は、何も保存せずに拒否する", async () => {
  const context = await fixture()
  const before = await context.persisted()
  expect(
    await context.personnel(
      {
        kind: "position_changed",
        employeeCode: "EMPLOYEE-001",
        eventOn: CalendarDateValue.restore("2030-03-01"),
        departmentCode: context.code,
        assignmentType: "primary",
        positionTitle: "Lead",
        changeType: "promotion",
      },
      "legacy:position",
    ),
  ).toMatchObject({ code: "unconnected_employee" })
  expect(await context.persisted()).toEqual(before)
})

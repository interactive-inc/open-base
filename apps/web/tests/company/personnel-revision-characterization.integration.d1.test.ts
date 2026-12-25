import { CalendarDateValue } from "@open-base/core/company/kernel/domain/values/calendar-date.value"
import { createCompanyAssignmentResourceTestContext } from "@tests/company/company-assignment-resource.test-support"
import { expect, test } from "vitest"

/**
 * 人事発令が雇用の台帳へ書く行を固定する。
 *
 * 発令は台帳の版を後ろへ足すだけで、書いた版は後から変えない。
 */
async function readRecords(database: D1Database, employeeId: string) {
  const rows = async (sql: string) => (await database.prepare(sql).bind(employeeId).all()).results
  return {
    actions: await rows(
      `SELECT kind, event_on, source_type, corrects_action_id IS NOT NULL AS corrects
       FROM company_personnel_actions WHERE employee_id = ?1 ORDER BY recorded_at, rowid`,
    ),
    lifecycle: await rows(
      "SELECT revision FROM company_employee_lifecycle_revisions WHERE employee_id = ?1",
    ),
    employments: await rows(
      `SELECT revision.revision, revision.state, revision.effective_from, revision.effective_to,
         json_extract(revision.attributes_json, '$.status') AS status,
         json_extract(revision.attributes_json, '$.employmentType') AS employment_type
       FROM company_resource_revisions AS revision
       WHERE revision.resource_type = 'employment'
         AND json_extract(revision.attributes_json, '$.employeeId') = ?1
       ORDER BY revision.effective_from, revision.revision, revision.effective_to`,
    ),
  }
}

test("休職、復職、退職、再入社が雇用の台帳へ書く行を固定する", async () => {
  const f = await createCompanyAssignmentResourceTestContext()
  await f.assignEmployeeCode()
  const employeeId = f.creator.employeeId
  const steps = [
    [
      "leave",
      {
        kind: "leave_started",
        employeeCode: "EMPLOYEE-001",
        eventOn: CalendarDateValue.restore("2030-02-01"),
      },
    ],
    [
      "return",
      {
        kind: "returned",
        employeeCode: "EMPLOYEE-001",
        eventOn: CalendarDateValue.restore("2030-03-01"),
      },
    ],
    [
      "retire",
      {
        kind: "retired",
        employeeCode: "EMPLOYEE-001",
        retirementOn: CalendarDateValue.restore("2030-04-30"),
      },
    ],
    [
      "rehire",
      {
        kind: "rehire",
        employmentType: "PART_TIME",
        employeeCode: "EMPLOYEE-001",
        eventOn: CalendarDateValue.restore("2030-05-15"),
      },
    ],
  ] as const
  const snapshots: Record<string, unknown> = {
    initial: await readRecords(f.database, employeeId),
  }
  for (const [name, input] of steps) {
    const applied = await f.personnel(input, `characterization:${name}`)
    if (applied instanceof Error) {
      throw applied
    }
    snapshots[name] = await readRecords(f.database, employeeId)
  }

  expect(snapshots).toMatchSnapshot()
}, 30_000)

import { createContext } from "@open-base/core/lib/database/create-context"
import { CalendarDateValue } from "@open-base/core/company/kernel/domain/values/calendar-date.value"
import { expect, test } from "vitest"
import { ReadWorkforceBaselineStates } from "@open-base/core/company/workforce/interface/operations/read-workforce-baseline-states"
import { createLocalD1Database } from "@tests/system/create-local-d1-database.test-support"
import { WorkforceIdValue } from "@open-base/core/company/kernel/domain/values/workforce-id.value"

async function fixture(status: string) {
  const database = await createLocalD1Database({
    schema: `CREATE TABLE company_personnel_actions (
    id TEXT, employee_id TEXT, kind TEXT, event_on TEXT, recorded_at INTEGER, summary_json TEXT
  );`,
  })
  return {
    database,
    execution: createContext(database),
    async seed() {
      await database
        .prepare(`INSERT INTO company_personnel_actions VALUES
      ('active', 'employee:active', 'initial_state', '2026-01-01', 0, '{"status":"active"}'),
      ('closed', 'employee:closed', 'initial_state', '2026-01-01', 0, ?1)`)
        .bind(JSON.stringify({ status }))
        .run()
    },
  }
}

test.each(["retired", "terminated"])(
  "保存済みの退職初期状態 %s を復元し、在籍者の参照を妨げない",
  async (status) => {
    const context = await fixture(status)
    await context.seed()
    const before = (
      await context.database.prepare("SELECT * FROM company_personnel_actions ORDER BY id").all()
    ).results
    const states = await new ReadWorkforceBaselineStates(context.execution).execute()
    expect(states.size).toBe(1)
    expect(states.get(WorkforceIdValue.restoreOpaque("employee", "employee:closed"))).toEqual({
      asOf: CalendarDateValue.restore("2026-01-01"),
      status: "TERMINATED",
    })
    expect(states.has(WorkforceIdValue.restoreOpaque("employee", "employee:active"))).toBe(false)
    expect(
      (await context.database.prepare("SELECT * FROM company_personnel_actions ORDER BY id").all())
        .results,
    ).toEqual(before)
  },
)

test("未知の初期状態を退職や在籍へ読み替えない", async () => {
  const context = await fixture("unknown")
  await context.seed()
  const result = await new ReadWorkforceBaselineStates(context.execution)
    .execute()
    .catch((cause: unknown) => cause)
  expect(result).toBeInstanceOf(Error)
})

import { AccountIdValue } from "@open-base/core/system/identity/domain/values/account-id.value"
import { createDirectPersonnelAction } from "@tests/company/create-direct-personnel-action.test-support"
import { ApplyDirectPersonnelAction } from "@open-base/core/company/personnel/application/apply-direct-personnel-action"
import { PrepareDirectPersonnelAction } from "@open-base/core/company/personnel/application/prepare-direct-personnel-action"
import { PersonnelActionAdapter } from "@open-base/core/company/personnel/infrastructure/adapters/personnel-action.adapter"
import { PersonnelActionCompletionAdapter } from "@open-base/core/company/personnel/infrastructure/adapters/personnel-action-completion.adapter"
import { PersonnelActionPersistenceAdapter } from "@open-base/core/company/personnel/infrastructure/adapters/personnel-action-persistence.adapter"
import { expect, test } from "vitest"
import { createCompanyGradeAssignmentTestContext } from "@tests/company/company-grade-assignment.test-support"
import { ReadEmployeeLifecycle } from "@open-base/core/company/organization/interface/queries/read-employee-lifecycle"
import { CalendarDateValue } from "@open-base/core/company/kernel/domain/values/calendar-date.value"

async function fixture() {
  const f = await createCompanyGradeAssignmentTestContext()
  const employeeId = f.people[0]!.employeeId
  const context = {
    ...f.context,
    env: f.context.env,
    var: { ...f.context.var, now: () => new Date("2030-06-01T00:00:00Z") },
  }
  const revisions = await new ReadEmployeeLifecycle(context).loadRevisions(employeeId)
  if (revisions instanceof Error) {
    throw revisions
  }
  const command = {
    session: {
      accountId: new AccountIdValue({ value: f.creator.accountId }).value,
      employeeId,
      hasPermission: (permission: string) => permission === "employee:lifecycle:apply",
    },
    employeeId,
    idempotencyKey: "company-snapshot:retire",
    expectedEmployeeRevision: revisions.employeeRevision,
    expectedOrganizationRevision: revisions.organizationRevision,
    expectedCompanyRevision: await f.companyRevision(),
    kind: "retired" as const,
    employeeCode: "EMPLOYEE-001",
    retirementOn: CalendarDateValue.restore("2030-06-30"),
  }
  return { ...f, context, command, applyAction: createDirectPersonnelAction(context) }
}

test("確認済み会社版の変更で人事発令全体を拒否し、同じ確認条件の再送だけを許可する", async () => {
  const f = await fixture()
  const before = await f.persisted()
  for (const revision of [-1, 0.5, f.command.expectedCompanyRevision - 1]) {
    expect(
      await f.applyAction.execute({ ...f.command, expectedCompanyRevision: revision }),
    ).toBeInstanceOf(Error)
    expect(await f.persisted()).toEqual(before)
  }
  const applied = await f.applyAction.execute(f.command)
  if (applied instanceof Error) {
    throw applied
  }
  expect(applied.replayed).toBe(false)
  const after = await f.persisted()
  expect(await f.applyAction.execute(f.command)).toMatchObject({
    replayed: true,
    action: { id: applied.action.id },
  })
  expect(
    await f.applyAction.execute({
      ...f.command,
      expectedCompanyRevision: await f.companyRevision(),
    }),
  ).toMatchObject({ code: "idempotency_conflict" })
  expect(
    await f.applyAction.execute({ ...f.command, expectedCompanyRevision: undefined }),
  ).toMatchObject({ code: "idempotency_conflict" })
  expect(await f.persisted()).toEqual(after)
  const audit = await f.database
    .prepare(
      "SELECT metadata_json FROM system_audit_events WHERE target_id = ? AND action = 'employee.lifecycle.applied' ORDER BY occurred_at DESC LIMIT 1",
    )
    .bind(String(f.command.employeeId))
    .first<{ metadata_json: string }>()
  expect(JSON.parse(audit?.metadata_json ?? "null")).toMatchObject({
    expectedCompanyRevision: f.command.expectedCompanyRevision,
  })
})

test("確かめてから確定するまでに同じ従業員の発令が確定したら、確かめた発令は何も残さずに断る", async () => {
  const f = await fixture()
  const completion = new PersonnelActionCompletionAdapter(f.context)
  const prepare = new PrepareDirectPersonnelAction(f.context, {
    actions: new PersonnelActionAdapter(f.context),
    completion,
  })
  const apply = new ApplyDirectPersonnelAction(f.context, {
    completion,
    persistence: new PersonnelActionPersistenceAdapter(f.context),
  })
  const initial = await f.persisted()
  const prepared = await prepare.execute(f.command)
  if (prepared instanceof Error || prepared.replayed) {
    throw new Error("personnel action was not prepared")
  }
  expect(await f.persisted()).toEqual(initial)

  const { retirementOn: _retirementOn, ...execution } = f.command
  expect(
    await f.applyAction.execute({
      ...execution,
      kind: "leave_started",
      eventOn: CalendarDateValue.restore("2030-06-10"),
      idempotencyKey: "company-snapshot:leave",
    }),
  ).toMatchObject({ replayed: false })
  const changed = await f.persisted()
  expect(changed).not.toEqual(initial)

  expect(await apply.execute({ confirmed: prepared.confirmed })).toMatchObject({
    code: "personnel_action_stale",
  })
  expect(await f.persisted()).toEqual(changed)
})

test("保存準備後の会社版変更でも発令・雇用・等級・監査を確定しない", async () => {
  const f = await fixture()
  const originalPrepare = f.database.prepare.bind(f.database)
  const originalBatch = f.database.batch.bind(f.database)
  const guards = new WeakSet<D1PreparedStatement>()
  const persistedWithAudit = async () => ({
    state: await f.persisted(),
    audit: (await f.database.prepare("SELECT * FROM system_audit_events ORDER BY event_id").all())
      .results,
  })
  let beforeCommit: Awaited<ReturnType<typeof persistedWithAudit>> | undefined
  let injected = false
  f.database.prepare = (sql) => {
    const statement = originalPrepare(sql)
    if (
      sql.includes("THEN 1 ELSE json_extract('', '$') END") &&
      sql.includes("company_organizations")
    ) {
      const bind = statement.bind.bind(statement)
      statement.bind = (...values: unknown[]) => {
        const bound = bind(...values)
        guards.add(bound)
        return bound
      }
    }
    return statement
  }
  f.database.batch = async (statements) => {
    if (!injected && statements.some((statement) => guards.has(statement))) {
      injected = true
      expect(
        Number(
          (
            await f.write(
              [
                {
                  ...f.grade,
                  id: "grade:concurrent",
                  attributes: { ...f.grade.attributes, code: "CONCURRENT" },
                },
              ],
              f.command.expectedCompanyRevision,
              "company-snapshot:concurrent",
            )
          ).status,
        ),
      ).toBe(201)
      beforeCommit = await persistedWithAudit()
    }
    return originalBatch(statements)
  }
  try {
    expect(await f.applyAction.execute(f.command)).toMatchObject({ code: "personnel_action_stale" })
    expect(injected).toBe(true)
    if (beforeCommit === undefined) {
      throw new Error("Concurrent write was not injected")
    }
    expect(await persistedWithAudit()).toEqual(beforeCommit)
    expect(await f.read("2030-07-01")).toHaveLength(1)
  } finally {
    f.database.prepare = originalPrepare
    f.database.batch = originalBatch
  }
})

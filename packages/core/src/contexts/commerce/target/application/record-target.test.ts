import { ApplicationError, ConflictError } from "@open-base/core/lib/errors"
import { repositoryFake, unitContext } from "@open-base/core/lib/database/context.test-support"
import { TargetRepository } from "@open-base/core/commerce/target/infrastructure/repositories/target.repository"
import { expect, test } from "vitest"
import { RecordTarget } from "@open-base/core/commerce/target/application/record-target"
import type { TargetEntity } from "@open-base/core/commerce/target/domain/entities/target.entity"
import type { TargetChangeValue } from "@open-base/core/commerce/target/domain/values/target-change.value"

type TargetSnapshot = ReturnType<typeof TargetRepository.revisionOf>

function expectFailure(
  result: unknown,
  kind: new (message: string) => ApplicationError,
  code: string,
) {
  expect(result).toBeInstanceOf(kind)
  expect(result).toMatchObject({ code })
}

const employeeId = crypto.randomUUID()
const unit = crypto.randomUUID()
const command: TargetChangeValue = {
  id: crypto.randomUUID(),
  expected_revision: 0,
  title: "First half orders",
  scope: { kind: "organization", organization_id: unit },
  starts_on: "2027-04-01",
  ends_on: "2027-09-30",
  amount_yen: 50000000,
  owner_id: employeeId,
  objective: { id: crypto.randomUUID(), revision: 3 },
  visibility: { viewer_ids: [crypto.randomUUID()] },
  action: "register",
  reason: "Sales plan",
}

const viewers = command.visibility.viewer_ids
const facts = {
  employeeId,
  isOrganizationActive: true,
  activeEmployeeIds: new Set([employeeId, ...viewers]),
  isObjectiveVisible: true,
}

function fake(
  state: {
    replay?: { record: TargetSnapshot; revision: number }
  } = {},
) {
  const saved: TargetEntity[] = []
  const deps = {
    targetRepository: repositoryFake(TargetRepository, {
      load: async () => ({ replay: state.replay ?? null, latest: null }),
      save: async (target: TargetEntity) => {
        saved.push(target)
        return { id: target.id, revision: target.expectedRevision + 1 }
      },
    }),
  }
  return { deps, saved }
}

test("対象の組織、責任者、閲覧者、会社目標が使えれば保存する", async () => {
  const { deps, saved } = fake()
  expect(
    await new RecordTarget(unitContext, deps).execute({
      ...command,
      ...facts,
      key: crypto.randomUUID(),
    }),
  ).toEqual({ id: command.id, revision: 1 })
  expect(saved[0]?.createdBy).toBe(employeeId)
})

test("今日ない組織、在籍しない人、閲覧できない会社目標は保存しない", async () => {
  const assignee = crypto.randomUUID()
  for (const [change, code] of [
    [{ isOrganizationActive: false }, "target_organization_unavailable"],
    [{ scope: { kind: "employee", employee_id: assignee } }, "target_employee_unavailable"],
    [{ activeEmployeeIds: new Set(viewers) }, "target_owner_unavailable"],
    [{ activeEmployeeIds: new Set([employeeId]) }, "target_viewer_unavailable"],
    [{ isObjectiveVisible: false }, "target_objective_unavailable"],
  ] as const) {
    const { deps, saved } = fake()
    expectFailure(
      await new RecordTarget(unitContext, deps).execute({
        ...command,
        ...facts,
        ...change,
        key: crypto.randomUUID(),
      }),
      ConflictError,
      code,
    )
    expect(saved).toEqual([])
  }
})

test("同じ冪等キーの再送は、組織や人の状態が変わった後も保存済みの版を返し、内容が違えば拒否する", async () => {
  const record: TargetSnapshot = { ...command, created_by: employeeId, status: "active" }
  const { deps, saved } = fake({
    replay: { record, revision: 1 },
  })
  const closed = {
    ...facts,
    isOrganizationActive: false,
    activeEmployeeIds: new Set<string>(),
    isObjectiveVisible: false,
  }
  expect(
    await new RecordTarget(unitContext, deps).execute({
      ...command,
      ...closed,
      key: crypto.randomUUID(),
    }),
  ).toEqual({ id: command.id, revision: 1 })
  expectFailure(
    await new RecordTarget(unitContext, deps).execute({
      ...command,
      ...closed,
      amount_yen: 1,
      key: crypto.randomUUID(),
    }),
    ConflictError,
    "idempotency_key_reused",
  )
  expect(saved).toEqual([])
})

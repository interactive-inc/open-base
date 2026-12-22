import { ApplicationError, ConflictError } from "@open-base/core/lib/errors"
import {
  fakeWriteEffect,
  repositoryFake,
  unitContext,
} from "@open-base/core/lib/database/context.test-support"
import type { WriteEffect } from "@open-base/core/lib/database/write-effect"
import { TargetRepository } from "@open-base/core/commerce/target/infrastructure/repositories/target.repository"
import { expect, test } from "vitest"
import {
  RecordTarget,
  type TargetChecks,
} from "@open-base/core/commerce/target/application/record-target"
import type {
  TargetEntity,
  TargetRecord,
} from "@open-base/core/commerce/target/domain/entities/target.entity"
import type { TargetCommand } from "@open-base/core/commerce/target/domain/values/target-change.value"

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
const command: TargetCommand = {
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
const objectiveGuard = fakeWriteEffect({ name: "objectiveGuard" })

function fake(state: {
  replay?: { record: TargetRecord; revision: number }
  organization?: boolean
  employees?: boolean
}) {
  const saved: Array<{ target: TargetEntity; references: readonly object[] }> = []
  const checked: string[][] = []
  const objectives: unknown[] = []
  const context = {
    targetRepository: repositoryFake(TargetRepository, {
      load: async () => ({ replay: state.replay ?? null, latest: null }),
      save: async (target: TargetEntity, _key: string, references: readonly object[]) => {
        saved.push({ target, references })
        return { id: target.id, revision: target.expectedRevision + 1 }
      },
    }),
  }
  const preparation: TargetChecks<WriteEffect> = {
    employeeId,
    isActiveOrganization: async () => state.organization ?? true,
    areActiveEmployees: async (ids) => {
      checked.push([...ids])
      return state.employees ?? true
    },
    requireObjective: async (reference) => {
      objectives.push(reference)
      return objectiveGuard
    },
  }
  return { context, preparation, saved, checked, objectives }
}

test("対象の組織、責任者、閲覧者を確かめ、会社目標の検査を保存と同じバッチに並べる", async () => {
  const { context, preparation, saved, checked, objectives } = fake({})
  expect(
    await new RecordTarget(unitContext, { ...context, ...preparation }).execute({
      ...command,
      key: crypto.randomUUID(),
    }),
  ).toEqual({
    id: command.id,
    revision: 1,
  })
  expect(checked).toEqual([[employeeId], command.visibility.viewer_ids])
  expect(objectives).toEqual([command.objective])
  expect(saved[0]?.references).toEqual([objectiveGuard])
  expect(saved[0]?.target.createdBy).toBe(employeeId)
})

test("今日ない組織と在籍しない人は保存しない", async () => {
  const inactiveUnit = fake({ organization: false })
  expectFailure(
    await new RecordTarget(unitContext, {
      ...inactiveUnit.context,
      ...inactiveUnit.preparation,
    }).execute({ ...command, key: crypto.randomUUID() }),
    ConflictError,
    "target_organization_unavailable",
  )
  const inactive = fake({ employees: false })
  expectFailure(
    await new RecordTarget(unitContext, {
      ...inactive.context,
      ...inactive.preparation,
    }).execute({
      ...command,
      scope: { kind: "employee", employee_id: crypto.randomUUID() },
      key: crypto.randomUUID(),
    }),
    ConflictError,
    "target_employee_unavailable",
  )
  expectFailure(
    await new RecordTarget(unitContext, {
      ...inactive.context,
      ...inactive.preparation,
    }).execute({
      ...command,
      key: crypto.randomUUID(),
    }),
    ConflictError,
    "target_owner_unavailable",
  )
  expect(inactive.saved).toEqual([])
})

test("同じ冪等キーの再送は保存済みの版を返し、内容が違えば拒否する", async () => {
  const record: TargetRecord = { ...command, created_by: employeeId, status: "active" }
  const { context, preparation, saved } = fake({ replay: { record, revision: 1 } })
  expect(
    await new RecordTarget(unitContext, { ...context, ...preparation }).execute({
      ...command,
      key: crypto.randomUUID(),
    }),
  ).toEqual({
    id: command.id,
    revision: 1,
  })
  expectFailure(
    await new RecordTarget(unitContext, { ...context, ...preparation }).execute({
      ...command,
      amount_yen: 1,
      key: crypto.randomUUID(),
    }),
    ConflictError,
    "idempotency_key_reused",
  )
  expect(saved).toEqual([])
})

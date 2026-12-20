import { expect, test } from "vitest"
import {
  saveTarget,
  type TargetPreparation,
} from "@open-base/core/commerce/target/application/save-target"
import type {
  TargetEntity,
  TargetRecord,
} from "@open-base/core/commerce/target/domain/entities/target.entity"
import type { TargetCommand } from "@open-base/core/commerce/target/domain/target-command"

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
const objectiveGuard = {} as D1PreparedStatement

function fake(state: {
  replay?: { record: TargetRecord; revision: number }
  organization?: boolean
  employees?: boolean
}) {
  const saved: Array<{ target: TargetEntity; references: readonly D1PreparedStatement[] }> = []
  const checked: string[][] = []
  const objectives: unknown[] = []
  const context = {
    targets: {
      load: async () => ({ replay: state.replay ?? null, latest: null }),
      save: async (
        target: TargetEntity,
        _key: string,
        references: readonly D1PreparedStatement[],
      ) => {
        saved.push({ target, references })
        return { id: target.record.id, revision: target.record.expected_revision + 1 }
      },
    },
  }
  const preparation: TargetPreparation = {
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
  expect(await saveTarget(context, command, crypto.randomUUID(), preparation)).toEqual({
    id: command.id,
    revision: 1,
  })
  expect(checked).toEqual([[employeeId], command.visibility.viewer_ids])
  expect(objectives).toEqual([command.objective])
  expect(saved[0]?.references).toEqual([objectiveGuard])
  expect(saved[0]?.target.record.created_by).toBe(employeeId)
})

test("今日ない組織と在籍しない人は保存しない", async () => {
  const inactiveUnit = fake({ organization: false })
  expect(
    await saveTarget(inactiveUnit.context, command, crypto.randomUUID(), inactiveUnit.preparation),
  ).toBe("target_organization_unavailable")
  const inactive = fake({ employees: false })
  expect(
    await saveTarget(
      inactive.context,
      { ...command, scope: { kind: "employee", employee_id: crypto.randomUUID() } },
      crypto.randomUUID(),
      inactive.preparation,
    ),
  ).toBe("target_employee_unavailable")
  expect(
    await saveTarget(inactive.context, command, crypto.randomUUID(), inactive.preparation),
  ).toBe("target_owner_unavailable")
  expect(inactive.saved).toEqual([])
})

test("同じ冪等キーの再送は保存済みの版を返し、内容が違えば拒否する", async () => {
  const record: TargetRecord = { ...command, created_by: employeeId, status: "active" }
  const { context, preparation, saved } = fake({ replay: { record, revision: 1 } })
  expect(await saveTarget(context, command, crypto.randomUUID(), preparation)).toEqual({
    id: command.id,
    revision: 1,
  })
  expect(
    await saveTarget(context, { ...command, amount_yen: 1 }, crypto.randomUUID(), preparation),
  ).toBe("idempotency_key_reused")
  expect(saved).toEqual([])
})

import { expect, test } from "vitest"
import {
  saveLicenseAssignment,
  type LicenseAssignmentPreparation,
} from "@open-base/core/asset/license/application/save-license-assignment"
import type {
  LicenseAssignmentEntity,
  LicenseAssignmentSnapshot,
  LicenseSeatUsage,
} from "@open-base/core/asset/license/domain/entities/license-assignment.entity"
import type { LicenseAssignmentCommand } from "@open-base/core/asset/license/domain/license-command"

const licenseId = crypto.randomUUID()
const command: LicenseAssignmentCommand = {
  id: crypto.randomUUID(),
  expected_revision: 0,
  license_id: licenseId,
  employee_id: crypto.randomUUID(),
  assigned_on: "2027-01-05",
  revoked_on: null,
  reason: "Joined the team",
}
const usage: LicenseSeatUsage = {
  license: {
    id: licenseId,
    expected_revision: 0,
    name: "Example Editor",
    unit: "Per user",
    seats: 1,
    renews_on: null,
    owner_id: crypto.randomUUID(),
    contract: null,
    action: "register",
    reason: "Subscribed",
    status: "active",
  },
  assigned: 0,
  held: false,
}
const actor = crypto.randomUUID()
const assigned: LicenseAssignmentSnapshot = { ...command, assigned_by: actor, revoked_by: null }

function fake(state: {
  replay?: { snapshot: LicenseAssignmentSnapshot; revision: number }
  latest?: LicenseAssignmentSnapshot
  usage?: LicenseSeatUsage
  active?: boolean
}) {
  const saved: LicenseAssignmentEntity[] = []
  const checked: string[] = []
  const store = {
    load: async () => ({ replay: state.replay ?? null, latest: state.latest ?? null }),
    usage: async () => state.usage ?? usage,
    save: async (assignment: LicenseAssignmentEntity) => {
      saved.push(assignment)
      return { id: assignment.snapshot.id, revision: assignment.snapshot.expected_revision + 1 }
    },
  }
  const preparation: LicenseAssignmentPreparation = {
    today: "2027-01-10",
    employeeId: actor,
    isActiveEmployee: async (id) => {
      checked.push(id)
      return state.active ?? true
    },
  }
  return { store, preparation, saved, checked }
}

test("割り当てるときは席の空きと従業員の在籍を確かめる", async () => {
  const ok = fake({})
  expect(await saveLicenseAssignment(ok.store, command, "key", ok.preparation)).toEqual({
    id: command.id,
    revision: 1,
  })
  expect(ok.checked).toEqual([command.employee_id])
  const full = fake({ usage: { ...usage, assigned: 1 } })
  expect(await saveLicenseAssignment(full.store, command, "key", full.preparation)).toBe(
    "license_seats_exhausted",
  )
  expect(full.checked).toEqual([])
  const absent = fake({ active: false })
  expect(await saveLicenseAssignment(absent.store, command, "key", absent.preparation)).toBe(
    "license_assignee_unavailable",
  )
  expect(absent.saved).toEqual([])
})

test("回収は在籍を問わず、割り当てた担当者を残して回収した担当者を足す", async () => {
  const { store, preparation, saved, checked } = fake({ latest: assigned, active: false })
  const revoke = { ...command, expected_revision: 1 as const, revoked_on: "2027-01-10" }
  expect(await saveLicenseAssignment(store, revoke, "key", preparation)).toEqual({
    id: command.id,
    revision: 2,
  })
  expect(checked).toEqual([])
  expect(saved[0]?.snapshot).toMatchObject({ assigned_by: actor, revoked_by: actor })
  expect(await saveLicenseAssignment(fake({}).store, revoke, "key", preparation)).toBe(
    "license_assignment_revision_conflict",
  )
})

test("同じ冪等キーの再送は保存済みの版を返し、内容が違えば拒否する", async () => {
  const { store, preparation, saved } = fake({ replay: { snapshot: assigned, revision: 1 } })
  expect(await saveLicenseAssignment(store, command, "key", preparation)).toEqual({
    id: command.id,
    revision: 1,
  })
  expect(
    await saveLicenseAssignment(store, { ...command, reason: "Other" }, "key", preparation),
  ).toBe("idempotency_key_reused")
  expect(saved).toEqual([])
})

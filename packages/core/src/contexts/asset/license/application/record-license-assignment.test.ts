import { ConflictError } from "@open-base/core/lib/errors"
import type { LicenseAssignmentChangeValue } from "@open-base/core/asset/license/domain/values/license-assignment-change.value"
import { repositoryFake, unitContext } from "@open-base/core/lib/database/context.test-support"
import { LicenseAssignmentRepository } from "@open-base/core/asset/license/infrastructure/repositories/license-assignment.repository"
import { expect, test } from "vitest"
import {
  RecordLicenseAssignment,
  type LicenseAssignmentReferences,
} from "@open-base/core/asset/license/application/record-license-assignment"
import type {
  LicenseAssignmentEntity,
  LicenseAssignmentSnapshot,
  LicenseSeatUsage,
} from "@open-base/core/asset/license/domain/entities/license-assignment.entity"

const licenseId = crypto.randomUUID()
const command: Readonly<LicenseAssignmentChangeValue> = {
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
      return { id: assignment.id, revision: assignment.expectedRevision + 1 }
    },
  }
  const preparation: LicenseAssignmentReferences = {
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
  expect(
    await new RecordLicenseAssignment(unitContext, {
      licenseAssignmentRepository: repositoryFake(LicenseAssignmentRepository, ok.store),
      ...ok.preparation,
    }).execute({ ...command, key: "key" }),
  ).toEqual({
    id: command.id,
    revision: 1,
  })
  expect(ok.checked).toEqual([command.employee_id])
  const full = fake({ usage: { ...usage, assigned: 1 } })
  expect(
    await new RecordLicenseAssignment(unitContext, {
      licenseAssignmentRepository: repositoryFake(LicenseAssignmentRepository, full.store),
      ...full.preparation,
    }).execute({ ...command, key: "key" }),
  ).toMatchObject({ constructor: ConflictError, code: "license_seats_exhausted" })
  expect(full.checked).toEqual([])
  const absent = fake({ active: false })
  expect(
    await new RecordLicenseAssignment(unitContext, {
      licenseAssignmentRepository: repositoryFake(LicenseAssignmentRepository, absent.store),
      ...absent.preparation,
    }).execute({ ...command, key: "key" }),
  ).toMatchObject({ constructor: ConflictError, code: "license_assignee_unavailable" })
  expect(absent.saved).toEqual([])
})

test("回収は在籍を問わず、割り当てた担当者を残して回収した担当者を足す", async () => {
  const { store, preparation, saved, checked } = fake({ latest: assigned, active: false })
  const revoke = { ...command, expected_revision: 1 as const, revoked_on: "2027-01-10" }
  expect(
    await new RecordLicenseAssignment(unitContext, {
      licenseAssignmentRepository: repositoryFake(LicenseAssignmentRepository, store),
      ...preparation,
    }).execute({
      ...revoke,
      key: "key",
    }),
  ).toEqual({
    id: command.id,
    revision: 2,
  })
  expect(checked).toEqual([])
  expect(LicenseAssignmentRepository.revisionOf(saved[0]!)).toMatchObject({
    assigned_by: actor,
    revoked_by: actor,
  })
  expect(
    await new RecordLicenseAssignment(unitContext, {
      licenseAssignmentRepository: repositoryFake(LicenseAssignmentRepository, fake({}).store),
      ...preparation,
    }).execute({
      ...revoke,
      key: "key",
    }),
  ).toMatchObject({ constructor: ConflictError, code: "license_assignment_revision_conflict" })
})

test("同じ冪等キーの再送は保存済みの版を返し、内容が違えば拒否する", async () => {
  const { store, preparation, saved } = fake({ replay: { snapshot: assigned, revision: 1 } })
  expect(
    await new RecordLicenseAssignment(unitContext, {
      licenseAssignmentRepository: repositoryFake(LicenseAssignmentRepository, store),
      ...preparation,
    }).execute({
      ...command,
      key: "key",
    }),
  ).toEqual({
    id: command.id,
    revision: 1,
  })
  expect(
    await new RecordLicenseAssignment(unitContext, {
      licenseAssignmentRepository: repositoryFake(LicenseAssignmentRepository, store),
      ...preparation,
    }).execute({
      ...command,
      reason: "Other",
      key: "key",
    }),
  ).toMatchObject({ constructor: ConflictError, code: "idempotency_key_reused" })
  expect(saved).toEqual([])
})

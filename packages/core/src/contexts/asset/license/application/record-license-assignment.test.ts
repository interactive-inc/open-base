import { ConflictError } from "@open-base/core/lib/errors"
import type { LicenseAssignmentChangeValue } from "@open-base/core/asset/license/domain/values/license-assignment-change.value"
import { repositoryFake, unitContext } from "@open-base/core/lib/database/context.test-support"
import { LicenseAssignmentRepository } from "@open-base/core/asset/license/infrastructure/repositories/license-assignment.repository"
import { expect, test } from "vitest"
import { RecordLicenseAssignment } from "@open-base/core/asset/license/application/record-license-assignment"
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

const facts = { today: "2027-01-10", actorEmployeeId: actor, isAssigneeActive: true }
const absentFacts = { ...facts, isAssigneeActive: false }

function fake(state: {
  replay?: { snapshot: LicenseAssignmentSnapshot; revision: number }
  latest?: LicenseAssignmentSnapshot
  usage?: LicenseSeatUsage
}) {
  const saved: LicenseAssignmentEntity[] = []
  const store = {
    load: async () => ({ replay: state.replay ?? null, latest: state.latest ?? null }),
    usage: async () => state.usage ?? usage,
    save: async (assignment: LicenseAssignmentEntity) => {
      saved.push(assignment)
      return { id: assignment.id, revision: assignment.expectedRevision + 1 }
    },
  }
  return { store, saved }
}

test("割り当てるときは席の空きと従業員の在籍を確かめる", async () => {
  const ok = fake({})
  expect(
    await new RecordLicenseAssignment(unitContext, {
      licenseAssignmentRepository: repositoryFake(LicenseAssignmentRepository, ok.store),
    }).execute({ ...command, ...facts, key: "key" }),
  ).toEqual({
    id: command.id,
    revision: 1,
  })
  expect(ok.saved).toHaveLength(1)
  const full = fake({ usage: { ...usage, assigned: 1 } })
  expect(
    await new RecordLicenseAssignment(unitContext, {
      licenseAssignmentRepository: repositoryFake(LicenseAssignmentRepository, full.store),
    }).execute({ ...command, ...facts, key: "key" }),
  ).toMatchObject({ constructor: ConflictError, code: "license_seats_exhausted" })
  expect(full.saved).toEqual([])
  const absent = fake({})
  expect(
    await new RecordLicenseAssignment(unitContext, {
      licenseAssignmentRepository: repositoryFake(LicenseAssignmentRepository, absent.store),
    }).execute({ ...command, ...absentFacts, key: "key" }),
  ).toMatchObject({ constructor: ConflictError, code: "license_assignee_unavailable" })
  expect(absent.saved).toEqual([])
})

test("回収は在籍を問わず、割り当てた担当者を残して回収した担当者を足す", async () => {
  const { store, saved } = fake({ latest: assigned })
  const revoke = { ...command, expected_revision: 1 as const, revoked_on: "2027-01-10" }
  expect(
    await new RecordLicenseAssignment(unitContext, {
      licenseAssignmentRepository: repositoryFake(LicenseAssignmentRepository, store),
    }).execute({
      ...revoke,
      ...absentFacts,
      key: "key",
    }),
  ).toEqual({
    id: command.id,
    revision: 2,
  })
  expect(LicenseAssignmentRepository.revisionOf(saved[0]!)).toMatchObject({
    assigned_by: actor,
    revoked_by: actor,
  })
  expect(
    await new RecordLicenseAssignment(unitContext, {
      licenseAssignmentRepository: repositoryFake(LicenseAssignmentRepository, fake({}).store),
    }).execute({
      ...revoke,
      ...absentFacts,
      key: "key",
    }),
  ).toMatchObject({ constructor: ConflictError, code: "license_assignment_revision_conflict" })
})

test("同じ冪等キーの再送は、従業員が在籍しなくなった後も保存済みの版を返し、内容が違えば拒否する", async () => {
  const { store, saved } = fake({ replay: { snapshot: assigned, revision: 1 } })
  expect(
    await new RecordLicenseAssignment(unitContext, {
      licenseAssignmentRepository: repositoryFake(LicenseAssignmentRepository, store),
    }).execute({
      ...command,
      ...absentFacts,
      key: "key",
    }),
  ).toEqual({
    id: command.id,
    revision: 1,
  })
  expect(
    await new RecordLicenseAssignment(unitContext, {
      licenseAssignmentRepository: repositoryFake(LicenseAssignmentRepository, store),
    }).execute({
      ...command,
      ...absentFacts,
      reason: "Other",
      key: "key",
    }),
  ).toMatchObject({ constructor: ConflictError, code: "idempotency_key_reused" })
  expect(saved).toEqual([])
})

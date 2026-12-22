import { ApplicationError, ConflictError } from "@open-base/core/lib/errors"
import type { LicenseAssignmentChangeValue } from "@open-base/core/asset/license/domain/values/license-assignment-change.value"
import { LicenseAssignmentRepository } from "@open-base/core/asset/license/infrastructure/repositories/license-assignment.repository"
import { expect, test } from "vitest"
import { LicenseAssignmentEntity } from "@open-base/core/asset/license/domain/entities/license-assignment.entity"
import type { LicenseSnapshot } from "@open-base/core/asset/license/domain/entities/license.entity"

const license: LicenseSnapshot = {
  id: crypto.randomUUID(),
  expected_revision: 0,
  name: "Example Editor",
  unit: "Per user",
  seats: 2,
  renews_on: null,
  owner_id: crypto.randomUUID(),
  contract: null,
  action: "register",
  reason: "Subscribed",
  status: "active",
}
const assignment: Readonly<LicenseAssignmentChangeValue> = {
  id: crypto.randomUUID(),
  expected_revision: 0,
  license_id: license.id,
  employee_id: crypto.randomUUID(),
  assigned_on: "2027-01-05",
  revoked_on: null,
  reason: "Joined the team",
}
const context = { today: "2027-01-10", employeeId: crypto.randomUUID() }
const free = { license, assigned: 1, held: false }

test("割当は有効な契約に空いた席があり、同じ従業員に回収していない割当が無いときだけ", () => {
  expect(LicenseAssignmentEntity.assign(assignment, free, context)).toMatchObject({
    assignedBy: context.employeeId,
    revokedBy: null,
  })
  expect(
    LicenseAssignmentEntity.assign(assignment, { ...free, assigned: 2 }, context),
  ).toMatchObject({ constructor: ConflictError, code: "license_seats_exhausted" })
  expect(
    LicenseAssignmentEntity.assign(assignment, { ...free, held: true }, context),
  ).toMatchObject({ constructor: ConflictError, code: "license_already_assigned" })
  expect(
    LicenseAssignmentEntity.assign(
      assignment,
      { ...free, license: { ...license, status: "ended" } },
      context,
    ),
  ).toMatchObject({ constructor: ConflictError, code: "license_unavailable" })
  expect(
    LicenseAssignmentEntity.assign(assignment, { ...free, license: null }, context),
  ).toMatchObject({ constructor: ConflictError, code: "license_unavailable" })
  expect(
    LicenseAssignmentEntity.assign({ ...assignment, assigned_on: "2027-01-11" }, free, context),
  ).toMatchObject({ constructor: ConflictError, code: "invalid_license_assignment" })
  expect(
    LicenseAssignmentEntity.assign({ ...assignment, revoked_on: "2027-01-06" }, free, context),
  ).toMatchObject({ constructor: ConflictError, code: "invalid_license_assignment" })
})

test("回収は割り当てた内容を変えず、回収した日と担当者を足す", () => {
  const assigned = LicenseAssignmentEntity.assign(assignment, free, context)
  if (assigned instanceof ApplicationError) {
    throw assigned
  }
  const revoke = { ...assignment, expected_revision: 1 as const, revoked_on: "2027-01-09" }
  const other = { today: "2027-01-10", employeeId: crypto.randomUUID() }
  expect(
    LicenseAssignmentEntity.revoke(LicenseAssignmentRepository.revisionOf(assigned), revoke, other),
  ).toMatchObject({
    assignedBy: context.employeeId,
    revokedBy: other.employeeId,
    revokedOn: "2027-01-09",
  })
  expect(
    LicenseAssignmentEntity.revoke(
      LicenseAssignmentRepository.revisionOf(assigned),
      { ...revoke, employee_id: crypto.randomUUID() },
      other,
    ),
  ).toMatchObject({ constructor: ConflictError, code: "invalid_license_assignment" })
  expect(
    LicenseAssignmentEntity.revoke(
      LicenseAssignmentRepository.revisionOf(assigned),
      { ...revoke, revoked_on: null },
      other,
    ),
  ).toMatchObject({ constructor: ConflictError, code: "invalid_license_assignment" })
  expect(
    LicenseAssignmentEntity.revoke(
      LicenseAssignmentRepository.revisionOf(assigned),
      { ...revoke, revoked_on: "2027-01-11" },
      other,
    ),
  ).toMatchObject({ constructor: ConflictError, code: "invalid_license_assignment" })
  expect(LicenseAssignmentEntity.revoke(null, revoke, other)).toMatchObject({
    constructor: ConflictError,
    code: "license_assignment_revision_conflict",
  })
})

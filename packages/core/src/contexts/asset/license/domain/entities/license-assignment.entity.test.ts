import { expect, test } from "vitest"
import { LicenseAssignmentEntity } from "@open-base/core/asset/license/domain/entities/license-assignment.entity"
import type { LicenseSnapshot } from "@open-base/core/asset/license/domain/entities/license.entity"
import type { LicenseAssignmentCommand } from "@open-base/core/asset/license/domain/license-command"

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
const assignment: LicenseAssignmentCommand = {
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
    snapshot: { assigned_by: context.employeeId, revoked_by: null },
  })
  expect(LicenseAssignmentEntity.assign(assignment, { ...free, assigned: 2 }, context)).toBe(
    "license_seats_exhausted",
  )
  expect(LicenseAssignmentEntity.assign(assignment, { ...free, held: true }, context)).toBe(
    "license_already_assigned",
  )
  expect(
    LicenseAssignmentEntity.assign(
      assignment,
      { ...free, license: { ...license, status: "ended" } },
      context,
    ),
  ).toBe("license_unavailable")
  expect(LicenseAssignmentEntity.assign(assignment, { ...free, license: null }, context)).toBe(
    "license_unavailable",
  )
  expect(
    LicenseAssignmentEntity.assign({ ...assignment, assigned_on: "2027-01-11" }, free, context),
  ).toBe("invalid_license_assignment")
  expect(
    LicenseAssignmentEntity.assign({ ...assignment, revoked_on: "2027-01-06" }, free, context),
  ).toBe("invalid_license_assignment")
})

test("回収は割り当てた内容を変えず、回収した日と担当者を足す", () => {
  const assigned = LicenseAssignmentEntity.assign(assignment, free, context)
  if (typeof assigned === "string") throw new Error(assigned)
  const revoke = { ...assignment, expected_revision: 1 as const, revoked_on: "2027-01-09" }
  const other = { today: "2027-01-10", employeeId: crypto.randomUUID() }
  expect(LicenseAssignmentEntity.revoke(assigned.snapshot, revoke, other)).toMatchObject({
    snapshot: {
      assigned_by: context.employeeId,
      revoked_by: other.employeeId,
      revoked_on: "2027-01-09",
    },
  })
  expect(
    LicenseAssignmentEntity.revoke(
      assigned.snapshot,
      { ...revoke, employee_id: crypto.randomUUID() },
      other,
    ),
  ).toBe("invalid_license_assignment")
  expect(
    LicenseAssignmentEntity.revoke(assigned.snapshot, { ...revoke, revoked_on: null }, other),
  ).toBe("invalid_license_assignment")
  expect(
    LicenseAssignmentEntity.revoke(
      assigned.snapshot,
      { ...revoke, revoked_on: "2027-01-11" },
      other,
    ),
  ).toBe("invalid_license_assignment")
  expect(LicenseAssignmentEntity.revoke(null, revoke, other)).toBe(
    "license_assignment_revision_conflict",
  )
})

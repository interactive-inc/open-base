import { ApplicationError, ConflictError } from "@open-base/core/lib/errors"
import { LicenseAssignmentChangeValue } from "@open-base/core/asset/license/domain/values/license-assignment-change.value"
import { expect, test } from "vitest"
import { LicenseAssignmentEntity } from "@open-base/core/asset/license/domain/entities/license-assignment.entity"

type Fields = ConstructorParameters<typeof LicenseAssignmentChangeValue>[0]
type Usage = Parameters<typeof LicenseAssignmentEntity.assign>[1]

const license = { id: crypto.randomUUID(), status: "active" as const, seats: 2 }
const assignment: Fields = {
  id: crypto.randomUUID(),
  expected_revision: 0,
  license_id: license.id,
  employee_id: crypto.randomUUID(),
  assigned_on: "2027-01-05",
  revoked_on: null,
  reason: "Joined the team",
}
const context = { today: "2027-01-10", employeeId: crypto.randomUUID() }

const versionOf = (extra: Partial<Fields> = {}) =>
  new LicenseAssignmentChangeValue({ ...assignment, ...extra })

const assign = (extra: Partial<Fields> = {}, usage: Partial<Usage> = {}) =>
  LicenseAssignmentEntity.assign(
    versionOf(extra),
    { license, assigned: 1, held: false, ...usage },
    context,
  )

test("割当は有効な契約に空いた席があり、同じ従業員に回収していない割当が無いときだけ", () => {
  expect(assign()).toMatchObject({ assignedBy: context.employeeId, revokedBy: null })
  for (const [result, code] of [
    [assign({}, { assigned: 2 }), "license_seats_exhausted"],
    [assign({}, { held: true }), "license_already_assigned"],
    [assign({}, { license: { ...license, status: "ended" } }), "license_unavailable"],
    [assign({}, { license: null }), "license_unavailable"],
    [assign({ assigned_on: "2027-01-11" }), "invalid_license_assignment"],
    [assign({ revoked_on: "2027-01-06" }), "invalid_license_assignment"],
  ] as const) {
    expect(result).toMatchObject({ constructor: ConflictError, code })
  }
})

test("回収は割り当てた内容を変えず、回収した日と担当者を足す", () => {
  const assigned = assign()
  if (assigned instanceof ApplicationError) {
    throw assigned
  }
  const other = { today: "2027-01-10", employeeId: crypto.randomUUID() }
  const revoke = (extra: Partial<Fields> = {}) =>
    assigned.revoke(versionOf({ expected_revision: 1, revoked_on: "2027-01-09", ...extra }), other)
  expect(revoke()).toMatchObject({
    assignedBy: context.employeeId,
    revokedBy: other.employeeId,
    version: { revoked_on: "2027-01-09" },
  })
  for (const [result, code] of [
    [revoke({ employee_id: crypto.randomUUID() }), "invalid_license_assignment"],
    [revoke({ revoked_on: null }), "invalid_license_assignment"],
    [revoke({ revoked_on: "2027-01-11" }), "invalid_license_assignment"],
    [revoke({ expected_revision: 0 }), "license_assignment_revision_conflict"],
  ] as const) {
    expect(result).toMatchObject({ constructor: ConflictError, code })
  }
})

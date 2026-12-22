import { ApplicationError, ConflictError } from "@open-base/core/lib/errors"
import type { LicenseChangeValue } from "@open-base/core/asset/license/domain/values/license-change.value"
import { LicenseRepository } from "@open-base/core/asset/license/infrastructure/repositories/license.repository"
import { expect, test } from "vitest"
import { LicenseEntity } from "@open-base/core/asset/license/domain/entities/license.entity"

const owner = crypto.randomUUID()
const registered: Readonly<LicenseChangeValue> = {
  id: crypto.randomUUID(),
  expected_revision: 0,
  name: "Example Editor",
  unit: "Business plan, per user",
  seats: 3,
  renews_on: "2027-04-01",
  owner_id: owner,
  contract: null,
  action: "register",
  reason: "Subscribed",
}
const contract = { id: crypto.randomUUID(), revision: 1, counterparty_id: crypto.randomUUID() }

function saved(command: Readonly<LicenseChangeValue>) {
  const entity = LicenseEntity.change(null, command, { assigned: 0 })
  if (entity instanceof ApplicationError) {
    throw entity
  }
  return LicenseRepository.revisionOf(entity)
}

test("登録は版0の register だけで、担当者と新しい契約の参照を確かめる", () => {
  const entity = LicenseEntity.change(null, { ...registered, contract }, { assigned: 0 })
  expect(entity).toMatchObject({
    status: "active",
    seats: 3,
    checksContract: true,
    checksOwner: true,
  })
  expect(
    LicenseEntity.change(null, { ...registered, action: "amend" }, { assigned: 0 }),
  ).toMatchObject({ constructor: ConflictError, code: "invalid_license_transition" })
  expect(
    LicenseEntity.change(null, { ...registered, expected_revision: 1 }, { assigned: 0 }),
  ).toMatchObject({ constructor: ConflictError, code: "license_revision_conflict" })
})

test("変更は席数を割当の数より減らせず、変えない契約と担当者は照合し直さない", () => {
  const previous = saved(registered)
  const amend = { ...registered, expected_revision: 1, action: "amend" as const, reason: "Fewer" }
  expect(LicenseEntity.change(previous, { ...amend, seats: 1 }, { assigned: 2 })).toMatchObject({
    constructor: ConflictError,
    code: "license_seats_below_assigned",
  })
  expect(LicenseEntity.change(previous, { ...amend, seats: 2 }, { assigned: 2 })).toMatchObject({
    seats: 2,
    status: "active",
    checksContract: false,
    checksOwner: false,
  })
  expect(
    LicenseEntity.change(
      previous,
      { ...amend, owner_id: crypto.randomUUID(), contract },
      {
        assigned: 0,
      },
    ),
  ).toMatchObject({ checksContract: true, checksOwner: true })
  expect(
    LicenseEntity.change(previous, { ...amend, action: "register" }, { assigned: 0 }),
  ).toMatchObject({ constructor: ConflictError, code: "invalid_license_transition" })
  expect(LicenseEntity.change(previous, registered, { assigned: 0 })).toMatchObject({
    constructor: ConflictError,
    code: "license_revision_conflict",
  })
})

test("終了は割当が残らず内容を変えないときだけで、終了した契約には版を足さない", () => {
  const previous = saved(registered)
  const end = { ...registered, expected_revision: 1, action: "end" as const, reason: "Cancelled" }
  expect(LicenseEntity.change(previous, end, { assigned: 1 })).toMatchObject({
    constructor: ConflictError,
    code: "license_assignments_remaining",
  })
  expect(LicenseEntity.change(previous, { ...end, seats: 5 }, { assigned: 0 })).toMatchObject({
    constructor: ConflictError,
    code: "invalid_license_transition",
  })
  const ended = LicenseEntity.change(previous, end, { assigned: 0 })
  if (ended instanceof ApplicationError) {
    throw ended
  }
  expect(ended).toMatchObject({
    status: "ended",
    checksContract: false,
    checksOwner: false,
  })
  expect(
    LicenseEntity.change(
      LicenseRepository.revisionOf(ended),
      { ...registered, expected_revision: 2, action: "amend" },
      { assigned: 0 },
    ),
  ).toMatchObject({ constructor: ConflictError, code: "license_ended" })
})

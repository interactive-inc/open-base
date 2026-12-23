import { ApplicationError, ConflictError } from "@open-base/core/lib/errors"
import { LicenseChangeValue } from "@open-base/core/asset/license/domain/values/license-change.value"
import { expect, test } from "vitest"
import { LicenseEntity } from "@open-base/core/asset/license/domain/entities/license.entity"

type Fields = ConstructorParameters<typeof LicenseChangeValue>[0]

const registered: Fields = {
  id: crypto.randomUUID(),
  expected_revision: 0,
  name: "Example Editor",
  unit: "Business plan, per user",
  seats: 3,
  renews_on: "2027-04-01",
  owner_id: crypto.randomUUID(),
  contract: null,
  action: "register",
  reason: "Subscribed",
}
const contract = { id: crypto.randomUUID(), revision: 1, counterparty_id: crypto.randomUUID() }

const versionOf = (extra: Partial<Fields> = {}) =>
  new LicenseChangeValue({ ...registered, ...extra })

function saved(result: LicenseEntity | ApplicationError) {
  if (result instanceof ApplicationError) {
    throw result
  }
  return result
}

test("登録は版0の register だけで、担当者と新しい契約の参照を確かめる", () => {
  const command = versionOf({ contract })
  expect(LicenseEntity.open(command)).toMatchObject({ status: "active", version: { seats: 3 } })
  expect(command.changesContract(null)).toBe(true)
  expect(command.changesOwner(null)).toBe(true)
  expect(LicenseEntity.open(versionOf({ action: "amend" }))).toMatchObject({
    constructor: ConflictError,
    code: "invalid_license_transition",
  })
  expect(LicenseEntity.open(versionOf({ expected_revision: 1 }))).toMatchObject({
    constructor: ConflictError,
    code: "license_revision_conflict",
  })
})

test("変更は席数を割当の数より減らせず、変えない契約と担当者は照合し直さない", () => {
  const previous = saved(LicenseEntity.open(versionOf()))
  const amend = (extra: Partial<Fields> = {}) =>
    versionOf({ expected_revision: 1, action: "amend", reason: "Fewer", ...extra })
  expect(previous.change(amend({ seats: 1 }), { assigned: 2 })).toMatchObject({
    constructor: ConflictError,
    code: "license_seats_below_assigned",
  })
  expect(previous.change(amend({ seats: 2 }), { assigned: 2 })).toMatchObject({
    version: { seats: 2 },
    status: "active",
  })
  expect(amend().changesContract(previous.version)).toBe(false)
  expect(amend().changesOwner(previous.version)).toBe(false)
  const moved = amend({ owner_id: crypto.randomUUID(), contract })
  expect(moved.changesContract(previous.version)).toBe(true)
  expect(moved.changesOwner(previous.version)).toBe(true)
  expect(previous.change(amend({ action: "register" }), { assigned: 0 })).toMatchObject({
    constructor: ConflictError,
    code: "invalid_license_transition",
  })
  expect(previous.change(versionOf(), { assigned: 0 })).toMatchObject({
    constructor: ConflictError,
    code: "license_revision_conflict",
  })
})

test("終了は割当が残らず内容を変えないときだけで、終了した契約には版を足さない", () => {
  const previous = saved(LicenseEntity.open(versionOf()))
  const end = (extra: Partial<Fields> = {}) =>
    versionOf({ expected_revision: 1, action: "end", reason: "Cancelled", ...extra })
  expect(previous.change(end(), { assigned: 1 })).toMatchObject({
    constructor: ConflictError,
    code: "license_assignments_remaining",
  })
  expect(previous.change(end({ seats: 5 }), { assigned: 0 })).toMatchObject({
    constructor: ConflictError,
    code: "invalid_license_transition",
  })
  const ended = saved(previous.change(end(), { assigned: 0 }))
  expect(ended.status).toBe("ended")
  expect(end({ contract }).changesContract(previous.version)).toBe(false)
  expect(end({ owner_id: crypto.randomUUID() }).changesOwner(previous.version)).toBe(false)
  expect(
    ended.change(versionOf({ expected_revision: 2, action: "amend" }), { assigned: 0 }),
  ).toMatchObject({ constructor: ConflictError, code: "license_ended" })
})

import { ConflictError } from "@open-base/core/lib/errors"
import { repositoryFake, unitContext } from "@open-base/core/lib/database/context.test-support"
import { expect, test } from "vitest"
import { RecordAsset } from "@open-base/core/asset/equipment/application/record-asset"
import type { AssetEntity } from "@open-base/core/asset/equipment/domain/entities/asset.entity"
import { AssetRepository } from "@open-base/core/asset/equipment/infrastructure/repositories/asset.repository"

const employeeId = crypto.randomUUID()
const now = new Date("2027-01-10T00:00:00.000Z")
const command = {
  id: crypto.randomUUID(),
  expected_revision: 0,
  tag: "ITEM-1",
  kind: "equipment",
  name: "Item",
  location: "Office",
  action: "register",
  holder_id: null,
  due_on: null,
} as const
const facts = {
  employeeId,
  now,
  today: "2027-01-10",
  isHolderActive: true,
  isFacilityBooked: false,
}

function fake() {
  const saved = new Map<string, AssetEntity>()
  const deps = {
    assetRepository: repositoryFake(AssetRepository, {
      load: async (_id: string, key: string) => ({
        replay: saved.get(key) ?? null,
        latest: [...saved.values()].at(-1) ?? null,
      }),
      save: async (asset: AssetEntity, key: string) => {
        saved.set(key, asset)
        return { id: asset.id, revision: asset.revision }
      },
    }),
  }
  return { deps, saved }
}

test("在籍しない人には貸し出さず、貸出の再送は相手が退職した後も保存済みの版を返す", async () => {
  const { deps, saved } = fake()
  const record = new RecordAsset(unitContext, deps)
  await record.execute({ ...command, ...facts, key: "register" })
  const lend = {
    ...command,
    ...facts,
    expected_revision: 1,
    action: "lend",
    holder_id: crypto.randomUUID(),
    due_on: "2027-02-01",
    key: "lend",
  } as const
  expect(await record.execute({ ...lend, isHolderActive: false })).toMatchObject({
    constructor: ConflictError,
    code: "asset_holder_unavailable",
  })
  expect(saved.size).toBe(1)
  expect(await record.execute(lend)).toEqual({ id: command.id, revision: 2 })
  expect(await record.execute({ ...lend, isHolderActive: false })).toEqual({
    id: command.id,
    revision: 2,
  })
  expect(await record.execute({ ...lend, location: "Other" })).toMatchObject({
    constructor: ConflictError,
    code: "idempotency_key_reused",
  })
})

test("返却期限は会社の今日から選べ、UTCではまだ前の日の時刻でも昨日を断る", async () => {
  const { deps } = fake()
  const record = new RecordAsset(unitContext, deps)
  const morning = { ...command, ...facts, now: new Date("2027-01-09T23:00:00.000Z") }
  await record.execute({ ...morning, key: "register" })
  const lend = {
    ...morning,
    expected_revision: 1,
    action: "lend",
    holder_id: crypto.randomUUID(),
    key: "lend",
  } as const
  expect(await record.execute({ ...lend, due_on: "2027-01-09" })).toMatchObject({
    constructor: ConflictError,
    code: "asset_unavailable",
  })
  expect(await record.execute({ ...lend, due_on: "2027-01-10" })).toEqual({
    id: command.id,
    revision: 2,
  })
})

test("返す日を決めずに貸し出せ、置き場所の無い備品も登録でき、置き場所だけを後の変更で決められる", async () => {
  const { deps } = fake()
  const record = new RecordAsset(unitContext, deps)
  const unplaced = { ...command, ...facts, location: null }
  const lent = { ...unplaced, action: "lend", holder_id: crypto.randomUUID() } as const
  const refused = { constructor: ConflictError, code: "asset_unavailable" }
  await record.execute({ ...unplaced, key: "register" })
  // 相手の決まらない貸与は断る。
  expect(
    await record.execute({ ...lent, expected_revision: 1, holder_id: null, key: "nobody" }),
  ).toMatchObject(refused)
  expect(await record.execute({ ...lent, expected_revision: 1, key: "lend" })).toEqual({
    id: command.id,
    revision: 2,
  })
  const amend = { ...lent, expected_revision: 2, action: "amend", key: "amend" } as const
  expect(await record.execute({ ...amend, due_on: "2027-02-01" })).toMatchObject(refused)
  expect(
    await record.execute({ ...amend, action: "return", holder_id: null, location: "Office" }),
  ).toMatchObject(refused)
  expect(await record.execute({ ...amend, location: "Office" })).toEqual({
    id: command.id,
    revision: 3,
  })
})

test("終わっていない予約がある施設は修理にせず、修理の再送は予約の有無を問わない", async () => {
  const { deps, saved } = fake()
  const record = new RecordAsset(unitContext, deps)
  const facility = { ...command, ...facts, kind: "facility" } as const
  await record.execute({ ...facility, key: "register" })
  const repair = { ...facility, expected_revision: 1, action: "repair", key: "repair" } as const
  expect(await record.execute({ ...repair, isFacilityBooked: true })).toMatchObject({
    constructor: ConflictError,
    code: "asset_facility_booked",
  })
  expect(saved.size).toBe(1)
  expect(await record.execute(repair)).toEqual({ id: command.id, revision: 2 })
  expect(await record.execute({ ...repair, isFacilityBooked: true })).toEqual({
    id: command.id,
    revision: 2,
  })
})

test("点検は確かめた日と結果を必ず持ち、今日より後の日を断り、結果を後の版に引き継ぐ", async () => {
  const { deps, saved } = fake()
  const record = new RecordAsset(unitContext, deps)
  const inspection = { on: "2027-01-10", result: "missing", note: "Not on the shelf" } as const
  const register = { ...command, ...facts, key: "register" }
  expect(await record.execute({ ...register, inspection })).toMatchObject({
    constructor: ConflictError,
    code: "asset_unavailable",
  })
  await record.execute(register)
  const inspect = {
    ...register,
    expected_revision: 1,
    action: "inspect",
    inspection,
    key: "inspect",
  } as const
  for (const [refused, code] of [
    [{ ...inspect, inspection: undefined }, "asset_unavailable"],
    [{ ...inspect, action: "amend" }, "asset_unavailable"],
    [{ ...inspect, inspection: { ...inspection, on: "2027-01-11" } }, "asset_inspected_in_future"],
  ] as const) {
    expect(await record.execute(refused)).toMatchObject({ constructor: ConflictError, code })
  }
  expect(saved.size).toBe(1)
  expect(await record.execute(inspect)).toEqual({ id: command.id, revision: 2 })
  expect(
    await record.execute({ ...inspect, inspection: { ...inspection, result: "present" } }),
  ).toMatchObject({ constructor: ConflictError, code: "idempotency_key_reused" })
  const amend = {
    ...register,
    expected_revision: 2,
    action: "amend",
    location: "Warehouse",
    key: "amend",
  } as const
  expect(await record.execute(amend)).toEqual({ id: command.id, revision: 3 })
  expect(saved.get("amend")).toMatchObject({ inspectedAt: now.toISOString(), inspection })
})

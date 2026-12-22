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
const facts = { employeeId, now, isHolderActive: true, isFacilityBooked: false }

function fake() {
  const saved = new Map<string, ReturnType<typeof AssetRepository.revisionOf>>()
  const deps = {
    assetRepository: repositoryFake(AssetRepository, {
      load: async (_id: string, key: string) => {
        const replay = saved.get(key)
        return {
          replay: replay ? { snapshot: replay, revision: replay.expected_revision + 1 } : null,
          original: [...saved.values()].at(-1) ?? null,
        }
      },
      save: async (asset: AssetEntity, key: string) => {
        saved.set(key, AssetRepository.revisionOf(asset))
        return { id: asset.id, revision: asset.expectedRevision + 1 }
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

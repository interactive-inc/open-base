import { expect, test } from "vitest"
import { createLocalD1Database } from "@system/test/local-d1/create-local-d1-database.test-support"
import { saveVehicle } from "@open-base/core/asset/vehicle/application/save-vehicle"
import {
  today,
  vehicleId,
  vehicleOf,
} from "@open-base/core/asset/vehicle/domain/vehicle.test-support"
import { VehicleRepository } from "@open-base/core/asset/vehicle/infrastructure/repositories/vehicle.repository"
import { requireRegisteredVehicle } from "@open-base/core/asset/vehicle/interface/queries/require-registered-vehicle"

async function setup() {
  const db = await createLocalD1Database()
  const accountId = crypto.randomUUID()
  await db
    .prepare(
      "INSERT INTO system_accounts(id,status,token_version,created_at,updated_at) VALUES (?,'active',0,0,0)",
    )
    .bind(accountId)
    .run()
  const disclosed: string[] = []
  const vehicles = new VehicleRepository({
    db,
    guards: [],
    accountId,
    requestId: "request-1",
    now: new Date("2027-04-10T01:00:00Z"),
    disclose: async (target: string) => {
      disclosed.push(target)
    },
    audit: () => [],
  })
  return { db, vehicles, disclosed }
}

test("車両を版で残し、再送は同じ版を返し、登録番号で検索して読み取りを監査に渡す", async () => {
  const { vehicles, disclosed } = await setup()
  const key = crypto.randomUUID()
  expect(await saveVehicle({ vehicles }, vehicleOf(), key, { today })).toEqual({
    id: vehicleId,
    revision: 1,
  })
  expect(await saveVehicle({ vehicles }, vehicleOf(), key, { today })).toEqual({
    id: vehicleId,
    revision: 1,
  })
  expect(await saveVehicle({ vehicles }, vehicleOf({ name: "Other" }), key, { today })).toBe(
    "idempotency_key_reused",
  )
  const listed = await vehicles.list({ search: "000 x", history: false, offset: 0, limit: 10 })
  expect(listed).toEqual([
    expect.objectContaining({ id: vehicleId, registration_number: "SAMPLE 000 X 00-01" }),
  ])
  expect(disclosed).toEqual(["vehicle"])
})

test("手放していない車両どうしで登録番号を重ねず、手放した後は同じ番号を使える", async () => {
  const { vehicles } = await setup()
  await saveVehicle({ vehicles }, vehicleOf(), crypto.randomUUID(), { today })
  const other = vehicleOf({ id: crypto.randomUUID() })
  expect(await saveVehicle({ vehicles }, other, crypto.randomUUID(), { today })).toBe(
    "catalog_write_conflict",
  )
  await saveVehicle(
    { vehicles },
    vehicleOf({ expected_revision: 1, status: "disposed", reason: "Lease ended." }),
    crypto.randomUUID(),
    { today },
  )
  expect(await saveVehicle({ vehicles }, other, crypto.randomUUID(), { today })).toEqual({
    id: other.id,
    revision: 1,
  })
})

test("読んだ版が保存の前に変わっていれば競合にする", async () => {
  const { vehicles } = await setup()
  await saveVehicle({ vehicles }, vehicleOf(), crypto.randomUUID(), { today })
  const stale = {
    load: vehicles.load.bind(vehicles),
    save: vehicles.save.bind(vehicles),
    requireRevision: (id: string) => vehicles.requireRevision(id, 0),
  }
  expect(
    await saveVehicle(
      { vehicles: stale },
      vehicleOf({ expected_revision: 1, reason: "Renewed." }),
      crypto.randomUUID(),
      { today },
    ),
  ).toBe("reference_unavailable")
})

test("triggerは種類の変更、手放した車両への版、更新と削除を拒否し、台帳に無い車両の参照を取り消す", async () => {
  const { db, vehicles } = await setup()
  await saveVehicle({ vehicles }, vehicleOf(), crypto.randomUUID(), { today })
  const insert = (revision: number, snapshot: object) =>
    db
      .prepare(
        `INSERT INTO vehicle_revisions(record_id,revision,actor_account_id,request_id,idempotency_key,recorded_at,snapshot_json)
        SELECT ?, ?, actor_account_id, 'raw', ?, '2027-04-10T00:00:00Z', ? FROM vehicle_revisions LIMIT 1`,
      )
      .bind(vehicleId, revision, crypto.randomUUID(), JSON.stringify(snapshot))
      .run()
  await expect(
    insert(2, vehicleOf({ expected_revision: 1, kind: "moped", reason: "x" })),
  ).rejects.toThrow(/catalog_revision_conflict/)
  await insert(2, vehicleOf({ expected_revision: 1, status: "disposed", reason: "Sold." }))
  await expect(insert(3, vehicleOf({ expected_revision: 2, reason: "x" }))).rejects.toThrow(
    /catalog_revision_conflict/,
  )
  await expect(db.prepare("UPDATE vehicle_revisions SET request_id = 'x'").run()).rejects.toThrow(
    /catalog_revision_immutable/,
  )
  await expect(db.prepare("DELETE FROM vehicle_revisions").run()).rejects.toThrow(
    /catalog_revision_retained/,
  )
  const [found] = await db.batch<{ ok: number }>([requireRegisteredVehicle(db, vehicleId)])
  expect(found?.results[0]?.ok).toBe(1)
  await expect(db.batch([requireRegisteredVehicle(db, crypto.randomUUID())])).rejects.toThrow()
})

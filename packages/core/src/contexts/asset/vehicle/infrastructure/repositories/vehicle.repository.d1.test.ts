import { ConflictError, NotFoundError } from "@open-base/core/lib/errors"
import { repositoryFake, unitContext } from "@open-base/core/lib/database/context.test-support"
import { withRevisionAccess } from "@open-base/core/lib/database/with-revision-access"
import { createContext } from "@open-base/core/lib/database/create-context"
import { expect, test } from "vitest"
import { createLocalD1Database } from "@system/test/local-d1/create-local-d1-database.test-support"
import { RecordVehicle } from "@open-base/core/asset/vehicle/application/record-vehicle"
import {
  today,
  vehicleId,
  vehicleOf,
} from "@open-base/core/asset/vehicle/test/vehicle.test-support"
import { VehicleRepository } from "@open-base/core/asset/vehicle/infrastructure/repositories/vehicle.repository"
import { DeleteVehicle } from "@open-base/core/asset/vehicle/application/delete-vehicle"
import { RecordAlcoholCheck } from "@open-base/core/safety/driving/application/record-alcohol-check"
import { RecordDrivingLog } from "@open-base/core/safety/driving/application/record-driving-log"
import { checkOf, logOf, now } from "@open-base/core/safety/driving/test/driving.test-support"
import { AlcoholCheckRepository } from "@open-base/core/safety/driving/infrastructure/repositories/alcohol-check.repository"
import { AlcoholDetectorRepository } from "@open-base/core/safety/driving/infrastructure/repositories/alcohol-detector.repository"
import { DrivingLogRepository } from "@open-base/core/safety/driving/infrastructure/repositories/driving-log.repository"
import { IsVehicleReferencedByDriving } from "@open-base/core/safety/driving/interface/queries/is-vehicle-referenced-by-driving"
import { IsVehicleRegistered } from "@open-base/core/asset/vehicle/interface/queries/is-vehicle-registered"

async function setup() {
  const db = await createLocalD1Database()
  const accountId = crypto.randomUUID()
  await db
    .prepare(
      "INSERT INTO system_accounts(id,status,token_version,created_at,updated_at) VALUES (?,'active',0,0,0)",
    )
    .bind(accountId)
    .run()
  const context = {
    db,
    guards: [],
    accountId,
    requestId: "request-1",
    now: new Date("2027-04-10T01:00:00Z"),
    disclose: async () => {},
    audit: () => [],
  }
  const vehicles = new VehicleRepository(withRevisionAccess(createContext(context.db), context))
  return { db, vehicles, context }
}

test("車両を版で残し、再送は同じ版を返し、登録番号で検索する", async () => {
  const { vehicles } = await setup()
  const key = crypto.randomUUID()
  expect(
    await new RecordVehicle(unitContext, { vehicleRepository: vehicles }).execute({
      ...vehicleOf(),
      key,
      context: { today },
    }),
  ).toEqual({
    id: vehicleId,
    revision: 1,
  })
  expect(
    await new RecordVehicle(unitContext, { vehicleRepository: vehicles }).execute({
      ...vehicleOf(),
      key,
      context: { today },
    }),
  ).toEqual({
    id: vehicleId,
    revision: 1,
  })
  expect(
    await new RecordVehicle(unitContext, { vehicleRepository: vehicles }).execute({
      ...vehicleOf({ name: "Other" }),
      key,
      context: { today },
    }),
  ).toMatchObject({ constructor: ConflictError, code: "idempotency_key_reused" })
  const listed = await vehicles.list({ search: "000 x", history: false, offset: 0, limit: 10 })
  expect(listed).toEqual([
    expect.objectContaining({ id: vehicleId, registration_number: "SAMPLE 000 X 00-01" }),
  ])
})

test("手放していない車両どうしで登録番号を重ねず、手放した後は同じ番号を使える", async () => {
  const { vehicles } = await setup()
  await new RecordVehicle(unitContext, { vehicleRepository: vehicles }).execute({
    ...vehicleOf(),
    key: crypto.randomUUID(),
    context: { today },
  })
  const other = vehicleOf({ id: crypto.randomUUID() })
  expect(
    await new RecordVehicle(unitContext, { vehicleRepository: vehicles }).execute({
      ...other,
      key: crypto.randomUUID(),
      context: { today },
    }),
  ).toMatchObject({ constructor: ConflictError, code: "catalog_write_conflict" })
  await new RecordVehicle(unitContext, { vehicleRepository: vehicles }).execute({
    ...vehicleOf({ expected_revision: 1, status: "disposed", reason: "Lease ended." }),
    key: crypto.randomUUID(),
    context: { today },
  })
  expect(
    await new RecordVehicle(unitContext, { vehicleRepository: vehicles }).execute({
      ...other,
      key: crypto.randomUUID(),
      context: { today },
    }),
  ).toEqual({
    id: other.id,
    revision: 1,
  })
})

test("読んだ版が保存の前に変わっていれば競合にする", async () => {
  const { vehicles } = await setup()
  await new RecordVehicle(unitContext, { vehicleRepository: vehicles }).execute({
    ...vehicleOf(),
    key: crypto.randomUUID(),
    context: { today },
  })
  const key = crypto.randomUUID()
  const read = await vehicles.load(vehicleId, key)
  await new RecordVehicle(unitContext, { vehicleRepository: vehicles }).execute({
    ...vehicleOf({ expected_revision: 1, name: "Renamed" }),
    key: crypto.randomUUID(),
    context: { today },
  })
  const stale = { load: async () => read, save: vehicles.save.bind(vehicles) }
  expect(
    await new RecordVehicle(unitContext, {
      vehicleRepository: repositoryFake(VehicleRepository, stale),
    }).execute({
      ...vehicleOf({ expected_revision: 1, reason: "Renewed." }),
      key,
      context: { today },
    }),
  ).toMatchObject({ constructor: ConflictError, code: "catalog_write_conflict" })
})

test("triggerは種類の変更、手放した車両への版、更新を拒否し、公開の照会は車両が台帳にあるかを答える", async () => {
  const { db, vehicles } = await setup()
  await new RecordVehicle(createContext(db), { vehicleRepository: vehicles }).execute({
    ...vehicleOf(),
    key: crypto.randomUUID(),
    context: { today },
  })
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
  const isRegistered = new IsVehicleRegistered(createContext(db))
  expect(await isRegistered.execute({ id: vehicleId })).toBe(true)
  expect(await isRegistered.execute({ id: crypto.randomUUID() })).toBe(false)
})

test("理由を省いて版を足し、運転の記録が指さない車両だけを読んだ最新の版で全ての版ごと消す", async () => {
  const { db, vehicles, context } = await setup()
  const remove = async (id: string, expected_revision: number) =>
    new DeleteVehicle(createContext(db), { vehicleRepository: vehicles }).execute({
      id,
      expected_revision,
      isReferenced: await new IsVehicleReferencedByDriving(createContext(db)).execute({
        vehicleId: id,
      }),
    })
  await new RecordVehicle(createContext(db), { vehicleRepository: vehicles }).execute({
    ...vehicleOf(),
    key: crypto.randomUUID(),
    context: { today },
  })
  expect(
    await new RecordVehicle(createContext(db), { vehicleRepository: vehicles }).execute({
      ...vehicleOf({ expected_revision: 1, name: "Renamed" }),
      key: crypto.randomUUID(),
      context: { today },
    }),
  ).toEqual({ id: vehicleId, revision: 2 })
  expect(await remove(vehicleId, 1)).toMatchObject({
    constructor: ConflictError,
    code: "vehicle_revision_conflict",
  })
  expect(await remove(vehicleId, 2)).toEqual({
    id: vehicleId,
    deleted_revisions: 2,
  })
  expect(await vehicles.readState(vehicleId)).toBeNull()
  expect(await remove(vehicleId, 2)).toMatchObject({
    constructor: NotFoundError,
    code: "vehicle_unavailable",
  })

  const driving = {
    checksRepository: new AlcoholCheckRepository(
      withRevisionAccess(createContext(context.db), context),
    ),
    detectorsRepository: new AlcoholDetectorRepository(
      withRevisionAccess(createContext(context.db), context),
    ),
    logsRepository: new DrivingLogRepository(
      withRevisionAccess(createContext(context.db), context),
    ),
  }
  const isVehicleRegistered = new IsVehicleRegistered(createContext(db))
  const logged = vehicleOf({ id: crypto.randomUUID(), registration_number: "SAMPLE 000 X 00-02" })
  const checked = vehicleOf({ id: crypto.randomUUID(), registration_number: "SAMPLE 000 X 00-03" })
  for (const vehicle of [logged, checked]) {
    await new RecordVehicle(createContext(db), { vehicleRepository: vehicles }).execute({
      ...vehicle,
      key: crypto.randomUUID(),
      context: { today },
    })
  }
  await new RecordDrivingLog(createContext(db), {
    ...driving,
    isVehicleRegistered,
  }).execute({
    ...logOf({ vehicle_id: logged.id }),
    isEmployeeRegistered: true,
    key: crypto.randomUUID(),
    today,
    now,
  })
  await new RecordAlcoholCheck(createContext(db), {
    ...driving,
    isVehicleRegistered,
  }).execute({
    ...checkOf({ vehicle_id: checked.id, detector: null }),
    areEmployeesRegistered: true,
    key: crypto.randomUUID(),
    today,
    now,
  })
  for (const vehicle of [logged, checked]) {
    expect(await remove(vehicle.id, 1)).toMatchObject({
      constructor: ConflictError,
      code: "vehicle_referenced",
    })
  }
  expect(await vehicles.readState(logged.id)).not.toBeNull()
})

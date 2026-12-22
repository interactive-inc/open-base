import { ConflictError, NotFoundError } from "@open-base/core/lib/errors"
import { repositoryFake } from "@open-base/core/lib/database/context.test-support"
import { withRevisionAccess } from "@open-base/core/lib/database/with-revision-access"
import { createContext } from "@open-base/core/lib/database/create-context"
import { expect, test } from "vitest"
import { createLocalD1Database } from "@system/test/local-d1/create-local-d1-database.test-support"
import { RecordAlcoholCheck } from "@open-base/core/safety/driving/application/record-alcohol-check"
import { RecordDetectorMaintenance } from "@open-base/core/safety/driving/application/record-detector-maintenance"
import { RecordDrivingLog } from "@open-base/core/safety/driving/application/record-driving-log"
import { RecordAlcoholDetector } from "@open-base/core/safety/driving/application/record-alcohol-detector"
import { RecordDrivingManager } from "@open-base/core/safety/driving/application/record-driving-manager"
import {
  checkOf,
  detectorOf,
  logOf,
  maintenanceOf,
  managerOf,
  now,
  today,
  vehicleId,
} from "@open-base/core/safety/driving/test/driving.test-support"
import { IsVehicleRegistered } from "@open-base/core/asset/vehicle/interface/queries/is-vehicle-registered"
import { IsVehicleReferencedByDriving } from "@open-base/core/safety/driving/interface/queries/is-vehicle-referenced-by-driving"
import { vehicleOf } from "@open-base/core/asset/vehicle/test/vehicle.test-support"
import { AlcoholCheckRepository } from "@open-base/core/safety/driving/infrastructure/repositories/alcohol-check.repository"
import { AlcoholDetectorRepository } from "@open-base/core/safety/driving/infrastructure/repositories/alcohol-detector.repository"
import { DetectorMaintenanceRepository } from "@open-base/core/safety/driving/infrastructure/repositories/detector-maintenance.repository"
import { DrivingLogRepository } from "@open-base/core/safety/driving/infrastructure/repositories/driving-log.repository"
import { DrivingManagerRepository } from "@open-base/core/safety/driving/infrastructure/repositories/driving-manager.repository"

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
  const context = {
    db,
    guards: [],
    accountId,
    requestId: "request-1",
    now: new Date("2027-04-10T01:00:00Z"),
    disclose: async (target: string) => {
      disclosed.push(target)
    },
    audit: () => [],
  }
  return {
    db,
    disclosed,
    isVehicleRegistered: repositoryFake(IsVehicleRegistered, { execute: async () => true }),
    managers: new DrivingManagerRepository(withRevisionAccess(createContext(context.db), context)),
    detectorsRepository: new AlcoholDetectorRepository(
      withRevisionAccess(createContext(context.db), context),
    ),
    maintenancesRepository: new DetectorMaintenanceRepository(
      withRevisionAccess(createContext(context.db), context),
    ),
    checksRepository: new AlcoholCheckRepository(
      withRevisionAccess(createContext(context.db), context),
    ),
    logsRepository: new DrivingLogRepository(
      withRevisionAccess(createContext(context.db), context),
    ),
  }
}

const insertOf =
  (db: D1Database) => (table: string, recordId: string, revision: number, snapshot: object) =>
    db
      .prepare(
        `INSERT INTO ${table}(record_id,revision,actor_account_id,request_id,idempotency_key,recorded_at,snapshot_json)
        SELECT ?, ?, id, 'raw', ?, '2027-04-10T00:00:00Z', ? FROM system_accounts LIMIT 1`,
      )
      .bind(recordId, revision, crypto.randomUUID(), JSON.stringify(snapshot))
      .run()

test("選任、検知器と点検、酒気帯びの確認、日誌を版で残し、一覧の読み取りを監査に渡す", async () => {
  const s = await setup()
  const key = crypto.randomUUID()
  expect(
    await new RecordDrivingManager(createContext(s.db), {
      managersRepository: s.managers,
    }).execute({
      ...managerOf(),
      key,
      today,
      isEmployeeRegistered: true,
    }),
  ).toEqual({ id: managerOf().id, revision: 1 })
  expect(
    await new RecordDrivingManager(createContext(s.db), {
      managersRepository: s.managers,
    }).execute({
      ...managerOf(),
      key,
      today,
      isEmployeeRegistered: true,
    }),
  ).toEqual({ id: managerOf().id, revision: 1 })
  await new RecordAlcoholDetector(createContext(s.db), {
    detectorsRepository: s.detectorsRepository,
  }).execute({
    ...detectorOf(),
    key: crypto.randomUUID(),
  })
  expect(
    await new RecordDetectorMaintenance(createContext(s.db), {
      ...s,
    }).execute({
      ...maintenanceOf(),
      key: crypto.randomUUID(),
      today,
      isEmployeeRegistered: true,
    }),
  ).toEqual({ id: maintenanceOf().id, revision: 1 })
  expect(
    await new RecordAlcoholCheck(createContext(s.db), s).execute({
      ...checkOf(),
      key: crypto.randomUUID(),
      today,
      now,
      areEmployeesRegistered: true,
    }),
  ).toEqual({
    id: checkOf().id,
    revision: 1,
  })
  expect(
    await new RecordAlcoholCheck(createContext(s.db), s).execute({
      ...checkOf({ phase: "after", id: crypto.randomUUID(), detector: null }),
      key: crypto.randomUUID(),
      today,
      now,
      areEmployeesRegistered: true,
    }),
  ).toEqual(expect.objectContaining({ revision: 1 }))
  expect(
    await new RecordDrivingLog(createContext(s.db), s).execute({
      ...logOf(),
      key: crypto.randomUUID(),
      today,
      now,
      isEmployeeRegistered: true,
    }),
  ).toEqual({
    id: logOf().id,
    revision: 1,
  })
  const checks = await s.checksRepository.list({
    driverEmployeeId: checkOf().driver_employee_id,
    history: false,
    offset: 0,
    limit: 10,
  })
  expect(checks).toHaveLength(2)
  expect(
    await s.logsRepository.list({
      vehicleId: logOf().vehicle_id,
      history: false,
      offset: 0,
      limit: 10,
    }),
  ).toEqual([expect.objectContaining({ id: logOf().id, distance_km: 42.5 })])
  expect(s.disclosed).toEqual(["driving_alcohol_check", "driving_log"])
})

test("保存した後に従業員と車両が台帳から消えても、同じ冪等キーの再送は保存済みの版を返す", async () => {
  const s = await setup()
  const key = crypto.randomUUID()
  await new RecordDrivingLog(createContext(s.db), s).execute({
    ...logOf(),
    key,
    today,
    now,
    isEmployeeRegistered: true,
  })
  const gone = {
    logsRepository: s.logsRepository,
    isVehicleRegistered: repositoryFake(IsVehicleRegistered, { execute: async () => false }),
  }
  expect(
    await new RecordDrivingLog(createContext(s.db), gone).execute({
      ...logOf(),
      key,
      today,
      now,
      isEmployeeRegistered: false,
    }),
  ).toEqual({ id: logOf().id, revision: 1 })
  expect(
    await new RecordDrivingLog(createContext(s.db), gone).execute({
      ...logOf({ id: crypto.randomUUID() }),
      key: crypto.randomUUID(),
      today,
      now,
      isEmployeeRegistered: false,
    }),
  ).toMatchObject({ constructor: NotFoundError, code: "employee_not_found" })
})

test("台帳に無い車両の運転は残さず、台帳に足した車両の運転を残すと車両は参照中になる", async () => {
  const s = await setup()
  const c = createContext(s.db)
  const deps = { logsRepository: s.logsRepository, isVehicleRegistered: new IsVehicleRegistered(c) }
  const drive = () =>
    new RecordDrivingLog(c, deps).execute({
      ...logOf(),
      key: crypto.randomUUID(),
      isEmployeeRegistered: true,
      today,
      now,
    })
  expect(await drive()).toMatchObject({ constructor: NotFoundError, code: "vehicle_not_found" })
  await insertOf(s.db)("vehicle_revisions", vehicleId, 1, vehicleOf({ id: vehicleId }))
  const isReferenced = new IsVehicleReferencedByDriving(c)
  expect(await isReferenced.execute({ vehicleId })).toBe(false)
  expect(await drive()).toEqual({ id: logOf().id, revision: 1 })
  expect(await isReferenced.execute({ vehicleId })).toBe(true)
  expect(await isReferenced.execute({ vehicleId: crypto.randomUUID() })).toBe(false)
})

test("読んだ版が保存の前に変わっていれば、訂正を取り消して競合にする", async () => {
  const s = await setup()
  await new RecordAlcoholDetector(createContext(s.db), {
    detectorsRepository: s.detectorsRepository,
  }).execute({
    ...detectorOf(),
    key: crypto.randomUUID(),
  })
  await new RecordAlcoholCheck(createContext(s.db), s).execute({
    ...checkOf(),
    key: crypto.randomUUID(),
    today,
    now,
    areEmployeesRegistered: true,
  })
  const stale = {
    detectorsRepository: s.detectorsRepository,
    checksRepository: repositoryFake(
      AlcoholCheckRepository,
      {
        load: async (id: string, key: string) => {
          const loaded = await s.checksRepository.load(id, key)
          await new RecordAlcoholCheck(createContext(s.db), s).execute({
            ...checkOf({ expected_revision: 1, instruction: "Wait.", reason: "Added first." }),
            key: crypto.randomUUID(),
            today,
            now,
            areEmployeesRegistered: true,
          })
          return loaded
        },
      },
      s.checksRepository,
    ),
  }
  expect(
    await new RecordAlcoholCheck(createContext(s.db), {
      ...stale,
      isVehicleRegistered: s.isVehicleRegistered,
    }).execute({
      ...checkOf({ expected_revision: 1, instruction: "Rest.", reason: "Added." }),
      key: crypto.randomUUID(),
      today,
      now,
      areEmployeesRegistered: true,
    }),
  ).toMatchObject({ constructor: ConflictError, code: "catalog_write_conflict" })
})

test("triggerは無い検知器の参照、固定した項目の変更、取り消した記録への版、更新と削除を拒否する", async () => {
  const s = await setup()
  const insert = insertOf(s.db)
  await expect(
    insert("driving_alcohol_check_revisions", checkOf().id, 1, checkOf()),
  ).rejects.toThrow(/catalog_revision_conflict/)
  await expect(
    insert("driving_detector_maintenance_revisions", maintenanceOf().id, 1, maintenanceOf()),
  ).rejects.toThrow(/catalog_revision_conflict/)
  await insert("driving_detector_revisions", detectorOf().id, 1, detectorOf())
  await insert("driving_alcohol_check_revisions", checkOf().id, 1, checkOf())
  await expect(
    insert(
      "driving_alcohol_check_revisions",
      checkOf().id,
      2,
      checkOf({ expected_revision: 1, phase: "after", reason: "x" }),
    ),
  ).rejects.toThrow(/catalog_revision_conflict/)
  await expect(
    insert(
      "driving_alcohol_check_revisions",
      crypto.randomUUID(),
      1,
      checkOf({ detector: { detector_id: detectorOf().id, result: "unknown" as "present" } }),
    ),
  ).rejects.toThrow(/CHECK constraint/)
  await insert("driving_manager_revisions", managerOf().id, 1, managerOf())
  await expect(
    insert(
      "driving_manager_revisions",
      managerOf().id,
      2,
      managerOf({ expected_revision: 1, role: "deputy", reason: "x" }),
    ),
  ).rejects.toThrow(/catalog_revision_conflict/)
  await insert("driving_log_revisions", logOf().id, 1, logOf())
  await insert(
    "driving_log_revisions",
    logOf().id,
    2,
    logOf({ expected_revision: 1, status: "voided", reason: "Duplicate." }),
  )
  await expect(
    insert("driving_log_revisions", logOf().id, 3, logOf({ expected_revision: 2, reason: "x" })),
  ).rejects.toThrow(/catalog_revision_conflict/)
  await expect(
    insert(
      "driving_log_revisions",
      crypto.randomUUID(),
      1,
      logOf({ ended_at: "2027-04-10T05:00:00+09:00" }),
    ),
  ).rejects.toThrow(/CHECK constraint/)
  for (const table of [
    "driving_manager_revisions",
    "driving_detector_revisions",
    "driving_alcohol_check_revisions",
    "driving_log_revisions",
  ]) {
    await expect(s.db.prepare(`UPDATE ${table} SET request_id = 'x'`).run()).rejects.toThrow(
      /catalog_revision_immutable/,
    )
    await expect(s.db.prepare(`DELETE FROM ${table}`).run()).rejects.toThrow(
      /catalog_revision_retained/,
    )
  }
})

import { expect, test } from "vitest"
import { createLocalD1Database } from "@system/test/local-d1/create-local-d1-database.test-support"
import { recordAlcoholCheck } from "@open-base/core/safety/driving/application/record-alcohol-check"
import { recordDetectorMaintenance } from "@open-base/core/safety/driving/application/record-detector-maintenance"
import { recordDrivingLog } from "@open-base/core/safety/driving/application/record-driving-log"
import { saveAlcoholDetector } from "@open-base/core/safety/driving/application/save-alcohol-detector"
import { saveDrivingManager } from "@open-base/core/safety/driving/application/save-driving-manager"
import {
  checkOf,
  detectorOf,
  logOf,
  maintenanceOf,
  managerOf,
  now,
  today,
} from "@open-base/core/safety/driving/domain/driving.test-support"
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
  const preparation = {
    today,
    now,
    checkEmployees: async () => [],
    checkVehicle: async () => [],
  }
  return {
    db,
    disclosed,
    preparation,
    managers: new DrivingManagerRepository(context),
    detectors: new AlcoholDetectorRepository(context),
    maintenances: new DetectorMaintenanceRepository(context),
    checks: new AlcoholCheckRepository(context),
    logs: new DrivingLogRepository(context),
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
    await saveDrivingManager({ managers: s.managers }, managerOf(), key, s.preparation),
  ).toEqual({ id: managerOf().id, revision: 1 })
  expect(
    await saveDrivingManager({ managers: s.managers }, managerOf(), key, s.preparation),
  ).toEqual({ id: managerOf().id, revision: 1 })
  await saveAlcoholDetector({ detectors: s.detectors }, detectorOf(), crypto.randomUUID())
  expect(
    await recordDetectorMaintenance(s, maintenanceOf(), crypto.randomUUID(), s.preparation),
  ).toEqual({ id: maintenanceOf().id, revision: 1 })
  expect(await recordAlcoholCheck(s, checkOf(), crypto.randomUUID(), s.preparation)).toEqual({
    id: checkOf().id,
    revision: 1,
  })
  expect(
    await recordAlcoholCheck(
      s,
      checkOf({ phase: "after", id: crypto.randomUUID(), detector: null }),
      crypto.randomUUID(),
      s.preparation,
    ),
  ).toEqual(expect.objectContaining({ revision: 1 }))
  expect(await recordDrivingLog(s, logOf(), crypto.randomUUID(), s.preparation)).toEqual({
    id: logOf().id,
    revision: 1,
  })
  const checks = await s.checks.list({
    driverEmployeeId: checkOf().driver_employee_id,
    history: false,
    offset: 0,
    limit: 10,
  })
  expect(checks).toHaveLength(2)
  expect(
    await s.logs.list({ vehicleId: logOf().vehicle_id, history: false, offset: 0, limit: 10 }),
  ).toEqual([expect.objectContaining({ id: logOf().id, distance_km: 42.5 })])
  expect(s.disclosed).toEqual(["driving_alcohol_check", "driving_log"])
})

test("読んだ版が保存の前に変わっていれば、訂正を取り消して競合にする", async () => {
  const s = await setup()
  await saveAlcoholDetector({ detectors: s.detectors }, detectorOf(), crypto.randomUUID())
  await recordAlcoholCheck(s, checkOf(), crypto.randomUUID(), s.preparation)
  const stale = {
    detectors: s.detectors,
    checks: {
      load: s.checks.load.bind(s.checks),
      save: s.checks.save.bind(s.checks),
      requireRevision: (id: string) => s.checks.requireRevision(id, 0),
    },
  }
  expect(
    await recordAlcoholCheck(
      stale,
      checkOf({ expected_revision: 1, instruction: "Rest.", reason: "Added." }),
      crypto.randomUUID(),
      s.preparation,
    ),
  ).toBe("reference_unavailable")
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

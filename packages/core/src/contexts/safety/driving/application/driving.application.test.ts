import { ConflictError, NotFoundError } from "@open-base/core/lib/errors"
import { repositoryFake, unitContext } from "@open-base/core/lib/database/context.test-support"
import { AlcoholCheckRepository } from "@open-base/core/safety/driving/infrastructure/repositories/alcohol-check.repository"
import { AlcoholDetectorRepository } from "@open-base/core/safety/driving/infrastructure/repositories/alcohol-detector.repository"
import { DetectorMaintenanceRepository } from "@open-base/core/safety/driving/infrastructure/repositories/detector-maintenance.repository"
import { DrivingLogRepository } from "@open-base/core/safety/driving/infrastructure/repositories/driving-log.repository"
import { DrivingManagerRepository } from "@open-base/core/safety/driving/infrastructure/repositories/driving-manager.repository"
import { expect, test } from "vitest"
import { RecordAlcoholCheck } from "@open-base/core/safety/driving/application/record-alcohol-check"
import { RecordDetectorMaintenance } from "@open-base/core/safety/driving/application/record-detector-maintenance"
import { RecordDrivingLog } from "@open-base/core/safety/driving/application/record-driving-log"
import { RecordDrivingManager } from "@open-base/core/safety/driving/application/record-driving-manager"
import {
  checkOf,
  logOf,
  maintenanceOf,
  managerOf,
  now,
  savedCheckOf,
  savedDetectorOf,
  savedLogOf,
  savedManagerOf,
  today,
} from "@open-base/core/safety/driving/test/driving.test-support"
import type { AlcoholCheckEntity } from "@open-base/core/safety/driving/domain/entities/alcohol-check.entity"
import type { AlcoholDetectorEntity } from "@open-base/core/safety/driving/domain/entities/alcohol-detector.entity"
import type { DetectorMaintenanceEntity } from "@open-base/core/safety/driving/domain/entities/detector-maintenance.entity"
import type { DrivingLogEntity } from "@open-base/core/safety/driving/domain/entities/driving-log.entity"
import type { DrivingManagerEntity } from "@open-base/core/safety/driving/domain/entities/driving-manager.entity"

function port<Entity>(state: { current?: Entity; replay?: Entity } = {}) {
  const saved: string[] = []
  return {
    saved,
    load: async () => ({ replay: state.replay ?? null, state: state.current ?? null }),
    save: async (entity: { id: string; baseRevision: number }) => {
      saved.push(entity.id)
      return { id: entity.id, revision: entity.baseRevision + 1 }
    },
  }
}

const detectors = (detector: AlcoholDetectorEntity | null = savedDetectorOf()) => ({
  readState: async () => detector,
})

test("酒気帯びの確認は運転者、確認した人、車両を確かめてから残す", async () => {
  const checks = port<AlcoholCheckEntity>()
  expect(
    await new RecordAlcoholCheck(unitContext, {
      checksRepository: repositoryFake(AlcoholCheckRepository, checks),
      detectorsRepository: repositoryFake(AlcoholDetectorRepository, detectors()),
    }).execute({
      ...checkOf(),
      isVehicleRegistered: true,
      key: "key",
      today,
      now,
      areEmployeesRegistered: true,
    }),
  ).toEqual({ id: checkOf().id, revision: 1 })
  expect(checks.saved).toEqual([checkOf().id])
  const corrected = port<AlcoholCheckEntity>({ current: savedCheckOf() })
  await new RecordAlcoholCheck(unitContext, {
    checksRepository: repositoryFake(AlcoholCheckRepository, corrected),
    detectorsRepository: repositoryFake(AlcoholDetectorRepository, detectors()),
  }).execute({
    ...checkOf({
      expected_revision: 1,
      instruction: "Rest first.",
      reason: "Added instruction.",
    }),
    isVehicleRegistered: true,
    key: "key",
    today,
    now,
    areEmployeesRegistered: true,
  })
  expect(corrected.saved).toEqual([checkOf().id])
})

test("台帳に無い車両、名簿にいない従業員、無い検知器は拒否する", async () => {
  const checks = port<AlcoholCheckEntity>()
  expect(
    await new RecordAlcoholCheck(unitContext, {
      checksRepository: repositoryFake(AlcoholCheckRepository, checks),
      detectorsRepository: repositoryFake(AlcoholDetectorRepository, detectors()),
    }).execute({
      ...checkOf(),
      isVehicleRegistered: false,
      key: "key",
      today,
      now,
      areEmployeesRegistered: true,
    }),
  ).toMatchObject({ constructor: NotFoundError, code: "vehicle_not_found" })
  expect(
    await new RecordAlcoholCheck(unitContext, {
      checksRepository: repositoryFake(AlcoholCheckRepository, checks),
      detectorsRepository: repositoryFake(AlcoholDetectorRepository, detectors()),
    }).execute({
      ...checkOf(),
      isVehicleRegistered: true,
      key: "key",
      today,
      now,
      areEmployeesRegistered: false,
    }),
  ).toMatchObject({ constructor: NotFoundError, code: "employee_not_found" })
  expect(
    await new RecordAlcoholCheck(unitContext, {
      checksRepository: repositoryFake(AlcoholCheckRepository, checks),
      detectorsRepository: repositoryFake(AlcoholDetectorRepository, detectors(null)),
    }).execute({
      ...checkOf(),
      isVehicleRegistered: true,
      key: "key",
      today,
      now,
      areEmployeesRegistered: true,
    }),
  ).toMatchObject({ constructor: NotFoundError, code: "alcohol_detector_not_found" })
  expect(checks.saved).toEqual([])
})

test("同じ冪等キーの再送は保存済みの版を返し、内容が違えば拒否し、古い版は競合にする", async () => {
  const replay = port<DrivingLogEntity>({ replay: savedLogOf() })
  expect(
    await new RecordDrivingLog(unitContext, {
      logsRepository: repositoryFake(DrivingLogRepository, replay),
    }).execute({
      ...logOf(),
      isVehicleRegistered: false,
      key: "key",
      today,
      now,
      isEmployeeRegistered: false,
    }),
  ).toEqual({
    id: logOf().id,
    revision: 1,
  })
  expect(
    await new RecordDrivingLog(unitContext, {
      logsRepository: repositoryFake(DrivingLogRepository, replay),
    }).execute({
      ...logOf({ distance_km: 1 }),
      isVehicleRegistered: false,
      key: "key",
      today,
      now,
      isEmployeeRegistered: false,
    }),
  ).toMatchObject({ constructor: ConflictError, code: "idempotency_key_reused" })
  expect(
    await new RecordDrivingLog(unitContext, {
      logsRepository: repositoryFake(
        DrivingLogRepository,
        port<DrivingLogEntity>({ current: savedLogOf() }),
      ),
    }).execute({
      ...logOf(),
      isVehicleRegistered: true,
      key: "key",
      today,
      now,
      isEmployeeRegistered: true,
    }),
  ).toMatchObject({ constructor: ConflictError, code: "catalog_write_conflict" })
})

test("選任は最初の版だけで従業員を確かめる", async () => {
  const managers = port<DrivingManagerEntity>()
  await new RecordDrivingManager(unitContext, {
    managersRepository: repositoryFake(DrivingManagerRepository, managers),
  }).execute({
    ...managerOf(),
    key: "key",
    today,
    isEmployeeRegistered: true,
  })
  expect(managers.saved).toEqual([managerOf().id])
  expect(
    await new RecordDrivingManager(unitContext, {
      managersRepository: repositoryFake(DrivingManagerRepository, managers),
    }).execute({ ...managerOf(), key: "key", today, isEmployeeRegistered: false }),
  ).toMatchObject({ constructor: NotFoundError, code: "employee_not_found" })
  const later = port<DrivingManagerEntity>({ current: savedManagerOf() })
  await new RecordDrivingManager(unitContext, {
    managersRepository: repositoryFake(DrivingManagerRepository, later),
  }).execute({
    ...managerOf({ expected_revision: 1, ends_on: "2027-04-30", reason: "Rotation." }),
    key: "key",
    today,
    isEmployeeRegistered: false,
  })
  expect(later.saved).toEqual([managerOf().id])
})

test("点検は台帳にある検知器を指し、行った従業員を確かめる", async () => {
  const maintenances = port<DetectorMaintenanceEntity>()
  expect(
    await new RecordDetectorMaintenance(unitContext, {
      detectorsRepository: repositoryFake(AlcoholDetectorRepository, detectors()),
      maintenancesRepository: repositoryFake(DetectorMaintenanceRepository, maintenances),
    }).execute({ ...maintenanceOf(), key: "key", today, isEmployeeRegistered: true }),
  ).toEqual({ id: maintenanceOf().id, revision: 1 })
  expect(
    await new RecordDetectorMaintenance(unitContext, {
      detectorsRepository: repositoryFake(AlcoholDetectorRepository, detectors()),
      maintenancesRepository: repositoryFake(DetectorMaintenanceRepository, maintenances),
    }).execute({ ...maintenanceOf(), key: "key", today, isEmployeeRegistered: false }),
  ).toMatchObject({ constructor: NotFoundError, code: "employee_not_found" })
  expect(maintenances.saved).toEqual([maintenanceOf().id])
  expect(
    await new RecordDetectorMaintenance(unitContext, {
      detectorsRepository: repositoryFake(AlcoholDetectorRepository, detectors(null)),
      maintenancesRepository: repositoryFake(DetectorMaintenanceRepository, maintenances),
    }).execute({ ...maintenanceOf(), key: "key", today, isEmployeeRegistered: true }),
  ).toMatchObject({ constructor: NotFoundError, code: "alcohol_detector_not_found" })
})

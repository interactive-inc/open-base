import { ConflictError, NotFoundError } from "@open-base/core/lib/errors"
import type { DetectorMaintenanceChangeValue } from "@open-base/core/safety/driving/domain/values/detector-maintenance-change.value"
import type { AlcoholDetectorChangeValue } from "@open-base/core/safety/driving/domain/values/alcohol-detector-change.value"
import type { DrivingLogChangeValue } from "@open-base/core/safety/driving/domain/values/driving-log-change.value"
import type { AlcoholCheckChangeValue } from "@open-base/core/safety/driving/domain/values/alcohol-check-change.value"
import type { DrivingManagerChangeValue } from "@open-base/core/safety/driving/domain/values/driving-manager-change.value"
import { repositoryFake, unitContext } from "@open-base/core/lib/database/context.test-support"
import { AlcoholCheckRepository } from "@open-base/core/safety/driving/infrastructure/repositories/alcohol-check.repository"
import { AlcoholDetectorRepository } from "@open-base/core/safety/driving/infrastructure/repositories/alcohol-detector.repository"
import { DetectorMaintenanceRepository } from "@open-base/core/safety/driving/infrastructure/repositories/detector-maintenance.repository"
import { DrivingLogRepository } from "@open-base/core/safety/driving/infrastructure/repositories/driving-log.repository"
import { DrivingManagerRepository } from "@open-base/core/safety/driving/infrastructure/repositories/driving-manager.repository"
import { IsVehicleRegistered } from "@open-base/core/asset/vehicle/interface/queries/is-vehicle-registered"
import { expect, test } from "vitest"
import { RecordAlcoholCheck } from "@open-base/core/safety/driving/application/record-alcohol-check"
import { RecordDetectorMaintenance } from "@open-base/core/safety/driving/application/record-detector-maintenance"
import { RecordDrivingLog } from "@open-base/core/safety/driving/application/record-driving-log"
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

function port<Snapshot extends { id: string; expected_revision: number }, Key extends string>(
  key: Key,
  state: { current?: Snapshot; replay?: Snapshot } = {},
) {
  const saved: string[] = []
  return {
    saved,
    load: async () => ({
      replay: state.replay ? { snapshot: state.replay, revision: 1 } : null,
      state: state.current
        ? ({ [key]: state.current, revision: 1 } as { [K in Key]: Snapshot } & { revision: number })
        : null,
    }),
    save: async (entity: { id: string; baseRevision: number }) => {
      saved.push(entity.id)
      return { id: entity.id, revision: entity.baseRevision + 1 }
    },
  }
}

const detectors = (detector: Readonly<AlcoholDetectorChangeValue> | null = detectorOf()) => ({
  readState: async () => (detector ? { detector, revision: 1 } : null),
})

const isVehicleRegistered = repositoryFake(IsVehicleRegistered, {
  execute: async (props) => props.id === vehicleId,
})
const noVehicle = repositoryFake(IsVehicleRegistered, { execute: async () => false })

test("酒気帯びの確認は運転者、確認した人、車両を確かめてから残す", async () => {
  const checks = port<AlcoholCheckChangeValue, "check">("check")
  expect(
    await new RecordAlcoholCheck(unitContext, {
      checksRepository: repositoryFake(AlcoholCheckRepository, checks),
      detectorsRepository: repositoryFake(AlcoholDetectorRepository, detectors()),
      isVehicleRegistered,
    }).execute({
      ...checkOf(),
      key: "key",
      today,
      now,
      areEmployeesRegistered: true,
    }),
  ).toEqual({ id: checkOf().id, revision: 1 })
  expect(checks.saved).toEqual([checkOf().id])
  const corrected = port<AlcoholCheckChangeValue, "check">("check", { current: checkOf() })
  await new RecordAlcoholCheck(unitContext, {
    checksRepository: repositoryFake(AlcoholCheckRepository, corrected),
    detectorsRepository: repositoryFake(AlcoholDetectorRepository, detectors()),
    isVehicleRegistered,
  }).execute({
    ...checkOf({
      expected_revision: 1,
      instruction: "Rest first.",
      reason: "Added instruction.",
    }),
    key: "key",
    today,
    now,
    areEmployeesRegistered: true,
  })
  expect(corrected.saved).toEqual([checkOf().id])
})

test("台帳に無い車両、名簿にいない従業員、無い検知器は拒否する", async () => {
  const checks = port<AlcoholCheckChangeValue, "check">("check")
  expect(
    await new RecordAlcoholCheck(unitContext, {
      checksRepository: repositoryFake(AlcoholCheckRepository, checks),
      detectorsRepository: repositoryFake(AlcoholDetectorRepository, detectors()),
      isVehicleRegistered: noVehicle,
    }).execute({ ...checkOf(), key: "key", today, now, areEmployeesRegistered: true }),
  ).toMatchObject({ constructor: NotFoundError, code: "vehicle_not_found" })
  expect(
    await new RecordAlcoholCheck(unitContext, {
      checksRepository: repositoryFake(AlcoholCheckRepository, checks),
      detectorsRepository: repositoryFake(AlcoholDetectorRepository, detectors()),
      isVehicleRegistered,
    }).execute({ ...checkOf(), key: "key", today, now, areEmployeesRegistered: false }),
  ).toMatchObject({ constructor: NotFoundError, code: "employee_not_found" })
  expect(
    await new RecordAlcoholCheck(unitContext, {
      checksRepository: repositoryFake(AlcoholCheckRepository, checks),
      detectorsRepository: repositoryFake(AlcoholDetectorRepository, detectors(null)),
      isVehicleRegistered,
    }).execute({
      ...checkOf(),
      key: "key",
      today,
      now,
      areEmployeesRegistered: true,
    }),
  ).toMatchObject({ constructor: NotFoundError, code: "alcohol_detector_not_found" })
  expect(checks.saved).toEqual([])
})

test("同じ冪等キーの再送は保存済みの版を返し、内容が違えば拒否し、古い版は競合にする", async () => {
  const replay = port<DrivingLogChangeValue, "log">("log", { replay: logOf() })
  expect(
    await new RecordDrivingLog(unitContext, {
      logsRepository: repositoryFake(DrivingLogRepository, replay),
      isVehicleRegistered: noVehicle,
    }).execute({
      ...logOf(),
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
      isVehicleRegistered: noVehicle,
    }).execute({
      ...logOf({ distance_km: 1 }),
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
        port<DrivingLogChangeValue, "log">("log", { current: logOf() }),
      ),
      isVehicleRegistered,
    }).execute({ ...logOf(), key: "key", today, now, isEmployeeRegistered: true }),
  ).toMatchObject({ constructor: ConflictError, code: "catalog_write_conflict" })
})

test("選任は最初の版だけで従業員を確かめる", async () => {
  const managers = port<DrivingManagerChangeValue, "manager">("manager")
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
  const later = port<DrivingManagerChangeValue, "manager">("manager", { current: managerOf() })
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
  const maintenances = port<DetectorMaintenanceChangeValue, "maintenance">("maintenance")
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

import { ConflictError, NotFoundError } from "@open-base/core/lib/errors"
import type { DetectorMaintenanceChangeValue } from "@open-base/core/safety/driving/domain/values/detector-maintenance-change.value"
import type { AlcoholDetectorChangeValue } from "@open-base/core/safety/driving/domain/values/alcohol-detector-change.value"
import type { DrivingLogChangeValue } from "@open-base/core/safety/driving/domain/values/driving-log-change.value"
import type { AlcoholCheckChangeValue } from "@open-base/core/safety/driving/domain/values/alcohol-check-change.value"
import type { DrivingManagerChangeValue } from "@open-base/core/safety/driving/domain/values/driving-manager-change.value"
import {
  fakeWriteEffect,
  repositoryFake,
  unitContext,
} from "@open-base/core/lib/database/context.test-support"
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
  checker,
  detectorOf,
  driver,
  logOf,
  maintenanceOf,
  managerOf,
  now,
  today,
  vehicleId,
} from "@open-base/core/safety/driving/test/driving.test-support"

const guardOf = (name: string) => fakeWriteEffect({ name })

function port<Snapshot extends { id: string; expected_revision: number }, Key extends string>(
  key: Key,
  state: { current?: Snapshot; replay?: Snapshot } = {},
) {
  const saved: Array<readonly object[]> = []
  return {
    saved,
    load: async () => ({
      replay: state.replay ? { snapshot: state.replay, revision: 1 } : null,
      state: state.current
        ? ({ [key]: state.current, revision: 1 } as { [K in Key]: Snapshot } & { revision: number })
        : null,
    }),
    requireRevision: (id: string, revision: number) => guardOf(`${key}:${id}:${revision}`),
    save: async (
      entity: { id: string; baseRevision: number },
      _key: string,
      references: readonly object[],
    ) => {
      saved.push(references)
      return { id: entity.id, revision: entity.baseRevision + 1 }
    },
  }
}

const detectors = (detector: Readonly<AlcoholDetectorChangeValue> | null = detectorOf()) => ({
  readState: async () => (detector ? { detector, revision: 1 } : null),
})

const asked: string[][] = []
const preparation = {
  today,
  now,
  checkEmployees: async (ids: readonly string[]) => {
    asked.push([...ids])
    return [guardOf(`employees:${ids.join(",")}`)]
  },
  checkVehicle: async (id: string) => [guardOf(`vehicle:${id}`)],
}

test("酒気帯びの確認は運転者、確認した人、車両を同じバッチで確かめる", async () => {
  const checks = port<AlcoholCheckChangeValue, "check">("check")
  expect(
    await new RecordAlcoholCheck(unitContext, {
      checksRepository: repositoryFake(AlcoholCheckRepository, checks),
      detectorsRepository: repositoryFake(AlcoholDetectorRepository, detectors()),
      ...preparation,
    }).execute({
      ...checkOf(),
      key: "key",
    }),
  ).toEqual({ id: checkOf().id, revision: 1 })
  expect(checks.saved[0]).toEqual([
    guardOf(`employees:${driver},${checker}`),
    guardOf(`vehicle:${vehicleId}`),
  ])
  const corrected = port<AlcoholCheckChangeValue, "check">("check", { current: checkOf() })
  await new RecordAlcoholCheck(unitContext, {
    checksRepository: repositoryFake(AlcoholCheckRepository, corrected),
    detectorsRepository: repositoryFake(AlcoholDetectorRepository, detectors()),
    ...preparation,
  }).execute({
    ...checkOf({
      expected_revision: 1,
      instruction: "Rest first.",
      reason: "Added instruction.",
    }),
    key: "key",
  })
  expect(corrected.saved[0]?.at(-1)).toEqual(guardOf(`check:${checkOf().id}:1`))
})

test("台帳に無い車両、名簿にいない従業員、無い検知器は拒否する", async () => {
  const checks = port<AlcoholCheckChangeValue, "check">("check")
  expect(
    await new RecordAlcoholCheck(unitContext, {
      checksRepository: repositoryFake(AlcoholCheckRepository, checks),
      detectorsRepository: repositoryFake(AlcoholDetectorRepository, detectors()),
      ...preparation,
      checkVehicle: async () => new NotFoundError("vehicle_not_found"),
    }).execute({ ...checkOf(), key: "key" }),
  ).toMatchObject({ constructor: NotFoundError, code: "vehicle_not_found" })
  expect(
    await new RecordAlcoholCheck(unitContext, {
      checksRepository: repositoryFake(AlcoholCheckRepository, checks),
      detectorsRepository: repositoryFake(AlcoholDetectorRepository, detectors()),
      ...preparation,
      checkEmployees: async () => new NotFoundError("employee_not_found"),
    }).execute({ ...checkOf(), key: "key" }),
  ).toMatchObject({ constructor: NotFoundError, code: "employee_not_found" })
  expect(
    await new RecordAlcoholCheck(unitContext, {
      checksRepository: repositoryFake(AlcoholCheckRepository, checks),
      detectorsRepository: repositoryFake(AlcoholDetectorRepository, detectors(null)),
      ...preparation,
    }).execute({
      ...checkOf(),
      key: "key",
    }),
  ).toMatchObject({ constructor: NotFoundError, code: "alcohol_detector_not_found" })
  expect(checks.saved).toEqual([])
})

test("同じ冪等キーの再送は保存済みの版を返し、内容が違えば拒否し、古い版は競合にする", async () => {
  const replay = port<DrivingLogChangeValue, "log">("log", { replay: logOf() })
  expect(
    await new RecordDrivingLog(unitContext, {
      logsRepository: repositoryFake(DrivingLogRepository, replay),
      ...preparation,
    }).execute({
      ...logOf(),
      key: "key",
    }),
  ).toEqual({
    id: logOf().id,
    revision: 1,
  })
  expect(
    await new RecordDrivingLog(unitContext, {
      logsRepository: repositoryFake(DrivingLogRepository, replay),
      ...preparation,
    }).execute({
      ...logOf({ distance_km: 1 }),
      key: "key",
    }),
  ).toMatchObject({ constructor: ConflictError, code: "idempotency_key_reused" })
  expect(
    await new RecordDrivingLog(unitContext, {
      logsRepository: repositoryFake(
        DrivingLogRepository,
        port<DrivingLogChangeValue, "log">("log", { current: logOf() }),
      ),
      ...preparation,
    }).execute({ ...logOf(), key: "key" }),
  ).toMatchObject({ constructor: ConflictError, code: "catalog_write_conflict" })
})

test("選任は最初の版で従業員を確かめ、訂正では読んだ版を確かめる", async () => {
  asked.length = 0
  const managers = port<DrivingManagerChangeValue, "manager">("manager")
  await new RecordDrivingManager(unitContext, {
    managersRepository: repositoryFake(DrivingManagerRepository, managers),
    ...preparation,
  }).execute({
    ...managerOf(),
    key: "key",
  })
  expect(asked).toEqual([[checker]])
  const later = port<DrivingManagerChangeValue, "manager">("manager", { current: managerOf() })
  await new RecordDrivingManager(unitContext, {
    managersRepository: repositoryFake(DrivingManagerRepository, later),
    ...preparation,
  }).execute({
    ...managerOf({ expected_revision: 1, ends_on: "2027-04-30", reason: "Rotation." }),
    key: "key",
  })
  expect(later.saved[0]).toEqual([guardOf(`manager:${managerOf().id}:1`)])
  expect(asked).toEqual([[checker]])
})

test("点検は台帳にある検知器を指し、行った従業員を確かめる", async () => {
  const maintenances = port<DetectorMaintenanceChangeValue, "maintenance">("maintenance")
  expect(
    await new RecordDetectorMaintenance(unitContext, {
      detectorsRepository: repositoryFake(AlcoholDetectorRepository, detectors()),
      maintenancesRepository: repositoryFake(DetectorMaintenanceRepository, maintenances),
      ...preparation,
    }).execute({ ...maintenanceOf(), key: "key" }),
  ).toEqual({ id: maintenanceOf().id, revision: 1 })
  expect(maintenances.saved[0]).toEqual([guardOf(`employees:${checker}`)])
  expect(
    await new RecordDetectorMaintenance(unitContext, {
      detectorsRepository: repositoryFake(AlcoholDetectorRepository, detectors(null)),
      maintenancesRepository: repositoryFake(DetectorMaintenanceRepository, maintenances),
      ...preparation,
    }).execute({ ...maintenanceOf(), key: "key" }),
  ).toMatchObject({ constructor: NotFoundError, code: "alcohol_detector_not_found" })
})

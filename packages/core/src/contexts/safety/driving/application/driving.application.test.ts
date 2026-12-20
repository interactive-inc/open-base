import { expect, test } from "vitest"
import { recordAlcoholCheck } from "@open-base/core/safety/driving/application/record-alcohol-check"
import { recordDetectorMaintenance } from "@open-base/core/safety/driving/application/record-detector-maintenance"
import { recordDrivingLog } from "@open-base/core/safety/driving/application/record-driving-log"
import { saveDrivingManager } from "@open-base/core/safety/driving/application/save-driving-manager"
import type {
  AlcoholCheck,
  AlcoholDetector,
  DetectorMaintenance,
  DrivingLog,
  DrivingManager,
} from "@open-base/core/safety/driving/domain/driving-command"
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
} from "@open-base/core/safety/driving/domain/driving.test-support"

const guardOf = (name: string) => ({ name }) as unknown as D1PreparedStatement

function port<Snapshot extends { id: string; expected_revision: number }, Key extends string>(
  key: Key,
  state: { current?: Snapshot; replay?: Snapshot } = {},
) {
  const saved: Array<readonly D1PreparedStatement[]> = []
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
      entity: { snapshot: Snapshot },
      _key: string,
      references: readonly D1PreparedStatement[],
    ) => {
      saved.push(references)
      return { id: entity.snapshot.id, revision: entity.snapshot.expected_revision + 1 }
    },
  }
}

const detectors = (detector: AlcoholDetector | null = detectorOf()) => ({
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
  const checks = port<AlcoholCheck, "check">("check")
  expect(
    await recordAlcoholCheck({ checks, detectors: detectors() }, checkOf(), "key", preparation),
  ).toEqual({ id: checkOf().id, revision: 1 })
  expect(checks.saved[0]).toEqual([
    guardOf(`employees:${driver},${checker}`),
    guardOf(`vehicle:${vehicleId}`),
  ])
  const corrected = port<AlcoholCheck, "check">("check", { current: checkOf() })
  await recordAlcoholCheck(
    { checks: corrected, detectors: detectors() },
    checkOf({ expected_revision: 1, instruction: "Rest first.", reason: "Added instruction." }),
    "key",
    preparation,
  )
  expect(corrected.saved[0]?.at(-1)).toEqual(guardOf(`check:${checkOf().id}:1`))
})

test("台帳に無い車両、名簿にいない従業員、無い検知器は拒否する", async () => {
  const checks = port<AlcoholCheck, "check">("check")
  expect(
    await recordAlcoholCheck({ checks, detectors: detectors() }, checkOf(), "key", {
      ...preparation,
      checkVehicle: async () => "vehicle_not_found" as const,
    }),
  ).toBe("vehicle_not_found")
  expect(
    await recordAlcoholCheck({ checks, detectors: detectors() }, checkOf(), "key", {
      ...preparation,
      checkEmployees: async () => "employee_not_found" as const,
    }),
  ).toBe("employee_not_found")
  expect(
    await recordAlcoholCheck({ checks, detectors: detectors(null) }, checkOf(), "key", preparation),
  ).toBe("alcohol_detector_not_found")
  expect(checks.saved).toEqual([])
})

test("同じ冪等キーの再送は保存済みの版を返し、内容が違えば拒否し、古い版は競合にする", async () => {
  const replay = port<DrivingLog, "log">("log", { replay: logOf() })
  expect(await recordDrivingLog({ logs: replay }, logOf(), "key", preparation)).toEqual({
    id: logOf().id,
    revision: 1,
  })
  expect(
    await recordDrivingLog({ logs: replay }, logOf({ distance_km: 1 }), "key", preparation),
  ).toBe("idempotency_key_reused")
  expect(
    await recordDrivingLog(
      { logs: port<DrivingLog, "log">("log", { current: logOf() }) },
      logOf(),
      "key",
      preparation,
    ),
  ).toBe("catalog_write_conflict")
})

test("選任は最初の版で従業員を確かめ、訂正では読んだ版を確かめる", async () => {
  asked.length = 0
  const managers = port<DrivingManager, "manager">("manager")
  await saveDrivingManager({ managers }, managerOf(), "key", preparation)
  expect(asked).toEqual([[checker]])
  const later = port<DrivingManager, "manager">("manager", { current: managerOf() })
  await saveDrivingManager(
    { managers: later },
    managerOf({ expected_revision: 1, ends_on: "2027-04-30", reason: "Rotation." }),
    "key",
    preparation,
  )
  expect(later.saved[0]).toEqual([guardOf(`manager:${managerOf().id}:1`)])
  expect(asked).toEqual([[checker]])
})

test("点検は台帳にある検知器を指し、行った従業員を確かめる", async () => {
  const maintenances = port<DetectorMaintenance, "maintenance">("maintenance")
  expect(
    await recordDetectorMaintenance(
      { detectors: detectors(), maintenances },
      maintenanceOf(),
      "key",
      preparation,
    ),
  ).toEqual({ id: maintenanceOf().id, revision: 1 })
  expect(maintenances.saved[0]).toEqual([guardOf(`employees:${checker}`)])
  expect(
    await recordDetectorMaintenance(
      { detectors: detectors(null), maintenances },
      maintenanceOf(),
      "key",
      preparation,
    ),
  ).toBe("alcohol_detector_not_found")
})

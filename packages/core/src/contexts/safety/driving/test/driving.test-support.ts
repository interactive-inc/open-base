import type { DetectorMaintenanceChangeValue } from "@open-base/core/safety/driving/domain/values/detector-maintenance-change.value"
import { AlcoholDetectorChangeValue } from "@open-base/core/safety/driving/domain/values/alcohol-detector-change.value"
import { DrivingLogChangeValue } from "@open-base/core/safety/driving/domain/values/driving-log-change.value"
import { AlcoholCheckChangeValue } from "@open-base/core/safety/driving/domain/values/alcohol-check-change.value"
import { DrivingManagerChangeValue } from "@open-base/core/safety/driving/domain/values/driving-manager-change.value"
import { DrivingManagerEntity } from "@open-base/core/safety/driving/domain/entities/driving-manager.entity"
import { AlcoholDetectorEntity } from "@open-base/core/safety/driving/domain/entities/alcohol-detector.entity"
import { DrivingLogEntity } from "@open-base/core/safety/driving/domain/entities/driving-log.entity"
import { AlcoholCheckEntity } from "@open-base/core/safety/driving/domain/entities/alcohol-check.entity"

export const today = "2027-04-10"
export const now = new Date("2027-04-10T09:00:00+09:00")
export const driver = "c1c1c1c1-c1c1-4c1c-8c1c-c1c1c1c1c1c1"
export const checker = "c2c2c2c2-c2c2-4c2c-8c2c-c2c2c2c2c2c2"
export const vehicleId = "c3c3c3c3-c3c3-4c3c-8c3c-c3c3c3c3c3c3"
export const detectorId = "c4c4c4c4-c4c4-4c4c-8c4c-c4c4c4c4c4c4"

export function managerOf(
  patch: Partial<DrivingManagerChangeValue> = {},
): Readonly<DrivingManagerChangeValue> {
  return {
    id: "c5c5c5c5-c5c5-4c5c-8c5c-c5c5c5c5c5c5",
    expected_revision: 0,
    role: "manager",
    employee_id: checker,
    home_base: "Invented office",
    starts_on: "2027-04-01",
    ends_on: null,
    appointment_notice: { notified_on: "2027-04-08", reference: "notice-sample-0001" },
    dismissal_notice: null,
    status: "designated",
    reason: null,
    ...patch,
  }
}

export function detectorOf(
  patch: Partial<AlcoholDetectorChangeValue> = {},
): Readonly<AlcoholDetectorChangeValue> {
  return {
    id: detectorId,
    expected_revision: 0,
    label: "Invented detector A",
    home_base: "Invented office",
    status: "in_use",
    reason: null,
    ...patch,
  }
}

export function maintenanceOf(
  patch: Partial<DetectorMaintenanceChangeValue> = {},
): Readonly<DetectorMaintenanceChangeValue> {
  return {
    id: "c6c6c6c6-c6c6-4c6c-8c6c-c6c6c6c6c6c6",
    expected_revision: 0,
    detector_id: detectorId,
    performed_on: "2027-04-09",
    performer_employee_id: checker,
    kind: "negative_check",
    result: "working",
    note: null,
    recorded_on: today,
    status: "recorded",
    reason: null,
    ...patch,
  }
}

export function checkOf(
  patch: Partial<AlcoholCheckChangeValue> = {},
): Readonly<AlcoholCheckChangeValue> {
  return {
    id: "c7c7c7c7-c7c7-4c7c-8c7c-c7c7c7c7c7c7",
    expected_revision: 0,
    phase: "before",
    driver_employee_id: driver,
    checker_employee_id: checker,
    vehicle_id: vehicleId,
    checked_at: "2027-04-10T08:30:00+09:00",
    observation: { method: "in_person", note: null },
    detector: { detector_id: detectorId, result: "absent" },
    instruction: null,
    recorded_on: today,
    status: "recorded",
    reason: null,
    ...patch,
  }
}

export function logOf(patch: Partial<DrivingLogChangeValue> = {}): Readonly<DrivingLogChangeValue> {
  return {
    id: "c8c8c8c8-c8c8-4c8c-8c8c-c8c8c8c8c8c8",
    expected_revision: 0,
    driver_employee_id: driver,
    vehicle_id: vehicleId,
    duty: undefined,
    started_at: "2027-04-10T06:00:00+09:00",
    ended_at: "2027-04-10T08:00:00+09:00",
    distance_km: 42.5,
    note: null,
    recorded_on: today,
    status: "recorded",
    reason: null,
    ...patch,
  }
}

/** 保存して読み戻した版。 */
export const savedManagerOf = (patch: Partial<DrivingManagerChangeValue> = {}) =>
  DrivingManagerEntity.from(new DrivingManagerChangeValue(managerOf(patch)))

/** 保存して読み戻した版。 */
export const savedDetectorOf = (patch: Partial<AlcoholDetectorChangeValue> = {}) =>
  AlcoholDetectorEntity.from(new AlcoholDetectorChangeValue(detectorOf(patch)))

/** 保存して読み戻した版。 */
export const savedLogOf = (patch: Partial<DrivingLogChangeValue> = {}) =>
  DrivingLogEntity.from(new DrivingLogChangeValue(logOf(patch)))

/** 保存して読み戻した版。 */
export const savedCheckOf = (patch: Partial<AlcoholCheckChangeValue> = {}) =>
  AlcoholCheckEntity.from(new AlcoholCheckChangeValue(checkOf(patch)))

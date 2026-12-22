import { ConflictError, NotFoundError } from "@open-base/core/lib/errors"
import { expect, test } from "vitest"
import { AlcoholDetectorEntity } from "@open-base/core/safety/driving/domain/entities/alcohol-detector.entity"
import { DetectorMaintenanceEntity } from "@open-base/core/safety/driving/domain/entities/detector-maintenance.entity"
import {
  detectorOf,
  maintenanceOf,
  today,
} from "@open-base/core/safety/driving/test/driving.test-support"

const context = { today, detector: detectorOf() }

test("検知器は使用中で始め、使わなくなった検知器には版を足さない", () => {
  expect(AlcoholDetectorEntity.change(null, detectorOf())).toBeInstanceOf(AlcoholDetectorEntity)
  expect(AlcoholDetectorEntity.change(null, detectorOf({ status: "retired" }))).toMatchObject({
    constructor: ConflictError,
    code: "alcohol_detector_first_revision_invalid",
  })
  const retired = detectorOf({ expected_revision: 1, status: "retired", reason: "Broken." })
  expect(AlcoholDetectorEntity.change(detectorOf(), retired)).toBeInstanceOf(AlcoholDetectorEntity)
  expect(
    AlcoholDetectorEntity.change(retired, detectorOf({ expected_revision: 2, reason: "x" })),
  ).toMatchObject({ constructor: ConflictError, code: "alcohol_detector_retired" })
})

test("点検は台帳にある検知器を指し、動かなかった結果もそのまま残す", () => {
  expect(DetectorMaintenanceEntity.change(null, maintenanceOf(), context)).toBeInstanceOf(
    DetectorMaintenanceEntity,
  )
  expect(
    DetectorMaintenanceEntity.change(null, maintenanceOf({ result: "not_working" }), context),
  ).toBeInstanceOf(DetectorMaintenanceEntity)
  expect(
    DetectorMaintenanceEntity.change(null, maintenanceOf(), { today, detector: null }),
  ).toMatchObject({ constructor: NotFoundError, code: "alcohol_detector_not_found" })
  expect(
    DetectorMaintenanceEntity.change(null, maintenanceOf({ performed_on: "2027-04-11" }), context),
  ).toMatchObject({ constructor: ConflictError, code: "detector_maintenance_in_future" })
})

test("検知器は変えず、取り消した記録には版を足さない", () => {
  const first = maintenanceOf()
  expect(
    DetectorMaintenanceEntity.change(
      first,
      maintenanceOf({ expected_revision: 1, detector_id: crypto.randomUUID(), reason: "x" }),
      context,
    ),
  ).toMatchObject({ constructor: ConflictError, code: "detector_maintenance_detector_fixed" })
  const voided = maintenanceOf({ expected_revision: 1, status: "voided", reason: "Duplicate." })
  expect(DetectorMaintenanceEntity.change(first, voided, context)).toBeInstanceOf(
    DetectorMaintenanceEntity,
  )
  expect(
    DetectorMaintenanceEntity.change(
      voided,
      maintenanceOf({ expected_revision: 2, reason: "x" }),
      context,
    ),
  ).toMatchObject({ constructor: ConflictError, code: "detector_maintenance_voided" })
})

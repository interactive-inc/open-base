import { ConflictError, NotFoundError } from "@open-base/core/lib/errors"
import { expect, test } from "vitest"
import { AlcoholDetectorEntity } from "@open-base/core/safety/driving/domain/entities/alcohol-detector.entity"
import { DetectorMaintenanceEntity } from "@open-base/core/safety/driving/domain/entities/detector-maintenance.entity"
import {
  detectorOf,
  savedDetectorOf,
  maintenanceOf,
  today,
} from "@open-base/core/safety/driving/test/driving.test-support"
import { AlcoholDetectorChangeValue } from "@open-base/core/safety/driving/domain/values/alcohol-detector-change.value"
import { DetectorMaintenanceChangeValue } from "@open-base/core/safety/driving/domain/values/detector-maintenance-change.value"

/** 前の版があれば次の版を、無ければ最初の版を記録する。 */
function changeAlcoholDetector(
  previous: AlcoholDetectorChangeValue | null,
  input: AlcoholDetectorChangeValue,
) {
  const command = new AlcoholDetectorChangeValue(input)

  return previous
    ? AlcoholDetectorEntity.from(new AlcoholDetectorChangeValue(previous)).change(command)
    : AlcoholDetectorEntity.open(command)
}

/** 前の版があれば次の版を、無ければ最初の版を記録する。 */
function changeDetectorMaintenance(
  previous: DetectorMaintenanceChangeValue | null,
  input: DetectorMaintenanceChangeValue,
  context: Parameters<typeof DetectorMaintenanceEntity.open>[1],
) {
  const command = new DetectorMaintenanceChangeValue(input)

  return previous
    ? DetectorMaintenanceEntity.from(new DetectorMaintenanceChangeValue(previous)).change(
        command,
        context,
      )
    : DetectorMaintenanceEntity.open(command, context)
}

const context = { today, detector: savedDetectorOf() }

test("検知器は使用中で始め、使わなくなった検知器には版を足さない", () => {
  expect(changeAlcoholDetector(null, detectorOf())).toBeInstanceOf(AlcoholDetectorEntity)
  expect(changeAlcoholDetector(null, detectorOf({ status: "retired" }))).toMatchObject({
    constructor: ConflictError,
    code: "alcohol_detector_first_revision_invalid",
  })
  const retired = detectorOf({ expected_revision: 1, status: "retired", reason: "Broken." })
  expect(changeAlcoholDetector(detectorOf(), retired)).toBeInstanceOf(AlcoholDetectorEntity)
  expect(
    changeAlcoholDetector(retired, detectorOf({ expected_revision: 2, reason: "x" })),
  ).toMatchObject({ constructor: ConflictError, code: "alcohol_detector_retired" })
})

test("点検は台帳にある検知器を指し、動かなかった結果もそのまま残す", () => {
  expect(changeDetectorMaintenance(null, maintenanceOf(), context)).toBeInstanceOf(
    DetectorMaintenanceEntity,
  )
  expect(
    changeDetectorMaintenance(null, maintenanceOf({ result: "not_working" }), context),
  ).toBeInstanceOf(DetectorMaintenanceEntity)
  expect(changeDetectorMaintenance(null, maintenanceOf(), { today, detector: null })).toMatchObject(
    { constructor: NotFoundError, code: "alcohol_detector_not_found" },
  )
  expect(
    changeDetectorMaintenance(null, maintenanceOf({ performed_on: "2027-04-11" }), context),
  ).toMatchObject({ constructor: ConflictError, code: "detector_maintenance_in_future" })
})

test("検知器は変えず、取り消した記録には版を足さない", () => {
  const first = maintenanceOf()
  expect(
    changeDetectorMaintenance(
      first,
      maintenanceOf({ expected_revision: 1, detector_id: crypto.randomUUID(), reason: "x" }),
      context,
    ),
  ).toMatchObject({ constructor: ConflictError, code: "detector_maintenance_detector_fixed" })
  const voided = maintenanceOf({ expected_revision: 1, status: "voided", reason: "Duplicate." })
  expect(changeDetectorMaintenance(first, voided, context)).toBeInstanceOf(
    DetectorMaintenanceEntity,
  )
  expect(
    changeDetectorMaintenance(
      voided,
      maintenanceOf({ expected_revision: 2, reason: "x" }),
      context,
    ),
  ).toMatchObject({ constructor: ConflictError, code: "detector_maintenance_voided" })
})

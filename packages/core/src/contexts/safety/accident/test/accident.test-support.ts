import { AccidentChangeValue } from "@open-base/core/safety/accident/domain/values/accident-change.value"
import type { AccidentReportChangeValue } from "@open-base/core/safety/accident/domain/values/accident-report-change.value"
import { AccidentEntity } from "@open-base/core/safety/accident/domain/entities/accident.entity"

export const today = "2027-04-10"
export const injured = "b1b1b1b1-b1b1-4b1b-8b1b-b1b1b1b1b1b1"
export const accidentId = "b2b2b2b2-b2b2-4b2b-8b2b-b2b2b2b2b2b2"

/** 架空の災害。傷病の詳細は持たない。 */
export function accidentOf(
  patch: Partial<AccidentChangeValue> = {},
): Readonly<AccidentChangeValue> {
  return {
    id: accidentId,
    expected_revision: 0,
    employee_id: injured,
    occurred_at: "2027-02-15T10:00:00+09:00",
    place: "Invented storage room",
    circumstances: "An invented account of a fall.",
    outcome: "absence",
    absence_days: 2,
    document: null,
    recorded_on: today,
    status: "recorded",
    reason: null,
    ...patch,
  }
}

export function reportOf(
  patch: Partial<AccidentReportChangeValue> = {},
): Readonly<AccidentReportChangeValue> {
  return {
    id: "b3b3b3b3-b3b3-4b3b-8b3b-b3b3b3b3b3b3",
    expected_revision: 0,
    kind: "quarterly",
    accident_ids: [accidentId],
    quarter: { year: 2027, quarter: 1 },
    submitted_on: "2027-04-09",
    reference: "Invented receipt reference",
    document: null,
    recorded_on: today,
    status: "recorded",
    reason: null,
    ...patch,
  }
}

/** 保存して読み戻した版。 */
export const savedAccidentOf = (patch: Partial<AccidentChangeValue> = {}) =>
  AccidentEntity.from(new AccidentChangeValue(accidentOf(patch)))

import { latestVisiblePeriods } from "@open-base/core/company/workforce/domain/definitions/latest-visible-periods.definition"
import type { LifecycleSchedule } from "@open-base/core/company/kernel/domain/definitions/lifecycle-schedule.definition"

/**
 * 各系列を最新リビジョン・void 除去・決定的な順序に正規化する。
 */
export function normalizeLifecycleSchedule(schedule: LifecycleSchedule): LifecycleSchedule {
  return {
    employments: latestVisiblePeriods(schedule.employments),
    statuses: latestVisiblePeriods(schedule.statuses),
    assignments: latestVisiblePeriods(schedule.assignments),
    responsibilities: latestVisiblePeriods(schedule.responsibilities),
  }
}

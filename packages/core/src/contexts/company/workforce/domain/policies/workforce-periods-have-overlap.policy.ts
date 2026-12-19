import { workforcePeriodsOverlap } from "@open-base/core/company/workforce/domain/policies/workforce-periods-overlap.policy"
import type { WorkforcePeriodVersion } from "@open-base/core/company/workforce/domain/definitions/workforce-schedule.definition"

export function workforcePeriodsHaveOverlap<TPeriod extends WorkforcePeriodVersion>(
  periods: ReadonlyArray<TPeriod>,
): boolean {
  return periods.some((left, index) =>
    periods.slice(index + 1).some((right) => workforcePeriodsOverlap(left, right)),
  )
}

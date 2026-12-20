import type { HalfOpenPeriod } from "@open-base/core/lib/period/half-open-period"

/** 隣接する期間をつなぎ、対象期間の途中に空白がないことを確認する。 */
export function periodsContainPeriod(
  periods: ReadonlyArray<HalfOpenPeriod>,
  target: HalfOpenPeriod,
): boolean {
  if (target.endsOn !== null && target.endsOn <= target.startsOn) return false
  const coveredUntil = periods
    .toSorted((left, right) => left.startsOn.localeCompare(right.startsOn))
    .reduce<string | null>((covered, period) => {
      if (covered === null || period.startsOn > covered) return covered
      if (period.endsOn === null) return null
      return period.endsOn > covered ? period.endsOn : covered
    }, target.startsOn)
  return coveredUntil === null || (target.endsOn !== null && coveredUntil >= target.endsOn)
}

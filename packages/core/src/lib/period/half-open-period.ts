/** 開始日を含み、終了日を含まない期間。終了日が null なら無期限。 */
export type HalfOpenPeriod = Readonly<{ startsOn: string; endsOn: string | null }>

/** 期間に日付が含まれるか判定する。 */
export function periodContainsDate(period: HalfOpenPeriod, date: string): boolean {
  return period.startsOn <= date && (period.endsOn === null || date < period.endsOn)
}

/** 二つの期間が重なるか判定する。境界の共有は重なりではない。 */
export function periodsOverlap(left: HalfOpenPeriod, right: HalfOpenPeriod): boolean {
  return (
    (right.endsOn === null || left.startsOn < right.endsOn) &&
    (left.endsOn === null || right.startsOn < left.endsOn)
  )
}

/** 期間の並びに、重なる組が一つでもあるか判定する。 */
export function periodsHaveOverlap(periods: ReadonlyArray<HalfOpenPeriod>): boolean {
  return periods.some((left, index) =>
    periods.slice(index + 1).some((right) => periodsOverlap(left, right)),
  )
}

/** 外側の期間が内側の期間をすべて含むか判定する。 */
export function periodContainsPeriod(outer: HalfOpenPeriod, inner: HalfOpenPeriod): boolean {
  return (
    outer.startsOn <= inner.startsOn &&
    (outer.endsOn === null || (inner.endsOn !== null && inner.endsOn <= outer.endsOn))
  )
}

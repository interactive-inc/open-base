type Props = Readonly<{ startsOn: string; endsOn: string | null }>

/** 開始日を含み、終了日を含まない期間。終了日が null なら無期限。 */
export class HalfOpenPeriod {
  readonly startsOn: string
  readonly endsOn: string | null

  constructor(props: Props) {
    this.startsOn = props.startsOn
    this.endsOn = props.endsOn
    Object.freeze(this)
  }

  /** 期間の並びに、重なる組が一つでもあるか判定する。 */
  static haveOverlap(periods: ReadonlyArray<Props>): boolean {
    return periods.some((left, index) => {
      const period = new HalfOpenPeriod(left)

      return periods.slice(index + 1).some((right) => period.overlaps(right))
    })
  }

  /** 日付が含まれるか判定する。 */
  containsDate(date: string): boolean {
    return this.startsOn <= date && (this.endsOn === null || date < this.endsOn)
  }

  /** 別の期間と重なるか判定する。境界の共有は重なりではない。 */
  overlaps(other: Props): boolean {
    return (
      (other.endsOn === null || this.startsOn < other.endsOn) &&
      (this.endsOn === null || other.startsOn < this.endsOn)
    )
  }

  /** 別の期間をすべて含むか判定する。 */
  contains(inner: Props): boolean {
    return (
      this.startsOn <= inner.startsOn &&
      (this.endsOn === null || (inner.endsOn !== null && inner.endsOn <= this.endsOn))
    )
  }

  /** 隣接する期間をつなぎ、この期間の途中に空白がないことを確認する。空の期間は覆われない。 */
  isCoveredBy(periods: ReadonlyArray<Props>): boolean {
    if (this.endsOn !== null && this.endsOn <= this.startsOn) {
      return false
    }

    const coveredUntil = periods
      .toSorted((left, right) => left.startsOn.localeCompare(right.startsOn))
      .reduce<string | null>((covered, period) => {
        if (covered === null || period.startsOn > covered) {
          return covered
        }

        if (period.endsOn === null) {
          return null
        }

        return period.endsOn > covered ? period.endsOn : covered
      }, this.startsOn)

    return coveredUntil === null || (this.endsOn !== null && coveredUntil >= this.endsOn)
  }
}

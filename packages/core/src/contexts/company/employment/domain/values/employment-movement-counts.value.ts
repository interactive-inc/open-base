type Period = Readonly<{ startsOn: string; endsOn: string | null }>
type Props = Readonly<{
  from: string
  through: string
  periodsByEmployee: Iterable<ReadonlyArray<Period>>
}>

/** 一人の兼務、連続した契約や更新を一続きの在籍として数える。集計の両端の日を含む。 */
export class EmploymentMovementCountsValue {
  readonly joinCount: number
  readonly retireCount: number

  constructor(props: Props) {
    let joinCount = 0
    let retireCount = 0

    for (const periods of props.periodsByEmployee) {
      const merged: Period[] = []

      for (const period of periods.toSorted((left, right) =>
        left.startsOn.localeCompare(right.startsOn),
      )) {
        const previous = merged.at(-1)

        if (
          previous === undefined ||
          (previous.endsOn !== null && previous.endsOn < period.startsOn)
        ) {
          merged.push(period)

          continue
        }

        const endsOn =
          previous.endsOn === null || period.endsOn === null
            ? null
            : previous.endsOn > period.endsOn
              ? previous.endsOn
              : period.endsOn

        merged[merged.length - 1] = { startsOn: previous.startsOn, endsOn }
      }

      for (const period of merged) {
        if (props.from <= period.startsOn && period.startsOn <= props.through) {
          joinCount += 1
        }

        if (period.endsOn === null) {
          continue
        }

        // 雇用期間の終了境界は最終在籍日（退職日）の翌日。
        const retiredOn = new Date(Date.parse(`${period.endsOn}T00:00:00.000Z`) - 86_400_000)
          .toISOString()
          .slice(0, 10)

        if (props.from <= retiredOn && retiredOn <= props.through) {
          retireCount += 1
        }
      }
    }

    this.joinCount = joinCount
    this.retireCount = retireCount
    Object.freeze(this)
  }
}

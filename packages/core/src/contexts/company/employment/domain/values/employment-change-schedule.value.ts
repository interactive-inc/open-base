type Term<Day extends string> = Readonly<{ startsOn: Day; endsOn: Day | null }>
type Version<Day extends string> = Readonly<{ effectiveFrom: Day; effectiveTo: Day | null }>
type Status<Day extends string> = Term<Day> & Readonly<{ status: "active" | "leave" }>
type Input<Day extends string, V extends Version<Day>> = Readonly<{
  employment: Term<Day> & { readonly isVoid: boolean }
  versions: ReadonlyArray<V>
  statuses: ReadonlyArray<Status<Day>>
}>
type Entry<Day extends string, V> = Readonly<{
  current: V | undefined
  effectiveFrom: Day
  effectiveTo: Day | null
  state: "void" | "active"
  status: "TERMINATED" | "ON_LEAVE" | "ACTIVE"
}>
type Props<Change> = Readonly<{ entries: ReadonlyArray<Change> }>

/** 発効日ごとに選定済みの版と訂正後の在籍・休職期間を、開始日と終了日の順に一度ずつ読む。 */
export class EmploymentChangeScheduleValue<Change extends Entry<string, unknown>> {
  readonly entries

  private constructor(props: Props<Change>) {
    this.entries = Object.freeze(props.entries)
    Object.freeze(this)
  }

  static create<Day extends string, V extends Version<Day>>(
    input: Input<Day, V>,
  ): EmploymentChangeScheduleValue<Entry<Day, V>> | null {
    const days = new Set<Day>([input.employment.startsOn])
    const versions = new Map<Day, V>()

    if (input.employment.endsOn !== null) {
      days.add(input.employment.endsOn)
    }

    for (const version of input.versions) {
      versions.set(version.effectiveFrom, version)
      days.add(version.effectiveFrom)

      if (version.effectiveTo !== null) {
        days.add(version.effectiveTo)
      }
    }

    const statuses = input.statuses.toSorted((a, b) => a.startsOn.localeCompare(b.startsOn))

    for (const status of statuses) {
      days.add(status.startsOn)

      if (status.endsOn !== null) {
        days.add(status.endsOn)
      }
    }

    const boundaries = [...days].sort()
    const entries: Entry<Day, V>[] = []
    let current: V | undefined
    let position = 0

    for (const point of boundaries.entries()) {
      const day = point[1]

      current = versions.get(day) ?? current

      const isVoid = input.employment.isVoid || day < input.employment.startsOn
      let status: Entry<Day, V>["status"] = "TERMINATED"

      if (!isVoid && (input.employment.endsOn === null || day < input.employment.endsOn)) {
        let period = statuses[position]

        while (period !== undefined && period.endsOn !== null && period.endsOn <= day) {
          position += 1
          period = statuses[position]
        }

        const next = statuses[position + 1]

        // 同じ日に二つの状態がある場合も、空白がある場合も変更を作らない。
        if (
          period === undefined ||
          period.startsOn > day ||
          (next !== undefined && next.startsOn <= day)
        ) {
          return null
        }

        status = period.status === "leave" ? "ON_LEAVE" : "ACTIVE"
      }

      entries.push(
        Object.freeze({
          current,
          effectiveFrom: day,
          effectiveTo: boundaries[point[0] + 1] ?? null,
          state: isVoid ? "void" : "active",
          status,
        }),
      )
    }

    return new EmploymentChangeScheduleValue({ entries })
  }
}

import { CompanyResourceValidationError } from "@open-base/core/company/kernel/domain/errors"

type Version<Day extends string> = Readonly<{
  state: "active" | "void"
  effectiveFrom: Day
  effectiveTo: Day | null
  attributes: Readonly<Record<string, unknown>>
}>
type StatusPeriod<Day extends string> = Readonly<{
  startsOn: Day
  endsOn: Day | null
  status: "active" | "leave"
}>
type Props<Day extends string> = Readonly<{ periods: ReadonlyArray<StatusPeriod<Day>> }>

/** 発効日順に選んだ一つの雇用の版を、空白のない在籍・休職の期間にまとめる。 */
export class EmploymentStatusPeriodsValue<Day extends string> {
  readonly periods: ReadonlyArray<StatusPeriod<Day>>

  private constructor(props: Props<Day>) {
    this.periods = Object.freeze(props.periods.map((period) => Object.freeze(period)))
    Object.freeze(this)
  }

  static create<Day extends string>(
    effective: ReadonlyArray<Version<Day>>,
  ): EmploymentStatusPeriodsValue<Day> | CompanyResourceValidationError {
    const periods: StatusPeriod<Day>[] = []

    for (const entry of effective.entries()) {
      const resource = entry[1]
      const status = resource.attributes["status"]

      if (resource.state === "void") {
        continue
      }

      if (status === "TERMINATED") {
        if (periods.length === 0) {
          return new CompanyResourceValidationError("invalid_retirement_period")
        }

        continue
      }

      if (status !== "ACTIVE" && status !== "ON_LEAVE") {
        return new CompanyResourceValidationError("invalid_resource")
      }

      const nextStart = effective[entry[0] + 1]?.effectiveFrom ?? null

      const endsOn =
        nextStart !== null && (resource.effectiveTo === null || nextStart < resource.effectiveTo)
          ? nextStart
          : resource.effectiveTo

      const previous = periods.at(-1)

      if (previous !== undefined && previous.endsOn !== resource.effectiveFrom) {
        return new CompanyResourceValidationError("invalid_period")
      }

      const currentStatus = status === "ACTIVE" ? "active" : "leave"

      if (previous !== undefined && previous.status === currentStatus) {
        periods[periods.length - 1] = { ...previous, endsOn }

        continue
      }

      periods.push({ startsOn: resource.effectiveFrom, endsOn, status: currentStatus })
    }

    return new EmploymentStatusPeriodsValue({ periods })
  }
}

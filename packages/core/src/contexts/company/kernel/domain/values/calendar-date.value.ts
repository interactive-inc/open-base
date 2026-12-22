import {
  InvalidBusinessDateError,
  InvalidCalendarDateError,
} from "@open-base/core/company/kernel/domain/errors"

declare const calendarDateBrand: unique symbol

export type CalendarDate = string & { readonly [calendarDateBrand]: true }

type Props = Readonly<{ date: CalendarDate }>

export class CalendarDateValue {
  readonly date: CalendarDate

  private constructor(props: Props) {
    this.date = props.date
    Object.freeze(this)
  }

  private static daysInMonth(year: number, month: number): number {
    const leapYear = year % 400 === 0 || (year % 4 === 0 && year % 100 !== 0)

    return [31, leapYear ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31][month - 1] ?? 0
  }

  /** YYYY-MM-DDの実在する暦日だけを受理する。時刻・timezoneへ依存しない。 */
  static isValid(this: void, value: string): value is CalendarDate {
    const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value)

    if (match === null) {
      return false
    }

    const year = Number(match[1])
    const month = Number(match[2])
    const day = Number(match[3])

    if (year < 1 || month < 1 || month > 12 || day < 1) {
      return false
    }

    return day <= CalendarDateValue.daysInMonth(year, month)
  }

  static create(value: string): CalendarDateValue | InvalidBusinessDateError {
    if (!CalendarDateValue.isValid(value)) {
      return new InvalidBusinessDateError()
    }

    return new CalendarDateValue({ date: value })
  }

  /** YYYY-MM-DD の翌暦日を UTC 基準で返す。 */
  next(): CalendarDate | InvalidBusinessDateError {
    const date = new Date(`${this.date}T00:00:00.000Z`)

    date.setUTCDate(date.getUTCDate() + 1)

    try {
      const result = date.toISOString().slice(0, 10)

      return CalendarDateValue.isValid(result) ? result : new InvalidBusinessDateError()
    } catch (error) {
      return new InvalidBusinessDateError({ cause: error })
    }
  }

  static restore(value: string): CalendarDate {
    if (!CalendarDateValue.isValid(value)) {
      throw new InvalidCalendarDateError()
    }

    return value
  }
}

import { ConflictError } from "@open-base/core/lib/errors"
import { CalendarRevisionConflictError } from "@open-base/core/company/calendar/domain/errors"
import type { CompanyCalendarChangeValue } from "@open-base/core/company/calendar/domain/values/company-calendar-change.value"

type Props = Readonly<{ version: CompanyCalendarChangeValue }>

/** 会社の一つの年の休業日の暦。年は最初の版から変えない。 */
export class CompanyCalendarEntity {
  readonly version

  constructor(props: Props) {
    this.version = props.version
    Object.freeze(this)
  }

  /** 最初の版。 */
  static open(command: CompanyCalendarChangeValue) {
    if (command.expected_revision !== 0) {
      return new CalendarRevisionConflictError()
    }

    return new CompanyCalendarEntity({ version: command })
  }

  get id() {
    return this.version.id
  }

  get revision() {
    return this.version.revision
  }

  /** 次の版。年を変えると、前の年の暦が消えて別の年に置き換わるので断る。 */
  change(command: CompanyCalendarChangeValue) {
    if (command.id !== this.id || command.expected_revision !== this.revision) {
      return new CalendarRevisionConflictError()
    }

    if (command.year !== this.version.year) {
      return new ConflictError("calendar_year_fixed")
    }

    return new CompanyCalendarEntity({ version: command })
  }
}

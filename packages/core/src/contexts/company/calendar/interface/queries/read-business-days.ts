import type { Context } from "@open-base/core/lib/database/execution-context"
import { CalendarNotFoundError } from "@open-base/core/company/calendar/domain/errors"
import { CompanyCalendarRepository } from "@open-base/core/company/calendar/infrastructure/repositories/company-calendar.repository"

type Props = Readonly<{ from: string; to: string }>

/**
 * `from` から `to` まで（両端を含む）で会社が開いている日を、早い順に返す。何日あるかと何日目かは、返した日から数える。
 * 期間のどれかの年に暦が無ければ、その年を空にも推測にもせず `calendar_not_found` を返す。
 */
export class ReadBusinessDays {
  constructor(private readonly c: Context) {
    Object.freeze(this)
  }

  async execute(props: Props): Promise<ReadonlyArray<string> | CalendarNotFoundError> {
    const firstYear = Number(props.from.slice(0, 4))
    const lastYear = Number(props.to.slice(0, 4))
    const repository = new CompanyCalendarRepository(this.c)
    const calendars = await repository.findBetweenYears(firstYear, lastYear)

    if (calendars.length < lastYear - firstYear + 1) {
      return new CalendarNotFoundError()
    }

    return calendars.flatMap((calendar) => calendar.version.openDatesBetween(props.from, props.to))
  }
}

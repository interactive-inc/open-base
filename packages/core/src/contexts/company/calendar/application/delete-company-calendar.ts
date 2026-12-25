import { ApplicationError, NotFoundError } from "@open-base/core/lib/errors"
import type { CompanyCalendarRepository } from "@open-base/core/company/calendar/infrastructure/repositories/company-calendar.repository"
import type { Context } from "@open-base/core/lib/database/execution-context"
import {
  CalendarNotFoundError,
  CalendarRevisionConflictError,
} from "@open-base/core/company/calendar/domain/errors"
import { RevisionToDelete } from "@open-base/core/lib/validation/revision-to-delete"

type Deps = Readonly<{
  companyCalendarRepository: CompanyCalendarRepository
}>

type Props = Readonly<{ id: string; expected_revision: number }>

/** 休業日の暦を全ての版ごと消す。読んだ最新の版を前提にする。再送は無い暦として返す。 */
export class DeleteCompanyCalendar {
  constructor(
    private readonly c: Context,
    private readonly deps: Deps,
  ) {
    Object.freeze(this)
  }

  async execute(props: Props) {
    const result = await this.deps.companyCalendarRepository.delete(new RevisionToDelete(props))

    if (result instanceof NotFoundError) {
      return new CalendarNotFoundError({ cause: result })
    }

    if (result instanceof ApplicationError) {
      return new CalendarRevisionConflictError({ cause: result })
    }

    return result
  }
}

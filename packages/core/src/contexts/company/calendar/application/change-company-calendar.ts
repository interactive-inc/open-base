import { ApplicationError, ConflictError } from "@open-base/core/lib/errors"
import type { CompanyCalendarRepository } from "@open-base/core/company/calendar/infrastructure/repositories/company-calendar.repository"
import type { Context } from "@open-base/core/lib/database/execution-context"
import { CompanyCalendarEntity } from "@open-base/core/company/calendar/domain/entities/company-calendar.entity"
import { CompanyCalendarChangeValue } from "@open-base/core/company/calendar/domain/values/company-calendar-change.value"

type Deps = Readonly<{
  companyCalendarRepository: CompanyCalendarRepository
}>

type Props = Readonly<{
  id: string
  expected_revision: number
  year: number
  closed_weekdays: ReadonlyArray<number>
  days: ReadonlyArray<Readonly<{ date: string; kind: "closed" | "open"; name: string }>>
  reason?: string | undefined
  key: string
}>

/**
 * 休業日の暦の版を一つ足す。暦は一つの年に一つだけ持つ。同じ冪等キーの再送は保存済みの版を返し、内容が違えば拒否する。
 */
export class ChangeCompanyCalendar {
  constructor(
    private readonly c: Context,
    private readonly deps: Deps,
  ) {
    Object.freeze(this)
  }

  async execute(props: Props) {
    const command = new CompanyCalendarChangeValue({
      id: props.id,
      expected_revision: props.expected_revision,
      year: props.year,
      closed_weekdays: props.closed_weekdays,
      days: props.days,
      reason: props.reason,
    })

    const loaded = await this.deps.companyCalendarRepository.load(props.id, props.key)

    if (loaded.replay) {
      return loaded.replay.version.equals(command)
        ? { id: loaded.replay.id, revision: loaded.replay.revision }
        : new ConflictError("idempotency_key_reused")
    }

    const calendar = loaded.latest
      ? loaded.latest.change(command)
      : CompanyCalendarEntity.open(command)

    if (calendar instanceof ApplicationError) {
      return calendar
    }

    if (await this.deps.companyCalendarRepository.isYearTaken(props.id, props.year)) {
      return new ConflictError("calendar_year_taken")
    }

    return this.deps.companyCalendarRepository.save(calendar, props.key)
  }
}

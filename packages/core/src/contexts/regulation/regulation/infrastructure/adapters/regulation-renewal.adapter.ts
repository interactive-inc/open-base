import type { Context } from "@open-base/core/lib/database/execution-context"
import { CalendarDateValue } from "@open-base/core/company/kernel/domain/values/calendar-date.value"
import { EmployeeDirectory } from "@open-base/core/company/workforce/interface/operations/employee-directory"
import { PrepareSystemNotification } from "@open-base/core/messaging/notification/interface/operations/prepare-system-notification"
import { ReadCompanyAccountEmployeeLinks } from "@open-base/core/company/profile/interface/queries/read-company-account-employee-links"

export class RegulationRenewalAdapter {
  constructor(private readonly c: Context) {}
  async allActiveOn(employeeIds: readonly string[], day: string) {
    const employees = new EmployeeDirectory(this.c)

    return employees.allActiveOn(employeeIds, CalendarDateValue.restore(day))
  }

  async recipient(employeeId: string, day: string): Promise<string | Error | null> {
    const today = CalendarDateValue.restore(day)
    const employees = new EmployeeDirectory(this.c)
    const active = await employees.activeOn([employeeId], today)

    if (!active.has(employeeId)) {
      return null
    }

    const directory = new ReadCompanyAccountEmployeeLinks(this.c)
    const links = await directory.findMany({ employeeIds: [employeeId], asOf: today })

    if (links instanceof Error) {
      return links
    }

    return links.find((link) => link.employeeId === employeeId)?.accountId ?? null
  }

  notify(
    input: Readonly<{
      regulationId: string
      eventId: string
      title: string
      accountId: string
      now: Date
    }>,
  ) {
    return new PrepareSystemNotification(this.c).execute({
      recipientAccountIds: [input.accountId],
      kind: "regulation:renewal_reminded",
      // 規程の題名は改行やタブを含めるが、通知の題名は制御文字を受け付けない。
      title: input.title.replace(/\p{Cc}+/gu, " "),
      source: { type: "governance:regulation", id: input.regulationId },
      publicationKey: `regulation:${input.regulationId}:reminder:${input.eventId}`,
      createdAt: input.now,
    })
  }
}

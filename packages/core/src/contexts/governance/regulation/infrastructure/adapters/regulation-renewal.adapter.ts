import type { Context } from "@open-base/core/lib/database/execution-context"
import { CalendarDateValue } from "@open-base/core/company/kernel/domain/values/calendar-date.value"
import { EmployeeDirectory } from "@open-base/core/company/workforce/interface/operations/employee-directory"
import { SystemNotificationPublicationBatch } from "@open-base/core/system/notification/interface/operations/system-notification-publication-batch"
import { ReadCompanyAccountEmployeeLinks } from "@open-base/core/company/profile/interface/queries/read-company-account-employee-links"

export class RegulationRenewalAdapter {
  constructor(private readonly c: Context) {}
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
    const batch = new SystemNotificationPublicationBatch(this.c)

    const statements = batch.execute({
      inputs: [
        {
          message: {
            id: this.c.var.uuid(),
            kind: "regulation:renewal_reminded",
            // 規程の題名は改行やタブを含めるが、通知の題名は制御文字を受け付けない。
            title: input.title.replace(/\p{Cc}+/gu, " "),
            body: null,
            source: { type: "governance:regulation", id: input.regulationId },
            action: null,
            resourceScope: null,
            priority: "normal",
            publicationKey: `regulation:${input.regulationId}:reminder:${input.eventId}`,
            createdAt: input.now,
          },
          deliveries: [
            {
              id: this.c.var.uuid(),
              recipientAccountId: input.accountId,
              deliveredAt: input.now,
            },
          ],
        },
      ],
    })

    return statements
  }
}

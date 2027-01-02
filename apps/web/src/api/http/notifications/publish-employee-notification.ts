import type { Context } from "@open-base/core/lib/database/execution-context"
import type { CompanySessionValue } from "@open-base/core/company/workforce/domain/values/company-session.value"
import { ApplicationError, NotFoundError, UnexpectedError } from "@open-base/core/lib/errors"
import { ReadAccountEmployeeLink } from "@open-base/core/company/profile/interface/queries/read-account-employee-link"
import { ResolveAccountEmployeeLink } from "@open-base/core/company/profile/interface/queries/resolve-account-employee-link"
import { CompanyEmployeeDirectory } from "@open-base/core/company/workforce/interface/queries/company-employee-directory"
import { PublishSystemNotification } from "@open-base/core/messaging/notification/application/publish-system-notification"
import { NotificationMessageRepository } from "@open-base/core/messaging/notification/infrastructure/repositories/notification-message.repository"
import { SystemAccountEligibilityAdapter } from "@/api/http/accounts/system-account-eligibility.adapter"

type Command = Readonly<{
  sender: CompanySessionValue
  recipientEmployeeCode: string
  kind: string
  title: string
  body: string | null
  sourceDomain: string
  sourceId: number | null
  createdAt: Date
}>

/** 社員コードで選んだ従業員に、その人のSystem Accountへの通知を届ける。送り主は、送った従業員の今の名前で残す。 */
export class PublishEmployeeNotification {
  constructor(private readonly c: Context) {}

  async run(command: Command) {
    const directory = new CompanyEmployeeDirectory(this.c)
    const recipient = await directory.findByCode(command.recipientEmployeeCode)

    if (recipient instanceof Error) {
      return new UnexpectedError("failed to find recipient", { cause: recipient })
    }

    if (recipient === null) {
      return new NotFoundError("recipient not found", "recipient_not_found")
    }

    const senders = await directory.findForEmployeeIds([command.sender.employeeId])

    if (senders instanceof Error) {
      return new UnexpectedError("failed to find sender", { cause: senders })
    }

    const resolved = await new ResolveAccountEmployeeLink(
      new ReadAccountEmployeeLink(this.c),
      new SystemAccountEligibilityAdapter(this.c),
    ).execute({ query: { kind: "by_employee", employeeId: recipient.id } })

    if (resolved.kind === "not_found" || resolved.kind === "ineligible") {
      return new NotFoundError("recipient account not found", "recipient_account_not_found")
    }

    if (resolved.kind !== "found") {
      return new UnexpectedError(`notification recipient account link is ${resolved.kind}`, {
        cause: resolved.kind === "unavailable" ? resolved.cause : resolved.error,
      })
    }

    const published = await new PublishSystemNotification(this.c, {
      messageRepository: new NotificationMessageRepository(this.c),
    }).execute({
      recipientAccountIds: [resolved.link.accountId],
      kind: `company:${command.kind}`,
      title: command.title,
      body: command.body,
      source: {
        type: "company:notification.source",
        id: JSON.stringify({ domain: command.sourceDomain, id: command.sourceId }),
      },
      sender: { accountId: command.sender.accountId, label: senders[0]?.officialName ?? null },
      createdAt: command.createdAt,
    })

    return published instanceof ApplicationError
      ? published
      : { id: published.id, recipientEmployeeId: recipient.id }
  }
}

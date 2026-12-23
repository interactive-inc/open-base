import { CompanyEmployeeDirectory } from "@open-base/core/company/workforce/interface/queries/company-employee-directory"
import type { CompanySessionValue } from "@open-base/core/company/workforce/domain/values/company-session.value"
import type { Context } from "@open-base/core/lib/database/execution-context"
import { EmployeeNotificationAdapter } from "@/api/http/notifications/employee-notification.adapter"
import type { companyNotificationKindSchema } from "@/api/http/notifications/notification-kind.definition"
import {
  ApplicationError,
  ForbiddenError,
  NotFoundError,
  UnexpectedError,
  ValidationError,
} from "@open-base/core/lib/errors"
import { InvalidNotificationMessageError } from "@open-base/core/system/notification/domain/errors"
import type { z } from "zod"

type Command = {
  session: CompanySessionValue
  recipientEmployeeCode: string
  kind: z.infer<typeof companyNotificationKindSchema>
  title: string
  body: string | null
  sourceDomain: string
  sourceId: number | null
  createdAt: string
}

/**
 * 権限を持つ役割が、相手の社員コードを解決して通知を作成する。
 */
export class PublishEmployeeNotification {
  constructor(private readonly c: Context) {}

  async run(command: Command) {
    const employeeRepository = new CompanyEmployeeDirectory(this.c)

    if (command.session.hasPermission("notification:send") === false) {
      return new ForbiddenError("cannot send notification", "notification_forbidden")
    }

    const recipient = await employeeRepository.findByCode(command.recipientEmployeeCode)

    if (recipient instanceof Error) {
      return new UnexpectedError("failed to find recipient", { cause: recipient })
    }

    if (recipient === null) {
      return new NotFoundError("recipient not found", "recipient_not_found")
    }

    const created = await new EmployeeNotificationAdapter(this.c).create({
      recipientEmployeeId: recipient.id,
      kind: command.kind,
      title: command.title,
      body: command.body,
      sourceDomain: command.sourceDomain,
      sourceId: command.sourceId,
      createdAt: command.createdAt,
    })

    if (created instanceof ApplicationError) {
      return created
    }

    if (created instanceof InvalidNotificationMessageError) {
      return new ValidationError("notification title or body is invalid", "invalid_notification", {
        cause: created,
      })
    }

    if (created instanceof Error) {
      return new UnexpectedError("failed to create notification", { cause: created })
    }

    return { notification: created, recipientEmployeeId: recipient.id }
  }
}

import { ApplicationError, ForbiddenError } from "@open-base/core/lib/errors"
import type { HistoryExceptionRepository } from "@open-base/core/collection/collection/infrastructure/repositories/history-exception.repository"
import type { ExceptionAccess } from "@open-base/core/collection/collection/infrastructure/repositories/exception-access"
import type { Context } from "@open-base/core/lib/database/execution-context"
import type { AuditNoticeAdapter } from "@open-base/core/collection/collection/infrastructure/adapters/audit-notice.adapter"
import { omitKeys } from "@open-base/core/lib/utils"
import { HistoryExceptionEntity } from "@open-base/core/collection/collection/domain/entities/history-exception.entity"

type Deps = Readonly<{
  historyExceptionRepository: HistoryExceptionRepository
  auditNoticeAdapter: AuditNoticeAdapter
}>

type Props = Readonly<
  {
    appId: string
    exceptionId: string
    reason: string
    access: ExceptionAccess
    /** 監査の通知先。発行は、監視する人に知らせられなければ断る。 */
    noticeService: { fetch(request: Request): Promise<Response> } | undefined
  } & (
    | {
        action: "issue"
        recipient: string
        incident: string
        collectionId: string
        recordId: string
        recordSequence: number
        expiresAt: number
      }
    | { action: "read" | "revoke" | "review" }
  )
>

export class RecordHistoryExceptionAction {
  constructor(
    private readonly c: Context,
    private readonly deps: Deps,
  ) {
    Object.freeze(this)
  }

  async execute(props: Props) {
    const exception = HistoryExceptionEntity.authorize(
      omitKeys(props, ["access", "noticeService"]),
      props.access.actor,
      props.access.now,
    )

    if (!exception) {
      return new ForbiddenError("", "forbidden")
    }

    if (
      props.action === "read" &&
      !(await this.deps.historyExceptionRepository.eligible(exception))
    ) {
      return new ForbiddenError("", "forbidden")
    }

    if (props.action === "read" || props.action === "issue") {
      await props.access.requireIntent(exception.metadata)
    }

    if (props.action === "issue") {
      const failure = await this.deps.auditNoticeAdapter.execute({
        service: props.noticeService,
        message: {
          ...exception.metadata,
          issuer: props.access.actor.accountId,
          organizationId: props.access.actor.organizationId,
        },
      })

      if (failure instanceof ApplicationError) {
        return failure
      }
    }

    return this.deps.historyExceptionRepository.save(props.access, exception)
  }
}

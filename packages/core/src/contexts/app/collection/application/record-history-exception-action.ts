import { ForbiddenError } from "@open-base/core/lib/errors"
import type {
  HistoryExceptionRepository,
  ExceptionAccess,
} from "@open-base/core/app/collection/infrastructure/repositories/history-exception.repository"
import type { Context } from "@open-base/core/lib/database/execution-context"
import { HistoryExceptionEntity } from "@open-base/core/app/collection/domain/entities/history-exception.entity"

type Deps = Readonly<{
  access: ExceptionAccess
  historyExceptionRepository: HistoryExceptionRepository
  notify: (message: Record<string, unknown>) => Promise<void>
}>

type Props = Readonly<
  { appId: string; exceptionId: string; reason: string } & (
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
      props,
      this.deps.access.actor,
      this.deps.access.now,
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
      await this.deps.access.requireIntent(exception.metadata)
    }

    if (props.action === "issue") {
      await this.deps.notify({
        ...exception.metadata,
        issuer: this.deps.access.actor.accountId,
        organizationId: this.deps.access.actor.organizationId,
      })
    }

    return this.deps.historyExceptionRepository.save(this.deps.access, exception)
  }
}

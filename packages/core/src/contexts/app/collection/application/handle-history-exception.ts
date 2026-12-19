import { HistoryExceptionEntity } from "@open-base/core/app/collection/domain/entities/history-exception.entity"
import type { HistoryExceptionCommand } from "@open-base/core/app/collection/domain/definitions/history-exception.definition"
import type { AppActor } from "@open-base/core/app/collection/domain/definitions/command.definition"

type HistoryResult =
  | { exceptionId: string; action: string }
  | { exceptionId: string; history: unknown[]; truncated: boolean }
  | "forbidden"
interface Repository {
  eligible: (exception: HistoryExceptionEntity) => Promise<boolean>
  save: (exception: HistoryExceptionEntity) => Promise<HistoryResult>
}
export async function handleHistoryException(
  command: HistoryExceptionCommand,
  access: {
    actor: AppActor
    now: number
    requireIntent: (metadata: Record<string, unknown>) => Promise<void>
  },
  repository: Repository,
  notify: (message: Record<string, unknown>) => Promise<void>,
) {
  const exception = HistoryExceptionEntity.authorize(command, access.actor, access.now)
  if (!exception) return "forbidden"
  if (command.action === "read" && !(await repository.eligible(exception))) return "forbidden"
  if (command.action === "read" || command.action === "issue")
    await access.requireIntent(exception.metadata)
  if (command.action === "issue")
    await notify({
      ...exception.metadata,
      issuer: access.actor.accountId,
      organizationId: access.actor.organizationId,
    })
  return repository.save(exception)
}

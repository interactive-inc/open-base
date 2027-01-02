import { ConflictError, NotFoundError } from "@open-base/core/lib/errors"
import { omitKeys } from "@open-base/core/lib/utils"
import type { AttachmentPreservationRepository } from "@open-base/core/attachment/attachment/infrastructure/repositories/attachment-preservation.repository"
import type { Context } from "@open-base/core/lib/database/execution-context"
import { AttachmentPreservationEntity } from "@open-base/core/attachment/attachment/domain/entities/attachment-preservation.entity"

type Deps = Readonly<{ preservations: AttachmentPreservationRepository }>

type Props = Readonly<{
  id: string
  attachmentId: string
  reason: string
  actorAccountId: string
  operationId: string
  expectedRevision: 1
  now: Date
}>

/** 指定した削除停止だけを解除し、他の保全と過去の理由を残す。 */
export class ReleaseAttachmentPreservation {
  constructor(
    private readonly c: Context,
    private readonly deps: Deps,
  ) {
    Object.freeze(this)
  }

  async execute(props: Props) {
    const command = AttachmentPreservationEntity.prepareRelease(omitKeys(props, ["now"]), props.now)

    if (command instanceof Error) {
      return command
    }

    const existing = await this.deps.preservations.find(command.id)

    if (existing instanceof Error) {
      return existing
    }

    if (existing === null || existing.attachmentId !== command.attachmentId) {
      return new NotFoundError("保全が見つかりません", "preservation_not_found")
    }

    if (existing.release !== null) {
      return existing.release.operationId === command.operationId &&
        existing.release.reason === command.reason &&
        existing.release.actorAccountId === command.actorAccountId
        ? { kind: "replayed" as const, preservation: existing }
        : new ConflictError("保全の内容または対象の状態が変わっています", "preservation_conflict")
    }

    const preservation = existing.lift({
      operationId: command.operationId,
      reason: command.reason,
      actorAccountId: command.actorAccountId,
      at: props.now.toISOString(),
      auditEventId: this.c.var.uuid(),
    })

    if (preservation instanceof Error) {
      return new ConflictError(
        "保全の内容または対象の状態が変わっています",
        "preservation_conflict",
        { cause: preservation },
      )
    }

    const written = await this.deps.preservations.write(existing, preservation)

    return written instanceof Error ? written : { kind: "released" as const, preservation }
  }
}

import { ConflictError, NotFoundError } from "@open-base/core/lib/errors"
import { omitKeys } from "@open-base/core/lib/utils"
import type { AttachmentPreservationRepository } from "@open-base/core/system/attachment/infrastructure/repositories/attachments/attachment-preservation.repository"
import type { Context } from "@open-base/core/lib/database/execution-context"
import { AttachmentPreservationEntity } from "@open-base/core/system/attachment/domain/entities/attachment-preservation.entity"

type Deps = Readonly<{
  attachmentPreservationRepository: AttachmentPreservationRepository
  authorization: Parameters<AttachmentPreservationRepository["withAuthorization"]>[0]
}>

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

    const existing = await this.deps.attachmentPreservationRepository.find(
      this.deps.authorization,
      command.id,
    )

    if (existing instanceof Error) {
      return existing
    }

    if (existing === null || existing.attachmentId !== command.attachmentId) {
      return new NotFoundError("保全が見つかりません", "preservation_not_found")
    }

    const release = existing.release

    if (release !== null) {
      return release.operationId === command.operationId &&
        release.reason === command.reason &&
        release.actorAccountId === command.actorAccountId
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

    const audit = preservation.audit(existing)

    if (audit instanceof Error) {
      return audit
    }

    const written = await this.deps.attachmentPreservationRepository.write(
      this.deps.authorization,
      preservation,
      audit,
    )

    if (written === "written") {
      return { kind: "released" as const, preservation }
    }

    if (!(written instanceof ConflictError)) {
      return written
    }

    const raced = await this.deps.attachmentPreservationRepository.find(
      this.deps.authorization,
      command.id,
    )

    if (raced instanceof Error) {
      return raced
    }

    const racedRelease = raced?.release

    return raced !== null &&
      racedRelease !== null &&
      racedRelease !== undefined &&
      racedRelease.operationId === command.operationId &&
      racedRelease.reason === command.reason &&
      racedRelease.actorAccountId === command.actorAccountId
      ? { kind: "replayed" as const, preservation: raced }
      : new ConflictError("保全の内容または対象の状態が変わっています", "preservation_conflict")
  }
}

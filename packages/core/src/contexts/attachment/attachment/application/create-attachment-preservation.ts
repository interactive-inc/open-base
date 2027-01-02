import { ConflictError } from "@open-base/core/lib/errors"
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
  sha256: string
  kind: "hold" | "retention"
  retainUntil: string | null
  now: Date
}>

/** 添付の内容を指定して保全を登録し、同じ登録の再送を受け付ける。 */
export class CreateAttachmentPreservation {
  constructor(
    private readonly c: Context,
    private readonly deps: Deps,
  ) {
    Object.freeze(this)
  }

  async execute(props: Props) {
    const command = AttachmentPreservationEntity.prepareCreation(
      omitKeys(props, ["now"]),
      props.now,
    )

    if (command instanceof Error) {
      return command
    }

    const existing = await this.deps.preservations.find(command.id)

    if (existing instanceof Error) {
      return existing
    }

    if (existing !== null) {
      return existing.matchesCreation(command)
        ? { kind: "replayed" as const, preservation: existing }
        : new ConflictError("保全の内容または対象の状態が変わっています", "preservation_conflict")
    }

    const preservation = AttachmentPreservationEntity.create({
      ...command,
      createdAt: props.now.toISOString(),
      auditEventId: this.c.var.uuid(),
      revision: 1,
      release: null,
    })

    if (preservation instanceof Error) {
      return preservation
    }

    const written = await this.deps.preservations.write(null, preservation)

    return written instanceof Error ? written : { kind: "created" as const, preservation }
  }
}

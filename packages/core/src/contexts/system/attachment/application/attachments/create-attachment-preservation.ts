import { omitKeys } from "@open-base/core/lib/object/utils"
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
    if (command instanceof Error) return command
    const existing = await this.deps.attachmentPreservationRepository.find(
      this.deps.authorization,
      command.id,
    )
    if (existing instanceof Error) return existing
    if (existing !== null)
      return existing.matchesCreation(command)
        ? { kind: "replayed" as const, preservation: existing }
        : "conflict"
    const preservation = AttachmentPreservationEntity.create({
      ...command,
      createdAt: props.now.toISOString(),
      auditEventId: this.c.var.uuid(),
      revision: 1,
      release: null,
    })
    if (preservation instanceof Error) return preservation
    const audit = preservation.audit(null)
    if (audit instanceof Error) return audit
    const written = await this.deps.attachmentPreservationRepository.write(
      this.deps.authorization,
      preservation,
      audit,
    )
    if (written === "written") return { kind: "created" as const, preservation }
    if (written instanceof Error) return written
    const raced = await this.deps.attachmentPreservationRepository.find(
      this.deps.authorization,
      command.id,
    )
    if (raced instanceof Error) return raced
    return raced !== null && raced.matchesCreation(command)
      ? { kind: "replayed" as const, preservation: raced }
      : "conflict"
  }
}

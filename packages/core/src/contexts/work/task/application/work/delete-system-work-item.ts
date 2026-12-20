import { SystemWorkItemError } from "@open-base/core/work/task/domain/errors"
import { deleteSystemWorkItemSchema } from "@open-base/core/work/task/domain/schemas/work/system-work-item.schema"
import type { SystemWorkItemRepository } from "@open-base/core/work/task/infrastructure/repositories/work/system-work-item.repository"
import type { SystemWorkAuthorization } from "@open-base/core/work/task/infrastructure/adapters/work/system-work-authorization.adapter"

type Context = Readonly<{
  repository: Pick<SystemWorkItemRepository, "findCurrent" | "delete">
  authorization: SystemWorkAuthorization
  now: () => Date
}>

/**
 * 責任者が、成果を承認していない作業を全ての版ごと消す。作業の依頼は危険度の低い記録なので、誤って作った依頼も、取り
 * 消した依頼も消せる。成果を承認した作業は承認の記録を残すため消さず、後の作業が前の版として指す作業も消さない。人が
 * 直前の再認証を受けて行い、読んだ最新の版を前提にする。消したことは監査に残す。再送は無い作業として返す。
 */
export class DeleteSystemWorkItem {
  constructor(private readonly c: Context) {
    Object.freeze(this)
  }

  async execute(input: unknown) {
    const command = deleteSystemWorkItemSchema.safeParse(input)
    if (!command.success) return new SystemWorkItemError("invalid", command.error)
    const proof = this.c.authorization
    if (
      proof.permission !== "system:work:manage" ||
      proof.actor.kind !== "human" ||
      proof.authentication.stepUpGrantId === null
    )
      return new SystemWorkItemError("forbidden")
    const current = await this.c.repository.findCurrent(command.data.id)
    if (current instanceof Error) return current
    if (current === null) return new SystemWorkItemError("not_found")
    const allowed = current.canBeDeletedBy(proof.actor, proof.authentication)
    if (allowed instanceof Error) return allowed
    if (current.snapshot.revision !== command.data.expectedRevision)
      return new SystemWorkItemError("conflict")
    const audit = current.deletionAudit(proof.actor, proof.authentication, this.c.now())
    if (audit instanceof Error) return new SystemWorkItemError("invalid", audit)
    const deleted = await this.c.repository.delete(current, audit)
    if (deleted instanceof Error) return deleted
    return { id: current.snapshot.id, deleted_revisions: current.snapshot.revision }
  }
}

import type { SystemWorkItemRepository } from "@open-base/core/work/task/infrastructure/repositories/work/system-work-item.repository"
import {
  type SystemWorkActor,
  type SystemWorkAuthentication,
} from "@open-base/core/work/task/lib/work/system-work-actor-rules"
import type { Context } from "@open-base/core/lib/database/execution-context"
import type { WriteEffect } from "@open-base/core/lib/database/write-effect"
import { SystemWorkItemError } from "@open-base/core/work/task/domain/errors"

type SystemWorkAuthorization<Effect> = Readonly<{
  actor: SystemWorkActor
  authentication: SystemWorkAuthentication
  isAdmin: boolean
  permission: string
  assertions: () => ReadonlyArray<Effect> | SystemWorkItemError
}>

type Deps = Readonly<{
  systemWorkItemRepository: SystemWorkItemRepository
  authorization: SystemWorkAuthorization<WriteEffect>
}>

type Props = Readonly<{ id: string; expectedRevision: number }>

/**
 * 責任者が、成果を承認していない作業を全ての版ごと消す。作業の依頼は危険度の低い記録なので、誤って作った依頼も、取り
 * 消した依頼も消せる。成果を承認した作業は承認の記録を残すため消さず、後の作業が前の版として指す作業も消さない。人が
 * 直前の再認証を受けて行い、読んだ最新の版を前提にする。消したことは監査に残す。再送は無い作業として返す。
 */
export class DeleteSystemWorkItem {
  constructor(
    private readonly c: Context,
    private readonly deps: Deps,
  ) {
    Object.freeze(this)
  }

  async execute(props: Props) {
    const proof = this.deps.authorization
    if (
      proof.permission !== "system:work:manage" ||
      proof.actor.kind !== "human" ||
      proof.authentication.stepUpGrantId === null
    )
      return new SystemWorkItemError("forbidden")
    const current = await this.deps.systemWorkItemRepository.findCurrent(
      this.deps.authorization,
      props.id,
    )
    if (current instanceof Error) return current
    if (current === null) return new SystemWorkItemError("not_found")
    const allowed = current.canBeDeletedBy(proof.actor, proof.authentication)
    if (allowed instanceof Error) return allowed
    if (current.revision !== props.expectedRevision) return new SystemWorkItemError("conflict")
    const audit = current.deletionAudit(
      proof.actor,
      proof.authentication,
      this.c.var.now(),
      this.c.var.uuid(),
    )
    if (audit instanceof Error) return new SystemWorkItemError("invalid", audit)
    const deleted = await this.deps.systemWorkItemRepository.delete(
      this.deps.authorization,
      current,
      audit,
    )
    if (deleted instanceof Error) return deleted
    return { id: current.id, deleted_revisions: current.revision }
  }
}

import type { SystemWorkItemRepository } from "@open-base/core/work/task/infrastructure/repositories/work/system-work-item.repository"
import type { SystemWorkAuthorizationAdapter } from "@open-base/core/work/task/infrastructure/adapters/work/system-work-authorization.adapter"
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
  systemWorkAuthorizationAdapter: SystemWorkAuthorizationAdapter
}>

type Props = Readonly<{
  kind: "approve"
  id: string
  commandId: string
  expectedRevision: number
  reason: string
  resultId: string
  resultDigest: string
}>

/** 責任者が正確な成果を確認し作業を完了する。 */
export class ApproveSystemWorkResult {
  constructor(
    private readonly c: Context,
    private readonly deps: Deps,
  ) {
    Object.freeze(this)
  }

  async execute(props: Props) {
    const proof = this.deps.authorization

    if (
      proof.permission !== "system:work:review" ||
      proof.actor.kind !== "human" ||
      proof.authentication.stepUpGrantId === null
    ) {
      return new SystemWorkItemError("forbidden")
    }

    const existing = await this.deps.systemWorkItemRepository.findCommand(
      this.deps.authorization,
      props.commandId,
    )

    if (existing instanceof Error) {
      return existing
    }

    if (existing !== null) {
      return (await existing.matches(props, proof.actor))
        ? { workItem: existing, replayed: true }
        : new SystemWorkItemError("conflict")
    }

    const before = await this.deps.systemWorkItemRepository.findCurrent(
      this.deps.authorization,
      props.id,
    )

    if (before instanceof Error) {
      return before
    }

    if (before === null) {
      return new SystemWorkItemError("not_found")
    }

    const workItem = await before.transition({
      auditEventId: this.c.var.uuid(),
      command: props,
      actor: proof.actor,
      authentication: proof.authentication,
      now: this.c.var.now(),
      recovery: proof.isAdmin,
    })

    if (workItem instanceof Error) {
      return workItem
    }

    const saved = await this.deps.systemWorkItemRepository.append(
      this.deps.authorization,
      workItem,
      before,
    )

    if (saved === undefined) {
      return { workItem, replayed: false }
    }

    if (saved.kind !== "conflict") {
      return saved
    }

    const raced = await this.deps.systemWorkItemRepository.findCommand(
      this.deps.authorization,
      props.commandId,
    )

    if (raced instanceof Error) {
      return raced
    }

    return raced !== null && (await raced.matches(props, proof.actor))
      ? { workItem: raced, replayed: true }
      : saved
  }
}

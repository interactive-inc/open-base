import type { SystemWorkItemRepository } from "@open-base/core/work/task/infrastructure/repositories/system-work-item.repository"
import type { SystemWorkAuthorization } from "@open-base/core/work/task/infrastructure/adapters/system-work-authorization"
import type { SystemWorkAuthorizationAdapter } from "@open-base/core/work/task/infrastructure/adapters/system-work-authorization.adapter"
import type { Context } from "@open-base/core/lib/database/execution-context"
import { omitKeys } from "@open-base/core/lib/utils"
import { SystemWorkItemError } from "@open-base/core/work/task/domain/errors"

type Deps = Readonly<{
  systemWorkItemRepository: SystemWorkItemRepository
  systemWorkAuthorizationAdapter: SystemWorkAuthorizationAdapter
}>

type Props = Readonly<{
  kind: "request_handover"
  id: string
  commandId: string
  expectedRevision: number
  reason: string
  toAccountId: string
  authorization: SystemWorkAuthorization
}>

/** 受領が必要な責任の引き継ぎを依頼する。 */
export class RequestSystemWorkHandover {
  constructor(
    private readonly c: Context,
    private readonly deps: Deps,
  ) {
    Object.freeze(this)
  }

  async execute(props: Props) {
    const command = omitKeys(props, ["authorization"])

    if (
      props.authorization.permission !== "system:work:manage" ||
      props.authorization.actor.kind !== "human" ||
      props.authorization.authentication.stepUpGrantId === null
    ) {
      return new SystemWorkItemError("forbidden")
    }

    const existing = await this.deps.systemWorkItemRepository.findCommand(
      props.authorization,
      props.commandId,
    )

    if (existing instanceof Error) {
      return existing
    }

    if (existing !== null) {
      return (await existing.matches(command, props.authorization.actor))
        ? { workItem: existing, replayed: true }
        : new SystemWorkItemError("conflict")
    }

    const before = await this.deps.systemWorkItemRepository.findCurrent(
      props.authorization,
      props.id,
    )

    if (before instanceof Error) {
      return before
    }

    if (before === null) {
      return new SystemWorkItemError("not_found")
    }

    const recipient = await this.deps.systemWorkAuthorizationAdapter.recipient(props.toAccountId)

    if (recipient instanceof Error) {
      return recipient
    }

    const workItem = await before.transition({
      auditEventId: this.c.var.uuid(),
      command,
      actor: props.authorization.actor,
      authentication: props.authorization.authentication,
      now: this.c.var.now(),
      recipient,
      recovery: props.authorization.isAdmin,
    })

    if (workItem instanceof Error) {
      return workItem
    }

    const saved = await this.deps.systemWorkItemRepository.append(
      props.authorization,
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
      props.authorization,
      props.commandId,
    )

    if (raced instanceof Error) {
      return raced
    }

    return raced !== null && (await raced.matches(command, props.authorization.actor))
      ? { workItem: raced, replayed: true }
      : saved
  }
}

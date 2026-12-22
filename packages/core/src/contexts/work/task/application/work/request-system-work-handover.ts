import type { SystemWorkItemRepository } from "@open-base/core/work/task/infrastructure/repositories/work/system-work-item.repository"
import type {
  SystemWorkAuthorization,
  SystemWorkAuthorizationAdapter,
} from "@open-base/core/work/task/infrastructure/adapters/work/system-work-authorization.adapter"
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
    const proof = props.authorization
    const command = omitKeys(props, ["authorization"])

    if (
      proof.permission !== "system:work:manage" ||
      proof.actor.kind !== "human" ||
      proof.authentication.stepUpGrantId === null
    ) {
      return new SystemWorkItemError("forbidden")
    }

    const existing = await this.deps.systemWorkItemRepository.findCommand(proof, props.commandId)

    if (existing instanceof Error) {
      return existing
    }

    if (existing !== null) {
      return (await existing.matches(command, proof.actor))
        ? { workItem: existing, replayed: true }
        : new SystemWorkItemError("conflict")
    }

    const before = await this.deps.systemWorkItemRepository.findCurrent(proof, props.id)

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
      actor: proof.actor,
      authentication: proof.authentication,
      now: this.c.var.now(),
      recipient,
      recovery: proof.isAdmin,
    })

    if (workItem instanceof Error) {
      return workItem
    }

    const saved = await this.deps.systemWorkItemRepository.append(proof, workItem, before)

    if (saved === undefined) {
      return { workItem, replayed: false }
    }

    if (saved.kind !== "conflict") {
      return saved
    }

    const raced = await this.deps.systemWorkItemRepository.findCommand(proof, props.commandId)

    if (raced instanceof Error) {
      return raced
    }

    return raced !== null && (await raced.matches(command, proof.actor))
      ? { workItem: raced, replayed: true }
      : saved
  }
}

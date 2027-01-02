import type { SystemWorkItemRepository } from "@open-base/core/work/task/infrastructure/repositories/system-work-item.repository"
import type { SystemWorkAuthorization } from "@open-base/core/work/task/infrastructure/adapters/system-work-authorization"
import type { Context } from "@open-base/core/lib/database/execution-context"
import { omitKeys } from "@open-base/core/lib/utils"
import { SystemWorkItemError } from "@open-base/core/work/task/domain/errors"

type Deps = Readonly<{
  systemWorkItemRepository: SystemWorkItemRepository
}>

type Props = Readonly<{
  kind: "approve"
  id: string
  commandId: string
  expectedRevision: number
  reason: string
  resultId: string
  resultDigest: string
  authorization: SystemWorkAuthorization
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
    const command = omitKeys(props, ["authorization"])

    if (
      props.authorization.permission !== "system:work:review" ||
      props.authorization.actor.kind !== "human" ||
      !props.authorization.isReauthenticated
    ) {
      return new SystemWorkItemError("forbidden")
    }

    // 同じ命令が照会の間に保存されても見落とさないように、今の版を命令より先に読む。
    const before = await this.deps.systemWorkItemRepository.findCurrent(
      props.authorization,
      props.id,
    )

    if (before instanceof Error) {
      return before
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

    if (before === null) {
      return new SystemWorkItemError("not_found")
    }

    const workItem = await before.transition({
      auditEventId: this.c.var.uuid(),
      command,
      actor: props.authorization.actor,
      authentication: props.authorization.authentication,
      now: this.c.var.revisions.access.now,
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

import type { SystemWorkItemRepository } from "@open-base/core/work/task/infrastructure/repositories/system-work-item.repository"
import type { SystemWorkAuthorization } from "@open-base/core/work/task/infrastructure/adapters/system-work-authorization"
import type { SystemWorkActorValue } from "@open-base/core/work/task/domain/values/system-work-actor.value"
import type { Context } from "@open-base/core/lib/database/execution-context"
import { SystemWorkItemEntity } from "@open-base/core/work/task/domain/entities/system-work-item.entity"
import { omitKeys } from "@open-base/core/lib/utils"
import { SystemWorkItemError } from "@open-base/core/work/task/domain/errors"

type Deps = Readonly<{
  systemWorkItemRepository: SystemWorkItemRepository
}>

type Props = Readonly<{
  kind: "create"
  id: string
  commandId: string
  expectedRevision: 0
  reason: string
  title: string
  instructions: string
  acceptanceCriteria: string
  assigneeAccountId: string
  dueAt: string | null
  previousRevisionId: string | null
  /** 入口が読んだ、担当者。読めないか、指定できない相手なら断る理由。再送は、相手が後で変わっていても前の結果を返す。 */
  recipient: SystemWorkActorValue | SystemWorkItemError
  authorization: SystemWorkAuthorization
}>

/** 作業の依頼と責任者を記録する。 */
export class CreateSystemWorkItem {
  constructor(
    private readonly c: Context,
    private readonly deps: Deps,
  ) {
    Object.freeze(this)
  }

  async execute(props: Props) {
    const command = omitKeys(props, ["authorization", "recipient"])

    if (
      props.authorization.permission !== "system:work:create" ||
      props.authorization.actor.kind !== "human"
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

    if (before !== null) {
      return new SystemWorkItemError("conflict")
    }

    if (props.previousRevisionId !== null) {
      const previous = await this.deps.systemWorkItemRepository.findCommand(
        props.authorization,
        props.previousRevisionId,
      )

      if (previous instanceof Error) {
        return previous
      }

      if (previous === null || (previous.state !== "completed" && previous.state !== "cancelled")) {
        return new SystemWorkItemError("conflict")
      }
    }

    if (props.recipient instanceof Error) {
      return props.recipient
    }

    const workItem = await SystemWorkItemEntity.create({
      auditEventId: this.c.var.uuid(),
      command,
      actor: props.authorization.actor,
      authentication: props.authorization.authentication,
      now: this.c.var.revisions.access.now,
      recipient: props.recipient,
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

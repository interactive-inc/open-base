import { ConflictError, NotFoundError } from "@open-base/core/lib/errors"
import { omitKeys } from "@open-base/core/lib/utils"
import type { OpenAuthorizedSourceFreezes } from "@open-base/core/system/record/interface/operations/open-authorized-source-freezes"
import type { Context } from "@open-base/core/lib/database/execution-context"
import { RecordSourceFreezeEntity } from "@open-base/core/system/record/domain/entities/record-source-freeze.entity"

type Deps = Readonly<{ freezes: OpenAuthorizedSourceFreezes }>

type Result = Readonly<{ kind: "released" | "replayed"; freeze: RecordSourceFreezeEntity }> | Error

type Props = Readonly<{
  id: string
  sourceNamespace: string
  ownerContext: string
  actorAccountId: string
  reason: string

  now: Date
}>

/** 対象の停止だけを解除し、同じ主体・理由の再送を元の解除へ対応させる。 */
export class ReleaseRecordSourceFreeze {
  constructor(
    private readonly c: Context,
    private readonly deps: Deps,
  ) {
    Object.freeze(this)
  }

  async execute(props: Props): Promise<Result> {
    const command = RecordSourceFreezeEntity.prepareChange(omitKeys(props, ["now"]), props.now)

    if (command instanceof Error) {
      return new Error("invalid source freeze release")
    }

    const existing = await this.deps.freezes.find(command.id)

    if (existing instanceof Error) {
      return existing
    }

    if (
      existing === null ||
      existing.sourceNamespace !== command.sourceNamespace ||
      existing.ownerContext !== command.ownerContext
    ) {
      return new NotFoundError("not_found")
    }

    const matches = (freeze: RecordSourceFreezeEntity) =>
      freeze.release?.actorAccountId === command.actorAccountId &&
      freeze.release.reason === command.reason

    if (existing.release !== null) {
      return matches(existing)
        ? { kind: "replayed", freeze: existing }
        : new ConflictError("conflict")
    }

    const freeze = existing.lift({
      actorAccountId: command.actorAccountId,
      reason: command.reason,
      at: props.now.toISOString(),
      auditEventId: this.c.var.uuid(),
    })

    if (freeze instanceof Error) {
      return freeze
    }

    const audit = freeze.audit(existing)

    if (audit instanceof Error) {
      return audit
    }

    const result = await this.deps.freezes.write(freeze, audit, existing)

    if (result === "written") {
      return { kind: "released", freeze }
    }

    if (!(result instanceof ConflictError)) {
      return result
    }

    const raced = await this.deps.freezes.find(command.id)

    if (raced instanceof Error) {
      return raced
    }

    return raced !== null && matches(raced)
      ? { kind: "replayed", freeze: raced }
      : new ConflictError("conflict")
  }
}

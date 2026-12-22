import { ConflictError } from "@open-base/core/lib/errors"
import { omitKeys } from "@open-base/core/lib/utils"
import type { OpenAuthorizedSourceFreezes } from "@open-base/core/system/record/interface/operations/open-authorized-source-freezes"
import type { Context } from "@open-base/core/lib/database/execution-context"
import { RecordSourceFreezeEntity } from "@open-base/core/system/record/domain/entities/record-source-freeze.entity"

type Deps = Readonly<{ freezes: OpenAuthorizedSourceFreezes }>

type Result = Readonly<{ kind: "created" | "replayed"; freeze: RecordSourceFreezeEntity }> | Error

type Props = Readonly<{
  id: string
  sourceNamespace: string
  ownerContext: string
  actorAccountId: string
  reason: string

  now: Date
}>

/** 同じIDの再送では元の停止世代を返し、解除済みの世代を復活させない。 */
export class CreateRecordSourceFreeze {
  constructor(
    private readonly c: Context,
    private readonly deps: Deps,
  ) {
    Object.freeze(this)
  }

  async execute(props: Props): Promise<Result> {
    const command = RecordSourceFreezeEntity.prepareChange(omitKeys(props, ["now"]), props.now)

    if (command instanceof Error) {
      return command
    }

    const existing = await this.deps.freezes.find(command.id)

    if (existing instanceof Error) {
      return existing
    }

    if (existing !== null) {
      return existing.matchesCreation(command)
        ? { kind: "replayed", freeze: existing }
        : new ConflictError("conflict")
    }

    const freeze = RecordSourceFreezeEntity.create({
      ...command,
      createdAt: props.now.toISOString(),
      auditEventId: this.c.var.uuid(),
      revision: 1,
      release: null,
    })

    if (freeze instanceof Error) {
      return freeze
    }

    const audit = freeze.audit(null)

    if (audit instanceof Error) {
      return audit
    }

    const result = await this.deps.freezes.write(freeze, audit, null)

    if (result === "written") {
      return { kind: "created", freeze }
    }

    if (!(result instanceof ConflictError)) {
      return result
    }

    const raced = await this.deps.freezes.find(command.id)

    if (raced instanceof Error) {
      return raced
    }

    return raced !== null && raced.matchesCreation(command)
      ? { kind: "replayed", freeze: raced }
      : new ConflictError("conflict")
  }
}

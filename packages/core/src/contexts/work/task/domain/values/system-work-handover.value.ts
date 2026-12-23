import { z } from "zod"
import { SystemWorkItemError } from "@open-base/core/work/task/domain/errors"
import { SystemWorkActorValue } from "@open-base/core/work/task/domain/values/system-work-actor.value"

const human = z
  .custom<SystemWorkActorValue>((value) => value instanceof SystemWorkActorValue)
  .refine((actor) => actor.isHuman)

const schema = z.object({
  id: z.uuid().lowercase(),
  to: human,
  requestedBy: human,
  requestedAt: z.iso.datetime().transform((value) => new Date(value).toISOString()),
  reason: z.string().trim().min(1).max(1000),
})

type Props = z.output<typeof schema>

/** 受領を待っている責任の引き継ぎ。責任を負えるのは人だけなので、頼む側も受ける側も人に限る。 */
export class SystemWorkHandoverValue {
  readonly id

  readonly to

  readonly requestedBy

  readonly requestedAt

  readonly reason

  private constructor(props: Props) {
    this.id = props.id
    this.to = props.to
    this.requestedBy = props.requestedBy
    this.requestedAt = props.requestedAt
    this.reason = props.reason
    Object.freeze(this)
  }

  static restore(input: Props): SystemWorkHandoverValue | SystemWorkItemError {
    const parsed = schema.safeParse(input)

    if (!parsed.success) {
      return new SystemWorkItemError("invalid", parsed.error)
    }

    return new SystemWorkHandoverValue(parsed.data)
  }
}

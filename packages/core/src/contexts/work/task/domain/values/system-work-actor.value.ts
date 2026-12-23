import { AccountIdValue } from "@open-base/core/system/identity/domain/values/account-id.value"
import { z } from "zod"
import { SystemWorkItemError } from "@open-base/core/work/task/domain/errors"

const schema = z.object({
  accountId: z.custom<AccountIdValue["value"]>((value) => AccountIdValue.isValid(value)),
  principalId: z.string().min(1).max(255),
  kind: z.enum(["human", "agent"]),
})

type Props = z.output<typeof schema>

/** 作業に関わる一人。責任を負えるのは人だけで、担当はエージェントでもよい。サービスは関われない。 */
export class SystemWorkActorValue {
  readonly accountId

  readonly principalId

  readonly kind

  private constructor(props: Props) {
    this.accountId = props.accountId
    this.principalId = props.principalId
    this.kind = props.kind
    Object.freeze(this)
  }

  static restore(
    input: Readonly<{ accountId: string; principalId: string; kind: string }>,
  ): SystemWorkActorValue | SystemWorkItemError {
    const parsed = schema.safeParse(input)

    if (!parsed.success) {
      return new SystemWorkItemError("invalid", parsed.error)
    }

    return new SystemWorkActorValue(parsed.data)
  }

  /** 作業の責任を負い、成果を確認できる主体か。 */
  get isHuman(): boolean {
    return this.kind === "human"
  }

  /** 同じアカウントでも主体や種類が変わっていれば、別の関係者として扱う。 */
  equals(other: SystemWorkActorValue): boolean {
    return (
      this.accountId === other.accountId &&
      this.principalId === other.principalId &&
      this.kind === other.kind
    )
  }

  /** アカウントか主体のどちらかが重なるか。自分の成果を自分で承認させないために使う。 */
  overlaps(other: SystemWorkActorValue): boolean {
    return this.accountId === other.accountId || this.principalId === other.principalId
  }

  /** 要約値の計算に渡す素の値。 */
  toRecord() {
    return { accountId: this.accountId, principalId: this.principalId, kind: this.kind }
  }
}

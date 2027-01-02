import { InvalidSystemWorkflowError } from "@open-base/core/approval/workflow/domain/errors"

type Props = Readonly<{
  id: string
  operationKey: string
  grantedToAccountId: string
  grantedAt: Date
  expiresAt: Date
  /** まだ使っていなければ null。 */
  usedAt: Date | null
}>

/** 承認した内容の実行を一人に任せる、期限付きで一回限りの許可。出す時と使う時を分けられる。 */
export class ExecutionGrantEntity {
  readonly id: Props["id"]
  readonly operationKey: Props["operationKey"]
  readonly grantedToAccountId: Props["grantedToAccountId"]
  readonly grantedAt: Props["grantedAt"]
  readonly expiresAt: Props["expiresAt"]
  readonly usedAt: Props["usedAt"]

  constructor(props: Props) {
    this.id = props.id
    this.operationKey = props.operationKey
    this.grantedToAccountId = props.grantedToAccountId
    this.grantedAt = props.grantedAt
    this.expiresAt = props.expiresAt
    this.usedAt = props.usedAt
    Object.freeze(this)
  }

  static create(props: Omit<Props, "usedAt">): ExecutionGrantEntity | InvalidSystemWorkflowError {
    if (props.operationKey.length < 1 || props.operationKey.length > 100) {
      return new InvalidSystemWorkflowError("invalid_shape")
    }

    return props.expiresAt > props.grantedAt
      ? new ExecutionGrantEntity({ ...props, usedAt: null })
      : new InvalidSystemWorkflowError("invalid_chronology")
  }

  use(at: Date): ExecutionGrantEntity | InvalidSystemWorkflowError {
    if (this.usedAt !== null) {
      return new InvalidSystemWorkflowError("authorization_already_used")
    }

    if (!(at >= this.grantedAt)) {
      return new InvalidSystemWorkflowError("invalid_chronology")
    }

    return at < this.expiresAt
      ? new ExecutionGrantEntity({ ...this, usedAt: at })
      : new InvalidSystemWorkflowError("authorization_expired")
  }
}

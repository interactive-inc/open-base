import { isAbortedByGuard } from "@open-base/core/lib/database/is-aborted-by-guard"

type Props = Readonly<{ cause: unknown }>

/** 保存と同じバッチの再照合が拒否したときに、DBの失敗へ残る目印。`read` は `AuthorizeSystemRead` の確かめ。 */
const markers = {
  delegated: "system_delegated_authorization_changed",
  machine: "system_machine_authorization_changed",
  read: "system_read_authorization_changed",
  human: "system_human_authorization_changed",
}

/** 保存の失敗が、保存時の認可の再照合による拒否かどうかを判定する。それ以外の障害と混ぜない。 */
export class AuthorizationRecheckFailureValue {
  readonly cause: Props["cause"]

  constructor(props: Props) {
    this.cause = props.cause
    Object.freeze(this)
  }

  /** 指定した確かめの拒否が、原因の連鎖のどこかにあるか。循環する連鎖でも止まる。 */
  rejects(kind: keyof typeof markers): boolean {
    return isAbortedByGuard(this.cause, markers[kind], "causes")
  }
}

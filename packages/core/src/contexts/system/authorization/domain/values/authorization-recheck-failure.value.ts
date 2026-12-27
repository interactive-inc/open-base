type Props = Readonly<{ cause: unknown }>

/** 保存と同じバッチの再照合が拒否したときに、DBの失敗へ残る目印。`read` は `AuthorizeSystemRead` の確かめ。 */
const markers = {
  delegated:
    /(?:bad JSON path:|JSON path error near)\s*['"]system_delegated_authorization_changed['"]/i,
  machine:
    /(?:bad JSON path:|JSON path error near)\s*['"]system_machine_authorization_changed['"]/i,
  read: /(?:bad JSON path:|JSON path error near)\s*['"]system_read_authorization_changed['"]/i,
  human: /(?:bad JSON path:|JSON path error near)\s*['"]system_human_authorization_changed['"]/i,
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
    const visited = new Set<Error>()

    for (
      let error = this.cause;
      error instanceof Error && !visited.has(error);
      error = error.cause
    ) {
      if (markers[kind].test(error.message)) {
        return true
      }

      visited.add(error)
    }

    return false
  }
}

type Status = "active" | "suspended" | "locked"

type Decision =
  | "account_closed"
  | "invalid_shape"
  | "transition_before_last_update"
  | "token_version_exhausted"
  | "unchanged"
  | Readonly<{ status: Status; tokenVersion: number }>

/** アカウントの状態・時刻とセッションの版を検査し、変更後の状態を決める。 */
export class AccountLifecycleService {
  /** 形を確かめたアカウントの時刻と終了状態を検査する。 */
  rejection(
    account: Readonly<{
      status: Status
      createdAt: Date
      updatedAt: Date
      closedAt: Date | null
    }>,
  ): "update_before_creation" | "invalid_closed_state" | null {
    if (account.updatedAt.getTime() < account.createdAt.getTime()) {
      return "update_before_creation"
    }

    if (
      account.closedAt !== null &&
      (account.status !== "suspended" ||
        account.closedAt.getTime() < account.createdAt.getTime() ||
        account.closedAt.getTime() !== account.updatedAt.getTime())
    ) {
      return "invalid_closed_state"
    }

    return null
  }

  /** 終了済みや過去の変更は拒否する。管理上の停止をロックで弱めず、同じ状態を再適用しても版を消費しない。 */
  decide(
    input: Readonly<{
      status: Status
      tokenVersion: number
      closed: boolean
      updatedAtMs: number
      change: Status | "invalidate_sessions"
      at: Date
    }>,
  ): Decision {
    if (input.closed) {
      return "account_closed"
    }

    const changedAt = input.at.getTime()

    if (!Number.isFinite(changedAt)) {
      return "invalid_shape"
    }

    if (changedAt < input.updatedAtMs) {
      return "transition_before_last_update"
    }

    if (
      input.change === input.status ||
      (input.status === "suspended" && input.change === "locked")
    ) {
      return "unchanged"
    }

    if (input.tokenVersion === Number.MAX_SAFE_INTEGER) {
      return "token_version_exhausted"
    }

    return {
      status: input.change === "invalidate_sessions" ? input.status : input.change,
      tokenVersion: input.tokenVersion + 1,
    }
  }
}

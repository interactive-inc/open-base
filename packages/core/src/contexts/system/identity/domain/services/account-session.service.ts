import type { AccountEntity } from "@open-base/core/system/identity/domain/entities/account.entity"
import type { AccountStatus } from "@open-base/core/system/identity/lib/authentication/account-status"

export type AccountSessionRejection =
  | "account_inactive"
  | "invalid_account_token_version"
  | "invalid_session_token_version"
  | "token_version_mismatch"

type Props = Readonly<{
  accountStatus: AccountStatus
  accountTokenVersion: number
  sessionTokenVersion: number
}>

export class AccountSessionService {
  /** Accountの現在状態だけでSessionを継続できるかfail-closedで判定する。 */
  rejection(props: Props): AccountSessionRejection | null {
    if (props.accountStatus !== "active") {
      return "account_inactive"
    }

    if (
      Number.isSafeInteger(props.accountTokenVersion) === false ||
      props.accountTokenVersion < 0
    ) {
      return "invalid_account_token_version"
    }

    if (
      Number.isSafeInteger(props.sessionTokenVersion) === false ||
      props.sessionTokenVersion < 0
    ) {
      return "invalid_session_token_version"
    }

    return props.accountTokenVersion === props.sessionTokenVersion ? null : "token_version_mismatch"
  }

  /** 読み込んだアカウントの状態でセッション継続の可否を確定する。 */
  resolve(
    account: AccountEntity | null | Error,
    sessionTokenVersion: number,
  ):
    | Readonly<{ kind: "accepted"; account: AccountEntity }>
    | Readonly<{ kind: "rejected"; reason: AccountSessionRejection | "account_not_found" }>
    | Error {
    if (account instanceof Error) {
      return account
    }

    if (account === null) {
      return { kind: "rejected", reason: "account_not_found" }
    }

    const rejection = this.rejection({
      accountStatus: account.status,
      accountTokenVersion: account.tokenVersion,
      sessionTokenVersion,
    })

    return rejection === null
      ? { kind: "accepted", account }
      : { kind: "rejected", reason: rejection }
  }
}

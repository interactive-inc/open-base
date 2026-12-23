import type { AccountEntity } from "@open-base/core/system/identity/domain/entities/account.entity"

type AccountSessionRejection =
  | "account_inactive"
  | "invalid_account_token_version"
  | "invalid_session_token_version"
  | "token_version_mismatch"

type Props = Readonly<{
  accountStatus: AccountEntity["status"]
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
}
